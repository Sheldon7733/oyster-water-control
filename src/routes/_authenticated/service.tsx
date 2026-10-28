import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useDevice } from "@/lib/device/context";
import { deviceMode, requestedOutputs } from "@/lib/device/commands";
import { ServiceExit } from "@/components/oyster/ServiceExit";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyServicePin } from "@/lib/service-pin.functions";
import { OUTPUTS, type OutputKey } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/service")({
  head: () => ({ meta: [{ title: "Service Mode — OYSTER" }, { name: "description", content: "Technician output controls." }] }),
  component: Service,
});

function Service() {
  const { snapshot, service, isDemo, refresh } = useDevice();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ key: OutputKey; label: string; on: boolean } | null>(null);
  const [pin, setPin] = useState("");
  // Keep the last command visible immediately. BLE firmware currently does not
  // report per-output feedback, so relying only on reportedOutputs made switches
  // snap back to OFF after every command.
  const [requestedState, setRequestedState] = useState<Partial<Record<OutputKey, boolean>>>({});

  async function confirm() {
    if (!pending || !service) return;
    const action = pending;
    setBusy(true);
    try {
      if (!isDemo) await verifyServicePin({ data: { pin } });
      const c = await service.send("SET_OUTPUT", { output: action.key, on: action.on });
      if (c.status === "rejected") {
        toast.error(c.deviceMessage ?? "Device rejected the command");
      } else {
        setRequestedState((prev) => ({ ...prev, [action.key]: action.on }));
        toast.success(isDemo ? "Sent to simulated unit" : service.kind === "ble" ? `Sent ${action.on ? "ON" : "OFF"} over Bluetooth — firmware safety checks still apply` : "Request queued — waiting for unit");
      }
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to send command"); }
    setPending(null); setBusy(false);
  }

  const req = requestedOutputs(snapshot?.commands ?? []);
  return (
    <AppShell title="Service Mode">
      {!service ? <Card><p className="text-sm text-muted-foreground">Connect a device first.</p></Card> : (
        <Card>
          <p className="mb-2 text-sm font-semibold text-primary">Mode: {deviceMode(snapshot)}{isDemo ? " (simulated)" : ""}</p>
          <p className="mb-3 text-xs text-muted-foreground">Manual ON and OFF commands enter SERVICE mode. Only ALL_OFF exits. Requested switches are not relay feedback.</p>
          {!isDemo && <div className="mb-3 space-y-1"><Label htmlFor="service-pin">Technician PIN</Label><Input id="service-pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e => setPin(e.target.value)} /></div>}
          {OUTPUTS.map((o) => {
            const reported = snapshot?.reportedOutputs[o.key];
            const r = req[o.key];
            const checked = r?.on ?? requestedState[o.key] ?? !!reported;
            const locked = o.key === "eo_smps" && !snapshot?.eoSmpsEnabled;
            return (
              <div key={o.key} className="flex items-center justify-between border-b py-3 last:border-0">
                <div className="min-w-0 pr-3">
                  <p className="font-semibold">{o.label}</p>
                  <p className="text-xs text-muted-foreground">
                    Reported: {service.kind === "ble" || reported === undefined ? "unavailable" : reported ? "ON" : "OFF"}
                    {r && ` · Requested: ${r.on ? "ON" : "OFF"} (${r.status})`}
                    {locked && " · Disabled in configuration"}
                  </p>
                </div>
                <Switch
                  aria-label={`${o.label} ${checked ? "ON" : "OFF"}`}
                  checked={checked}
                  disabled={locked || busy || service.kind === "cloud" || (service.kind === "ble" && !snapshot?.bleConnected)}
                  className="h-6 w-11 shrink-0 data-[state=checked]:bg-success data-[state=unchecked]:bg-muted-foreground"
                  onCheckedChange={(on) => setPending({ key: o.key, label: o.label, on })}
                />
              </div>
            );
          })}
          <ServiceExit />
        </Card>
      )}
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn {pending?.label} {pending?.on ? "ON" : "OFF"}?</AlertDialogTitle>
            <AlertDialogDescription>{isDemo ? "Simulated unit only." : "The unit will apply this only if its safety checks allow it."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={confirm}>Confirm</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
