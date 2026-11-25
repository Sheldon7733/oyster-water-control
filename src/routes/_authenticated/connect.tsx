import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bleSupport } from "@/lib/device/ble";
import { useDevice } from "@/lib/device/context";
import { CloudDevicePicker } from "@/components/oyster/CloudDevicePicker";


export const Route = createFileRoute("/_authenticated/connect")({
  head: () => ({ meta: [{ title: "Connect device — OYSTER" }, { name: "description", content: "Pair your OYSTER unit and set up Wi-Fi." }, { property: "og:title", content: "Connect device — OYSTER" }, { property: "og:description", content: "Pair your OYSTER unit and set up Wi-Fi." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Connect,
});

function Connect() {
  const support = bleSupport();
  const { select, snapshot, connectBle, provisionWifi, setupRemote } = useDevice();
  const navigate = useNavigate();
  const session = snapshot?.bleConnected ? snapshot : null;
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ssid, setSsid] = useState("");
  const [pw, setPw] = useState("");

  async function scan() {
    setErr(""); setBusy(true); setStep("Looking for nearby OYSTER units…");
    try { await connectBle(); setStep("Paired over Bluetooth."); }
    catch (e) { setErr(e instanceof Error ? e.message : "Pairing failed"); setStep(""); }
    finally { setBusy(false); }
  }

  async function provision(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    if (!ssid.trim()) return setErr("Enter the Wi-Fi network name.");
    if (pw.length > 0 && pw.length < 8) return setErr("Wi-Fi passwords are at least 8 characters.");
    setErr(""); setBusy(true);
    try {
      await provisionWifi(ssid.trim(), pw, setStep);
      setPw("");
      await setupRemote(setStep);
      toast.success("Unit linked. Remote controls become available when the unit reports online.");
      navigate({ to: "/home" });
    } catch (e) { setErr(e instanceof Error ? e.message : "Setup failed"); }
    finally { setBusy(false); }
  }

  return (
    <AppShell title="Connect device" nav>
      <Card>
        <ol className="mb-4 space-y-1 text-sm text-muted-foreground">
          <li className={session ? "text-success font-semibold" : ""}>1. Pair with your unit over Bluetooth</li>
          <li>2. Send your Wi-Fi details</li>
          <li>3. Link your unit for remote control</li>
        </ol>
        {!support.ok ? (
          <p className="rounded-xl bg-muted p-3 text-sm">{support.reason}</p>
        ) : !session ? (
          <Button size="lg" className="w-full" onClick={scan} disabled={busy}>{busy ? "Scanning…" : "Scan for OYSTER devices"}</Button>
        ) : (
          <form onSubmit={provision} className="space-y-3">
            <p className="text-sm">Paired: <b>{session.name}</b></p>
            {session.wifiSsid && <p className="text-sm text-muted-foreground">Connected Wi-Fi: {session.wifiSsid}</p>}
            {session.wifiConnected && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={async () => { setBusy(true); setErr(""); try { await setupRemote(setStep); navigate({ to: "/home" }); } catch (e) { setErr(e instanceof Error ? e.message : "Setup failed"); } finally { setBusy(false); } }}>Keep current Wi-Fi and continue</Button>}
            <div className="space-y-1.5"><Label htmlFor="ssid">Wi-Fi name</Label><Input id="ssid" className="h-11" value={ssid} onChange={(e) => setSsid(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pw">Wi-Fi password</Label><Input id="pw" type="password" className="h-11" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Connecting…" : "Connect to Wi-Fi"}</Button>
          </form>
        )}
        {step && <p className="mt-3 text-sm text-primary">{step}</p>}
        {err && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
      </Card>
      <Card className="mt-4">
        <h2 className="font-bold text-primary">Direct Bluetooth control</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Live status, runtime, alarms and Start/Stop/Clean are sent directly over Bluetooth. You must remain within Bluetooth range of the unit.
        </p>
        <Button
          variant="outline"
          className="mt-3 w-full"
          disabled={!support.ok}
          onClick={() => { select({ mode: "ble" }); navigate({ to: "/home" }); }}
        >
          Use direct Bluetooth control
        </Button>
      </Card>
      <Card className="mt-4">
        <h2 className="font-bold text-primary">Remote Control</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Remote Start, Stop and Clean require fresh server telemetry. Bluetooth is not needed for a registered Wi-Fi unit.
        </p>
      </Card>
      <CloudDevicePicker />
      <Card className="mt-4">
        <h2 className="font-bold text-primary">No device to hand?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Try the app with a simulated unit. Nothing real is controlled.</p>
        <Button variant="outline" className="mt-3 w-full" onClick={() => { select({ mode: "demo" }); navigate({ to: "/home" }); }}>Use demo unit</Button>
      </Card>
    </AppShell>
  );
}
