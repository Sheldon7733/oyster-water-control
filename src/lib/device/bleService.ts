// Direct Bluetooth control path: the dashboard talks straight to the ESP32 over
// BLE — live status from notifications, commands written to the command
// characteristic. Nothing here fakes connectivity: "online" means a BLE link is
// up AND a status notification arrived recently.
import { connectOyster, type BleLink, type BleStatus } from "./ble";
import { automaticControlsAllowed } from "./commands";
import { checkCloudRegistration } from "./cloud-registration.functions";
import type { Alarm, DeviceCommand, DeviceService, DeviceSnapshot, DeviceState, OutputKey } from "./types";

/** Firmware emits status ~every 2 s; older than this counts as stale. */
export const STATUS_STALE_MS = 6_000;

export const STATE_MAP: Record<string, DeviceState> = {
  READY: "READY",
  FAULT: "FAULT",
  OFFLINE: "OFFLINE",
  STOPPED: "READY",
  STOPPING_DOSING: "READY",
  STOPPING_EO: "READY",
  STOPPING_SMPS: "READY",
  STARTING_PUMP: "RUNNING",
  STARTING_SMPS: "RUNNING",
  STARTING_DOSING: "RUNNING",
  RUNNING: "RUNNING",
  CLEAN_START: "CLEANING",
  CLEAN_WATER_RUNNING: "CLEANING",
  CLEAN_PUMP_RUNNING: "CLEANING",
  CLEAN_DRAINING: "CLEANING",
  CLEAN_DRAIN_OFF_WAIT: "CLEANING",
  CLEAN_COMPLETE: "CLEANING",
};

/** SET_OUTPUT payloads map to the firmware's plain technician command strings. */
export const OUTPUT_COMMANDS: Record<OutputKey, { on: string; off: string }> = {
  ec_pump: { on: "EC_PUMP_ON", off: "EC_PUMP_OFF" },
  ec_smps: { on: "EC_SMPS_ON", off: "EC_SMPS_OFF" },
  polymer_pump: { on: "DOSING_ON", off: "DOSING_OFF" },
  eo_smps: { on: "EO_SMPS_ON", off: "EO_SMPS_OFF" },
  cleaning_pump: { on: "CLEAN_PUMP_ON", off: "CLEAN_PUMP_OFF" },
  ec_water_solenoid: { on: "WATER_VALVE_ON", off: "WATER_VALVE_OFF" },
  drain_solenoids: { on: "DRAIN_VALVES_ON", off: "DRAIN_VALVES_OFF" },
};

function alarmsFromStatus(s: BleStatus): Alarm[] {
  const at = new Date(s.receivedAt).toISOString();
  return [
    {
      id: "polymer_low",
      code: "LOW_POLYMER",
      severity: "warning" as const,
      message: "Polymer level is low. Refill the dosing tank.",
      active: s.polymerLow,
      raisedAt: at,
      clearedAt: s.polymerLow ? null : at,
    },
    {
      id: "settling_tank_high",
      code: "SETTLING_TANK_HIGH_HIGH",
      severity: "critical" as const,
      message: "Settling tank level is high-high. Check drainage.",
      active: s.settlingTankHigh,
      raisedAt: at,
      clearedAt: s.settlingTankHigh ? null : at,
    },
  ].filter((a) => a.active);
}

