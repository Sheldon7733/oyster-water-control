import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createCloudService } from "./cloud";
import { createBleService } from "./bleService";
import { demoService, resetDemo } from "./demo";
import type { DeviceService, DeviceSnapshot } from "./types";

type Selection = { mode: "none" } | { mode: "demo" } | { mode: "cloud"; id: string } | { mode: "ble" };
const KEY = "oyster.selection";

interface Ctx {
  ready: boolean;
  selection: Selection;
  service: DeviceService | null;
  snapshot: DeviceSnapshot | null;
  error: string | null;
  isDemo: boolean;
  select(s: Selection): void;
  refresh(): Promise<void>;
  /** BLE mode: open the Bluetooth link (call from a user tap). */
  connectBle(): Promise<void>;
  provisionWifi(ssid: string, password: string, onStep: (message: string) => void): Promise<void>;
}

const DeviceCtx = createContext<Ctx | null>(null);

// One BLE service per app session so the link survives route changes.
const bleService = createBleService();

export function DeviceProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState<Selection>({ mode: "none" });
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Restore selection; fall back to the user's first registered device.
  useEffect(() => {
    (async () => {
      let sel: Selection = { mode: "none" };
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) sel = JSON.parse(raw);
      } catch {
        /* ignore */
      }
      if (sel.mode === "none") {
        const { data } = await supabase.from("devices").select("id").order("created_at").limit(1);
        if (data?.[0]) sel = { mode: "cloud", id: data[0].id };
      }
      setSelection(sel);
      setReady(true);
    })();
  }, []);

  const service = useMemo<DeviceService | null>(() => {
    if (selection.mode === "demo") return demoService;
    if (selection.mode === "cloud") return createCloudService(selection.id);
    if (selection.mode === "ble") return bleService;
    return null;
  }, [selection]);

  const refresh = useCallback(async () => {
    if (!service) {
      setSnapshot(null);
      return;
    }
    try {
      setSnapshot(await service.load());
      setError(null);
    } catch (e) {
      // Never leave a previous cloud-online snapshot visible after a failed read.
      if (service.kind === "cloud") setSnapshot(null);
      setError(e instanceof Error ? e.message : "Could not load device.");
    }
  }, [service]);

  useEffect(() => {
    setSnapshot(null);
    void refresh();
    if (!service) return;
    // BLE pushes status notifications; poll only to age out stale status/runtime.
    const off = service.onUpdate?.(() => void refresh());
    const t = setInterval(refresh, service.kind === "demo" ? 1000 : service.kind === "ble" ? 2000 : 3000);
    return () => {
      off?.();
      clearInterval(t);
    };
  }, [service, refresh]);

  const select = useCallback((s: Selection) => {
    if (s.mode === "demo") resetDemo();
    localStorage.setItem(KEY, JSON.stringify(s));
    setSelection(s);
  }, []);

  const connectBle = useCallback(async () => {
    // Select live BLE before pairing, but pair only from this user gesture.
    localStorage.setItem(KEY, JSON.stringify({ mode: "ble" }));
    setSelection({ mode: "ble" });
    await bleService.connect();
    await refresh();
  }, [refresh]);

  const provisionWifi = useCallback(async (ssid: string, password: string, onStep: (message: string) => void) => {
    await bleService.provisionWifi?.(ssid, password, onStep);
    setSnapshot(await bleService.load());
  }, []);

  return (
    <DeviceCtx.Provider
      value={{ ready, selection, service, snapshot, error, isDemo: selection.mode === "demo", select, refresh, connectBle, provisionWifi }}
    >
      {children}
    </DeviceCtx.Provider>
  );
}

export function useDevice() {
  const c = useContext(DeviceCtx);
  if (!c) throw new Error("useDevice outside DeviceProvider");
  return c;
}

export function clearDeviceSelection() {
  localStorage.removeItem(KEY);
}
