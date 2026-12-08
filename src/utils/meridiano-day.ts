/**
 * A Meridiano Day is the calendar day in Sao Paulo, which is the day the API
 * resolves a date string to. The zone is named, never an offset, so a Brazilian
 * DST decision changes nothing here. Anything that needs "today" as the user
 * and the API both mean it reads it from this module, never from the browser
 * zone or from `toISOString`.
 */
import { format } from "date-fns";

const MERIDIANO_ZONE = "America/Sao_Paulo";

const wallClockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: MERIDIANO_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

type WallClockPart = "year" | "month" | "day" | "hour" | "minute" | "second";

/** The Sao Paulo wall-clock fields `instant` falls on, each already zero padded. */
function wallClockParts(instant: Date): Record<WallClockPart, string> {
  const parts = wallClockFormat.formatToParts(instant);
  const part = (type: WallClockPart) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
    second: part("second"),
  };
}

/** Noon on the given calendar day as a local `Date`, clear of any local DST jump. */
function localNoon(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12);
}

/**
 * The Meridiano Day `instant` falls on, as a local `Date` at noon. Callers do
 * their calendar arithmetic and their formatting on that day with the browser's
 * own getters, and noon keeps them clear of any local DST jump.
 */
export function meridianoDay(instant: Date): Date {
  const { year, month, day } = wallClockParts(instant);
  return localNoon(Number(year), Number(month), Number(day));
}

/**
 * The Meridiano Day `instant` falls on, as the `yyyy-MM-dd` a date input and
 * the API both take.
 */
export function meridianoDayString(instant: Date): string {
  const { year, month, day } = wallClockParts(instant);
  return `${year}-${month}-${day}`;
}

/**
 * The `yyyy-MM-dd` of a day already held as a local `Date`, such as one
 * `meridianoDay` returned or calendar arithmetic on it, for a date input or an
 * API date filter.
 */
export function localDayString(day: Date): string {
  return format(day, "yyyy-MM-dd");
}

/** The Sao Paulo wall-clock date and time `instant` falls on, as a local `Date`. */
function meridianoWallClock(instant: Date): Date {
  const { year, month, day, hour, minute, second } = wallClockParts(instant);
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
}

const BARE_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
// Timestamp text with a space or `T` separator and an optional zone: Postgres
// text such as `2026-10-26 01:00:00` or `2026-10-26 01:00:00.5+00`, and ISO
// instants such as `2026-10-26T01:00:00Z`.
const TIMESTAMP_TEXT = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/**
 * The instant an API date value names. Timestamp text that carries no zone is
 * UTC, the way Postgres writes it, never the browser's zone.
 */
function parseInstant(value: string): Date {
  const timestamp = TIMESTAMP_TEXT.exec(value);
  if (timestamp) {
    const [, day, time, zone] = timestamp;
    let offset = zone ?? "Z";
    if (/^[+-]\d{2}$/.test(offset)) offset += ":00";
    else if (/^[+-]\d{4}$/.test(offset)) offset = `${offset.slice(0, 3)}:${offset.slice(3)}`;
    return new Date(`${day}T${time}${offset}`);
  }
  return new Date(value);
}

/**
 * The label a person reads for an API date value, in the date-fns `pattern` the
 * caller picks. A bare `yyyy-MM-dd` is already a Meridiano Day and shows as that
 * day; any other value is an instant and shows as the Sao Paulo wall-clock date
 * and time it falls on, whatever the browser's zone. A missing or unreadable
 * value gives an empty string, so the caller picks its own fallback.
 */
export function formatMeridiano(value: string | null | undefined, pattern: string): string {
  if (!value) return "";
  const bare = BARE_DAY.exec(value);
  if (bare) {
    const [, year, month, day] = bare;
    const local = localNoon(Number(year), Number(month), Number(day));
    if (local.getMonth() !== Number(month) - 1) return "";
    return format(local, pattern);
  }
  const instant = parseInstant(value);
  if (Number.isNaN(instant.getTime())) return "";
  return format(meridianoWallClock(instant), pattern);
}
