import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useDevice } from "@/lib/device/context";
import { requestedOutputs } from "@/lib/device/commands";
import { OUTPUTS, type OutputKey } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/service")({
  head: () => ({ meta: [{ title: "Service Mode — OYSTER" }, { name: "description", content: "Technician output controls." }] }),
  component: Service,
});

function Service() {
  const { snapshot, service, isDemo, refresh } = useDevice();
  const [unlocked, setUnlocked] = useState(false);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ key: OutputKey; label: string; on: boolean } | null>(null);

  async function unlock(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user?.email) throw new Error("Sign in with email to use Service Mode.");
      const { error } = await supabase.auth.signInWithPassword({ email: u.user.email, password: pw });
      if (error) throw new Error("Password is incorrect.");
      const { data: isTech } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "technician" });
      if (!isTech) throw new Error("This account is not a technician account.");
      setUnlocked(true); setPw("");
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not unlock"); }
    finally { setBusy(false); }
  }

  async function confirm() {
    if (!pending || !service) return;
    try {
      const c = await service.send("SET_OUTPUT", { output: pending.key, on: pending.on });
      if (c.status === "rejected") toast.error(c.deviceMessage ?? "Rejected");
      else toast.success(isDemo ? "Sent to simulated unit" : "Request queued — waiting for unit");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    setPending(null);
  }

  if (!unlocked)
    return (
      <AppShell title="Service Mode">
        <Card>
          <p className="text-sm text-muted-foreground">For technicians only. Re-enter your password to continue.</p>
          <form onSubmit={unlock} className="mt-4 space-y-3">
            <Input type="password" aria-label="Password" placeholder="Your password" className="h-11" value={pw} onChange={(e) => setPw(e.target.value)} />
            <Button type="submit" className="w-full" disabled={busy || !pw}>{busy ? "Checking…" : "Unlock"}</Button>
          </form>
          {err && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
        </Card>
      </AppShell>
    );

  const req = requestedOutputs(snapshot?.commands ?? []);
  return (
    <AppShell title="Service Mode">
      {!service ? <Card><p className="text-sm text-muted-foreground">Connect a device first.</p></Card> : (
        <Card>
          <p className="mb-2 text-xs text-muted-foreground">Requests are checked by the unit, which keeps all safety interlocks. "Reported" is what the unit says is on.</p>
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
                <Switch checked={r?.on ?? !!reported} disabled={locked} onCheckedChange={(on) => setPending({ key: o.key, label: o.label, on })} />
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
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={confirm}>Confirm</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
