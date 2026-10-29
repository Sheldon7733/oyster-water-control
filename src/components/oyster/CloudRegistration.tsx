import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";
import type { CloudRegistrationStatus } from "@/lib/device/cloud-registration";

export function CloudRegistration() {
  const { service, snapshot, isDemo } = useDevice();
  const [result, setResult] = useState<{ hardwareId: string; status: CloudRegistrationStatus } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const status = result?.hardwareId === snapshot?.hardwareId ? result?.status : null;
  async function check() {
    if (!service?.cloudRegistration) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const current = await service.load();
      const checked = await service.cloudRegistration();
      setResult({ hardwareId: current.hardwareId, status: checked });
    } catch {
      setError("Could not verify cloud registration. Sign in again or retry. Remote commands remain disabled.");
    } finally { setBusy(false); }
  }
  return <section className="mt-5 border-t pt-4" aria-label="Cloud registration">
    <h2 className="font-bold text-primary">Cloud registration</h2>
    <p className="mt-2 text-sm text-muted-foreground">Remote control disabled. Wi-Fi association and an account device record do not confirm external device registration.</p>
    {isDemo ? <p className="mt-2 text-sm text-muted-foreground">Simulated unit — no cloud registration.</p> : <>
      <dl className="mt-3 space-y-2 text-sm">
        <div><dt className="text-muted-foreground">Account verification</dt><dd>{status?.identityVerified ? "Verified on the server" : "Not checked"}</dd></div>
        <div><dt className="text-muted-foreground">Device in your account</dt><dd>{status ? status.accountDevice === "registered" ? "Registered account record" : "No matching account record" : "Not checked"}</dd></div>
        <div><dt className="text-muted-foreground">External registration</dt><dd>Not verified</dd></div>
        <div><dt className="text-muted-foreground">Account cloud telemetry</dt><dd>{status ? status.telemetry === "live" ? "Recent report — delivery still unverified" : status.telemetry === "stale" ? "Last report is stale" : "No device reports" : "Not checked"}</dd></div>
        {status?.lastSeenAt && <div><dt className="text-muted-foreground">Last report</dt><dd>{new Date(status.lastSeenAt).toLocaleString()}</dd></div>}
      </dl>
      {status && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{status.blockers.map(b => <li key={b}>{b}</li>)}</ul>}
      <Button variant="outline" className="mt-3 w-full" disabled={busy || !service?.cloudRegistration || !snapshot?.hardwareId || snapshot.hardwareId === "—"} onClick={check}><RefreshCw />{busy ? "Checking…" : "Check cloud registration"}</Button>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </>}
  </section>;
}