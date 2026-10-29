import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/oyster/Logo";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OYSTER — Greywater Recycling Controller" },
      { name: "description", content: "Sign in to monitor and control your OYSTER greywater recycling unit." },
      { property: "og:title", content: "OYSTER — Greywater Recycling Controller" },
      { property: "og:description", content: "Monitor and control your OYSTER greywater recycling unit from your phone." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Welcome,
});

function Welcome() {
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/home", replace: true });
    });
  }, [navigate]);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-between px-6 py-12">
      <div className="mt-16 flex flex-col items-center text-center">
        <Logo size="lg" />
        <p className="mt-8 max-w-xs text-muted-foreground">
          Recycle household greywater safely. Check your unit, start and stop cycles, and see alerts.
        </p>
      </div>
      <div className="space-y-3">
        <Button asChild size="lg" className="w-full">
          <Link to="/auth">Sign in</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="w-full">
          <Link to="/auth" search={{ mode: "signup" }}>
            Create account
          </Link>
        </Button>
      </div>
    </div>
  );
}
