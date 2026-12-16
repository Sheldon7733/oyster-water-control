import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useDevice } from "@/lib/device/context";
import { cloudCommandAllowed, deviceMode, requestedOutputs } from "@/lib/device/commands";
import { ServiceExit } from "@/components/oyster/ServiceExit";
import { OUTPUTS, type OutputKey } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/service")({
  head: () => ({ meta: [{ title: "Service Mode — OYSTER" }, { name: "description", content: "Technician output controls." }, { property: "og:title", content: "Service Mode — OYSTER" }, { property: "og:description", content: "Technician output controls." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Service,
});

function Service() {
  const { snapshot, service, isDemo, refresh, ownedCloudDevices, selection, connectBle } = useDevice();
  const owner = isDemo || ownedCloudDevices.some(d => d.access === "owner" && (selection.mode === "cloud" ? d.id === selection.id : d.hardware_id === snapshot?.hardwareId));
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ key: OutputKey; label: string; on: boolean } | null>(null);
  // Keep the last command visible immediately. BLE firmware currently does not
  // report per-output feedback, so relying only on reportedOutputs made switches
  // snap back to OFF after every command.
  const [requestedState, setRequestedState] = useState<Partial<Record<OutputKey, boolean>>>({});

  async function confirm() {
    if (!pending || !service) return;
    const action = pending;
    setBusy(true);
    try {
      const c = await service.send("SET_OUTPUT", { output: action.key, on: action.on });
      if (c.status === "rejected") {
        toast.error(c.deviceMessage ?? "Device rejected the command");
      } else {
        if (service.kind !== "cloud") setRequestedState((prev) => ({ ...prev, [action.key]: action.on }));
        toast.success(isDemo ? "Sent to simulated unit" : service.kind === "ble" ? `Sent ${action.on ? "ON" : "OFF"} over Bluetooth — firmware safety checks still apply` : "Request queued — waiting for unit");
      }
      if (service.kind !== "cloud") await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to send command"); }
    setPending(null); setBusy(false);
  }

  const remoteReady = service?.kind === "cloud" && cloudCommandAllowed(snapshot, "SET_OUTPUT");
  const pumpLinked = service?.kind === "cloud" && snapshot?.remoteService && snapshot.connection === "online";
  const pumpOff = pumpLinked && snapshot?.reportedOutputs.ec_pump === false;
  const req = requestedOutputs(snapshot?.commands ?? []);
  return (
    <AppShell title="Service Mode">
      {!service ? <Card><p className="text-sm text-muted-foreground">Connect a device first.</p></Card> : (
        <Card>
          <p className="mb-2 text-sm font-semibold text-primary">Mode: {deviceMode(snapshot)}{isDemo ? " (simulated)" : ""}</p>
          {pumpLinked && <p className="mb-3 rounded-xl bg-muted p-3 text-sm">This controller links EC SMPS, EO SMPS and dosing to the EC pump. Switching the pump off stops all three.</p>}
          {!isDemo && <p className="mb-3 text-xs text-muted-foreground">Firmware 1.2 returns to AUTO when the last manual output turns off. You can also use All outputs OFF to exit. Remote manual outputs shut down after two minutes without another accepted manual command, a Wi-Fi loss, STOP or a level alarm. Reported states are controller outputs, not independent relay feedback.</p>}
          {service.kind === "cloud" && !snapshot?.remoteService && <p className="mb-2 text-sm text-destructive">Remote Service Mode requires ESP32 firmware 1.1.0-wifi. Your unit reports {snapshot?.firmware ?? "unknown"}.</p>}
          {service.kind === "cloud" && !snapshot?.remoteService && <Button className="mb-3 w-full" variant="outline" onClick={async () => {try {await connectBle();} catch(e) {toast.error(e instanceof Error ? e.message : "Bluetooth connection failed");}}}>Use nearby Bluetooth for Service Mode</Button>}
          {OUTPUTS.map((o) => {
            const reported = snapshot?.reportedOutputs[o.key];
            const r = req[o.key];
            const checked = service.kind === "cloud"
              ? (r?.status === "pending" ? r.on : !!reported)
              : r?.on ?? requestedState[o.key] ?? !!reported;
            const needsPump = pumpOff && !checked && ["ec_smps", "polymer_pump", "eo_smps"].includes(o.key);
            const locked = o.key === "eo_smps" && !snapshot?.eoSmpsEnabled;
            return (
              <div key={o.key} className="flex items-center justify-between border-b py-3 last:border-0">
                <div className="min-w-0 pr-3">
                  <p className="font-semibold">{o.label}</p>
                  <p className="text-xs text-muted-foreground">
                    Reported: {service.kind === "ble" || reported === undefined ? "unavailable" : reported ? "ON" : "OFF"}
                    {r && ` · Requested: ${r.on ? "ON" : "OFF"} (${r.status})`}
                    {locked && " · Disabled in configuration"}
                    {!locked && needsPump && " · Requires EC pump ON"}
                  </p>
                </div>
                <Switch
                  aria-label={`${o.label} ${checked ? "ON" : "OFF"}`}
                  checked={checked}
                  disabled={!owner || locked || needsPump || busy || (service.kind === "cloud" && !remoteReady) || (service.kind === "ble" && !snapshot?.bleConnected)}
                  className="h-6 w-11 shrink-0 data-[state=checked]:bg-success data-[state=unchecked]:bg-muted-foreground"
                  onCheckedChange={(on) => { setPending({ key: o.key, label: o.label, on }); }}
                />
              </div>
            );
          })}
          {owner ? <ServiceExit /> : <p className="mt-3 text-sm text-muted-foreground">Manual controls require the current unit owner.</p>}
        </Card>
      )}
      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o && !busy) { setPending(null); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn {pending?.label} {pending?.on ? "ON" : "OFF"}?</AlertDialogTitle>
            <AlertDialogDescription>{isDemo ? "Simulated unit only." : pumpLinked && pending?.key === "ec_pump" && !pending.on ? "This also turns off EC SMPS, EO SMPS and polymer dosing." : "The unit will apply this only if its safety checks allow it."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void confirm(); }}>Confirm</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
