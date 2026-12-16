import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createCloudService, claimReleasedUnit, listCloudDevices, registerCloudDevice, rotateCloudDeviceToken } from "./cloud";
import { createBleService } from "./bleService";
import { demoService, resetDemo } from "./demo";
import type { DeviceService, DeviceSnapshot } from "./types";
import type { CloudRegistrationStatus } from "./cloud-registration";
import { CloudCredentialRetry, matchingOwnedDevice, waitingRefreshDelay, type OwnedCloudDevice } from "./cloud-workflows";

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
  setupRemote(onStep: (message: string) => void): Promise<void>;
  provisionWifi(ssid: string, password: string, onStep: (message: string) => void): Promise<void>;
  ownedCloudDevices: OwnedCloudDevice[];
  cloudListError: string | null;
  reloadCloudDevices(): Promise<OwnedCloudDevice[]>;
  useWifiControl(deviceId: string): Promise<void>;
  checkCloud(): Promise<{ hardwareId: string; device: OwnedCloudDevice | null; status: CloudRegistrationStatus }>;
  cloudProvisioning: { hardwareId: string; id: string; saved: boolean } | null;
  provisionCloudCredentials(action: "register" | "rotate" | "retry", onStep: (message: string) => void): Promise<void>;
}

const DeviceCtx = createContext<Ctx | null>(null);

// One BLE service per app session so the link survives route changes.
const bleService = createBleService();

