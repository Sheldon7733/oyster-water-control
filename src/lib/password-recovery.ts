import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

let recovery: Session | null = null;
const listeners = new Set<() => void>();

// The auth client consumes the emailed link as the app starts. Capture its
// verified event even if the recovery screen has not yet mounted.
if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") recovery = session;
    else if (event === "SIGNED_OUT" || (recovery && recovery.user.id !== session?.user.id)) recovery = null;
    else return;
    for (const notify of listeners) notify();
  });
}

export function recoverySession() { return recovery; }
export function clearRecovery() { recovery = null; }
export function watchRecovery(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
