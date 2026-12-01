import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const APP_AUTH_URL = "https://gotrndnamvhwzioxjcuk.supabase.co";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-oyster-device-id, x-oyster-app-apikey",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "private, no-store",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const nowIso = () => new Date().toISOString();

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function clientForServer() {
  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) throw new Error("Server configuration missing");
  return createClient(base, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function verifiedAppUser(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const appKey = req.headers.get("x-oyster-app-apikey") ?? "";
  if (!token || !appKey) return { user: null, response: json({ error: "Sign-in token and app public key are required" }, 401) };
  // The app key is public. The access token is validated by the original Lovable Cloud auth service.
  const verify = await fetch(APP_AUTH_URL + "/auth/v1/user", {
    headers: { apikey: appKey, Authorization: "Bearer " + token },
  });
  if (!verify.ok) return { user: null, response: json({ error: "App session is invalid or expired" }, 401) };
  const user = await verify.json();
  if (!user?.id || typeof user.id !== "string") return { user: null, response: json({ error: "Could not verify app identity" }, 401) };
  return { user: { id: user.id as string, email: user.email_confirmed_at && typeof user.email === "string" ? user.email.trim().toLowerCase() : null }, response: null };
}
const fields = "id, owner_id, name, hardware_id, firmware_version, wifi_ssid, eo_smps_enabled, created_at";
async function verifyPin(req: Request, pin: unknown) {
  if (typeof pin !== "string" || !/^\d{4,12}$/.test(pin)) return false;
  const res = await fetch(APP_AUTH_URL + "/rest/v1/rpc/oyster_personal_pin", {
    method: "POST",
    headers: { apikey: req.headers.get("x-oyster-app-apikey")!, Authorization: req.headers.get("authorization")!, "Content-Type": "application/json" },
    body: JSON.stringify({ _pin: pin, _initialize: false }),
  });
  return res.ok && await res.json() === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let db: ReturnType<typeof clientForServer>;
  try { db = clientForServer(); } catch { return json({ error: "Server configuration missing" }, 500); }

  const url = new URL(req.url);
  const parts = url.pathname.split("/").filter(Boolean);
  const action = parts[parts.length - 1];

  // App-user bridge: verify the existing Lovable Cloud session against its own auth service,
  // then enforce device ownership here. No external service-role key reaches the browser.
  if (["app-devices", "app-status", "app-commands", "app-rotate-token", "app-access", "app-handover"].includes(action)) {
    if (req.method !== "GET" && !(req.method === "POST" && (action === "app-commands" || action === "app-devices" || action === "app-rotate-token" || action === "app-access" || action === "app-handover"))) {
      return json({ error: "Method not allowed" }, 405);
    }
    const verified = await verifiedAppUser(req);
    if (!verified.user) return verified.response!;
    const userId = verified.user.id;
    if (action === "app-handover") {
      if (req.method !== "POST" || !verified.user.email) return json({error:"A verified email account is required"},403);
      const body = await req.json().catch(() => ({}));
      const hardware = typeof body.hardware_id === "string" ? body.hardware_id.trim() : "";
      const code = typeof body.code === "string" ? body.code : "";
      if (!/^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(hardware) || !/^[a-f0-9]{48}$/.test(code) || !["release","claim"].includes(body.action)) return json({error:"Invalid handover request"},400);
      const {data,error} = await db.rpc("oyster_handover_unit",{p_user:userId,p_hardware:hardware,p_hash:await sha256Hex(code),p_claim:body.action==="claim"});
      if (error) return json({error:"Handover unavailable. The owner must sign out with the stopped unit online; retry from the same browser within 24 hours."},409);
      return json({id:data});
    }

    if (action === "app-devices" && req.method === "GET") {
      if (verified.user.email) {
        const bound = await db.from("oyster_unit_access").update({ user_id: userId })
          .eq("email", verified.user.email).is("user_id", null);
        if (bound.error) return json({ error: "Could not load shared units" }, 500);
      }
      const grants = await db.from("oyster_unit_access").select("device_id").eq("user_id", userId);
      if (grants.error) return json({ error: "Could not load shared units" }, 500);
      const ids = grants.data.map(row => row.device_id);
      const query = db.from("devices").select(fields).order("created_at", { ascending: false });
      const { data, error } = await (ids.length ? query.or(`owner_id.eq.${userId},id.in.(${ids.join(",")})`) : query.eq("owner_id", userId));
      if (error) return json({ error: "Device list unavailable" }, 500);
      return json({ devices: data.map(({owner_id, ...d}) => ({ ...d, access: owner_id === userId ? "owner" : "shared" })) });
    }

    if (action === "app-devices" && req.method === "POST") {
      let body: Record<string, unknown>;
      try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const hardwareId = typeof body.hardware_id === "string" ? body.hardware_id.trim() : "";
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "OYSTER-ESP32";
      // Require a stable, non-demo ESP32 hardware identifier; never register the placeholder demo ID.
      if (!/^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(hardwareId)) {
        return json({ error: "Use the ESP32's stable MAC-based ID (OYSTER-ESP32- followed by 6–16 hex characters). Demo IDs cannot be registered." }, 400);
      }
      const { data: existing, error: existingError } = await db.from("devices")
        .select("id, owner_id").eq("hardware_id", hardwareId).maybeSingle();
      if (existingError) return json({ error: "Device registration lookup failed" }, 500);
      if (existing && existing.owner_id !== userId) return json({ error: "This hardware ID is already registered to another account." }, 409);
      if (existing) return json({ error: "This device is already registered. Token rotation must be performed separately; the existing token cannot be shown again." }, 409);

      const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
      const deviceToken = [...tokenBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const deviceId = crypto.randomUUID();
      const { data: device, error: insertError } = await db.from("devices").insert({
        id: deviceId, owner_id: userId, name: name || "OYSTER-ESP32", hardware_id: hardwareId,
        eo_smps_enabled: false,
      }).select("id, name, hardware_id, firmware_version, wifi_ssid, eo_smps_enabled, created_at").single();
      if (insertError || !device) return json({ error: "Device registration failed" }, 500);
      const { error: credentialInsertError } = await db.from("device_credentials").insert({
        device_id: deviceId, token_sha256: await sha256Hex(deviceToken), enabled: true,
      });
      if (credentialInsertError) {
        await db.from("devices").delete().eq("id", deviceId).eq("owner_id", userId);
        return json({ error: "Device credential creation failed; registration was rolled back" }, 500);
      }
      return json({
        device,
        provisioning: {
          device_id: deviceId,
          device_token: deviceToken,
          endpoint: "https://puxbbdjwlnnxuniwnzjr.supabase.co/functions/v1/oyster-device",
          note: "Shown once. Store securely in ESP32 NVS or compile into a controlled test build; never commit the token to GitHub."
        }
      }, 201);
    }

    if (action === "app-rotate-token" && req.method === "POST") {
      let body: Record<string, unknown>;
      try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const hardwareId = typeof body.hardware_id === "string" ? body.hardware_id.trim() : "";
      if (!/^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(hardwareId)) {
        return json({ error: "A valid ESP32 hardware ID is required" }, 400);
      }
      const { data: device, error: lookupError } = await db.from("devices")
        .select("id, name, hardware_id, owner_id, firmware_version, wifi_ssid, eo_smps_enabled, created_at")
        .eq("hardware_id", hardwareId).eq("owner_id", userId).maybeSingle();
      if (lookupError) return json({ error: "Device lookup failed" }, 500);
      if (!device) return json({ error: "No registered device with this hardware ID belongs to the signed-in account" }, 404);

      // Rotate only after verifying the current app session and device ownership.
      // The previous token stops working as soon as this credential hash is replaced.
      const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
      const deviceToken = [...tokenBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const tokenHash = await sha256Hex(deviceToken);
      const { data: credential, error: credentialLookupError } = await db.from("device_credentials")
        .select("device_id").eq("device_id", device.id).maybeSingle();
      if (credentialLookupError) return json({ error: "Device credential lookup failed" }, 500);
      const credentialResult = credential
        ? await db.from("device_credentials").update({ token_sha256: tokenHash, enabled: true }).eq("device_id", device.id)
        : await db.from("device_credentials").insert({ device_id: device.id, token_sha256: tokenHash, enabled: true });
      if (credentialResult.error) return json({ error: "Token rotation failed; existing credential was not confirmed replaced" }, 500);

      return json({
        device: {
          id: device.id, name: device.name, hardware_id: device.hardware_id,
          firmware_version: device.firmware_version, wifi_ssid: device.wifi_ssid,
          eo_smps_enabled: device.eo_smps_enabled, created_at: device.created_at
        },
        provisioning: {
          device_id: device.id,
          device_token: deviceToken,
          endpoint: "https://puxbbdjwlnnxuniwnzjr.supabase.co/functions/v1/oyster-device",
          note: "New token shown once. Provision it to the ESP32 now; the previous token is revoked."
        }
      });
    }

    const deviceId = url.searchParams.get("device_id");
    if (!deviceId) return json({ error: "device_id is required" }, 400);
    const { data: device, error: deviceError } = await db.from("devices").select(fields).eq("id", deviceId).maybeSingle();
    if (deviceError) return json({ error: "Device lookup failed" }, 500);
    if (!device) return json({ error: "Device not found for this signed-in account" }, 404);

    const isOwner = device.owner_id === userId;
    if (!isOwner) {
      const grant = await db.from("oyster_unit_access").select("device_id").eq("device_id", deviceId).eq("user_id", userId).maybeSingle();
      if (grant.error || !grant.data) return json({ error: "Unit unavailable for this account" }, 404);
    }
    if (action === "app-access") {
      if (!isOwner) return json({ error: "Only the unit owner can manage sharing" }, 403);
      const table = db.from("oyster_unit_access");
      if (req.method === "GET") {
        const result = await table.select("email").eq("device_id", deviceId).order("email");
        return result.error ? json({error:"Sharing unavailable"},500) : json({ emails: result.data.map(r => r.email) });
      }
      const body = await req.json().catch(() => ({}));
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === verified.user.email)
        return json({ error: "Enter another account’s email address" },400);
      if (!["grant","revoke"].includes(body.action)) return json({error:"Unknown access change"},400);
      const result = body.action === "grant" ?
        await table.upsert({device_id:deviceId,email}, {onConflict:"device_id,email",ignoreDuplicates:true}) :
        await table.delete().eq("device_id",deviceId).eq("email",email);
      return result.error ? json({error:"Access change failed"},500) : json({ok:true});
    }

    if (action === "app-status" && req.method === "GET") {
      const [statusResult, alarmResult, commandResult] = await Promise.all([
        db.from("device_status").select("*").eq("device_id", deviceId).maybeSingle(),
        db.from("alarms").select("*").eq("device_id", deviceId).order("raised_at", { ascending: false }).limit(50),
        db.from("commands").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(30),
      ]);
      if (statusResult.error || alarmResult.error || commandResult.error) return json({ error: "Device status unavailable" }, 500);
      return json({ device, server_time: nowIso(), status: statusResult.data, alarms: alarmResult.data ?? [], commands: commandResult.data ?? [] });
    }

    if (action === "app-commands" && req.method === "GET") {
      const { error: expireError } = await db.from("commands").update({
        status: "expired", device_message: "Command expired before delivery",
      }).eq("device_id", deviceId).eq("status", "pending").lte("expires_at", nowIso());
      if (expireError) return json({ error: "Command expiry update failed" }, 500);
      const { data, error } = await db.from("commands").select("*").eq("device_id", deviceId)
        .order("created_at", { ascending: false }).limit(30);
      if (error) return json({ error: "Command history unavailable" }, 500);
      return json({ commands: data ?? [] });
    }

    if (action === "app-commands" && req.method === "POST") {
      let body: Record<string, unknown>;
      try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const command = String(body.command ?? "");
      const allowed = ["START", "STOP", "CLEAN", "SET_OUTPUT", "ALL_OFF"];
      if (!allowed.includes(command)) return json({ error: "Unsupported command" }, 400);
      const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
        ? body.payload as Record<string, unknown> : {};
      const manual = command === "SET_OUTPUT" || command === "ALL_OFF";
      if (manual && !isOwner) return json({error:"Manual Service Mode is restricted to the current unit owner."},403);
      if (command === "SET_OUTPUT") {
        const output = String(payload.output ?? "");
        if (!["ec_pump", "ec_smps", "polymer_pump", "eo_smps", "cleaning_pump", "ec_water_solenoid", "drain_solenoids"].includes(output)
          || typeof payload.on !== "boolean") return json({ error: "Invalid output command" }, 400);

        if (output === "eo_smps" && payload.on === true && device.eo_smps_enabled !== true) {
          return json({ error: "EO SMPS is not enabled for this device" }, 403);
        }
      }
      const { data: status } = await db.from("device_status").select("last_seen_at, state, raw_state, remote_service, service_mode")
        .eq("device_id", deviceId).maybeSingle();
      const lastSeen = status?.last_seen_at ? Date.parse(status.last_seen_at) : NaN;
      if (status?.state === "OFFLINE" || !Number.isFinite(lastSeen) || Date.now() - lastSeen >= 15_000 || lastSeen > Date.now()) {
        return json({ error: "Device telemetry is not fresh. Remote commands are disabled until the ESP32 reports online." }, 409);
      }
      if (manual && status?.remote_service !== true) return json({error:"Update the ESP32 firmware for remote Service Mode."},409);
      if (command === "SET_OUTPUT" && status?.raw_state !== "STOPPED") return json({error:"Stop the automatic cycle before manual control."},409);
      if (["START","CLEAN"].includes(command) && status?.service_mode === true) return json({error:"Exit Service Mode first."},409);
      if (command === "STOP" || command === "ALL_OFF") {
        const cancelled = await db.from("commands").update({status:"superseded",device_message:"Superseded by stop request"}).eq("device_id",deviceId).eq("status","pending").in("command",["START","CLEAN","SET_OUTPUT"]);
        if (cancelled.error) return json({error:"Could not clear pending commands"},500);
      }
      const { data, error } = await db.from("commands").insert({
        device_id: deviceId, requested_by: userId, command, payload: command === "SET_OUTPUT" ? {output:payload.output,on:payload.on} : {}, status: "pending",
      }).select("*").single();
      if (error) return json({ error: "Command could not be queued" }, 500);
      return json({ command: data }, 201);
    }
  }

  // Device-authenticated API used only by the ESP32.
  if (!["telemetry", "commands", "ack"].includes(action)) return json({ error: "Unknown endpoint" }, 404);
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const deviceId = req.headers.get("x-oyster-device-id") ??
    (action === "commands" ? url.searchParams.get("device_id") : null);
  if (!token || !deviceId) return json({ error: "Device credentials required" }, 401);
  const tokenHash = await sha256Hex(token);
  const { data: credential, error: credentialError } = await db.from("device_credentials")
    .select("device_id, token_sha256, enabled").eq("device_id", deviceId).maybeSingle();
  if (credentialError) return json({ error: "Authentication lookup failed" }, 500);
  if (!credential || !credential.enabled || credential.token_sha256 !== tokenHash) return json({ error: "Invalid device credentials" }, 401);
  const { data: device, error: deviceError } = await db.from("devices")
    .select("id, eo_smps_enabled").eq("id", deviceId).maybeSingle();
  if (deviceError) return json({ error: "Device lookup failed" }, 500);
  if (!device) return json({ error: "Device not registered" }, 404);

  if (req.method === "POST" && action === "telemetry") {
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    if (body.device_id !== deviceId) return json({ error: "Device ID mismatch" }, 403);
    const rawState = String(body.state ?? "OFFLINE").toUpperCase();
    const state = rawState === "RUNNING" ? "RUNNING" : rawState === "CLEANING" ? "CLEANING"
      : rawState === "FAULT" ? "FAULT" : rawState === "READY" || rawState === "STOPPED" ? "READY" : "OFFLINE";
    const runtime = Number(body.runtime_seconds ?? 0);
    if (!Number.isFinite(runtime) || runtime < 0 || runtime > 2147483647) return json({ error: "Invalid runtime" }, 400);
    const outputs = body.outputs && typeof body.outputs === "object" && !Array.isArray(body.outputs) ? body.outputs : {};
    const { error: statusError } = await db.from("device_status").upsert({
      device_id: deviceId, state, service_mode: typeof body.service_mode === "boolean" ? body.service_mode : null,
      remote_service: body.remote_service === true, raw_state: typeof body.raw_state === "string" ? body.raw_state.slice(0,40) : null,
      local_ip: typeof body.ip === "string" ? body.ip.slice(0,45) : null, runtime_seconds: Math.floor(runtime), outputs,
      last_seen_at: nowIso(), updated_at: nowIso(),
    }, { onConflict: "device_id" });
    if (statusError) return json({ error: "Telemetry write failed" }, 500);
    const firmware = typeof body.firmware === "string" ? body.firmware.slice(0, 80) : null;
    const { error: updateError } = await db.from("devices").update({ firmware_version: firmware, wifi_ssid: typeof body.ssid === "string" ? body.ssid.slice(0,32) : null }).eq("id", deviceId);
    if (updateError) return json({ error: "Device update failed" }, 500);
    const alarms = [
      { active: body.polymer_low === true, code: "LOW_POLYMER", message: "Polymer level is low", severity: "warning" },
      { active: body.settling_tank_high === true, code: "SETTLING_TANK_HIGH_HIGH", message: "Settling tank high-level signal is active", severity: "critical" },
    ];
    for (const alarm of alarms) {
      const { data: existing, error: readError } = await db.from("alarms").select("id")
        .eq("device_id", deviceId).eq("code", alarm.code).eq("active", true).limit(1);
      if (readError) return json({ error: "Alarm lookup failed" }, 500);
      if (alarm.active && (!existing || existing.length === 0)) {
        const { error } = await db.from("alarms").insert({ device_id: deviceId, code: alarm.code, message: alarm.message, severity: alarm.severity, active: true });
        if (error) return json({ error: "Alarm write failed" }, 500);
      } else if (!alarm.active && existing?.length) {
        const { error } = await db.from("alarms").update({ active: false, cleared_at: nowIso() })
          .eq("device_id", deviceId).eq("code", alarm.code).eq("active", true);
        if (error) return json({ error: "Alarm clear failed" }, 500);
      }
    }
    return json({ ok: true, received_at: nowIso() });
  }
  if (req.method === "GET" && action === "commands") {
    const { error: expireError } = await db.from("commands").update({ status: "expired", device_message: "Command expired before delivery" })
      .eq("device_id", deviceId).eq("status", "pending").lte("expires_at", nowIso());
    if (expireError) return json({ error: "Command expiry update failed" }, 500);
    const { data, error } = await db.from("commands").select("id, command, payload, status, expires_at, created_at")
      .eq("device_id", deviceId).eq("status", "pending").gt("expires_at", nowIso()).order("created_at", { ascending: true }).limit(10);
    if (error) return json({ error: "Command query failed" }, 500);
    return json({ eo_enabled: device.eo_smps_enabled === true, commands: (data ?? []).sort((a, b) => (["STOP","ALL_OFF"].includes(a.command) ? 0 : 1) - (["STOP","ALL_OFF"].includes(b.command) ? 0 : 1)) });
  }
  if (req.method === "POST" && action === "ack") {
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    if (typeof body.id !== "string" || !["acknowledged", "rejected"].includes(String(body.status))) return json({ error: "Command id and valid status are required" }, 400);
    const { data: command, error: commandError } = await db.from("commands").select("id, status, expires_at")
      .eq("id", body.id).eq("device_id", deviceId).maybeSingle();
    if (commandError) return json({ error: "Command lookup failed" }, 500);
    if (!command) return json({ error: "Command not found for this device" }, 404);
    if (command.status !== "pending") return json({ error: "Command is no longer pending" }, 409);
    if (new Date(command.expires_at).getTime() <= Date.now()) {
      await db.from("commands").update({ status: "expired", device_message: "Expired before acknowledgement" })
        .eq("id", body.id).eq("device_id", deviceId).eq("status", "pending");
      return json({ error: "Command expired" }, 409);
    }
    const message = typeof body.message === "string" ? body.message.slice(0, 240) : null;
    const { error: ackError } = await db.from("commands").update({ status: body.status, acknowledged_at: nowIso(), device_message: message })
      .eq("id", body.id).eq("device_id", deviceId).eq("status", "pending");
    if (ackError) return json({ error: "Acknowledgement update failed" }, 500);
    return json({ ok: true });
  }
  return json({ error: "Method not allowed" }, 405);
});
