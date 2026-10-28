// Real path: reads what the ESP32 reported and queues commands it must acknowledge.
// Authorization is enforced in the database (row-level rules + triggers), not here.
import { supabase } from "@/integrations/supabase/client";
import { connectionFromLastSeen } from "./commands";
import type { Alarm, DeviceCommand, DeviceService, DeviceSnapshot, DeviceState } from "./types";

export function createCloudService(deviceId: string): DeviceService {
  return {
    kind: "cloud",
    async load(): Promise<DeviceSnapshot> {
      const [dev, status, alarms, cmds] = await Promise.all([
        supabase.from("devices").select("*").eq("id", deviceId).single(),
        supabase.from("device_status").select("*").eq("device_id", deviceId).maybeSingle(),
        supabase.from("alarms").select("*").eq("device_id", deviceId).order("raised_at", { ascending: false }).limit(50),
        supabase.from("commands").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(30),
      ]);
      if (dev.error) throw new Error(dev.error.message);
      const d = dev.data;
      const st = status.data;
      const connection = connectionFromLastSeen(st?.last_seen_at ?? null);
      return {
        name: d.name,
        hardwareId: d.hardware_id,
        firmware: d.firmware_version,
        wifiSsid: d.wifi_ssid,
        // Never show a live state the device has not recently reported.
        state: connection === "online" ? ((st?.state as DeviceState) ?? "OFFLINE") : "OFFLINE",
        runtimeSeconds: st?.runtime_seconds ?? 0,
        connection,
        lastSeenAt: st?.last_seen_at ?? null,
        reportedOutputs: (st?.outputs as DeviceSnapshot["reportedOutputs"]) ?? {},
        eoSmpsEnabled: d.eo_smps_enabled,
        alarms: (alarms.data ?? []).map(
          (a): Alarm => ({
            id: a.id,
            code: a.code,
            severity: a.severity as Alarm["severity"],
            message: a.message,
            active: a.active,
            raisedAt: a.raised_at,
            clearedAt: a.cleared_at,
          }),
        ),
        commands: (cmds.data ?? []).map(toCommand),
      };
    },
    async send(command, payload = {}) {
      throw new Error("Remote control is not enabled for this firmware. Use direct Bluetooth control.");
      /* Cloud command delivery requires authenticated firmware polling and acknowledgements.
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Please sign in again.");
      const { data, error } = await supabase
        .from("commands")
        .insert({ device_id: deviceId, requested_by: u.user.id, command, payload })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return toCommand(data);
      */
    },
  };
}

function toCommand(c: {
  id: string;
  command: string;
  payload: unknown;
  status: string;
  created_at: string;
  expires_at: string;
  device_message: string | null;
}): DeviceCommand {
  return {
    id: c.id,
    command: c.command as DeviceCommand["command"],
    payload: (c.payload ?? {}) as DeviceCommand["payload"],
    status: c.status as DeviceCommand["status"],
    createdAt: c.created_at,
    expiresAt: c.expires_at,
    deviceMessage: c.device_message,
  };
}