export function createBleService(connector: () => Promise<BleLink> = connectOyster): DeviceService & { connect(): Promise<void>; isConnected(): boolean } {
  let link: BleLink | null = null;
  let confirmedSsid: string | null = null;
  let listeners: (() => void)[] = [];
  let commands: DeviceCommand[] = [];
  let statusVersion = 0;
  let exitRequest: { command: DeviceCommand; baseline: number; written: boolean } | null = null;
  const notify = () => listeners.forEach((cb) => cb());

  function confirmExit() {
    const s = link?.lastStatus;
    if (exitRequest?.written && statusVersion > exitRequest.baseline && connection() === "online" && s?.serviceMode === false && s.state === "STOPPED") {
      exitRequest.command.status = "confirmed";
      exitRequest.command.deviceMessage = "Fresh status confirms AUTO ready (STOPPED). Individual relay feedback is unavailable.";
      exitRequest = null;
    }
  }

  function connection(now = Date.now()): DeviceSnapshot["connection"] {
    if (!link || !link.connected) return "offline";
    const s = link.lastStatus;
    if (!s) return "never_reported";
    return now - s.receivedAt <= STATUS_STALE_MS ? "online" : "offline";
  }

  return {
    kind: "ble",
    async cloudRegistration() {
      const hardwareId = link?.info.id;
      if (!hardwareId) throw new Error("Connect over Bluetooth before checking cloud registration.");
      return checkCloudRegistration({ data: { hardwareId } });
    },

    /** Must be called from a user tap (browser requires a gesture for pairing). */
    async connect() {
      if (link?.connected) return;
      link = await connector();
      confirmedSsid = null;
      commands = [];
      exitRequest = null;
      link.onStatus(() => { statusVersion += 1; confirmExit(); notify(); });
      link.onDisconnect(() => notify());
      notify();
    },

    async provisionWifi(ssid, password, onStep) {
      if (!link?.connected) throw new Error("Connect over Bluetooth first.");
      await link.sendWifi(ssid, password, onStep);
      confirmedSsid = ssid;
      notify();
    },

    async provisionCloud(deviceId, deviceToken, onStep) {
      if (!link?.connected) throw new Error("Connect over Bluetooth first.");
      await link.sendCloudCredentials(deviceId, deviceToken, onStep);
      notify();
    },

    isConnected: () => !!link?.connected,

    onUpdate(cb) {
      listeners.push(cb);
      return () => {
        listeners = listeners.filter((l) => l !== cb);
      };
    },

    async load(): Promise<DeviceSnapshot> {
      const conn = connection();
      const s = link?.lastStatus ?? null;
      const online = conn === "online";
      return {
        name: link?.info.name ?? "OYSTER Unit",
        hardwareId: link?.info.id ?? "—",
        firmware: link?.info.fw ?? null,
        wifiSsid: online && s?.wifiConnected ? (s.wifiSsid ?? confirmedSsid) : null,
        state: online && s ? (STATE_MAP[s.state] ?? "FAULT") : "OFFLINE",
        runtimeSeconds: s?.runtimeSeconds ?? 0,
        bleConnected: !!link?.connected,
        wifiConnected: online ? s?.wifiConnected ?? null : null,
        ip: online ? s?.ip ?? null : null,
        rawState: online ? s?.state ?? null : null,
        serviceMode: online ? s?.serviceMode ?? null : null,
        statusIssue: link?.statusIssue ?? null,
        connection: conn,
        lastSeenAt: s ? new Date(s.receivedAt).toISOString() : null,
        reportedOutputs: {},
        eoSmpsEnabled: true,
        alarms: online && s ? alarmsFromStatus(s) : [],
        commands: commands.map(c => ({ ...c, payload: { ...c.payload } })),
      };
    },

    async send(command, payload = {}): Promise<DeviceCommand> {
      if (!link || !link.connected) throw new Error("Bluetooth is disconnected. Reconnect to the unit first.");
      if ((command === "START" || command === "CLEAN") && !automaticControlsAllowed(await this.load())) {
        throw new Error("Fresh AUTO status is required. Exit Service Mode with ALL_OFF first.");
      }
      let wire: string;
      if (command === "SET_OUTPUT") {
        const o = payload.output ? OUTPUT_COMMANDS[payload.output] : null;
        if (!o) throw new Error("Unknown output.");
        wire = payload.on ? o.on : o.off;
      } else {
        wire = command; // START / STOP / CLEAN are already the firmware's strings
      }
      const now = new Date().toISOString();
      const c: DeviceCommand = {
        id: crypto.randomUUID(),
        command,
        payload,
        status: "pending",
        createdAt: now,
        expiresAt: now,
        deviceMessage: `Writing "${wire}" over Bluetooth`,
      };
      commands = [...commands.slice(-49), c];
      if (command === "ALL_OFF") exitRequest = { command: c, baseline: statusVersion, written: false };
      try {
        await link.sendCommand(wire);
        c.status = "sent";
        c.deviceMessage = `Sent "${wire}" over Bluetooth — not a device acknowledgement`;
        if (command === "ALL_OFF" && exitRequest?.command === c) { exitRequest.written = true; confirmExit(); }
      } catch (e) {
        c.status = "rejected";
        c.deviceMessage = "Bluetooth write failed; device outcome unknown.";
        if (exitRequest?.command === c) exitRequest = null;
        throw e;
      } finally { notify(); }
      return { ...c };
    },
  };
}
