import { describe, it, expect } from "vitest";
import { parseMembers, displayMembers, displayGender, parseTime, formatMmSs, formatPace, countPodiums, jsonLd } from "@/lib/format";

describe("parseMembers", () => {
  it("parses a solo athlete", () => {
    expect(parseMembers('["Conor Breen"]')).toEqual(["Conor Breen"]);
  });

  it("parses a team with multiple members", () => {
    expect(parseMembers('["Alice Smith", "Bob Jones"]')).toEqual([
      "Alice Smith",
      "Bob Jones",
    ]);
  });

  it("returns empty array for invalid JSON", () => {
    expect(parseMembers("not json")).toEqual([]);
  });

  it("returns empty array for non-array JSON", () => {
    expect(parseMembers('{"name":"x"}')).toEqual([]);
  });

  it("filters out non-string elements", () => {
    expect(parseMembers('[1, "Valid", null]')).toEqual(["Valid"]);
  });

  it("returns empty array for empty string", () => {
    expect(parseMembers("")).toEqual([]);
  });

  it("handles empty JSON array", () => {
    expect(parseMembers("[]")).toEqual([]);
  });
});

describe("displayMembers", () => {
  it("joins multiple members with /", () => {
    expect(displayMembers(["A", "B"])).toBe("A / B");
  });

  it("shows a single member as-is", () => {
    expect(displayMembers(["Solo"])).toBe("Solo");
  });

  it("returns dash for empty array", () => {
    expect(displayMembers([])).toBe("—");
  });
});

describe("displayGender", () => {
  it("maps M to Men", () => expect(displayGender("M")).toBe("Men"));
  it("maps W to Women", () => expect(displayGender("W")).toBe("Women"));
  it("maps X to Mixed", () => expect(displayGender("X")).toBe("Mixed"));
  it("returns dash for null", () => expect(displayGender(null)).toBe("—"));
  it("returns dash for undefined", () => expect(displayGender(undefined)).toBe("—"));
  it("returns dash for unknown string", () => expect(displayGender("Z")).toBe("—"));
});

describe("parseTime", () => {
  it("parses HH:MM:SS", () => expect(parseTime("00:15:42")).toBe(942));
  it("parses MM:SS", () => expect(parseTime("04:10")).toBe(250));
  it("returns null for null", () => expect(parseTime(null)).toBeNull());
  it("returns null for undefined", () => expect(parseTime(undefined)).toBeNull());
  it("returns null for empty string", () => expect(parseTime("")).toBeNull());
  it("returns null for invalid format", () => expect(parseTime("abc")).toBeNull());
});

describe("formatMmSs", () => {
  it("formats seconds as MM:SS", () => expect(formatMmSs(942)).toBe("15:42"));
  it("pads minutes and seconds", () => expect(formatMmSs(65)).toBe("01:05"));
  it("handles zero", () => expect(formatMmSs(0)).toBe("00:00"));
  it("rounds up correctly when seconds would be 60", () => expect(formatMmSs(299.7)).toBe("05:00"));
});

describe("formatPace", () => {
  it("calculates pace for 6.4km", () => expect(formatPace(942, 6.4)).toBe("2:27 /km"));
  it("calculates pace for 4km", () => expect(formatPace(942, 4)).toBe("3:56 /km"));
  it("rounds up correctly when seconds would be 60", () => expect(formatPace(299.7, 1)).toBe("5:00 /km"));
});

describe("countPodiums", () => {
  it("counts age group ranks 1 to 3", () => {
    expect(
      countPodiums([
        { rank_age_group: 1 },
        { rank_age_group: 2 },
        { rank_age_group: 3 },
        { rank_age_group: 4 },
      ]),
    ).toBe(3);
  });

  it("ignores missing age group ranks", () => {
    expect(countPodiums([{ rank_age_group: null }, { rank_age_group: 2 }])).toBe(1);
  });

  it("uses age group rank, not overall rank", () => {
    expect(countPodiums([{ rank_age_group: 10, rank_overall: 1 } as never])).toBe(0);
    expect(countPodiums([{ rank_age_group: 1, rank_overall: 50 } as never])).toBe(1);
  });

  it("returns 0 for no results", () => {
    expect(countPodiums([])).toBe(0);
  });
});

describe("jsonLd", () => {
  it("escapes markup so a value can't close the script tag", () => {
    const data = { name: "</script><script>alert(1)</script>" };
    const out = jsonLd(data);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual(data);
  });
});
