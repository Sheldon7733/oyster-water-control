import { useState, type FormEvent } from "react";
import { Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listSharedEmails, changeSharedAccess } from "@/lib/device/cloud";

export function ShareDevice({ deviceId }: { deviceId: string }) {
  const [emails, setEmails] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function update(action?: "grant" | "revoke", address = "") {
    setBusy(true); setMessage("");
    try {
      if (action) await changeSharedAccess(deviceId, address, action);
      setEmails(await listSharedEmails(deviceId));
      if (action === "grant") { setEmail(""); setMessage("Access granted. Ask them to sign in with that verified email."); }
      if (action === "revoke") setMessage("Access revoked.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not manage access."); }
    finally { setBusy(false); }
  }
  function submit(e: FormEvent) { e.preventDefault(); void update("grant", email.trim()); }
  return <Card className="mt-4">
    <h2 className="font-bold text-primary">Share device access</h2>
    <p className="mt-1 text-sm text-muted-foreground">Allow another verified email account to control this unit remotely.</p>
    <form className="mt-3 space-y-2" onSubmit={submit}>
      <Input type="email" aria-label="Email to share with" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Email address" />
      <Button type="submit" className="w-full" disabled={busy}>Grant access</Button>
    </form>
    <Button variant="ghost" className="mt-2 w-full" disabled={busy} onClick={() => void update()}>View shared accounts</Button>
    {emails.map(address => <div className="flex items-center justify-between gap-2 border-t py-2" key={address}><span className="break-all text-sm">{address}</span><Button variant="outline" size="sm" disabled={busy} onClick={() => void update("revoke", address)}>Revoke</Button></div>)}
    {message && <p role="status" className="mt-2 text-sm text-muted-foreground">{message}</p>}
  </Card>;
}
