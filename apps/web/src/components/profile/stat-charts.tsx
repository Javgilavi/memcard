import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

/*
 * Small single-series charts for the stats page, in plain HTML/CSS.
 * Following the dataviz rules: one accent hue, no legend (the title names the
 * series), bars at most 24px thick with 4px rounded data-ends, text in ink
 * tokens rather than the bar colour, a hover tooltip per bar, and a table
 * view (the keyboard and screen-reader route to every value).
 */

export interface Datum {
  label: string;
  value: number;
  /** Longer text for the tooltip and table; defaults to the label. */
  detail?: string;
  /** The page about it, for the ones in a BarList. */
  href?: string;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="border border-line bg-surface/80 px-4 py-3">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-3xl font-semibold tracking-tight">{value}</dd>
      {hint ? <dd className="mt-0.5 font-mono text-[11px] text-ink-muted">{hint}</dd> : null}
    </div>
  );
}

function TableView({ data, valueHeader }: { data: Datum[]; valueHeader: string }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-ink-muted hover:text-ink">
        {t("stats.showTable")}
      </summary>
      <table className="mt-2 w-full max-w-sm text-left">
        <tbody>
          {data.map((d) => (
            <tr key={d.label} className="border-b border-line">
              <th scope="row" className="py-1 font-normal">
                {d.detail ?? d.label}
              </th>
              <td className="py-1 text-right font-mono" aria-label={valueHeader}>
                {d.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function ChartFrame({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="overflow-x-clip border border-line bg-surface/80 p-4">
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-display font-bold">{title}</span>
        {action}
      </figcaption>
      {children}
    </figure>
  );
}

/** A tooltip shown when the bar is hovered; at the ends it opens inwards so the frame doesn't clip it. */
function Tip({ children, edge }: { children: ReactNode; edge?: "start" | "end" }) {
  const place =
    edge === "start" ? "left-0" : edge === "end" ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <span
      className={`pointer-events-none absolute bottom-full ${place} z-10 mb-1.5 rounded-sm bg-ink px-2 py-1 font-mono text-[11px] whitespace-nowrap text-paper opacity-0 transition group-hover:opacity-100`}
    >
      {children}
    </span>
  );
}

/** Vertical columns over a shared baseline, e.g. games per year. Labels only the tallest. */
export function ColumnChart({
  title,
  data,
  unit,
  action,
}: {
  title: string;
  data: Datum[];
  unit: string;
  /** A link to what the columns count, beside the title. */
  action?: ReactNode;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce(
    (best, d) => (d.value > best.value ? d : best),
    data[0] ?? { label: "", value: 0 },
  );
  return (
    <ChartFrame title={title} action={action}>
      <ul className="flex h-40 items-end gap-1 border-b border-line">
        {data.map((d, i) => (
          <li
            key={d.label}
            aria-label={`${d.detail ?? d.label}: ${d.value} ${unit}`}
            className="group relative flex h-full flex-1 flex-col items-center justify-end"
          >
            <Tip edge={i === 0 ? "start" : i === data.length - 1 ? "end" : undefined}>
              {`${d.detail ?? d.label} · ${d.value} ${unit}`}
            </Tip>
            {d === peak && d.value > 0 ? (
              <span className="mb-1 font-mono text-[11px] text-ink">{compact.format(d.value)}</span>
            ) : null}
            <span
              className="w-full max-w-6 rounded-t-[4px] bg-signal transition-[height] duration-500 group-hover:brightness-110"
              style={{ height: `${(d.value / max) * 85}%`, minHeight: d.value > 0 ? 3 : 0 }}
            />
          </li>
        ))}
      </ul>
      <div className="mt-1 flex gap-1" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 text-center font-mono text-[10px] text-ink-muted">
            {/* Thin out labels when crowded; the tooltip and table carry the rest. */}
            {data.length <= 10 || i % Math.ceil(data.length / 10) === 0 ? d.label : ""}
          </span>
        ))}
      </div>
      <TableView data={data} valueHeader={unit} />
    </ChartFrame>
  );
}

/** Horizontal bars ranked longest first, value at the tip, e.g. top genres. */
export function BarList({ title, data, unit }: { title: string; data: Datum[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ChartFrame title={title}>
      <ul className="space-y-2">
        {data.map((d) => (
          <li
            key={d.label}
            className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm"
          >
            <span className="truncate text-ink-muted" title={d.label}>
              {d.href ? (
                <Link
                  href={d.href}
                  className="underline decoration-line underline-offset-4 hover:text-signal-text hover:decoration-current"
                >
                  {d.label}
                </Link>
              ) : (
                d.label
              )}
            </span>
            <span className="flex items-center gap-2">
              <span
                className="h-3.5 rounded-r-[4px] bg-signal"
                style={{ width: `${Math.max(2, (d.value / max) * 85)}%` }}
                title={`${d.label}: ${d.value} ${unit}`}
              />
              <span className="font-mono text-xs text-ink">{d.value}</span>
            </span>
          </li>
        ))}
      </ul>
      <TableView data={data} valueHeader={unit} />
    </ChartFrame>
  );
}
