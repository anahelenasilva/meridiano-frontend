import { describe, expect, it } from "vitest";
import { pinZone } from "@/test/pin-zone";
import { formatMeridiano, meridianoDay, meridianoDayString } from "./meridiano-day";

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

describe("formatMeridiano in the hour Lisbon skips at the spring clock change", () => {
  // Lisbon jumps from 01:00 to 02:00 on 2026-03-29. 04:30Z is 01:30 in Sao
  // Paulo, a local time Lisbon does not have that night.
  pinZone("Europe/Lisbon");

  it("shows the Sao Paulo time, not one hour later", () => {
    expect(formatMeridiano("2026-03-29T04:30:00Z", "h:mm a")).toBe("1:30 AM");
  });
});

describe("formatMeridiano in the hour New York skips at the spring clock change", () => {
  // New York jumps from 02:00 to 03:00 on 2026-03-08. 05:30Z is 02:30 in Sao
  // Paulo, a local time New York does not have that night.
  pinZone("America/New_York");

  it("shows the Sao Paulo time, not one hour later", () => {
    expect(formatMeridiano("2026-03-08T05:30:00Z", "h:mm a")).toBe("2:30 AM");
  });
});
