import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function ChangePassword() {
  const [current,setCurrent] = useState(""); const [password,setPassword] = useState(""); const [confirm,setConfirm] = useState(""); const [nonce,setNonce] = useState(""); const [busy,setBusy] = useState(false); const [message,setMessage] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); setMessage("");
    if (password.length < 8 || password !== confirm) { setMessage("Use at least 8 characters and confirm your new password."); return; }
    setBusy(true);
    try { const {error} = await supabase.auth.updateUser({password, ...(current ? {current_password:current} : {}), ...(nonce ? {nonce} : {})}); if(error) throw error; setCurrent(""); setPassword(""); setConfirm(""); setNonce(""); setMessage("Password updated."); }
    catch(e) { setMessage(e instanceof Error ? e.message : "Could not change password."); } finally { setBusy(false); }
  }
  async function code() {
    setBusy(true); setMessage("");
    try {const {error} = await supabase.auth.reauthenticate(); if(error) throw error; setMessage("Verification code requested. Check your email.");}
    catch(e) {setMessage(e instanceof Error ? e.message : "Could not request code.");} finally {setBusy(false);}
  }
  return <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-primary">Change password</summary>
    <form onSubmit={submit} className="mt-3 space-y-2">
      <Input type="password" autoComplete="current-password" aria-label="Current password" placeholder="Current password (if required)" value={current} onChange={e=>setCurrent(e.target.value)} />
      <Input type="password" autoComplete="new-password" aria-label="New password" placeholder="New password" required minLength={8} value={password} onChange={e=>setPassword(e.target.value)} />
      <Input type="password" autoComplete="new-password" aria-label="Confirm new password" placeholder="Confirm new password" required minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)} />
      <Button type="button" variant="outline" disabled={busy} className="w-full" onClick={code}>Request verification code if required</Button>
      <Input aria-label="Verification code" autoComplete="one-time-code" placeholder="Email verification code (if required)" value={nonce} onChange={e=>setNonce(e.target.value)} />
      <Button type="submit" disabled={busy} className="w-full">Update password</Button>
    </form>{message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </details>;
}
