import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/oyster/Logo";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Eye, EyeOff } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ mode: z.enum(["signin", "signup"]).optional() }),
  head: () => ({
    meta: [
      { title: "Sign in — OYSTER" },
      { name: "description", content: "Sign in or create your OYSTER account." },
      { property: "og:title", content: "Sign in — OYSTER" },
      { property: "og:description", content: "Sign in or create your OYSTER account." },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">(search.mode ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState("");
  const [resendBusy, setResendBusy] = useState(false);
  const [resendAfter, setResendAfter] = useState(0);

  async function resend() {
    if (Date.now() < resendAfter) { setNotice("Please wait a minute before requesting another confirmation."); return; }
    const parsed = schema.shape.email.safeParse(email);
    if (!parsed.success) { setErrors({ email: "Enter your email to resend confirmation." }); return; }
    setResendBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data, options: { emailRedirectTo: window.location.origin } });
      if (error) throw error;
      setResendAfter(Date.now() + 60000);
      setNotice("If this account needs verification, a new confirmation link is on its way. Check spam too.");
    } catch (e) { setNotice(authErrorMessage(e)); }
    finally { setResendBusy(false); }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    setErrors({});
    setNotice("");
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          ...parsed.data,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/home" });
        else setSent(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword(parsed.data);
        if (error) throw error;
        navigate({ to: "/home" });
      }
    } catch (err) {
      setNotice(authErrorMessage(err));
      if (err instanceof Error && /email not confirmed/i.test(err.message)) setSent(true);
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (res.error) {
      toast.error(res.error.message ?? "Google sign-in failed");
      return;
    }
    if (res.redirected) return;
    navigate({ to: "/home" });
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col px-6 py-10">
      <Logo />
      <div className="mt-10 card-surface p-6">
        {sent ? (
          <div className="space-y-3 text-center">
            <h1 className="text-xl font-bold text-primary">Check your email</h1>
            <p className="text-sm text-muted-foreground">
              We sent a confirmation link to <b>{email}</b>. Open it to finish creating your account.
            </p>
            <p className="text-xs text-muted-foreground">Verification pending. Check your spam folder too.</p>
            <Button variant="outline" className="w-full" disabled={resendBusy} onClick={resend}>{resendBusy ? "Sending…" : "Resend confirmation"}</Button>
            <Button variant="outline" className="w-full" onClick={() => { setSent(false); setMode("signin"); }}>
              Back to sign in
            </Button>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-primary">{mode === "signin" ? "Welcome back" : "Create account"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "signin" ? "Sign in to your OYSTER account." : "Set up your OYSTER account."}
            </p>
            <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
                {errors["email"] && <p className="text-xs text-destructive">{errors["email"]}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative"><Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  className="h-11 pr-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                /><Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0 h-11 w-11" aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff /> : <Eye />}</Button></div>
                {errors["password"] && <p className="text-xs text-destructive">{errors["password"]}</p>}
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
              </Button>
            </form>
            {mode === "signin" && <Button variant="link" className="mt-2 w-full" disabled={resendBusy} onClick={resend}>Resend confirmation email</Button>}
            <div className="my-4 text-center text-xs text-muted-foreground">or</div>
            <Button variant="outline" className="w-full" onClick={google}>
              Continue with Google
            </Button>
            <Button variant="link"
              className="mt-5 w-full text-center text-sm font-semibold text-primary"
              onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setNotice(""); setErrors({}); }}
            >
              {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
            </Button>
          </>
        )}
        {notice && <p role="status" className="mt-4 text-sm text-primary">{notice}</p>}
      </div>
    </div>
  );
}
