import { onlyYear } from "@memcard/core/release-dates";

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

/** A release date as far as it's known: "5 March 2027", or "2027". */
export function formatRelease(isoDate: string, style: "long" | "short" = "long"): string {
  return onlyYear(isoDate) ? formatYear(isoDate) : formatDate(isoDate, style);
}

export function formatMonth(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

/** "4 January", for something soon enough not to need its year. */
export function formatDay(date: Date): string {
  return date.toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "long" });
}

/** "January", for 1. */
export function formatMonthName(month: number): string {
  return new Date(Date.UTC(2000, month - 1, 1)).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    month: "long",
  });
}

/** "Jan", or "Jan 2027" with its year. */
export function formatMonthShort(month: string, withYear: boolean): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** "Thu", or in full "Thursday 7 January". */
export function formatWeekday(isoDate: string, style: "long" | "short"): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    weekday: style,
    ...(style === "long" ? { day: "numeric", month: "long" } : {}),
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

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "in 11 days", "tomorrow": how far a date is from another. */
export function formatDaysAhead(isoDate: string, from: string): string {
  return RELATIVE.format(Math.round((Date.parse(isoDate) - Date.parse(from)) / 86_400_000), "day");
}

/** "3 hours ago", "yesterday", then a plain date after a week. */
export function formatRelative(date: Date, now = new Date()): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return RELATIVE.format(0, "second");
  if (abs < 3600) return RELATIVE.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return RELATIVE.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86_400) return RELATIVE.format(Math.round(seconds / 86_400), "day");
  return formatDate(date, "short");
}
