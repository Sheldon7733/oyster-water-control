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
  for (const age of [15_001, null]) {
    request.mockReset().mockResolvedValue(respond(status(age)));
    await expect(createCloudService("device").send(command)).rejects.toThrow("last 15 seconds");
    expect(request).toHaveBeenCalledTimes(1);
  }
});
it.each(["READY", "RUNNING", "CLEANING", "FAULT"])("allows STOP in live %s state", async state => {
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
it.each([0, 15_001, null])("enables registration remote control only for live telemetry (age %s)", async age => {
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

it("queues an owner command without a separate PIN", async () => {
  const data = status();
  request.mockResolvedValueOnce(respond({...data, status: {...data.status, remote_service: true, raw_state: "STOPPED", service_mode: false}})).mockResolvedValueOnce(respond({command: queued("SET_OUTPUT")}));
  await createCloudService("device").send("SET_OUTPUT", {output:"ec_pump", on:true});
  expect(JSON.parse(request.mock.calls[1]?.[1]?.body ?? "")).toEqual({command:"SET_OUTPUT",payload:{output:"ec_pump",on:true}});
});
it("refuses manual commands on older firmware without capability", async () => {
  request.mockResolvedValue(respond(status()));
  await expect(createCloudService("device").send("ALL_OFF", {}, {pin:"1234"})).rejects.toThrow("compatible firmware");
  expect(request).toHaveBeenCalledTimes(1);
});

it("refuses commands and keeps the last Wi-Fi name when the controller reports OFFLINE", async () => {
  const previous = status(0, "OFFLINE");
  request.mockResolvedValue(respond({...previous, device: {...previous.device, wifi_ssid: "Plant Wi-Fi"}}));
  const service = createCloudService("device");
  expect(await service.load()).toMatchObject({connection: "offline", wifiConnected: null, wifiSsid: "Plant Wi-Fi"});
  await expect(service.send("START")).rejects.toThrow();
  expect(request.mock.calls.every(call => call[1]?.method !== "POST")).toBe(true);
});
it("uses the server's report age even when the phone clock is behind", async () => {
  const previous = status();
  request.mockResolvedValue(respond({...previous, server_time: new Date(Date.now() + 20_000).toISOString()}));
  expect(await createCloudService("device").load()).toMatchObject({connection: "offline", wifiConnected: null});
});

it("uses one status read for display and immediate command submission", async () => {
  const service = createCloudService("device");
  request.mockResolvedValueOnce(respond(status(500))).mockResolvedValueOnce(respond({ command: queued("START") }));
  const displayRead = service.load();
  await service.send("START");
  await displayRead;
  expect(request.mock.calls.map(call => call[1]?.method ?? "GET")).toEqual(["GET", "POST"]);
});

it("rechecks an older display read and refuses a now-offline unit", async () => {
  vi.useFakeTimers();
  try {
    const service = createCloudService("device");
    request.mockResolvedValueOnce(respond(status(500))).mockResolvedValueOnce(respond(status(null)));
    await service.load();
    vi.advanceTimersByTime(2_001);
    await expect(service.send("START")).rejects.toThrow();
    expect(request.mock.calls.map(call => call[1]?.method ?? "GET")).toEqual(["GET", "GET"]);
  } finally { vi.useRealTimers(); }
});

it("refuses an expired heartbeat even if the display just loaded", async () => {
  vi.useFakeTimers();
  try {
    const service = createCloudService("device");
    request.mockResolvedValueOnce(respond(status(14_900)));
    await service.load();
    vi.advanceTimersByTime(101);
    await expect(service.send("START")).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});

it("accepts a heartbeat recorded while the phone request is in flight without extending its lifetime", async () => {
  vi.useFakeTimers();
  try {
    const start = Date.now();
    request.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(800);
      return respond(status(100));
    });
    const unit = await createCloudService("device").load();
    expect(unit.connection).toBe("online");
    expect(unit.reportExpiresAt).toBe(start + 700 + 15_000);
  } finally { vi.useRealTimers(); }
});

it("recovers a transient status error without sending a command", async () => {
  request.mockResolvedValueOnce({ok:false, status:503, json:async () => ({})})
    .mockResolvedValueOnce(respond(status(300)));
  expect((await createCloudService("device").load()).connection).toBe("online");
  expect(request.mock.calls.map(call => call[1].method ?? "GET")).toEqual(["GET", "GET"]);
});

it("never retries an ambiguous command POST", async () => {
  request.mockResolvedValueOnce(respond(status(300))).mockRejectedValueOnce(new TypeError("lost response"));
  await expect(createCloudService("device").send("START")).rejects.toThrow("lost response");
  expect(request).toHaveBeenCalledTimes(2);
});
