import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { useDevice, clearDeviceSelection } from "@/lib/device/context";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { CloudRegistration } from "@/components/oyster/CloudRegistration";
import { ShareDevice } from "@/components/oyster/ShareDevice";
import { CloudDevicePicker } from "@/components/oyster/CloudDevicePicker";


export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — OYSTER" }, { name: "description", content: "Device information, cloud registration and setup." }, { property: "og:title", content: "Settings — OYSTER" }, { property: "og:description", content: "Device information, cloud registration and setup." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Settings,
});

function Settings() {
  const { snapshot, isDemo, select, selection, ownedCloudDevices } = useDevice();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const rows: [string, string][] = snapshot
    ? [["Name", snapshot.name], ["Device ID", snapshot.hardwareId], ["Firmware", snapshot.firmware ?? "Unknown"], ["Wi-Fi network", snapshot.wifiSsid ?? "Not reported"], ["ESP32 IP", snapshot.ip ?? "Not reported"], ["EO SMPS", snapshot.eoSmpsEnabled ? "Available — firmware interlocks apply" : "Disabled"]]
    : [];

  const owner = ownedCloudDevices.find(d => d.access === "owner" && (selection.mode === "cloud" ? d.id === selection.id : d.hardware_id === snapshot?.hardwareId));

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    clearDeviceSelection();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <AppShell title="Settings">
      <Card>
        <h2 className="mb-2 font-bold text-primary">Device information</h2>
        {rows.length ? rows.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b py-2 text-sm last:border-0"><span className="text-muted-foreground">{k}</span><span className="font-semibold">{v}</span></div>
        )) : <p className="text-sm text-muted-foreground">No device connected.</p>}
      </Card>
      <p className="mt-4 text-sm text-muted-foreground">Manual outputs require your technician PIN and Bluetooth. Device safety interlocks remain enabled. Remote control requires fresh server telemetry.</p>
      {owner && <ShareDevice key={owner.id} deviceId={owner.id} />}
      <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-primary">Manage devices</summary><CloudDevicePicker /></details>
      <details className="mt-4"><summary className="cursor-pointer text-xs text-muted-foreground">Advanced connection recovery</summary><CloudRegistration /></details>
      <div className="mt-4 space-y-3">
        <Button asChild variant="outline" className="w-full"><Link to="/connect">Bluetooth setup / Wi-Fi reconnect</Link></Button>
        <Button asChild className="w-full"><Link to="/service">Service Mode (technician)</Link></Button>
        {isDemo && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Leave demo mode</Button>}
        {(selection.mode === "ble" || selection.mode === "cloud") && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Forget this unit</Button>}
        <Button variant="ghost" className="w-full" onClick={signOut}>Sign out</Button>
      </div>
    </AppShell>
  );
}
