import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { DeviceProvider } from "@/lib/device/context";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { accountId: data.user.id };
  },
  component: AuthenticatedDevice,
});

function AuthenticatedDevice() {
  const { accountId } = Route.useRouteContext();
  return <DeviceProvider key={accountId}><Outlet /></DeviceProvider>;
}
