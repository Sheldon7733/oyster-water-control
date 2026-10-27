import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { useDevice, clearDeviceSelection } from "@/lib/device/context";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { changeServicePin } from "@/lib/service-pin.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — OYSTER" }, { name: "description", content: "Device information and setup." }] }),
  component: Settings,
});

function Settings() {
  const { snapshot, isDemo, select, selection } = useDevice();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const changePin = useServerFn(changeServicePin);
  const [showPinForm, setShowPinForm] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinMessage, setPinMessage] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  async function savePin(e: FormEvent) {
    e.preventDefault(); setPinMessage("");
    if (newPin !== confirmPin) { setPinMessage("New PINs do not match."); return; }
    setPinBusy(true);
    try {
      await changePin({ data: { currentPin, newPin } });
      setCurrentPin(""); setNewPin(""); setConfirmPin("");
      setPinMessage("Service PIN changed. The old PIN no longer works.");
    } catch (e) { setPinMessage(e instanceof Error ? e.message : "Could not change PIN."); }
    finally { setPinBusy(false); }
  }
  const rows: [string, string][] = snapshot
    ? [["Name", snapshot.name], ["Device ID", snapshot.hardwareId], ["Firmware", snapshot.firmware ?? "Unknown"], ["Wi-Fi network", snapshot.wifiSsid ?? "Not reported"], ["ESP32 IP", snapshot.ip ?? "Not reported"], ["EO SMPS", snapshot.eoSmpsEnabled ? "Available — firmware interlocks apply" : "Disabled"]]
    : [];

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
      <div className="mt-4">
        <Button variant="outline" className="w-full" onClick={() => setShowPinForm(!showPinForm)}>Change Service PIN</Button>
        {showPinForm && <form onSubmit={savePin} className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">Authorized technicians only. Initial PIN: 1234. Changes apply to your technician account.</p>
          <div><Label htmlFor="current-pin">Current Service PIN</Label><Input id="current-pin" type="password" inputMode="numeric" maxLength={12} value={currentPin} onChange={e => setCurrentPin(e.target.value)} required /></div>
          <div><Label htmlFor="new-pin">New Service PIN</Label><Input id="new-pin" type="password" inputMode="numeric" maxLength={12} value={newPin} onChange={e => setNewPin(e.target.value)} required /></div>
          <div><Label htmlFor="confirm-pin">Confirm new PIN</Label><Input id="confirm-pin" type="password" inputMode="numeric" maxLength={12} value={confirmPin} onChange={e => setConfirmPin(e.target.value)} required /></div>
          <Button type="submit" className="w-full" disabled={pinBusy}>{pinBusy ? "Saving…" : "Save Service PIN"}</Button>
          {pinMessage && <p role="status" className="text-sm">{pinMessage}</p>}
        </form>}
      </div>
      <div className="mt-4 space-y-3">
        <Button asChild variant="outline" className="w-full"><Link to="/connect">Bluetooth setup / Wi-Fi reconnect</Link></Button>
        <Button asChild className="w-full"><Link to="/service">Service Mode (technician)</Link></Button>
        {isDemo && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Leave demo mode</Button>}
        {selection.mode === "ble" && <Button variant="outline" className="w-full" onClick={() => select({ mode: "none" })}>Forget this unit</Button>}
        <Button variant="ghost" className="w-full" onClick={signOut}>Sign out</Button>
      </div>
    </AppShell>
  );
}
