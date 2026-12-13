import { describe, expect, it } from "vitest";
import { pinZone } from "@/test/pin-zone";
import {
  formatMeridiano,
  localDayString,
  meridianoDay,
  meridianoDayOf,
  meridianoDayString,
} from "./meridiano-day";

// 22:00 on 2026-10-25 in Sao Paulo, already 2026-10-26 in UTC and in Lisbon.
// Any instant inside the last three hours of a Brazilian day splits the two
// calendars, and that is the only window where reading the browser's zone or
// `toISOString` can get away with it.
const LATE_ON_OCT_25_IN_SAO_PAULO = new Date("2026-10-26T01:00:00Z");

describe("meridiano-day", () => {
  // The spec pins its own zone so it fails on a Brazilian machine too.
  pinZone("Europe/Lisbon");

  it("reads the Sao Paulo calendar day, not the UTC one", () => {
    expect(meridianoDayString(LATE_ON_OCT_25_IN_SAO_PAULO)).toBe("2026-10-25");
    expect(LATE_ON_OCT_25_IN_SAO_PAULO.toISOString().slice(0, 10)).toBe("2026-10-26");
  });

  it("returns that day as a local Date at noon, clear of any DST jump", () => {
    const day = meridianoDay(LATE_ON_OCT_25_IN_SAO_PAULO);

    expect([day.getFullYear(), day.getMonth() + 1, day.getDate()]).toEqual([2026, 10, 25]);
    expect(day.getHours()).toBe(12);
  });
});

describe("formatMeridiano", () => {
  // Lisbon reads 2026-10-26T01:00:00Z as Oct 26, 01:00, so a label that reads
  // the browser zone shows the wrong day and the wrong time here.
  pinZone("Europe/Lisbon");

  it("shows an instant late on a Sao Paulo evening as the Sao Paulo day", () => {
    expect(formatMeridiano("2026-10-26T01:00:00Z", "MMM d, yyyy")).toBe("Oct 25, 2026");
  });

  it("shows a bare yyyy-MM-dd as that same day", () => {
    expect(formatMeridiano("2026-10-25", "MMM d, yyyy")).toBe("Oct 25, 2026");
  });

  it("shows a time pattern in Sao Paulo time", () => {
    expect(formatMeridiano("2026-10-26T01:00:00Z", "MMM d, yyyy • h:mm a")).toBe(
      "Oct 25, 2026 • 10:00 PM",
    );
  });

  it("reads Postgres timestamp text with no zone as UTC", () => {
    expect(formatMeridiano("2026-10-26 01:00:00", "MMM d, yyyy • h:mm a")).toBe(
      "Oct 25, 2026 • 10:00 PM",
    );
  });

  it("returns an empty string for a missing value", () => {
    expect(formatMeridiano(undefined, "MMM d, yyyy")).toBe("");
    expect(formatMeridiano(null, "MMM d, yyyy")).toBe("");
    expect(formatMeridiano("", "MMM d, yyyy")).toBe("");
  });

  it("returns an empty string for an unreadable value", () => {
    expect(formatMeridiano("not a date", "MMM d, yyyy")).toBe("");
  });
});

describe("localDayString", () => {
  pinZone("Europe/Lisbon");

  it("writes a local day as yyyy-MM-dd from its own calendar fields, not from UTC", () => {
    // Lisbon is UTC+1 in April, so 00:30 local on Apr 1 is still Mar 31 in
    // UTC.
    expect(localDayString(new Date(2026, 3, 1, 0, 30))).toBe("2026-04-01");
    expect(localDayString(meridianoDay(LATE_ON_OCT_25_IN_SAO_PAULO))).toBe("2026-10-25");
  });
});

// Each zone springs forward over an hour that is a plain night hour in Sao
// Paulo: Lisbon skips 01:00-02:00 on 2026-03-29 and New York skips 02:00-03:00
// on 2026-03-08. A label rebuilt as a local Date in that zone lands one hour late.
describe.each([
  { zone: "Europe/Lisbon", instant: "2026-03-29T04:30:00Z", label: "1:30 AM" },
  { zone: "America/New_York", instant: "2026-03-08T05:30:00Z", label: "2:30 AM" },
])("formatMeridiano in the hour $zone skips at the spring clock change", ({ zone, instant, label }) => {
  pinZone(zone);

  it(`shows ${instant} as the Sao Paulo time ${label}, not one hour later`, () => {
    expect(formatMeridiano(instant, "h:mm a")).toBe(label);
  });
});

describe("meridianoDayOf", () => {
  // West of UTC, reading 2026-11-20 as an instant gives UTC midnight, which is
  // the evening of Nov 19 there. The day must come back as entered.
  pinZone("America/Los_Angeles");

  it("keeps the entered day west of UTC", () => {
    expect(meridianoDayOf("2026-11-20")).toBe("2026-11-20");
    expect(new Date("2026-11-20").getDate()).toBe(19);
  });

  it("gives undefined for a value that names no calendar day", () => {
    expect(meridianoDayOf("2026-02-30")).toBeUndefined();
    expect(meridianoDayOf("")).toBeUndefined();
    expect(meridianoDayOf("2026-11-20T00:00:00Z")).toBeUndefined();
  });
});
