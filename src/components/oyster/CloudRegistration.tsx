import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { RefreshCw, ShieldCheck, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";
import type { CloudRegistrationStatus } from "@/lib/device/cloud-registration";
import type { OwnedCloudDevice } from "@/lib/device/cloud-workflows";
import { connectionFromLastSeen } from "@/lib/device/commands";

export function CloudRegistration() {
  const { service, snapshot, isDemo, selection, checkCloud, useWifiControl, cloudProvisioning, provisionCloudCredentials } = useDevice();
  const navigate = useNavigate();
  const [result, setResult] = useState<{ hardwareId: string; device: OwnedCloudDevice | null; status: CloudRegistrationStatus } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [provisionStep, setProvisionStep] = useState("");
  const status = result?.hardwareId === snapshot?.hardwareId ? result?.status : null;
  const matching = result?.hardwareId === snapshot?.hardwareId ? result?.device : null;
  const provisioning = cloudProvisioning?.hardwareId === snapshot?.hardwareId ? cloudProvisioning : null;
  const isBle = service?.kind === "ble";
  const lastSeenAt = service?.kind === "cloud" ? snapshot?.lastSeenAt ?? null : status?.lastSeenAt ?? null;
  const live = service?.kind === "cloud" ? snapshot?.connection === "online" : connectionFromLastSeen(lastSeenAt) === "online";
  const stableHardwareId = !!snapshot?.hardwareId && /^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(snapshot.hardwareId);

  async function check() {
    if (!service || isDemo) return;
    setBusy(true); setError(""); setResult(null);
    try {
      setResult(await checkCloud());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify cloud registration. Remote commands remain disabled.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!snapshot?.hardwareId || snapshot.hardwareId === "—" || isDemo) return;
    let cancelled = false;
    void checkCloud().then(value => { if (!cancelled) { setResult(value); setError(""); } }).catch(e => {
      if (!cancelled) setError(e instanceof Error ? e.message : "Could not check cloud registration.");
    });
    return () => { cancelled = true; };
  }, [snapshot?.hardwareId, isDemo, checkCloud]);

  async function provision(action: "register" | "rotate" | "retry") {
    setBusy(true); setError(""); setProvisionStep("");
    try {
      await provisionCloudCredentials(action, setProvisionStep);
      setResult(await checkCloud());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not confirm credential saving. Retry on the same ESP32.");
    } finally { setBusy(false); }
  }

  return <section className="mt-5 border-t pt-4" aria-label="Cloud registration">
    <h2 className="font-bold text-primary">Cloud registration</h2>
    <p className="mt-2 text-sm text-muted-foreground">{live ? "Remote Start, Stop and Clean enabled — fresh telemetry verified." : "Remote control is unavailable until fresh device telemetry is verified."}</p>
    {isDemo ? <p className="mt-2 text-sm text-muted-foreground">Simulated unit — no cloud registration.</p> : <>
      <dl className="mt-3 space-y-2 text-sm">
        <div><dt className="text-muted-foreground">Account verification</dt><dd>{status?.identityVerified ? "Verified on the server" : "Not checked"}</dd></div>
        <div><dt className="text-muted-foreground">Device in your account</dt><dd>{status ? status.accountDevice === "registered" ? "Registered account record" : "No matching account record" : "Not checked"}</dd></div>
        {matching && <div><dt className="text-muted-foreground">Owned device UUID</dt><dd className="break-all">{matching.id}</dd></div>}
        <div><dt className="text-muted-foreground">Credential saving</dt><dd>{provisioning?.saved ? "ESP32 confirmed cloud credentials saved" : provisioning ? "Save not confirmed — retry available" : "Not checked in this session"}</dd></div>
        <div><dt className="text-muted-foreground">Server telemetry</dt><dd>{live ? "Fresh server telemetry" : lastSeenAt ? "Offline — last server report is stale" : status ? "Waiting for first server report" : "Not checked"}</dd></div>
        {lastSeenAt && <div><dt className="text-muted-foreground">Last server report</dt><dd>{new Date(lastSeenAt).toLocaleString()}</dd></div>}
      </dl>
      {status && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{status.blockers.map(b => <li key={b}>{b}</li>)}</ul>}
      {!stableHardwareId && <p className="mt-3 rounded-md border p-3 text-sm text-muted-foreground">This unit is reporting a demo or non-unique ID. Update the ESP32 firmware so it reports a stable MAC-based ID (OYSTER-ESP32- followed by hexadecimal characters) before registering it.</p>}
      {matching && <Button className="mt-3 w-full" disabled={busy || (selection.mode === "cloud" && selection.id === matching.id)} onClick={async () => {
        setBusy(true); setError("");
        try { await useWifiControl(matching.id); await navigate({ to: "/home" }); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not open Wi-Fi control."); }
        finally { setBusy(false); }
      }}><Wifi className="mr-2 h-4 w-4" />{selection.mode === "cloud" && selection.id === matching.id ? "Wi-Fi control selected" : "Use Wi-Fi control"}</Button>}
      {isBle && <p className="mt-2 text-xs text-muted-foreground">Bluetooth stays selected until you choose Use Wi-Fi control. Selecting Wi-Fi does not send a command.</p>}
      <Button variant="outline" className="mt-3 w-full" disabled={busy || !service || !snapshot?.hardwareId || snapshot.hardwareId === "—"} onClick={check}><RefreshCw className="mr-2 h-4 w-4" />Check cloud registration</Button>
      {isBle && <>
        <Button className="mt-2 w-full" disabled={busy || !stableHardwareId || !snapshot?.bleConnected || !!provisioning || !!matching} onClick={() => void provision("register")}><ShieldCheck className="mr-2 h-4 w-4" />Register this ESP32 for cloud</Button>
        <Button variant="outline" className="mt-2 w-full" disabled={busy || !stableHardwareId || !snapshot?.bleConnected || (!!provisioning && !provisioning.saved)} onClick={() => void provision("rotate")}>Rotate token and provision</Button>
      </>}
      {provisioning && <div className="mt-3 rounded-md border p-3 text-sm">
        <p className="font-semibold">{provisioning.saved ? "ESP32 confirmed cloud credentials saved." : "Registered — credential save not confirmed."}</p>
        {provisionStep && <p className="mt-2 text-xs text-muted-foreground">{provisionStep}</p>}
        <p className="mt-3 text-xs text-muted-foreground">Device UUID</p><code className="block break-all">{provisioning.id}</code>
        {!provisioning.saved && <><p className="mt-2 text-xs text-muted-foreground">Retry is available for this ESP32 while this session stays open. Credentials are never displayed or stored on this phone.</p>
          <Button variant="outline" className="mt-3 w-full" disabled={busy || !isBle || !snapshot?.bleConnected} onClick={() => void provision("retry")}>Retry saving cloud credentials</Button></>}
      </div>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </>}
  </section>;
}
