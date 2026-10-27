import { describe, expect, it } from "vitest";
import { servicePinSchema } from "./service-pin.functions";

describe("service PIN validation", () => {
  it("accepts the requested initial PIN 1234", () => {
    expect(servicePinSchema.safeParse("1234").success).toBe(true);
  });
  it("rejects empty or nonnumeric PINs", () => {
    expect(servicePinSchema.safeParse("").success).toBe(false);
    expect(servicePinSchema.safeParse("abcd").success).toBe(false);
  });
});