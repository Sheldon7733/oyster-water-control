// Shared device model used by every screen. Screens talk only to a
// DeviceService, so swapping demo for a real ESP32/cloud path needs no UI rewrite.

export type DeviceState = "READY" | "RUNNING" | "CLEANING" | "OFFLINE" | "FAULT";
export type CommandKind = "START" | "STOP" | "CLEAN" | "SET_OUTPUT" | "ALL_OFF";
export type CommandStatus = "pending" | "sent" | "confirmed" | "acknowledged" | "rejected" | "expired" | "superseded";

export const OUTPUTS = [
  { key: "ec_pump", label: "EC Pump" },
  { key: "ec_smps", label: "EC SMPS" },
  { key: "polymer_pump", label: "Polymer Dosing Pump" },
  { key: "eo_smps", label: "EO SMPS" },
  { key: "cleaning_pump", label: "Cleaning Pump" },
  { key: "ec_water_solenoid", label: "EC / Water Solenoid" },
  { key: "drain_solenoids", label: "Drain Solenoids" },
] as const;
export type OutputKey = (typeof OUTPUTS)[number]["key"];

export const ALARM_LABELS: Record<string, string> = {
  LOW_POLYMER: "Low polymer level",
  SETTLING_TANK_HIGH_HIGH: "Settling tank high-high level",
  SETTLING_TANK_OVERFLOW: "Settling tank overflow",
  PUMP_FAULT: "Pump fault",
  COMMS_LOST: "Device communication lost",
  OTHER: "Device alarm",
};

export interface Alarm {
  id: string;
  code: string;
  severity: "info" | "warning" | "critical";
  message: string;
  active: boolean;
  raisedAt: string;
  clearedAt: string | null;
}

export interface DeviceCommand {
  id: string;
  command: CommandKind;
  payload: { output?: OutputKey; on?: boolean };
  status: CommandStatus;
  createdAt: string;
  expiresAt: string;
  deviceMessage?: string | null;
}

export interface DeviceSnapshot {
  name: string;
  hardwareId: string;
  firmware: string | null;
  wifiSsid: string | null;
  state: DeviceState;
  runtimeSeconds: number;
  /** "online" only when the device itself reported recently. */
  connection: "online" | "offline" | "never_reported";
  lastSeenAt: string | null;
  /** Local deadline computed from the age of the authenticated controller report. */
  reportExpiresAt?: number;
  bleConnected?: boolean;
  wifiConnected?: boolean | null;
  ip?: string | null;
  rawState?: string | null;
  serviceMode?: boolean | null;
  remoteService?: boolean;
  statusIssue?: string | null;
  /** Outputs as REPORTED by the device. */
  reportedOutputs: Partial<Record<OutputKey, boolean>>;
  eoSmpsEnabled: boolean;
  alarms: Alarm[];
  commands: DeviceCommand[];
}

export interface DeviceService {
  kind: "demo" | "cloud" | "ble";
  load(): Promise<DeviceSnapshot>;
  send(command: CommandKind, payload?: DeviceCommand["payload"], authorization?: { pin: string }): Promise<DeviceCommand>;
  /** BLE only: open the Bluetooth link. Must be triggered by a user tap. */
  connect?(): Promise<void>;
  provisionWifi?(ssid: string, password: string, onStep: (message: string) => void): Promise<void>;
  /** BLE only: securely provision the registered cloud device UUID and token into ESP32 NVS. */
  provisionCloud?(deviceId: string, deviceToken: string, onStep: (message: string) => void): Promise<void>;
  /** BLE only: called when live status arrives or the link drops. Returns an unsubscribe. */
  onUpdate?(cb: () => void): () => void;
  /** Server-verified diagnostic only; never enables control from registration alone. */
  cloudRegistration?(): Promise<import("./cloud-registration").CloudRegistrationStatus>;
}
