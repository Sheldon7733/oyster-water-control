import { expect, it } from "vitest";
import { createCloudService } from "./cloud";

it("does not queue remote commands for firmware without cloud command delivery", async () => {
  const service = createCloudService("not-a-real-device");
  await expect(service.send("START")).rejects.toThrow("Remote control is not enabled");
  await expect(service.send("ALL_OFF")).rejects.toThrow("Remote control is not enabled");
});