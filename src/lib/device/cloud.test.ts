import { expect, it, vi } from "vitest";
import { createCloudService } from "./cloud";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));

it("does not queue remote commands for firmware without cloud command delivery", async () => {
  const service = createCloudService("not-a-real-device");
  await expect(service.send("START")).rejects.toThrow("Remote control is not enabled");
  await expect(service.send("ALL_OFF")).rejects.toThrow("Remote control is not enabled");
});

it("never writes any remote command while the external bridge is unverified", async () => {
  const database = vi.spyOn(supabase, "from");
  const service = createCloudService("not-a-real-device");
  for (const command of ["START", "STOP", "CLEAN", "ALL_OFF", "SET_OUTPUT"] as const) {
    await expect(service.send(command, { output: "eo_smps", on: true })).rejects.toThrow("Remote control is not enabled");
  }
  expect(database).not.toHaveBeenCalled();
  database.mockRestore();
});