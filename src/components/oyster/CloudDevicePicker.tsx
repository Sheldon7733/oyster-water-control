import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Wifi, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDevice } from "@/lib/device/context";

export function CloudDevicePicker() {
  const { ownedCloudDevices, cloudListError, reloadCloudDevices, useWifiControl, selection } = useDevice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  async function choose(id: string) {
    setBusy(true); setError("");
    try { await useWifiControl(id); await navigate({ to: "/home" }); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not open this Wi-Fi unit."); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 border-t pt-4" aria-label="Your devices">
    <h2 className="font-bold text-primary">Your Wi-Fi units</h2>
    {ownedCloudDevices.length === 0 && !cloudListError && <p className="mt-2 text-sm text-muted-foreground">No linked units found. Connect a new unit or ask its owner to share access.</p>}
    {ownedCloudDevices.map(d => <div key={d.id} className="border-b py-3 last:border-0">
      <p className="font-semibold">{d.name}</p>
      <p className="break-all text-xs text-muted-foreground">{d.hardware_id}{d.access === "shared" ? " · Shared access" : d.access === "owner" ? " · Owner" : ""}</p>
      {d.wifi_ssid && <p className="text-xs text-muted-foreground">Last reported Wi-Fi: {d.wifi_ssid}</p>}
      <Button className="mt-2 w-full" variant="outline" disabled={busy || (selection.mode === "cloud" && selection.id === d.id)} onClick={() => void choose(d.id)}>
        <Wifi className="mr-2 h-4 w-4" />{selection.mode === "cloud" && selection.id === d.id ? "Remote Control selected" : "Remote Control"}
      </Button>
    </div>)}
    <Button variant="ghost" className="mt-2 w-full" disabled={busy} onClick={async () => {
      setBusy(true); setError("");
      try { await reloadCloudDevices(); } catch { /* context displays read errors */ } finally { setBusy(false); }
    }}><RefreshCw className="mr-2 h-4 w-4" />{busy ? "Loading…" : "Refresh devices"}</Button>
    {(error || cloudListError) && <p role="alert" className="mt-2 text-sm text-destructive">{error || cloudListError}</p>}
  </section>;
}