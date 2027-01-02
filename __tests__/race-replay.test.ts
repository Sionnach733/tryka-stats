import { describe, it, expect } from "vitest";
import {
  CHECKPOINTS,
  buildReplay,
  formatClock,
  gapAt,
  leaderAt,
  positionAt,
  shortTeamName,
  stationProgress,
  toMarks,
  type ReplayTeam,
} from "@/lib/raceReplay";
import { formatMmSs, parseTime } from "@/lib/format";
import { getRawSplits, getResult } from "@/lib/queries";

// Synthetic race: a mat every 100 seconds, so the finish is at 3100.
const raw = CHECKPOINTS.map((split_name, i) => ({
  split_name,
  time: formatMmSs((i + 1) * 100) as string | null,
}));
const without = (...names: string[]) => raw.filter((s) => !names.includes(s.split_name));

function team(splits = raw, laps = 3): ReplayTeam {
  const m = toMarks(splits);
  if ("problem" in m) throw new Error(m.problem);
  return { id: 1, name: "Team", laps, ...m };
}

describe("toMarks", () => {
  it("maps 31 mats in race order after a start at 0", () => {
    expect(CHECKPOINTS).toHaveLength(31);
    expect(team().marks).toEqual(Array.from({ length: 32 }, (_, i) => i * 100));
  });

  it("ignores penalty and bonus rows and keeps the first of a duplicated mat", () => {
    const messy = [
      ...raw.slice(0, 5),
      { split_name: "- P13: Missing Run Lap", time: "+00:05:00" },
      { split_name: "In 1", time: "00:59:00" },
      { split_name: "- Bonus", time: "-00:00:30" },
      ...raw.slice(5),
    ];
    expect(toMarks(messy)).toEqual(toMarks(raw));
  });

  it("interpolates missing mats, whether the row or only its time is missing", () => {
    const m = team(without("SkiErg In", "SkiErg Out").map((s) => (s.split_name === "In 2" ? { ...s, time: null } : s)));
    expect(m.marks).toEqual(team().marks);
    expect(m.recorded.flatMap((r, i) => (r ? [] : [i]))).toEqual([2, 3, 5]);
  });

  it("rejects a missing finish and times that go backwards", () => {
    expect(toMarks(without("Finish"))).toEqual({ problem: "no-finish" });
    const backwards = raw.map((s) => (s.split_name === "In 3" ? { ...s, time: "00:00:10" } : s));
    expect(toMarks(backwards)).toEqual({ problem: "backwards" });
  });
});

describe("positionAt", () => {
  it("starts in the start box and ends at the finish", () => {
    expect(positionAt(team(), 0)).toMatchObject({ checkpoint: 0, xy: [560, 894], activity: "Run 1 · lap 1 of 3" });
    expect(positionAt(team(), 3100)).toMatchObject({ checkpoint: 31, activity: "Finished in 51:40" });
  });

  it("passes IN and OUT on the way through the TRY Zone", () => {
    expect(positionAt(team(), 100).xy).toEqual([1034, 380]);
    expect(positionAt(team(), 400).xy).toEqual([602, 276]);
    expect(positionAt(team(), 150).activity).toBe("Entering SkiErg");
    expect(positionAt(team(), 350).activity).toBe("Leaving SkiErg");
  });

  it("moves without jumps, except while hidden at a station", () => {
    for (const laps of [2, 3]) {
      const t = team(raw, laps);
      for (let s = 0; s < 3100; s += 0.5) {
        const [p, q] = [positionAt(t, s), positionAt(t, s + 0.5)];
        if (p.station != null || q.station != null) continue;
        expect(Math.hypot(q.xy[0] - p.xy[0], q.xy[1] - p.xy[1])).toBeLessThan(45);
      }
    }
  });

  it.each([2, 3])("passes IN and the burpees entrance %i times before going in", (laps) => {
    const t = team(raw, laps);
    const passes = (from: number, [x, y]: [number, number]) => {
      let count = 0;
      let near = false;
      for (let s = from; s <= from + 100; s += 0.01) {
        const [px, py] = positionAt(t, s).xy;
        const now = Math.hypot(px - x, py - y) < 5;
        if (now && !near) count++;
        near = now;
      }
      return count;
    };
    expect(passes(0, [1034, 380])).toBe(laps); // run 1
    expect(passes(400, [1034, 380])).toBe(laps); // run 2
    expect(passes(2800, [1034, 700])).toBe(laps); // run 8
    expect(positionAt(t, 499).activity).toBe(`Run 2 · lap ${laps} of ${laps}`);
  });
});

describe("stationProgress", () => {
  it("fills each of the 8 stations between its own in and out mats", () => {
    for (let k = 1; k <= 8; k++) {
      const start = k === 8 ? 2900 : (4 * k - 2) * 100;
      expect(stationProgress(team(), k, start)).toBe(0);
      expect(stationProgress(team(), k, start + 50)).toBe(0.5);
      expect(stationProgress(team(), k, start + 100)).toBe(1);
      expect(stationProgress(team(), k, 3100)).toBe(1);
      expect(positionAt(team(), start + 50).station).toBe(k);
    }
  });
});

