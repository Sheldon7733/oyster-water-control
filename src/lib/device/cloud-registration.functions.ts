import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { telemetryState, type CloudRegistrationStatus } from "./cloud-registration";

// Diagnostic only: never forwards a user token, device secret, or command to the external project.
export const checkCloudRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ hardwareId: z.string().trim().min(1).max(128) }))
  .handler(async ({ data, context }): Promise<CloudRegistrationStatus> => {
    const { data: identity, error: identityError } = await context.supabase.auth.getUser();
    if (identityError || identity.user?.id !== context.userId) throw new Error("Sign in again to verify cloud registration.");
    const { data: device, error } = await context.supabase.from("devices")
      .select("id").eq("owner_id", context.userId).eq("hardware_id", data.hardwareId).maybeSingle();
    if (error) throw new Error("Cloud registration could not be read. Try again later.");
    let lastSeenAt: string | null = null;
    if (device) {
      const { data: status, error: statusError } = await context.supabase.from("device_status")
        .select("last_seen_at").eq("device_id", device.id).maybeSingle();
      if (statusError) throw new Error("Cloud telemetry could not be read. Remote control remains disabled.");
      lastSeenAt = status?.last_seen_at ?? null;
    }
    return {
      identityVerified: true,
      accountDevice: device ? "registered" : "not_registered",
      externalRegistration: "unverified",
      telemetry: telemetryState(lastSeenAt),
      lastSeenAt,
      remoteEnabled: false,
      blockers: [
        "External device registration and account ownership mapping are not verified.",
        "The external API's app-registration, command and acknowledgement contract is required.",
        "A server-only bridge credential or external trust configuration for Lovable Cloud identity is required.",
        "Firmware telemetry, command polling and acknowledgements must be verified before remote control can be enabled.",
      ],
    };
  });