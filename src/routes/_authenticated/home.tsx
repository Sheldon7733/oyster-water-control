import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Play, Square, Sparkles, Bluetooth } from "lucide-react";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { AlarmRow, StateBadge } from "@/components/oyster/bits";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";
import { automaticControlsAllowed, cloudCommandAllowed, deviceMode, effectiveStatus, formatRuntime } from "@/lib/device/commands";
import { REMOTE_DISABLED_MESSAGE } from "@/lib/device/cloud-registration";
import type { CommandKind } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({ meta: [{ title: "Home — OYSTER" }, { name: "description", content: "OYSTER unit status and controls." }, { property: "og:title", content: "Home — OYSTER" }, { property: "og:description", content: "OYSTER unit status and controls." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Home,
});

function Home() {
  const { ready, service, snapshot, error, isDemo, refresh, connectBle } = useDevice();
  const [busy, setBusy] = useState<CommandKind | null>(null);
  const [connecting, setConnecting] = useState(false);
  const isBle = service?.kind === "ble";

  if (!ready) return <AppShell><p className="text-muted-foreground">Loading…</p></AppShell>;
  if (!service)
    return (
      <AppShell title="Welcome">
        <Card>
          <p className="text-muted-foreground">No OYSTER unit is connected to your account yet.</p>
          <Button asChild size="lg" className="mt-4 w-full"><Link to="/connect">Connect a device</Link></Button>
        </Card>
      </AppShell>
    );

  async function send(c: CommandKind) {
    if (!service) return;
    setBusy(c);
    try {
      await service.send(c);
      toast.success(isDemo ? `${c} sent to the simulated unit` : isBle ? `${c} sent over Bluetooth` : `${c} queued — waiting for the unit to confirm`);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Command failed");
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    setConnecting(true);
    try {
      await connectBle();
      toast.success("Connected to the unit over Bluetooth");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not connect");
    } finally {
      setConnecting(false);
    }
  }

  const s = snapshot;
  const online = s?.connection === "online";
  const mode = deviceMode(s);
  const autoAllowed = service.kind !== "cloud" && automaticControlsAllowed(s);
  const startAllowed = service.kind === "cloud" ? cloudCommandAllowed(s, "START") : autoAllowed;
  const cleanAllowed = service.kind === "cloud" ? cloudCommandAllowed(s, "CLEAN") : autoAllowed;
  const last = s?.commands.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const connectionText = online
    ? isDemo ? "Simulated connection" : isBle ? "Connected over Bluetooth" : "Device online"
    : s?.connection === "offline"
      ? isBle ? s?.bleConnected ? "Bluetooth connected — status is stale" : "Bluetooth disconnected" : "Device offline"
      : isBle ? "Bluetooth connected — waiting for live status" : "No cloud telemetry received — use Bluetooth for this firmware";

  return (
    <AppShell>
      {error && <p className="mb-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {isBle && !online && (
        <Card className="mb-4">
          <p className="text-sm font-semibold text-primary">
            {s?.bleConnected ? "Bluetooth connected — waiting for fresh status…" : "Not connected to the unit"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Stand near the unit with Bluetooth on. Live status and controls work only while connected.
          </p>
          <Button size="lg" className="mt-3 w-full" onClick={connect} disabled={connecting || s?.bleConnected}>
            <Bluetooth />{connecting ? "Connecting…" : "Connect over Bluetooth"}
          </Button>
        </Card>
      )}

      {isBle && s?.statusIssue && <p className="mb-3 text-sm text-destructive">{s.statusIssue}</p>}
      <Card className="text-center">
        <p className="text-sm text-muted-foreground">{s?.name ?? "Loading…"}</p>
        <div className="my-4">{s && <StateBadge state={s.state} />}</div>
        {service.kind !== "cloud" && <p className="text-sm font-semibold text-primary">Mode: {mode}{isDemo ? " (simulated)" : ""}</p>}
        <p className="font-display text-4xl font-bold text-primary">{formatRuntime(s?.runtimeSeconds ?? 0)}</p>
        <p className="text-xs text-muted-foreground">{online ? "Runtime" : "Last reported runtime"}</p>
        {s?.rawState && <p className="mt-1 text-xs text-muted-foreground">{s.rawState.replaceAll("_", " ")}</p>}
        <p className={`mt-3 text-sm font-semibold ${online ? "text-success" : "text-muted-foreground"}`}>{connectionText}</p>
      </Card>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <Button size="lg" onClick={() => send("START")} disabled={!startAllowed || !!busy}><Play />Start</Button>
        <Button size="lg" variant="destructive" onClick={() => send("STOP")} disabled={(service.kind === "cloud" && !online) || (isBle && !s?.bleConnected) || busy === "STOP"}><Square />Stop</Button>
        <Button size="lg" variant="teal" onClick={() => send("CLEAN")} disabled={!cleanAllowed || !!busy}><Sparkles />Clean</Button>
      </div>
      {service.kind !== "cloud" && mode === "UNKNOWN" && <p className="mt-2 text-sm text-muted-foreground">Fresh AUTO status is required for Start and Clean.</p>}
      {service.kind === "cloud" && !online && <p className="mt-2 text-sm text-muted-foreground">{REMOTE_DISABLED_MESSAGE}</p>}
      {last && (
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Last command: {last.command} — {effectiveStatus(last)}
          {effectiveStatus(last) === "rejected" && last.deviceMessage && <span className="block text-destructive">{last.deviceMessage}</span>}
        </p>
      )}
      <p className="mt-1 text-center text-[11px] text-muted-foreground">
        The unit's own emergency stop and local controls always take priority.
      </p>

      <Card className="mt-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-primary">Recent alarms</h2>
          <Link to="/alerts" className="text-sm font-semibold text-primary">See all</Link>
        </div>
        {s && s.alarms.length ? s.alarms.slice(0, 2).map((a) => <AlarmRow key={a.id} alarm={a} />) : <p className="py-3 text-sm text-muted-foreground">No alarms.</p>}
      </Card>
    </AppShell>
  );
}
