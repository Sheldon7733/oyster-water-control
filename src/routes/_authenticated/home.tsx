import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Play, Square, Sparkles, Bluetooth, Wifi, RotateCcw, ChevronDown, WifiOff, Wrench, Waves } from "lucide-react";
import { TideWater } from "@/components/oyster/TideWater";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { AlarmRow } from "@/components/oyster/bits";
import { CloudDevicePicker } from "@/components/oyster/CloudDevicePicker";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";
import { automaticControlsAllowed, cloudCommandAllowed, deviceMode, effectiveStatus, formatRuntime } from "@/lib/device/commands";
import { REMOTE_DISABLED_MESSAGE } from "@/lib/device/cloud-registration";
import type { CommandKind, OutputKey } from "@/lib/device/types";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({ meta: [{ title: "Home — OYSTER" }, { name: "description", content: "OYSTER unit status and controls." }, { property: "og:title", content: "Home — OYSTER" }, { property: "og:description", content: "OYSTER unit status and controls." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Home,
});

function CycleRuntime({ seconds, ticking, online }: { seconds: number | null; ticking: boolean; online: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (!ticking) return;
    const start = performance.now();
    const timer = setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [seconds, ticking]);
  return (
    <div className="hero-runtime">
      <span>{online ? "Cycle runtime" : "Last reported runtime"}</span>
      <b role="timer">{seconds === null ? "—" : formatRuntime(seconds + (ticking ? elapsed : 0))}</b>
    </div>
  );
}

function Home() {
  const { ready, service, snapshot, error, isDemo, refresh, connectBle, selection, ownedCloudDevices, useWifiControl } = useDevice();
  const [busy, setBusy] = useState<CommandKind | null>(null);
  const [connecting, setConnecting] = useState(false);
  const isBle = service?.kind === "ble";

  if (!ready) return <AppShell><p className="text-muted-foreground">Loading…</p></AppShell>;
  if (!service)
    return (
      <AppShell title="Welcome">
        <Card>
          <p className="text-muted-foreground">{ownedCloudDevices.length ? "Select a unit to see its network and controls." : "No OYSTER unit is connected to your account yet."}</p>
          <Button asChild size="lg" className="mt-4 w-full"><Link to="/connect">Connect a device</Link></Button>
          <CloudDevicePicker />
        </Card>
      </AppShell>
    );

  async function send(c: CommandKind) {
    if (!service) return;
    setBusy(c);
    try {
      await service.send(c);
      toast.success(isDemo ? `${c} sent to the simulated unit` : isBle ? `${c} sent over Bluetooth` : `${c} queued — waiting for the unit to confirm`);
      if (service.kind !== "cloud") await refresh();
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

  const selected = selection.mode === "cloud" ? ownedCloudDevices.find(d => d.id === selection.id) : undefined;
  const shared = selected?.access === "shared";
  const s = snapshot;
  const ssid = s?.wifiSsid ?? selected?.wifi_ssid;
  const online = s?.connection === "online";
  const mode = deviceMode(s);
  const autoAllowed = service.kind !== "cloud" && automaticControlsAllowed(s);
  const startAllowed = service.kind === "cloud" ? cloudCommandAllowed(s, "START") : autoAllowed;
  const cleanAllowed = service.kind === "cloud" ? cloudCommandAllowed(s, "CLEAN") : autoAllowed;
  const recentCommands = s?.commands.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10) ?? [];

  const unit = s?.hardwareId ?? selected?.hardware_id;
  const state = s ? ({READY: "Ready", RUNNING: "Running", CLEANING: "Cleaning", OFFLINE: "Offline", FAULT: "Fault"})[s.state] : "Checking";
  const LinkIcon = isBle ? Bluetooth : online ? Wifi : WifiOff;
  const ModeIcon = mode === "SERVICE" ? Wrench : RotateCcw;

  return (
    <AppShell tide>
      <div className="tide-caption">
        <h1>Greywater Recycling<br />System</h1>
        <Waves aria-hidden="true" />
        <span>Reuse<br />Recover<br />Restore</span>
      </div>
      <div className="tide-status" aria-label="System status">
        <span><i data-state={s?.state} />{state}</span>
        <span><ModeIcon />{mode === "SERVICE" ? "Service" : mode === "AUTO" ? "Auto" : "—"}</span>
        <span><LinkIcon />{isDemo ? "Demo" : isBle ? "BLE" : "Wi-Fi"}</span>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <section className="cycle-hero" aria-label="Cycle runtime">
        <TideWater />
        <CycleRuntime key={s?.hardwareId + "-" + s?.runtimeSeconds} seconds={s?.runtimeSeconds ?? null} online={online}
          ticking={online && service.kind === "cloud" && s?.state === "RUNNING" && s.rawState === "RUNNING"} />
      </section>

      {!isDemo && <>
        <details className="unit-summary" key={unit}>
          <summary>
            <span>
              <strong>{unit?.startsWith("OYSTER-ESP32-") ? `OYSTER · ${unit.slice(-4)}` : unit ?? "Awaiting device"}</strong>
              <small>{shared ? "Shared · Auto only" : "Selected unit"}{ssid && ` · ${online && s?.wifiConnected ? "" : "Last: "}${ssid}`}</small>
            </span>
            <ChevronDown size={18} />
          </summary>
          <div className="p-3 pt-0">
            <p className="unit-id">{unit}</p>
            <dl className="unit-fields">
              <dt>{online && s?.wifiConnected ? "Wi-Fi network" : "Last reported Wi-Fi"}</dt><dd>{ssid ?? "Not reported"}</dd>
              <dt>Last report</dt><dd>{s?.lastSeenAt ? new Date(s.lastSeenAt).toLocaleTimeString() : "Awaiting report"}</dd>
              <dt>Controller state</dt><dd>{online ? s?.rawState?.replaceAll("_", " ") ?? state : state}</dd>
            </dl>
            {!shared && <Button variant="link" asChild className="mt-1 w-full"><Link to="/connect">Connect / change Wi-Fi</Link></Button>}
            <CloudDevicePicker />
          </div>
        </details>
        <div className="transport-switch" aria-label="Control connection">
          {!shared && <Button variant={isBle ? "default" : "outline"} className="transport-option" aria-pressed={isBle} disabled={connecting || !!busy || (isBle && !!snapshot?.bleConnected)} onClick={connect}><Bluetooth />Bluetooth</Button>}
          <Button variant={selection.mode === "cloud" ? "default" : "outline"} className="transport-option" aria-pressed={selection.mode === "cloud"} disabled={connecting || !!busy || selection.mode === "cloud"} onClick={async () => {
            const match = ownedCloudDevices.find(d => d.hardware_id.toLowerCase() === snapshot?.hardwareId.toLowerCase());
            if (!match) { toast.info("Connect your unit to Wi-Fi or select it below."); return; }
            setConnecting(true); try { await useWifiControl(match.id); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not switch connection"); } finally { setConnecting(false); }
          }}><Wifi />Remote Wi-Fi</Button>
        </div>
      </>}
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
      <h2 className="sr-only">Cycle controls</h2>
      <div className="cycle-actions">
        <Button size="lg" onClick={() => send("START")} disabled={!startAllowed || !!busy}><Play />{busy === "START" ? "Sending…" : "Start"}</Button>
        <Button size="lg" variant="destructive" onClick={() => send("STOP")} disabled={(service.kind === "cloud" && !online) || (isBle && !s?.bleConnected) || busy === "STOP"}><Square />{busy === "STOP" ? "Sending…" : "Stop"}</Button>
        <Button size="lg" variant="outline" onClick={() => send("CLEAN")} disabled={!cleanAllowed || !!busy}><Sparkles />{busy === "CLEAN" ? "Sending…" : "Clean"}</Button>
      </div>
      {online && s && <section className="night-outputs" aria-label="Controller outputs">
        <h2>Controller outputs</h2>
        <div>{([["ec_pump", "EC pump"], ["ec_smps", "EC SMPS"], ["polymer_pump", "Dosing"]] as const satisfies readonly (readonly [OutputKey,string])[]).map(([key,label]) => {
          const on = s.reportedOutputs[key];
          return <span key={key}><i className={on === true ? "output-on" : ""} />{label}<b>{on == null ? "—" : on ? "ON" : "OFF"}</b></span>;
        })}</div>
      </section>}

      {service.kind !== "cloud" && mode === "UNKNOWN" && <p className="mt-2 text-sm text-muted-foreground">Fresh AUTO status is required for Start and Clean.</p>}
      {service.kind === "cloud" && online && !startAllowed && <p role="status" className="mt-2 text-sm text-muted-foreground">{mode === "SERVICE" ? "Start is waiting for the controller to exit Service Mode." : s?.state !== "READY" ? "Start is available when the current cycle has stopped." : "Waiting for the controller to confirm it is ready for Start."}</p>}
      {service.kind === "cloud" && !online && <p className="mt-2 text-sm text-muted-foreground">{REMOTE_DISABLED_MESSAGE}</p>}
      {recentCommands.length > 0 && <section className="mt-4 border-t pt-3" aria-label="Recent commands">
        <h2 className="text-sm font-bold text-primary">Recent commands</h2>
        <ul className="mt-2 space-y-2" aria-live="polite">{recentCommands.map(command => {
          const status = effectiveStatus(command);
          return <li key={command.id} className="border-b py-2 text-xs last:border-0">
            <div className="flex justify-between gap-2"><span className="font-semibold">{command.command}</span><span>{status === "pending" ? "Queued — waiting for acknowledgement" : status.charAt(0).toUpperCase() + status.slice(1)}</span></div>
            <p className="mt-1 text-muted-foreground">{new Date(command.createdAt).toLocaleTimeString()}</p>
            {status === "expired" && command.status === "pending" && <p className="mt-1 text-muted-foreground">Expiry time passed; no server acknowledgement received.</p>}
            {command.deviceMessage && <p className={`mt-1 break-words ${status === "rejected" ? "text-destructive" : "text-muted-foreground"}`}>{command.deviceMessage}</p>}
          </li>;
        })}</ul>
      </section>}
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
