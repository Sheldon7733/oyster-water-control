import { useEffect, useState } from "react";
import { toast } from "sonner";
import { releaseForNextAccount } from "@/lib/device/cloud";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { useDevice, clearDeviceSelection } from "@/lib/device/context";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { CloudRegistration } from "@/components/oyster/CloudRegistration";
import { ChangePassword } from "@/components/oyster/ChangePassword";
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
  const [email, setEmail] = useState("");
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setEmail(session?.user.email ?? ""));
    return () => data.subscription.unsubscribe();
  }, []);
  const selected = ownedCloudDevices.find(d => selection.mode === "cloud" ? d.id === selection.id : d.hardware_id === snapshot?.hardwareId);
  const owner = selected?.access === "owner" ? selected : null;
  const shared = selected?.access === "shared";
  const live = snapshot?.connection === "online";
  const rows: [string, string][] = snapshot || selected ? [
    ["Name", snapshot?.name ?? selected?.name ?? "Unknown"],
    ["Device ID", snapshot?.hardwareId ?? selected?.hardware_id ?? "Unknown"],
    ...(selected ? [["Access", shared ? "Shared · Automatic control" : "Unit owner"] as [string,string]] : []),
    ["Firmware", snapshot?.firmware ?? "Unknown"],
    [live && snapshot?.wifiConnected ? "Wi-Fi network" : "Last reported Wi-Fi", snapshot?.wifiSsid ?? selected?.wifi_ssid ?? "Not reported"],
    [live ? "ESP32 IP" : "Last reported ESP32 IP", snapshot?.ip ?? "Not reported"],
    ...(!shared && snapshot ? [["EO SMPS", snapshot.eoSmpsEnabled ? "Available" : "Disabled"] as [string,string]] : []),
  ] : [];

  const [signingOut, setSigningOut] = useState(false);
  async function signOut(transfer = false) {
    setSigningOut(true);
    try {
    if (transfer && owner) await releaseForNextAccount(owner.hardware_id);
    await qc.cancelQueries();
    qc.clear();
    clearDeviceSelection();
    const {error} = await supabase.auth.signOut();
    if (error) throw error;
    navigate({ to: "/auth", replace: true });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Sign out failed"); } finally { setSigningOut(false); }
  }

  return (
    <AppShell title="Settings">
      <Card>
        <h2 className="mb-2 font-bold text-primary">Device information</h2>
        {rows.length ? rows.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b py-2 text-sm last:border-0"><span className="text-muted-foreground">{k}</span><span className="font-semibold">{v}</span></div>
        )) : <p className="text-sm text-muted-foreground">No device connected.</p>}
      </Card>
      <p className="mt-4 text-sm text-muted-foreground">The unit owner manages sharing and manual outputs. Shared accounts can run automatic cycles.</p>
      {owner && <ShareDevice key={owner.id} deviceId={owner.id} />}
      <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-primary">Manage devices</summary><CloudDevicePicker /></details>
      {owner && <details className="mt-4"><summary className="cursor-pointer text-xs text-muted-foreground">Advanced connection recovery (owner only)</summary><CloudRegistration /></details>}
      {email && <section className="mt-4"><p className="text-sm">Signed in as <strong>{email}</strong></p><ChangePassword key={email} email={email} /></section>}
      <div className="mt-4 space-y-3">
        {!shared && <Button asChild variant="outline" className="w-full"><Link to="/connect">Bluetooth setup / Wi-Fi reconnect</Link></Button>}
        {(owner || isDemo) && <Button asChild className="w-full"><Link to="/service">Service Mode</Link></Button>}
        {isDemo && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Leave demo mode</Button>}
        {(selection.mode === "ble" || selection.mode === "cloud") && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Forget this unit</Button>}
        {owner && <><Button variant="outline" className="w-full" disabled={signingOut} onClick={() => void signOut(true)}>Sign out & transfer unit</Button><p className="text-xs text-muted-foreground">Stop the unit first. The next verified account on this browser can pair and take ownership within 24 hours; previous shared access is removed.</p></>}
        <Button variant="ghost" className="w-full" disabled={signingOut} onClick={() => void signOut()}>Sign out</Button>
      </div>
    </AppShell>
  );
}
