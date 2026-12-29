export type MetricRow = {
  label: string;
  current: number | null;
  previous: number | null;
  suffix?: string;
  scale?: number;
  decimals?: number;
};
export const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );
export const numeric = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
export const fmt = (value: number | null, decimals = 0) =>
  value === null
    ? "—"
    : value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
export const signed = (value: number | null, decimals = 0) =>
  value === null ? "—" : (value > 0 ? "+" : "") + fmt(value, decimals);

export function renderMetrics(rows: MetricRow[]) {
  return `<table><thead><tr><th>Metric</th><th>This week</th><th>Previous week</th><th>Change</th></tr></thead><tbody>${rows
    .map((row) => {
      const scale = row.scale ?? 1;
      const current = row.current === null ? null : row.current * scale;
      const previous = row.previous === null ? null : row.previous * scale;
      const delta =
        current === null || previous === null ? null : current - previous;
      return `<tr><td>${escape(row.label)}</td><td>${fmt(current, row.decimals)}${current === null ? "" : (row.suffix ?? "")}</td><td>${fmt(previous, row.decimals)}${previous === null ? "" : (row.suffix ?? "")}</td><td>${signed(delta, row.decimals)}${delta === null ? "" : row.scale === 100 ? " pp" : (row.suffix ?? "")}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}
