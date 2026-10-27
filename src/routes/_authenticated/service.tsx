import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useDevice } from "@/lib/device/context";
import { requestedOutputs } from "@/lib/device/commands";
import { OUTPUTS, type OutputKey } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/service")({
  head: () => ({ meta: [{ title: "Service Mode — OYSTER" }, { name: "description", content: "Technician output controls." }] }),
  component: Service,
});

function Service() {
  const { snapshot, service, isDemo, refresh } = useDevice();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ key: OutputKey; label: string; on: boolean } | null>(null);
  const [allOffPending, setAllOffPending] = useState(false);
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
        setRequestedState((prev) => ({ ...prev, [action.key]: action.on }));
        toast.success(isDemo ? "Sent to simulated unit" : service.kind === "ble" ? `Sent ${action.on ? "ON" : "OFF"} over Bluetooth — firmware safety checks still apply` : "Request queued — waiting for unit");
      }
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to send command"); }
    setPending(null); setBusy(false);
  }

  async function confirmAllOff() {
    if (!service) return;
    setBusy(true);
    const failed: string[] = [];
    // Send explicit OFF commands for each output so this works with both the
    // BLE firmware's individual command strings and the cloud command queue.
    for (const output of OUTPUTS) {
      try {
        const c = await service.send("SET_OUTPUT", { output: output.key, on: false });
        if (c.status === "rejected") failed.push(output.label);
        else setRequestedState((prev) => ({ ...prev, [output.key]: false }));
      } catch {
        failed.push(output.label);
      }
    }
    setAllOffPending(false);
    setBusy(false);
    await refresh();
    if (failed.length) toast.error(`Could not confirm OFF for: ${failed.join(", ")}`);
    else toast.success("OFF commands sent for all outputs. Verify device feedback before servicing.");
  }

  const req = requestedOutputs(snapshot?.commands ?? []);
  return (
    <AppShell title="Service Mode">
      {!service ? <Card><p className="text-sm text-muted-foreground">Connect a device first.</p></Card> : (
        <Card>
          <p className="mb-2 text-xs text-muted-foreground">Service controls are available to any signed-in app user. The unit must still enforce its safety interlocks. "Reported" is what the unit says is on.</p>
          {OUTPUTS.map((o) => {
            const reported = snapshot?.reportedOutputs[o.key];
            const r = req[o.key];
            const checked = requestedState[o.key] ?? r?.on ?? !!reported;
            const locked = o.key === "eo_smps" && !snapshot?.eoSmpsEnabled;
            return (
              <div key={o.key} className="flex items-center justify-between border-b py-3 last:border-0">
                <div>
                  <p className="font-semibold">{o.label}</p>
                  <p className="text-xs text-muted-foreground">
                    Reported: {reported === undefined ? "unknown" : reported ? "ON" : "OFF"}
                    {r && ` · Requested: ${r.on ? "ON" : "OFF"} (${r.status})`}
                    {locked && " · Disabled in configuration"}
                  </p>
                </div>
                <Switch
                  aria-label={`${o.label} ${checked ? "ON" : "OFF"}`}
                  checked={checked}
                  disabled={locked || busy || (service.kind === "ble" && !snapshot?.bleConnected)}
                  className="h-6 w-11 data-[state=checked]:bg-emerald-600 data-[state=unchecked]:bg-slate-400"
                  onCheckedChange={(on) => setPending({ key: o.key, label: o.label, on })}
                />
              </div>
            );
          })}
          <div className="mt-5 border-t pt-4">
            <Button type="button" variant="destructive" className="w-full min-h-12 text-base font-bold" disabled={busy || (service.kind === "ble" && !snapshot?.bleConnected)} onClick={() => setAllOffPending(true)}>
              ALL OUTPUTS OFF
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">Sends an OFF command to every listed output. Verify the unit reports safe/off states before maintenance.</p>
          </div>
        </Card>
      )}
      <AlertDialog open={allOffPending} onOpenChange={(open) => !open && setAllOffPending(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn ALL outputs OFF?</AlertDialogTitle>
            <AlertDialogDescription>This sends OFF commands to all listed outputs. It does not replace the physical emergency stop or local safety procedures.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={confirmAllOff}>Confirm ALL OFF</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