describe("gapAt", () => {
  it("skips mats that either team is missing", () => {
    const b = { ...team(without("SkiErg In")), marks: team().marks };
    expect(gapAt(team(), b, 50)).toBeNull();
    expect(gapAt(team(), b, 250)).toEqual({ seconds: 0, after: "Run 1" });
    expect(gapAt(team(), b, 300)).toEqual({ seconds: 0, after: "SkiErg" });
  });
});

describe("leaderAt", () => {
  const withMarks = (change: (t: number, i: number) => number): ReplayTeam => ({
    ...team(),
    marks: team().marks.map(change),
  });

  it("is nobody at the start or while the teams are level", () => {
    const slower = withMarks((t) => t * 1.1);
    expect(leaderAt(team(), slower, 0)).toBeNull();
    for (const t of [50, 100, 1234, 3100]) expect(leaderAt(team(), team(), t)).toBeNull();
  });

  it("is whoever is further on, whichever side they're on", () => {
    const slower = withMarks((t) => t * 1.1);
    for (const t of [1, 105, 1234, 3099]) {
      expect(leaderAt(team(), slower, t)).toBe("A");
      expect(leaderAt(slower, team(), t)).toBe("B");
    }
  });

  it("changes between mats, when one team passes the other", () => {
    // B reaches mat 1 twenty seconds late but mat 2 twenty seconds early:
    // at time t, A is (t - 100) / 100 of the way and B (t - 120) / 60, level at 150.
    const b = withMarks((t, i) => (i === 1 ? 120 : i === 2 ? 180 : t));
    expect(leaderAt(team(), b, 149)).toBe("A");
    expect(leaderAt(team(), b, 150)).toBeNull();
    expect(leaderAt(team(), b, 151)).toBe("B");
  });

  it("goes by finish time once a team has finished", () => {
    const later = withMarks((t, i) => (i === 31 ? 3200 : t));
    expect(leaderAt(later, team(), 3100)).toBe("B"); // one finished
    expect(leaderAt(later, team(), 3200)).toBe("B"); // both finished
    expect(leaderAt(team(), later, 9999)).toBe("A");
  });
});

describe("with real results", () => {
  const load = (id: number) => {
    const r = getResult(id)!;
    return {
      id,
      name: `Result ${id}`,
      division: r.division,
      overallTime: r.overall_time,
      disqualified: !!r.disqual_reason,
      raw: getRawSplits(id),
    };
  };

  it("matches the raw split diffs at every mat, and the chip finish times", () => {
    const [a, b] = [load(45300), load(45301)];
    const replay = buildReplay(a, b);
    if (!replay || "unavailable" in replay) throw new Error("expected a replay");
    const secs = (r: typeof a, name: string) => parseTime(r.raw.find((s) => s.split_name === name)!.time)!;
    for (const mat of CHECKPOINTS) {
      const both = Math.max(secs(a, mat), secs(b, mat));
      // Only the newest mat is shown, so skip any overtaken by the next one at the same second.
      const gap = gapAt(replay.a, replay.b, both)!;
      expect(gap.seconds).toBe(secs(b, mat) - secs(a, mat));
    }
    expect(positionAt(replay.a, 3162).activity).toBe("Finished in 52:42");
    expect(positionAt(replay.b, 3179).activity).toBe("Finished in 52:59");
  });

  it("isn't offered for Clan or Juniors, whichever side they're on", () => {
    expect(buildReplay(load(15079), load(20975))).toBeNull();
    expect(buildReplay(load(25854), load(15079))).toBeNull();
  });

  it("gives each result its own division's laps", () => {
    expect(buildReplay(load(15079), load(15240))).toMatchObject({ a: { laps: 2 }, b: { laps: 3 } });
  });

  it("explains why a result can't be replayed", () => {
    const ok = load(15079);
    expect(buildReplay(ok, { ...ok, name: "X", disqualified: true })).toEqual({ unavailable: "X was disqualified." });
    expect(buildReplay(ok, { ...ok, name: "X", overallTime: null })).toEqual({ unavailable: "X has no finish time." });
    expect(buildReplay(ok, load(15820))).toEqual({
      unavailable: "The split times for Result 15820 are out of order.",
    });
  });
});

describe("labels", () => {
  it("shortens team names and formats the clock", () => {
    expect(shortTeamName(["Sam Jones"])).toBe("Sam Jones");
    expect(shortTeamName(["A Lonergan", "B Mccrystal"])).toBe("Lonergan & Mccrystal");
    expect(shortTeamName(["A W", "B X", "C Y", "D Z"])).toBe("W, X, Y & Z");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3850)).toBe("1:04:10");
  });
});
