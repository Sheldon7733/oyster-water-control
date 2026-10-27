import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const servicePinSchema = z.string().regex(/^\d{4,12}$/, "Use 4 to 12 digits.");

export const verifyServicePin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ pin: servicePinSchema }))
  .handler(async ({ data, context }) => {
    const { data: valid, error } = await context.supabase.rpc("verify_service_pin", { _pin: data.pin });
    if (error) throw new Error(error.message);
    if (!valid) throw new Error("Service PIN is incorrect.");
    return { verified: true };
  });

export const changeServicePin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ currentPin: servicePinSchema, newPin: servicePinSchema }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("change_service_pin", { _current_pin: data.currentPin, _new_pin: data.newPin });
    if (error) throw new Error(error.message);
    return { changed: true };
  });