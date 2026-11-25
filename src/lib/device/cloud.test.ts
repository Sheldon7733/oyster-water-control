import { beforeEach, expect, it, vi } from "vitest";
import { createCloudService } from "./cloud";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: "test-token" } }, error: null })) } } }));
const request = vi.fn();
beforeEach(() => { vi.stubGlobal("fetch", request); request.mockReset(); });
function status(age: number | null = 0, state = "READY", commands: unknown[] = []) {
  return { device: { id: "device", name: "OYSTER", hardware_id: "ESP32", eo_smps_enabled: false }, status: age === null ? null : { state, runtime_seconds: 123, outputs: {}, last_seen_at: new Date(Date.now() - age).toISOString() }, alarms: [], commands };
}
function respond(body: unknown) { return { ok: true, json: async () => body }; }
function queued(command: string) { return { id: "command", command, payload: {}, status: "pending", created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 60_000).toISOString(), device_message: null }; }

it.each(["START", "STOP", "CLEAN"] as const)("queues %s with live READY telemetry without claiming acknowledgement", async command => {
  request.mockResolvedValueOnce(respond(status())).mockResolvedValueOnce(respond({ command: queued(command) }));
  expect(await createCloudService("device").send(command)).toMatchObject({ command, status: "pending" });
  expect(request.mock.calls[1]?.[1]).toMatchObject({ method: "POST", body: JSON.stringify({ command, payload: {} }) });
});
it.each(["START", "STOP", "CLEAN"] as const)("refuses %s with stale or missing telemetry", async command => {
  for (const age of [90_001, null]) {
    request.mockReset().mockResolvedValue(respond(status(age)));
    await expect(createCloudService("device").send(command)).rejects.toThrow("last 90 seconds");
    expect(request).toHaveBeenCalledTimes(1);
  }
});
it.each(["READY", "RUNNING", "CLEANING", "FAULT", "OFFLINE"])("allows STOP in live %s state", async state => {
  request.mockResolvedValueOnce(respond(status(0, state, [queued("STOP")]))).mockResolvedValueOnce(respond({ command: queued("STOP") }));
  expect((await createCloudService("device").send("STOP")).status).toBe("pending");
});
it.each(["START", "CLEAN"] as const)("refuses %s while not READY or same command is pending", async command => {
  for (const data of [status(0, "RUNNING"), status(0, "READY", [queued(command)])]) {
    request.mockReset().mockResolvedValue(respond(data));
    await expect(createCloudService("device").send(command)).rejects.toThrow("READY");
    expect(request).toHaveBeenCalledTimes(1);
  }
});
it.each(["SET_OUTPUT", "ALL_OFF"] as const)("rejects cloud %s without a PIN or any request", async command => {
  await expect(createCloudService("device").send(command)).rejects.toThrow("A technician Service PIN is required");
  expect(request).not.toHaveBeenCalled();
});
it.each([0, 90_001, null])("enables registration remote control only for live telemetry (age %s)", async age => {
  request.mockResolvedValue(respond(status(age)));
  expect(await createCloudService("device").cloudRegistration?.()).toMatchObject({ remoteEnabled: age === 0 });
});
it("keeps remote disabled when the status request fails", async () => {
  request.mockRejectedValue(new Error("Status unavailable"));
  expect(await createCloudService("device").cloudRegistration?.()).toMatchObject({ remoteEnabled: false });
});
it("retains a newly queued command until the server reads it back", async () => {
  const service = createCloudService("device");
  request.mockResolvedValueOnce(respond(status())).mockResolvedValueOnce(respond({ command: queued("START") })).mockResolvedValueOnce(respond(status()));
  await service.send("START");
  expect((await service.load()).commands).toMatchObject([{ id: "command", status: "pending" }]);
});
it.each(["acknowledged", "rejected", "expired", "superseded"])("reads actual %s status and device message from the server", async outcome => {
  const service = createCloudService("device");
  request.mockResolvedValueOnce(respond(status())).mockResolvedValueOnce(respond({ command: queued("START") })).mockResolvedValueOnce(respond(status(0, "READY", [{ ...queued("START"), status: outcome, device_message: "Firmware outcome" }])));
  await service.send("START");
  expect((await service.load()).commands).toMatchObject([{ id: "command", status: outcome, deviceMessage: "Firmware outcome" }]);
});

it("queues a technician command with a PIN separately from the command payload", async () => {
  const data = status();
  request.mockResolvedValueOnce(respond({...data, status: {...data.status, remote_service: true, raw_state: "STOPPED", service_mode: false}})).mockResolvedValueOnce(respond({command: queued("SET_OUTPUT")}));
  await createCloudService("device").send("SET_OUTPUT", {output:"ec_pump", on:true}, {pin:"1234"});
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({command:"SET_OUTPUT",payload:{output:"ec_pump",on:true},pin:"1234"});
});
it("refuses manual commands on older firmware even with a PIN", async () => {
  request.mockResolvedValue(respond(status()));
  await expect(createCloudService("device").send("ALL_OFF", {}, {pin:"1234"})).rejects.toThrow("compatible firmware");
  expect(request).toHaveBeenCalledTimes(1);
});
