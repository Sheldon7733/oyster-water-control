import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearRecovery, recoverySession, watchRecovery } from "@/lib/password-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authErrorMessage } from "@/lib/auth-errors";

export function PasswordRecovery({ accountEmail, initialEmail = "", onDone }: {
  accountEmail?: string; initialEmail?: string; onDone?: () => void;
}) {
  const [email, setEmail] = useState(accountEmail ?? initialEmail);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [proof, setProof] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (accountEmail) return;
    const check = () => setProof(recoverySession());
    const off = watchRecovery(check);
    check();
    return off;
  }, [accountEmail]);

  async function requestLink(e: FormEvent) {
    e.preventDefault();
    const address = (accountEmail ?? email).trim();
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: window.location.origin + "/auth?mode=recovery",
      });
      if (error) throw error;
      setMessage("If " + address + " has an account, a reset link has been requested. Check your inbox and spam folder. Open the newest link to choose your password.");
    } catch (error) { setMessage(authErrorMessage(error)); }
    finally { setBusy(false); }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!proof) return;
    if (password !== confirm) { setMessage("The two passwords must match."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session || session.user.id !== proof.user.id || session.access_token !== proof.access_token) {
        clearRecovery(); setProof(null); throw new Error("Your sign-in session changed. Request a new reset link.");
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true); clearRecovery(); setPassword(""); setConfirm("");
    } catch (error) { setMessage(authErrorMessage(error)); }
    finally { setBusy(false); }
  }

  if (done) return <div role="status" className="space-y-3"><p>Password updated for {proof?.user.email}.</p>{onDone && <Button onClick={onDone}>Continue</Button>}</div>;
  return <div className="space-y-3">
    {proof ? <form onSubmit={save} className="space-y-3">
      <p className="text-sm">Choose a new password for {proof.user.email}.</p>
      <Input aria-label="New password" placeholder="New password (8 characters minimum)" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
      <Input aria-label="Confirm new password" placeholder="Confirm new password" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} />
      <Button className="w-full" disabled={busy}>Save new password</Button>
    </form> : <form onSubmit={requestLink} className="space-y-3">
      <label className="text-sm">Account email<Input type="email" autoComplete="email" required value={accountEmail ?? email} readOnly={!!accountEmail} onChange={e => setEmail(e.target.value)} /></label>
      <Button variant="outline" className="w-full" disabled={busy}>{busy ? "Requesting…" : "Email me a password reset link"}</Button>
    </form>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
