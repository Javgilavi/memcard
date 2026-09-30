const LOCALE = "en-GB";

/** Formats an ISO date (YYYY-MM-DD) or Date without shifting across time zones. */
export function formatDate(value: string | Date | null, style: "long" | "short" = "long"): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(`${value}T00:00:00Z`) : value;
  return date.toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  });
}

export function formatYear(value: string | null): string {
  return value ? value.slice(0, 4) : "";
}

export function formatMonth(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

export function formatDayShort(isoDate: string): string {
  return isoDate.slice(8, 10);
}

export function formatMinutes(minutes: number | null): string {
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
