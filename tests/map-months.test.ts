import { describe, expect, it } from "vitest";
import { isMonthKey, monthHref, monthIndex, monthLabel, readMonthParam, stepMonth, stepTarget } from "../src/lib/map-months";

const MONTHS = ["2026-01", "2026-02", "2026-03", "2026-04"];

describe("isMonthKey", () => {
  it.each(["2026-01", "1999-12", "2030-09"])("accepts %s", (value) => {
    expect(isMonthKey(value)).toBe(true);
  });

  it.each(["2026-1", "2026-13", "2026-00", "26-01", "2026-01-01", "", " 2026-01", "2026-01 ", "abcd-ef", "2026/01"])(
    "rejects %j",
    (value) => {
      expect(isMonthKey(value)).toBe(false);
    },
  );

  it.each([null, undefined, 202601, {}, [], ["2026-01"]])("rejects the non-string %j", (value) => {
    expect(isMonthKey(value)).toBe(false);
  });
});

describe("monthLabel", () => {
  it("writes the month name and the year", () => {
    expect(monthLabel("2026-03")).toBe("March 2026");
    expect(monthLabel("2025-12")).toBe("December 2025");
    expect(monthLabel("2024-01")).toBe("January 2024");
  });

  it("returns text that is not a month unchanged", () => {
    expect(monthLabel("soon")).toBe("soon");
    expect(monthLabel("")).toBe("");
  });
});

describe("monthIndex", () => {
  it("finds a month, or says -1", () => {
    expect(monthIndex(MONTHS, "2026-03")).toBe(2);
    expect(monthIndex(MONTHS, "2025-03")).toBe(-1);
    expect(monthIndex([], "2026-03")).toBe(-1);
  });
});

describe("stepMonth", () => {
  it("moves one month back or forward", () => {
    expect(stepMonth(MONTHS, "2026-02", 1)).toBe("2026-03");
    expect(stepMonth(MONTHS, "2026-02", -1)).toBe("2026-01");
  });

  it("stops at the first and the last month", () => {
    expect(stepMonth(MONTHS, "2026-01", -1)).toBe("2026-01");
    expect(stepMonth(MONTHS, "2026-04", 1)).toBe("2026-04");
    expect(stepMonth(MONTHS, "2026-03", 99)).toBe("2026-04");
    expect(stepMonth(MONTHS, "2026-03", -99)).toBe("2026-01");
  });

  it("stays where it is for a step of zero", () => {
    expect(stepMonth(MONTHS, "2026-03", 0)).toBe("2026-03");
  });

  it("starts from the latest month when the current one is not in the list", () => {
    expect(stepMonth(MONTHS, "2020-01", -1)).toBe("2026-03");
    expect(stepMonth(MONTHS, "2020-01", 0)).toBe("2026-04");
  });

  it("works on a list of one", () => {
    expect(stepMonth(["2026-05"], "2026-05", 1)).toBe("2026-05");
    expect(stepMonth(["2026-05"], "2026-05", -1)).toBe("2026-05");
  });

  it("returns null when there are no months", () => {
    expect(stepMonth([], "2026-05", 1)).toBeNull();
  });

  it("treats a step that is not a whole number as no step", () => {
    expect(stepMonth(MONTHS, "2026-02", Number.NaN)).toBe("2026-02");
    expect(stepMonth(MONTHS, "2026-02", 0.5)).toBe("2026-02");
  });
});

describe("readMonthParam", () => {
  it("has no month and no complaint when the address names none", () => {
    expect(readMonthParam(undefined)).toEqual({ month: null, invalid: false });
  });

  it("returns a well-formed month", () => {
    expect(readMonthParam("2026-03")).toEqual({ month: "2026-03", invalid: false });
  });

  it("flags text that is not a month", () => {
    expect(readMonthParam("march")).toEqual({ month: null, invalid: true });
    expect(readMonthParam("")).toEqual({ month: null, invalid: true });
  });

  it("flags a repeated parameter", () => {
    expect(readMonthParam(["2026-03", "2026-04"])).toEqual({ month: null, invalid: true });
  });
});

describe("monthHref", () => {
  it("is the home page for the latest month, so the plain address stays the latest map", () => {
    expect(monthHref(MONTHS, "2026-04")).toBe("/");
  });

  it("carries any other month in the address", () => {
    expect(monthHref(MONTHS, "2026-02")).toBe("/?month=2026-02");
  });

  it("carries a month that is not in the list, so the server can say it is unknown", () => {
    expect(monthHref(MONTHS, "2019-05")).toBe("/?month=2019-05");
  });
});

describe("monthHref with no months", () => {
  it("is the home page", () => {
    expect(monthHref([], "2026-04")).toBe("/");
  });
});

describe("stepTarget", () => {
  it("gives the address of the month before or after, and says it is live", () => {
    expect(stepTarget(MONTHS, "2026-02", 1)).toEqual({ href: "/?month=2026-03", disabled: false });
    expect(stepTarget(MONTHS, "2026-02", -1)).toEqual({ href: "/?month=2026-01", disabled: false });
  });

  it("is disabled at the first and the last month, and points at the month it is on, so a copy of the link opens that month", () => {
    expect(stepTarget(MONTHS, "2026-01", -1)).toEqual({ href: "/?month=2026-01", disabled: true });
    expect(stepTarget(MONTHS, "2026-04", 1)).toEqual({ href: "/", disabled: true });
  });

  it("is disabled when there are no months", () => {
    expect(stepTarget([], "2026-04", 1)).toEqual({ href: "/", disabled: true });
  });
});
