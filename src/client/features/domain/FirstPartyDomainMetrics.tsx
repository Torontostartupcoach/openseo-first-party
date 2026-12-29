import type { ReactNode } from "react";
export function fmt(value: unknown, decimals = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("en-US", { maximumFractionDigits: decimals })
    : "—";
}
export function Metric({
  label,
  value,
  previous,
}: {
  label: string;
  value: ReactNode;
  previous?: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-lg border p-3">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {previous !== undefined && (
        <div className="text-xs text-muted-foreground">
          Previous: {previous}
        </div>
      )}
    </div>
  );
}
export function Metrics({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">{children}</div>
  );
}
