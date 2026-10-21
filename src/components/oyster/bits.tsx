import { AlertTriangle, Info, OctagonAlert } from "lucide-react";
import type { Alarm, DeviceState } from "@/lib/device/types";
import { ALARM_LABELS } from "@/lib/device/types";

const stateStyle: Record<DeviceState, string> = {
  READY: "bg-accent text-accent-foreground",
  RUNNING: "bg-success text-success-foreground",
  CLEANING: "bg-secondary text-primary",
  OFFLINE: "bg-muted text-muted-foreground",
  FAULT: "bg-destructive text-destructive-foreground",
};

export function StateBadge({ state }: { state: DeviceState }) {
  return (
    <span className={`inline-flex rounded-full px-4 py-1.5 font-display text-lg font-bold tracking-wider ${stateStyle[state]}`}>
      {state}
    </span>
  );
}

export function AlarmRow({ alarm }: { alarm: Alarm }) {
  const Icon = alarm.severity === "critical" ? OctagonAlert : alarm.severity === "warning" ? AlertTriangle : Info;
  const tone = !alarm.active
    ? "text-muted-foreground"
    : alarm.severity === "critical"
      ? "text-destructive"
      : "text-warning-foreground";
  return (
    <div className="flex gap-3 py-3">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-foreground">{ALARM_LABELS[alarm.code] ?? alarm.code}</p>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${alarm.active ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}
          >
            {alarm.active ? "Active" : "Cleared"}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{alarm.message}</p>
        <p className="mt-1 text-xs text-muted-foreground">{new Date(alarm.raisedAt).toLocaleString()}</p>
      </div>
    </div>
  );
}

export function NoDevice() {
  return null;
}