export function DeviceProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState<Selection>({ mode: "none" });
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ownedCloudDevices, setOwnedCloudDevices] = useState<OwnedCloudDevice[]>([]);
  const [cloudListError, setCloudListError] = useState<string | null>(null);
  const [credentials] = useState(() => new CloudCredentialRetry());
  const [cloudProvisioning, setCloudProvisioning] = useState<Ctx["cloudProvisioning"]>(null);
  const selectionRef = useRef<Selection>(selection);
  const snapshotRef = useRef<DeviceSnapshot | null>(null);
  const refreshVersion = useRef(0);

  const reloadCloudDevices = useCallback(async () => {
    try {
      const devices = await listCloudDevices();
      setOwnedCloudDevices(devices); setCloudListError(null);
      return devices;
    } catch (e) {
      setOwnedCloudDevices([]);
      const message = e instanceof Error ? e.message : "Could not load your registered Wi-Fi units.";
      setCloudListError(message);
      throw new Error(message);
    }
  }, []);

  // Restore only an owner-verified cloud UUID. BLE is never auto-paired or auto-switched.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let sel: Selection = { mode: "none" };
      let hasSavedSelection = false;
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          hasSavedSelection = true;
          const stored = JSON.parse(raw);
          if (stored.mode === "ble" || stored.mode === "demo" || stored.mode === "none") sel = { mode: stored.mode };
          else if (stored.mode === "cloud" && typeof stored.id === "string") sel = { mode: "cloud", id: stored.id };
        }
      } catch {
        /* ignore */
      }
      try {
        const devices = await reloadCloudDevices();
        if (sel.mode === "cloud" && !devices.some(d => sel.mode === "cloud" && d.id === sel.id)) sel = { mode: "none" };
        const onlyDevice = devices.length === 1 ? devices[0] : undefined;
        if (!hasSavedSelection && onlyDevice) sel = { mode: "cloud", id: onlyDevice.id };
      } catch { if (sel.mode === "cloud") sel = { mode: "none" }; }
      if (cancelled) return;
      selectionRef.current = sel;
      setSelection(sel);
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [reloadCloudDevices]);

  const service = useMemo<DeviceService | null>(() => {
    if (selection.mode === "demo") return demoService;
    if (selection.mode === "cloud") return createCloudService(selection.id);
    if (selection.mode === "ble") return bleService;
    return null;
  }, [selection]);

  const refresh = useCallback(async () => {
    const selected = selectionRef.current;
    const version = ++refreshVersion.current;
    if (!service) {
      snapshotRef.current = null;
      setSnapshot(null);
      return;
    }
    try {
      const next = await service.load();
      if (selectionRef.current !== selected || version !== refreshVersion.current) return;
      snapshotRef.current = next;
      setSnapshot(next);
      setError(null);
    } catch (e) {
      // Never leave a previous cloud-online snapshot visible after a failed read.
      if (selectionRef.current !== selected || version !== refreshVersion.current) return;
      if (service.kind === "cloud") { snapshotRef.current = null; setSnapshot(null); }
      setError(e instanceof Error ? e.message : "Could not load device.");
    }
  }, [service]);

  useEffect(() => {
    snapshotRef.current = null;
    setSnapshot(null);
    if (!service) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waitingStarted: number | null = null;
    let polling = false;
    let wakePending = false;
    let fastUntil = 0;
    let recoveryDelay = 500;
    const poll = async () => {
      if (polling) { wakePending = true; return; }
      polling = true;
      await refresh();
      polling = false;
      if (cancelled) return;
      const commands = snapshotRef.current?.commands ?? [];
      const pending = commands.some(c => c.status === "pending" && Date.parse(c.expiresAt) > Date.now());
      if (pending && waitingStarted === null) waitingStarted = Date.now();
      if (!pending) waitingStarted = null;
      const delay = service.kind === "cloud" ? waitingRefreshDelay(commands, waitingStarted ?? Date.now()) : service.kind === "demo" ? 1000 : 2000;
      let next = Date.now() < fastUntil ? Math.min(delay, 450) : delay;
      if (service.kind === "cloud") {
        const latest = snapshotRef.current;
        if (latest?.connection === "online") {
          recoveryDelay = 500;
          // Request another heartbeat before the current one ages out.
          const remaining = (latest.reportExpiresAt ?? Infinity) - Date.now();
          next = Math.min(next, Math.max(750, remaining - 3500));
        } else {
          next = Math.min(next, recoveryDelay);
          recoveryDelay = Math.min(5000, recoveryDelay * 2);
        }
      }
      if (wakePending) next = 0;
      wakePending = false;
      timer = setTimeout(() => void poll(), next);
    };
    void poll();
    // BLE pushes status notifications; poll only to age out stale status/runtime.
    const off = service.onUpdate?.(() => {
      if (service.kind !== "cloud") { void refresh(); return; }
      // Acknowledgement can precede the following controller state report.
      fastUntil = Date.now() + 6000;
      clearTimeout(timer);
      void poll();
    });
    function resume() {
      if (service?.kind !== "cloud" || document.hidden || navigator.onLine === false) return;
      clearTimeout(timer);
      void poll();
    }
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      cancelled = true;
      off?.();
      clearTimeout(timer);
    };
  }, [service, refresh]);

  // Age the display independently of the next HTTP request. A stalled request,
  // lost phone connection or suspended background tab cannot renew a heartbeat.
  useEffect(() => {
    if (service?.kind !== "cloud" || snapshot?.connection !== "online" || !snapshot.reportExpiresAt) return;
    const current = snapshot;
    const deadline = snapshot.reportExpiresAt;
    function expire() {
      if (snapshotRef.current !== current) return;
      const offline: DeviceSnapshot = { ...current, connection: "offline", state: "OFFLINE", wifiConnected: null };
      snapshotRef.current = offline;
      setSnapshot(offline);
    }
    function check() {
      if (navigator.onLine === false || Date.now() >= deadline) expire();
    }
    const timer = setTimeout(expire, Math.max(0, deadline - Date.now()));
    window.addEventListener("offline", expire);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("offline", expire);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [service, snapshot]);

  const select = useCallback((s: Selection) => {
    if (s.mode === "demo") resetDemo();
    localStorage.setItem(KEY, JSON.stringify(s));
    selectionRef.current = s;
    refreshVersion.current += 1;
    snapshotRef.current = null;
    setSnapshot(null); setError(null);
    setSelection(s);
  }, []);

  const useWifiControl = useCallback(async (deviceId: string) => {
    const devices = await reloadCloudDevices();
    if (!devices.some(d => d.id === deviceId)) throw new Error("This Wi-Fi unit is not registered to your signed-in account.");
    select({ mode: "cloud", id: deviceId });
  }, [reloadCloudDevices, select]);

  const checkCloud = useCallback(async () => {
    if (!service) throw new Error("Select a unit first.");
    const current = await service.load();
    const devices = await reloadCloudDevices();
    const matching = matchingOwnedDevice(devices, current.hardwareId);
    if (!matching) return { hardwareId: current.hardwareId, device: null, status: {
      identityVerified: true, accountDevice: "not_registered" as const, externalRegistration: "unverified" as const,
      telemetry: "never_reported" as const, lastSeenAt: null, remoteEnabled: false,
      blockers: ["No matching unit is registered to your signed-in account."],
    } };
    const checked = await createCloudService(matching.id).cloudRegistration?.();
    if (!checked || checked.accountDevice !== "registered") throw new Error(checked?.blockers.join(" ") || "Could not verify this Wi-Fi unit.");
    return { hardwareId: current.hardwareId, device: matching, status: checked };
  }, [service, reloadCloudDevices]);

  const provisionCloudCredentials = useCallback(async (action: "register" | "rotate" | "retry", onStep: (message: string) => void) => {
    if (selectionRef.current.mode !== "ble") throw new Error("Connect to the ESP32 over Bluetooth before provisioning.");
    const current = await bleService.load();
    if (!current.bleConnected || !/^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(current.hardwareId)) throw new Error("Connect to an ESP32 with a stable hardware ID first.");
    if (action !== "retry") {
      try {
        const result = action === "register" ? await registerCloudDevice(current.hardwareId, current.name) : await rotateCloudDeviceToken(current.hardwareId);
        credentials.save(current.hardwareId, result);
        setCloudProvisioning({ hardwareId: current.hardwareId, id: result.device.id, saved: false });
      } catch (e) {
        if (e instanceof Error && e.message.includes("already registered")) throw new Error("This ESP32 is already registered. Use Rotate token and provision.");
        throw new Error("Cloud registration or token rotation failed. Check your account and retry.");
      }
    }
    if (selectionRef.current.mode !== "ble") throw new Error("Return to Bluetooth control on the same ESP32 to retry.");
    await credentials.send(bleService, onStep);
    setCloudProvisioning(previous => previous ? { ...previous, saved: true } : null);
    void reloadCloudDevices().catch(() => {});
  }, [credentials, reloadCloudDevices]);

  const connectBle = useCallback(async () => {
    // Select live BLE before pairing, but pair only from this user gesture.
    select({ mode: "ble" });
    await bleService.connect();
    if (selectionRef.current.mode === "ble") {
      const next = await bleService.load();
      snapshotRef.current = next; setSnapshot(next);
    }
  }, [select]);

  const provisionWifi = useCallback(async (ssid: string, password: string, onStep: (message: string) => void) => {
    if (selectionRef.current.mode !== "ble" || !bleService.provisionWifi) throw new Error("Pair your unit over Bluetooth first.");
    await bleService.provisionWifi(ssid, password, onStep);
    if (selectionRef.current.mode === "ble") setSnapshot(await bleService.load());
  }, []);

  const setupRemote = useCallback(async (onStep: (message: string) => void) => {
    if (selectionRef.current.mode !== "ble") throw new Error("Pair your unit over Bluetooth first.");
    const current = await bleService.load();
    if (!current.bleConnected || !/^OYSTER-ESP32-[A-Fa-f0-9]{6,16}$/.test(current.hardwareId)) throw new Error("Pair a valid OYSTER unit first.");
    onStep("Connecting your unit to your account…");
    const existing = matchingOwnedDevice(await reloadCloudDevices(), current.hardwareId);
    // Retry a credential write from this session before considering registration.
    if (credentials.device?.hardwareId === current.hardwareId) await provisionCloudCredentials("retry", onStep);
    else if (!existing && !(await claimReleasedUnit(current.hardwareId))) {
      const result = await registerCloudDevice(current.hardwareId, current.name).catch((error: unknown) => {
        if (error instanceof Error && /already registered/i.test(error.message)) throw new Error("This unit is linked to another account. On this browser, sign in to the original account and choose Sign out & transfer unit in Settings, then pair again.");
        throw error;
      });
      credentials.save(current.hardwareId, result);
      setCloudProvisioning({ hardwareId: current.hardwareId, id: result.device.id, saved: false });
      await provisionCloudCredentials("retry", onStep);
    }
    const matching = matchingOwnedDevice(await reloadCloudDevices(), current.hardwareId);
    if (!matching) throw new Error("Your unit could not be linked. Try again.");
    if (selectionRef.current.mode !== "ble" || (await bleService.load()).hardwareId !== current.hardwareId) throw new Error("The selected unit changed during setup.");
    onStep("Unit linked. Waiting for its first online report…");
    await useWifiControl(matching.id);
  }, [credentials, provisionCloudCredentials, reloadCloudDevices, useWifiControl]);

  return (
    <DeviceCtx.Provider
      value={{ ready, selection, service, snapshot, error, isDemo: selection.mode === "demo", select, refresh, connectBle, provisionWifi, setupRemote,
        ownedCloudDevices, cloudListError, reloadCloudDevices, useWifiControl, checkCloud, cloudProvisioning, provisionCloudCredentials }}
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
