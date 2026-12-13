/**
 * A Meridiano Day is the calendar day in Sao Paulo, which is the day the API
 * resolves a date string to. The zone is named, never an offset, so a Brazilian
 * DST decision changes nothing here. Anything that needs "today" as the user
 * and the API both mean it reads it from this module, never from the browser
 * zone or from `toISOString`.
 */
import { tz } from "@date-fns/tz";
import { format } from "date-fns";

const MERIDIANO_ZONE = "America/Sao_Paulo";
const inMeridianoZone = tz(MERIDIANO_ZONE);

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
  const saoPaulo = inMeridianoZone(instant);
  return localNoon(saoPaulo.getFullYear(), saoPaulo.getMonth() + 1, saoPaulo.getDate());
}

/**
 * The Meridiano Day `instant` falls on, as the `yyyy-MM-dd` a date input and
 * the API both take.
 */
export function meridianoDayString(instant: Date): string {
  return format(instant, "yyyy-MM-dd", { in: inMeridianoZone });
}

/**
 * The `yyyy-MM-dd` of a day already held as a local `Date`, such as one
 * `meridianoDay` returned or calendar arithmetic on it, for a date input or an
 * API date filter.
 */
export function localDayString(day: Date): string {
  return format(day, "yyyy-MM-dd");
}

const BARE_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The local noon of the day a `BARE_DAY` match names, or `undefined` when it
 * names no calendar day, such as `2026-02-30`.
 */
function localNoonOfBareDay(bare: RegExpExecArray): Date | undefined {
  const [, year, month, day] = bare;
  const local = localNoon(Number(year), Number(month), Number(day));
  return local.getMonth() === Number(month) - 1 ? local : undefined;
}

/**
 * The Meridiano Day a date input's `yyyy-MM-dd` names, as that same bare
 * `yyyy-MM-dd`, or `undefined` when the value is not one or names no calendar
 * day. The server sends `published_date` as an instant, but a bare day in its
 * place shows as that day through `formatMeridiano`. It never passes through
 * an instant, so the day stays the one entered whatever the browser's zone.
 */
export function meridianoDayOf(value: string): string | undefined {
  const bare = BARE_DAY.exec(value);
  const day = bare ? localNoonOfBareDay(bare) : undefined;
  return day ? localDayString(day) : undefined;
}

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
    const day = localNoonOfBareDay(bare);
    return day ? format(day, pattern) : "";
  }
  const instant = parseInstant(value);
  if (Number.isNaN(instant.getTime())) return "";
  return format(instant, pattern, { in: inMeridianoZone });
}
