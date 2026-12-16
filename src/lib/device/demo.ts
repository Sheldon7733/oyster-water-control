// DEMO ONLY. Simulates an OYSTER unit in browser memory. It never talks to
// hardware, Bluetooth or the cloud.
import { applyStopPriority, COMMAND_TTL_MS } from "./commands";
import type { DeviceCommand, DeviceService, DeviceSnapshot, OutputKey } from "./types";

let store: DeviceSnapshot | null = null;
let runtimeTimer: ReturnType<typeof setInterval> | null = null;

function initial(): DeviceSnapshot {
  const now = Date.now();
  return {
    name: "OYSTER Demo Unit",
    hardwareId: "DEMO-0000",
    firmware: "demo",
    wifiSsid: null,
    state: "READY",
    runtimeSeconds: 0,
    connection: "online",
    serviceMode: false,
    rawState: "STOPPED",
    lastSeenAt: new Date(now).toISOString(),
    reportedOutputs: {
      ec_pump: false,
      ec_smps: false,
      polymer_pump: false,
      eo_smps: false,
      cleaning_pump: false,
      ec_water_solenoid: false,
      drain_solenoids: false,
    },
    eoSmpsEnabled: true,
    alarms: [
      {
        id: "demo-a1",
        code: "LOW_POLYMER",
        severity: "warning",
        message: "Polymer tank below 15%. Refill soon. (simulated)",
        active: true,
        raisedAt: new Date(now - 25 * 60_000).toISOString(),
        clearedAt: null,
      },
      {
        id: "demo-a2",
        code: "SETTLING_TANK_HIGH_HIGH",
        severity: "critical",
        message: "Settling tank reached high-high level. Unit stopped itself. (simulated)",
        active: false,
        raisedAt: new Date(now - 26 * 3600_000).toISOString(),
        clearedAt: new Date(now - 25 * 3600_000).toISOString(),
      },
    ],
    commands: [],
  };
}

function get() {
  if (!store) store = initial();
  return store;
}

function tick() {
  const s = get();
  if (s.state === "RUNNING" || s.state === "CLEANING") s.runtimeSeconds += 1;
  s.lastSeenAt = new Date().toISOString();
}

export const demoService: DeviceService = {
  kind: "demo",
  async load() {
    if (!runtimeTimer) runtimeTimer = setInterval(tick, 1000);
    return structuredClone(get());
  },
  async send(command, payload = {}) {
    const s = get();
    if ((command === "START" || command === "CLEAN") && s.serviceMode !== false) throw new Error("Exit Service Mode first.");
    const now = Date.now();
    const c: DeviceCommand = {
      id: crypto.randomUUID(),
      command,
      payload,
      status: "pending",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + COMMAND_TTL_MS).toISOString(),
    };
    if (command === "SET_OUTPUT" && payload.output === "eo_smps" && payload.on && !s.eoSmpsEnabled) {
      c.status = "rejected";
      c.deviceMessage = "EO SMPS is disabled in this configuration.";
      s.commands = [...s.commands, c];
      return c;
    }
    s.commands = applyStopPriority(s.commands, c);
    // Simulated acknowledgement after a short delay
    setTimeout(() => {
      const st = get();
      const found = st.commands.find((x) => x.id === c.id);
      if (!found || found.status !== "pending") return;
      found.status = "acknowledged";
      found.deviceMessage = "Simulated acknowledgement";
      if (command === "START") st.state = "RUNNING";
      if (command === "CLEAN") st.state = "CLEANING";
      if (command === "STOP") st.state = "READY";
      if (command === "ALL_OFF") {
        st.serviceMode = false;
        st.state = "READY";
        st.rawState = "STOPPED";
        for (const key of Object.keys(st.reportedOutputs) as OutputKey[]) st.reportedOutputs[key] = false;
      }
      if (command === "SET_OUTPUT" && payload.output) {
        st.reportedOutputs[payload.output as OutputKey] = !!payload.on;
        st.serviceMode = Object.values(st.reportedOutputs).some(Boolean);
      }
    }, 1200);
    return c;
  },
};

export function resetDemo() {
  store = null;
}
