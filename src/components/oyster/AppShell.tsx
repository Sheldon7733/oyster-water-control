import { Link } from "@tanstack/react-router";
import { Bell, Home, Settings, FlaskConical, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { useDevice } from "@/lib/device/context";

export function DemoBanner() {
  const { isDemo } = useDevice();
  if (!isDemo) return null;
  return (
    <div role="status" className="flex items-center gap-2 bg-demo px-4 py-2 text-xs font-semibold text-demo-foreground">
      <FlaskConical className="h-4 w-4 shrink-0" />
      DEMO MODE — simulated unit. No real hardware is being controlled.
    </div>
  );
}

export function AppShell({ title, children, nav = true }: { title?: string; children: ReactNode; nav?: boolean }) {
  const { service, snapshot, isDemo } = useDevice();
  const badges = isDemo ? [] : service?.kind === "ble" ? [
    { text: snapshot?.bleConnected ? "BLE connected" : "BLE disconnected", good: !!snapshot?.bleConnected },
    { text: snapshot?.wifiConnected === true ? "ESP32 Wi-Fi connected" : snapshot?.wifiConnected === false ? "ESP32 Wi-Fi disconnected" : "ESP32 Wi-Fi unknown", good: snapshot?.wifiConnected === true },
    { text: "Control: Bluetooth selected", good: false },
  ] : service?.kind === "cloud" ? [
    { text: snapshot?.connection === "online" ? "Recent device report" : snapshot?.lastSeenAt ? "Unit offline" : "Cloud: no device reports", good: snapshot?.connection === "online" },
    { text: snapshot?.connection === "online" ? "Remote control enabled" : "Remote control unavailable", good: snapshot?.connection === "online" },
  ] : [];
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-background">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur">
        <DemoBanner />
        <div className="flex items-center justify-between px-5 py-4">
          <Logo />
        </div>
        {badges.length > 0 && <div className="flex flex-wrap gap-2 px-5 pb-3" aria-label="Connection status">
          {badges.map(b => <span key={b.text} className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold ${b.good ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{b.text}</span>)}
        </div>}
      </header>
      <main className={`flex-1 px-5 ${nav ? "pb-28" : "pb-10"}`}>
        {title && <h1 className="mb-4 text-2xl font-bold text-primary">{title}</h1>}
        {children}
      </main>
      {nav && <BottomNav />}
    </div>
  );
}

function BottomNav() {
  const { selection, ownedCloudDevices } = useDevice();
  const shared = selection.mode === "cloud" && ownedCloudDevices.some(d => d.id === selection.id && d.access === "shared");
  const item = "flex flex-1 flex-col items-center gap-1 py-3 text-xs font-semibold text-muted-foreground";
  const active = { className: `${item} text-primary` };
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md border-t bg-card">
      <div className="flex">
        <Link to="/home" className={item} activeProps={active}>
          <Home className="h-5 w-5" /> Home
        </Link>
        <Link to="/alerts" className={item} activeProps={active}>
          <Bell className="h-5 w-5" /> Alerts
        </Link>
        {!shared && <Link to="/service" className={item} activeProps={active}>
          <Wrench className="h-5 w-5" /> Service
        </Link>}
        <Link to="/settings" className={item} activeProps={active}>
          <Settings className="h-5 w-5" /> Settings
        </Link>
      </div>
    </nav>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card-surface p-5 ${className}`}>{children}</section>;
}
