import { createFileRoute } from "@tanstack/react-router";
import { AppShell, Card } from "@/components/oyster/AppShell";
import { AlarmRow } from "@/components/oyster/bits";
import { useDevice } from "@/lib/device/context";

export const Route = createFileRoute("/_authenticated/alerts")({
  head: () => ({ meta: [{ title: "Alerts — OYSTER" }, { name: "description", content: "Active and past OYSTER alarms." }, { property: "og:title", content: "Alerts — OYSTER" }, { property: "og:description", content: "Active and past OYSTER alarms." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Alerts,
});

function Alerts() {
  const { snapshot, service } = useDevice();
  const alarms = snapshot?.alarms ?? [];
  const active = alarms.filter((a) => a.active);
  const past = alarms.filter((a) => !a.active);
  return (
    <AppShell title="Alerts">
      {!service && <Card><p className="text-sm text-muted-foreground">Connect a device to see its alarms.</p></Card>}
      {service && (
        <>
          <Card>
            <h2 className="font-bold text-primary">Active ({active.length})</h2>
            {active.length ? active.map((a) => <AlarmRow key={a.id} alarm={a} />) : <p className="py-3 text-sm text-muted-foreground">Nothing needs attention.</p>}
          </Card>
          <Card className="mt-4">
            <h2 className="font-bold text-primary">History</h2>
            {past.length ? past.map((a) => <AlarmRow key={a.id} alarm={a} />) : <p className="py-3 text-sm text-muted-foreground">No past alarms.</p>}
          </Card>
        </>
      )}
    </AppShell>
  );
}
