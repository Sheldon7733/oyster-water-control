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
  async function confirm() {
    if (!pending || !service) return;
    setBusy(true);
    try {
      const c = await service.send("SET_OUTPUT", { output: pending.key, on: pending.on });
      if (c.status === "rejected") toast.error(c.deviceMessage ?? "Rejected");
      else toast.success(isDemo ? "Sent to simulated unit" : service.kind === "ble" ? "Sent over Bluetooth — firmware safety checks still apply" : "Request queued — waiting for unit");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    setPending(null); setBusy(false);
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
                <Switch aria-label={o.label} checked={r?.on ?? !!reported} disabled={locked || busy || (service.kind === "ble" && !snapshot?.bleConnected)} onCheckedChange={(on) => setPending({ key: o.key, label: o.label, on })} />
              </div>
            );
          })}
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
