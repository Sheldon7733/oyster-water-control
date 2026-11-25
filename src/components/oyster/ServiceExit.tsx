import { useState } from "react";
import { Power } from "lucide-react";
import { toast } from "sonner";
import { useDevice } from "@/lib/device/context";
import { Input } from "@/components/ui/input";
import { verifyServicePin } from "@/lib/service-pin.functions";
import { cloudCommandAllowed } from "@/lib/device/commands";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export function ServiceExit() {
  const { service, snapshot, refresh, isDemo } = useDevice();
  const [pin, setPin] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const last = snapshot?.commands.filter(c => c.command === "ALL_OFF").at(-1);
  const waiting = last?.status === "sent" || last?.status === "pending";
  async function exit() {
    if (!service) return;
    setBusy(true);
    try {
      if (!isDemo && service.kind === "ble") await verifyServicePin({ data: { pin } });
      await service.send("ALL_OFF", {}, isDemo ? undefined : { pin });
      toast.message(isDemo ? "Simulated ALL_OFF requested" : "ALL_OFF sent — waiting for fresh AUTO / STOPPED status");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send ALL_OFF"); }
    finally { setPin(""); setBusy(false); setOpen(false); }
  }
  return <div className="mt-4 space-y-2">
    <Button variant="destructive" className="h-auto min-h-12 w-full whitespace-normal py-3" disabled={busy || !service || (service.kind === "cloud" && !cloudCommandAllowed(snapshot, "ALL_OFF")) || (service.kind === "ble" && !snapshot?.bleConnected)} onClick={() => setOpen(true)}><Power className="shrink-0" />All outputs OFF + Exit Service Mode</Button>
    {waiting && <p role="status" className="text-sm text-muted-foreground">ALL_OFF {last?.status === "sent" ? "sent" : "requested"}. Waiting for a new status confirming AUTO and STOPPED. {snapshot?.connection !== "online" && "Status is unavailable; reconnect before confirming."}</p>}
    {(last?.status === "confirmed" || last?.status === "acknowledged") && snapshot?.connection === "online" && snapshot.serviceMode === false && snapshot.rawState === "STOPPED" && (service?.kind !== "cloud" || (snapshot.lastSeenAt !== null && Date.parse(snapshot.lastSeenAt) > Date.parse(last.createdAt) && Object.keys(snapshot.reportedOutputs).length === 7 && Object.values(snapshot.reportedOutputs).every(v => v === false))) && <p role="status" className="text-sm text-success">AUTO ready — fresh status confirms service exit and STOPPED. Relay feedback remains unavailable.</p>}
    <AlertDialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); setPin(""); } }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>All outputs OFF + Exit Service Mode?</AlertDialogTitle><AlertDialogDescription>{isDemo ? "Simulated unit only. " : "Sends the single ALL_OFF command. "}AUTO ready requires fresh service_mode=false and STOPPED status. This does not replace the emergency stop or physical isolation.</AlertDialogDescription></AlertDialogHeader>{!isDemo && <Input aria-label="Technician Service PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={pin} onChange={e => setPin(e.target.value)} placeholder="Service PIN" />}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy || (!isDemo && !/^\d{4,12}$/.test(pin))} onClick={e => { e.preventDefault(); void exit(); }}>Confirm ALL_OFF</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}