import { useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";
import { createCloudService, listCloudDevices, registerCloudDevice, rotateCloudDeviceToken, type CloudProvisioningResult } from "@/lib/device/cloud";
import type { CloudRegistrationStatus } from "@/lib/device/cloud-registration";

export function CloudRegistration() {
  const { service, snapshot, isDemo } = useDevice();
  const [result, setResult] = useState<{ hardwareId: string; status: CloudRegistrationStatus } | null>(null);
  const [provisioning, setProvisioning] = useState<CloudProvisioningResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [provisioned, setProvisioned] = useState(false);
  const [provisionStep, setProvisionStep] = useState("");
  const status = result?.hardwareId === snapshot?.hardwareId ? result?.status : null;
  const stableHardwareId = !!snapshot?.hardwareId && /^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(snapshot.hardwareId);

  async function check() {
    if (!service?.cloudRegistration) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const hardwareId = snapshot?.hardwareId ?? (await service.load()).hardwareId;
      const devices = await listCloudDevices();
      const matching = devices.find((device) => device.hardware_id.toLowerCase() === hardwareId.toLowerCase());
      if (!matching) {
        setResult({
          hardwareId,
          status: {
            identityVerified: true,
            accountDevice: "not_registered",
            externalRegistration: "unverified",
            telemetry: "never_reported",
            lastSeenAt: null,
            remoteEnabled: false,
            blockers: ["No device with this hardware ID is registered to the signed-in account. If this device was registered under this account, use token rotation only after confirming the correct account."],
          },
        });
      } else {
        const cloudService = createCloudService(matching.id);
        const checked = await cloudService.cloudRegistration?.();
        if (!checked) throw new Error("Cloud status verification is unavailable.");
        setResult({ hardwareId, status: checked });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify cloud registration. Remote commands remain disabled.");
    } finally { setBusy(false); }
  }

  async function register() {
    if (!snapshot?.hardwareId || !stableHardwareId) return;
    setBusy(true); setError(""); setProvisioning(null);
    try {
      const created = await registerCloudDevice(snapshot.hardwareId, snapshot.name || "OYSTER-ESP32");
      setProvisioning(created);
      setError("");
      if (service?.provisionCloud) {
        await service.provisionCloud(created.provisioning.device_id, created.provisioning.device_token, setProvisionStep);
        setProvisioned(true);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Cloud registration failed.";
      setError(message.includes("already registered")
        ? "This ESP32 is already registered. Use “Rotate token and provision” below instead of registering again."
        : message);
    } finally { setBusy(false); }
  }

  async function rotateAndProvision() {
    if (!snapshot?.hardwareId || !stableHardwareId || !service?.provisionCloud) {
      setError("Connect to this ESP32 over Bluetooth before rotating its token.");
      return;
    }
    setBusy(true); setError(""); setProvisioning(null); setProvisioned(false); setProvisionStep("");
    try {
      const rotated = await rotateCloudDeviceToken(snapshot.hardwareId);
      setProvisioning(rotated);
      await service.provisionCloud(rotated.provisioning.device_id, rotated.provisioning.device_token, setProvisionStep);
      setProvisioned(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Token rotation or Bluetooth provisioning failed. If rotation succeeded, retry provisioning with the displayed token.");
    } finally { setBusy(false); }
  }

  async function provisionNow() {
    if (!provisioning || !service?.provisionCloud) return;
    setBusy(true); setError(""); setProvisionStep("");
    try {
      await service.provisionCloud(provisioning.provisioning.device_id, provisioning.provisioning.device_token, setProvisionStep);
      setProvisioned(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not provision the ESP32. Reconnect over Bluetooth and retry.");
    } finally { setBusy(false); }
  }

  return <section className="mt-5 border-t pt-4" aria-label="Cloud registration">
    <h2 className="font-bold text-primary">Cloud registration</h2>
    <p className="mt-2 text-sm text-muted-foreground">{status?.remoteEnabled ? "Remote Start, Stop and Clean enabled — fresh telemetry verified." : "Remote control is unavailable until fresh device telemetry is verified."}</p>
    {isDemo ? <p className="mt-2 text-sm text-muted-foreground">Simulated unit — no cloud registration.</p> : <>
      <dl className="mt-3 space-y-2 text-sm">
        <div><dt className="text-muted-foreground">Account verification</dt><dd>{status?.identityVerified ? "Verified on the server" : "Not checked"}</dd></div>
        <div><dt className="text-muted-foreground">Device in your account</dt><dd>{status ? status.accountDevice === "registered" ? "Registered account record" : "No matching account record" : "Not checked"}</dd></div>
        <div><dt className="text-muted-foreground">External registration</dt><dd>{provisioned ? "Credentials provisioned over Bluetooth — awaiting telemetry" : provisioning ? "Registered — firmware provisioning required" : "Not verified"}</dd></div>
        <div><dt className="text-muted-foreground">Telemetry</dt><dd>{status ? status.telemetry === "live" ? "Recent device report" : status.telemetry === "stale" ? "Last report is stale" : "No device reports" : "Not checked"}</dd></div>
        {status?.lastSeenAt && <div><dt className="text-muted-foreground">Last report</dt><dd>{new Date(status.lastSeenAt).toLocaleString()}</dd></div>}
      </dl>
      {status && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{status.blockers.map(b => <li key={b}>{b}</li>)}</ul>}
      {!stableHardwareId && <p className="mt-3 rounded-md border p-3 text-sm text-muted-foreground">This unit is reporting a demo or non-unique ID. Update the ESP32 firmware so it reports a stable MAC-based ID (OYSTER-ESP32- followed by hexadecimal characters) before registering it.</p>}
      <Button variant="outline" className="mt-3 w-full" disabled={busy || !service?.cloudRegistration || !snapshot?.hardwareId || snapshot.hardwareId === "—"} onClick={check}><RefreshCw className="mr-2 h-4 w-4" />{busy ? "Checking…" : "Check cloud registration"}</Button>
      <Button className="mt-2 w-full" disabled={busy || !stableHardwareId || !!provisioning} onClick={register}><ShieldCheck className="mr-2 h-4 w-4" />{busy ? "Registering…" : "Register this ESP32 for cloud"}</Button>
      <Button variant="outline" className="mt-2 w-full" disabled={busy || !stableHardwareId || !service?.provisionCloud} onClick={rotateAndProvision}>
        {busy ? "Working…" : "Rotate token and provision"}
      </Button>
      {!service?.provisionCloud && <p className="mt-2 text-xs text-muted-foreground">Connect to the ESP32 over Bluetooth before rotating and provisioning its cloud token.</p>}
      {provisioning && <div className="mt-3 rounded-md border p-3 text-sm">
        <p className="font-semibold">{provisioned ? "Device registered and credentials saved over Bluetooth." : "Device registered. Firmware provisioning is still required."}</p>
        {provisionStep && <p className="mt-2 text-xs text-muted-foreground">{provisionStep}</p>}
        <p className="mt-2 text-xs text-muted-foreground">The device token is shown only once in this screen. Keep it private and never commit it to GitHub.</p>
        <p className="mt-3 text-xs text-muted-foreground">Device UUID</p><code className="block break-all select-all">{provisioning.provisioning.device_id}</code>
        <p className="mt-3 text-xs text-muted-foreground">Device token</p><code className="block break-all select-all">{provisioning.provisioning.device_token}</code>
        <p className="mt-3 text-xs text-muted-foreground">API endpoint</p><code className="block break-all select-all">{provisioning.provisioning.endpoint}</code>
        {service?.provisionCloud && !provisioned && <Button variant="outline" className="mt-3 w-full" disabled={busy} onClick={provisionNow}>Send credentials to ESP32 over Bluetooth</Button>}
        <p className="mt-3 text-xs text-muted-foreground">{status?.remoteEnabled ? "Remote Start, Stop and Clean enabled. Test the first remote command with actuator power isolated." : "Remote control remains unavailable until fresh telemetry is received."}</p>
      </div>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </>}
  </section>;
}
