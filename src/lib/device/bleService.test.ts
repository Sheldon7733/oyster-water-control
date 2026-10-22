import { describe, expect, it } from "vitest";
import { OUTPUT_COMMANDS, STATE_MAP } from "./bleService";
import { OUTPUTS } from "./types";

describe("firmware state mapping", () => {
  it("maps run-phase states to RUNNING", () => {
    for (const s of ["RUNNING", "STARTING_PUMP", "STARTING_SMPS", "STARTING_DOSING"]) {
      expect(STATE_MAP[s]).toBe("RUNNING");
    }
  });

  it("maps clean-phase states to CLEANING", () => {
    for (const s of ["CLEAN_START", "CLEAN_WATER_RUNNING", "CLEAN_PUMP_RUNNING", "CLEAN_DRAINING", "CLEAN_DRAIN_OFF_WAIT", "CLEAN_COMPLETE"]) {
      expect(STATE_MAP[s]).toBe("CLEANING");
    }
  });

  it("maps stopped/stopping states to READY", () => {
    for (const s of ["STOPPED", "STOPPING_DOSING", "STOPPING_EO", "STOPPING_SMPS"]) {
      expect(STATE_MAP[s]).toBe("READY");
    }
  });
});

describe("technician command strings", () => {
  it("covers every output with the firmware's ON/OFF strings", () => {
    expect(Object.keys(OUTPUT_COMMANDS).sort()).toEqual(OUTPUTS.map((o) => o.key).sort());
    expect(OUTPUT_COMMANDS.ec_pump).toEqual({ on: "EC_PUMP_ON", off: "EC_PUMP_OFF" });
    expect(OUTPUT_COMMANDS.polymer_pump).toEqual({ on: "DOSING_ON", off: "DOSING_OFF" });
    expect(OUTPUT_COMMANDS.ec_water_solenoid).toEqual({ on: "WATER_VALVE_ON", off: "WATER_VALVE_OFF" });
    expect(OUTPUT_COMMANDS.drain_solenoids).toEqual({ on: "DRAIN_VALVES_ON", off: "DRAIN_VALVES_OFF" });
  });
});
