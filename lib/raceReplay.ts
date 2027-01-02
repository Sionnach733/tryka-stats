import { parseTime } from "@/lib/format";
import { WORKOUT_STATIONS } from "@/lib/constants";

// Pure logic for the race replay: turns raw splits into race checkpoints and
// works out where a team is on the course map at any moment of the race.

/**
 * How many times a runner sees the IN arch (or, on run 8, the burpees entrance)
 * before going in. Divisions that aren't listed (Clan, Juniors) aren't replayed.
 */
export const REPLAY_LAPS: Record<string, number> = {
  "TRYKA PRO": 3,
  "TRYKA PRO DOUBLES": 3,
  "TRYKA DOUBLES PRO": 3,
  "TRYKA OPEN 800": 3,
  "TRYKA DOUBLES 800": 3,
  "TRYKA RELAY": 3,
  "TRYKA OPEN 500": 2,
  "TRYKA DOUBLES 500": 2,
};

const ZONE_STATIONS = WORKOUT_STATIONS.slice(0, 7); // stations 1-7, inside the TRY Zone

/** The 31 timing mats after the start, in race order, as named in raw_splits. */
export const CHECKPOINTS = [
  ...ZONE_STATIONS.flatMap((s, i) => [`In ${i + 1}`, `${s} In`, `${s} Out`, `Out ${i + 1}`]),
  "Burpees In",
  "Burpees Out",
  "Finish",
];
const FINISH = CHECKPOINTS.length; // 31: index of the finish in `marks`

export type ReplayTeam = {
  id: number;
  name: string;
  laps: number;
  /** Seconds from the start at each checkpoint; marks[0] is the start (0). */
  marks: number[];
  /** False where the timing mat was missing and the mark is interpolated. */
  recorded: boolean[];
};

export type ReplayData = { a: ReplayTeam; b: ReplayTeam } | { unavailable: string };

export type Marks =
  | { marks: number[]; recorded: boolean[] }
  | { problem: "no-finish" | "backwards" };

/** Map raw splits to race checkpoints, filling in missing mats linearly. */
export function toMarks(raw: { split_name: string; time: string | null }[]): Marks {
  // First occurrence wins when a mat is duplicated. Penalty and bonus rows
  // never match a checkpoint name, so they drop out here.
  const byName = new Map<string, number | null>();
  for (const s of raw) {
    if (!byName.has(s.split_name)) byName.set(s.split_name, parseTime(s.time));
  }
  const found = [0, ...CHECKPOINTS.map((name) => byName.get(name) ?? null)];
  if (found[FINISH] == null) return { problem: "no-finish" };

  const marks: number[] = [0];
  let prev = 0;
  for (let i = 1; i <= FINISH; i++) {
    const t = found[i];
    if (t == null) continue;
    if (t < marks[prev]) return { problem: "backwards" };
    for (let j = prev + 1; j <= i; j++) {
      marks[j] = marks[prev] + ((t - marks[prev]) * (j - prev)) / (i - prev);
    }
    prev = i;
  }
  return { marks, recorded: found.map((t) => t != null) };
}

type ReplayResult = {
  id: number;
  name: string;
  division: string;
  overallTime: string | null;
  disqualified: boolean;
  raw: { split_name: string; time: string | null }[];
};

/** Everything the replay needs, or why it can't run. Null if it isn't offered. */
export function buildReplay(a: ReplayResult, b: ReplayResult): ReplayData | null {
  if (!REPLAY_LAPS[a.division] || !REPLAY_LAPS[b.division]) return null;

  const problems: string[] = [];
  const teams = [a, b].map((r): ReplayTeam | null => {
    if (r.disqualified) {
      problems.push(`${r.name} was disqualified.`);
      return null;
    }
    const m = toMarks(r.raw);
    if (!r.overallTime || ("problem" in m && m.problem === "no-finish")) {
      problems.push(`${r.name} has no finish time.`);
      return null;
    }
    if ("problem" in m) {
      problems.push(`The split times for ${r.name} are out of order.`);
      return null;
    }
    return { id: r.id, name: r.name, laps: REPLAY_LAPS[r.division], ...m };
  });
  const [ta, tb] = teams;
  return ta && tb ? { a: ta, b: tb } : { unavailable: problems.join(" ") };
}

/** "Sam Jones" for one athlete, "Lonergan & Mccrystal" for a team. */
export function shortTeamName(members: string[]): string {
  if (members.length < 2) return members[0] ?? "";
  const surnames = members.map((m) => m.trim().split(/\s+/).pop() ?? m);
  return `${surnames.slice(0, -1).join(", ")} & ${surnames[surnames.length - 1]}`;
}

/** Race clock: "52:42", or "1:04:10" past the hour. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mmss = `${Math.floor(s / 60) % 60}:${String(s % 60).padStart(2, "0")}`;
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mmss.padStart(5, "0")}` : mmss;
}

// ---------- Course routes, in the units of the map's viewBox ----------

export type Point = readonly [number, number];
type Route = { pts: Point[]; at: number[]; len: number; ends: number[] };

const GATE_IN: Point = [1034, 380];
const GATE_OUT: Point = [602, 276];
/** One lap of the running track, from IN back round to IN. */
const LAP: Point[] = [GATE_IN, [1034, 265], [630, 265], [314, 390], [314, 863], [1034, 863], GATE_IN];
/** From the start box up onto the track and round to IN. */
const START: Point[] = [[560, 894], [560, 863], [1034, 863], GATE_IN];
/** From OUT round to IN. */
const OUT_TO_IN: Point[] = [GATE_OUT, ...LAP.slice(3)];
/** Where the lane to the burpees leaves the track. */
const BURPEES_TURN: Point = [1034, 700];
const OUT_TO_TURN: Point[] = [...OUT_TO_IN.slice(0, -1), BURPEES_TURN];
const TURN_LAP: Point[] = [BURPEES_TURN, ...LAP.slice(1, 6), BURPEES_TURN];
const BURPEES_LANE: Point[] = [BURPEES_TURN, [1088, 672], [1088, 348]];
const SPRINT: Point[] = [[1184, 682], [1184, 300], [1128, 295]];

const UNDER_IN: Point[] = [GATE_IN, [1010, 375]];
const UNDER_OUT: Point[] = [[615, 309], [608, 290], GATE_OUT];
/** Centre x of the boxes for stations 2-7. */
export const STATION_X = [964, 848, 732, 616, 500, 384];

// The track's angled corner cuts over Lunges, so its door is reached from the right.
const aboveDoor = (cx: number): Point => [Math.max(cx, 450), 370];

/** Through IN and along the gap above the stations to station k's door. */
function wayIn(k: number): Point[] {
  if (k === 1) return [...UNDER_IN, [1000, 345]];
  const cx = STATION_X[k - 2];
  return [...UNDER_IN, [996, 370], aboveDoor(cx), [cx, 398]];
}

/** From station k's door back to the track through OUT. */
function wayOut(k: number): Point[] {
  if (k === 1) return [[735, 340], [700, 342], ...UNDER_OUT];
  const cx = STATION_X[k - 2];
  const corner: Point[] = cx > 680 ? [[690, 370]] : [];
  return [[cx, 398], aboveDoor(cx), ...corner, ...UNDER_OUT];
}

/** Join parts into one route, keeping where each part ends (to count laps). */
function route(...parts: Point[][]): Route {
  const pts: Point[] = [];
  const at: number[] = [];
  const ends: number[] = [];
  let len = 0;
  for (const part of parts) {
    for (const p of part) {
      const last = pts[pts.length - 1];
      if (last) len += Math.hypot(p[0] - last[0], p[1] - last[1]);
      pts.push(p);
      at.push(len);
    }
    ends.push(len);
  }
  return { pts, at, len, ends };
}

/** The 31 routes between consecutive checkpoints, for races with `laps` laps a run. */
function buildRoutes(laps: number): Route[] {
  const more = (lap: Point[]) => Array.from({ length: laps - 1 }, () => lap);
  const routes = [route(START, ...more(LAP))];
  for (let k = 1; k <= 7; k++) {
    const door = wayOut(k)[0];
    routes.push(
      route(wayIn(k)),
      route([door]), // working: the dot is hidden and the station's bar shows progress
      route(wayOut(k)),
      k < 7
        ? route(OUT_TO_IN, ...more(LAP))
        : route(OUT_TO_TURN, ...more(TURN_LAP), BURPEES_LANE),
    );
  }
  routes.push(route([SPRINT[0]]), route(SPRINT));
  return routes;
}

const routeCache = new Map<number, Route[]>();
function routesFor(laps: number): Route[] {
  let r = routeCache.get(laps);
  if (!r) routeCache.set(laps, (r = buildRoutes(laps)));
  return r;
}

function pointAlong({ pts, at }: Route, distance: number): Point {
  const j = at.findIndex((d) => d >= distance);
  if (j === 0) return pts[0];
  if (j < 0) return pts[pts.length - 1];
  const f = (distance - at[j - 1]) / (at[j] - at[j - 1]);
  const [a, b] = [pts[j - 1], pts[j]];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

// ---------- Where a team is at a given race time ----------

/** Index in `marks` where work on station k (1-8) starts. */
const stationStart = (k: number) => (k === 8 ? 29 : 4 * k - 2);

export type Position = {
  /** Index of the last checkpoint crossed (0 = start, 31 = finish). */
  checkpoint: number;
  xy: Point;
  /** What the team is doing, in words. */
  activity: string;
  /** Station being worked (1-8), or null. */
  station: number | null;
};

/** The last checkpoint crossed before the finish, and how far on to the next (0-1). */
function legAt(marks: number[], time: number): { checkpoint: number; progress: number } {
  let i = 0;
  while (marks[i + 1] <= time) i++;
  return { checkpoint: i, progress: Math.max(0, (time - marks[i]) / (marks[i + 1] - marks[i])) };
}

export function positionAt(team: ReplayTeam, time: number): Position {
  const { marks, laps } = team;
  const routes = routesFor(laps);
  if (time >= marks[FINISH]) {
    return {
      checkpoint: FINISH,
      xy: SPRINT[SPRINT.length - 1],
      activity: `Finished in ${formatClock(marks[FINISH])}`,
      station: null,
    };
  }

  const { checkpoint: i, progress } = legAt(marks, time);
  const r = routes[i];
  const distance = r.len * progress;

  let activity: string;
  let station: number | null = null;
  const k = Math.floor((i + 3) / 4); // the station this part of the race belongs to
  if (i === 30) activity = "Finish sprint";
  else if (i === 29) {
    station = 8;
    activity = WORKOUT_STATIONS[7];
  } else if (i % 4 === 0) {
    const lap = Math.min(laps, r.ends.findIndex((end) => distance <= end) + 1);
    activity = `Run ${i / 4 + 1} · lap ${lap} of ${laps}`;
  } else if (i % 4 === 1) activity = `Entering ${WORKOUT_STATIONS[k - 1]}`;
  else if (i % 4 === 2) {
    station = k;
    activity = WORKOUT_STATIONS[k - 1];
  } else activity = `Leaving ${WORKOUT_STATIONS[k - 1]}`;

  return { checkpoint: i, xy: pointAlong(r, distance), activity, station };
}

/** How much of station k (1-8) is done at `time`, from 0 to 1. */
export function stationProgress(team: ReplayTeam, k: number, time: number): number {
  const from = team.marks[stationStart(k)];
  const to = team.marks[stationStart(k) + 1];
  if (time >= to) return 1;
  return time <= from ? 0 : (time - from) / (to - from);
}

function checkpointLabel(i: number): string {
  if (i === FINISH) return "the finish";
  if (i === 30) return "Burpees";
  if (i === 29) return "Run 8";
  const k = Math.ceil(i / 4);
  const name = WORKOUT_STATIONS[k - 1];
  return [`leaving ${name}`, `Run ${k}`, `entering ${name}`, name][i % 4];
}

/**
 * Who is further through the race right now, or null when they're level. Live,
 * so between mats it relies on estimated positions and can differ from gapAt.
 */
export function leaderAt(a: ReplayTeam, b: ReplayTeam, time: number): "A" | "B" | null {
  const [finishA, finishB] = [a.marks[FINISH], b.marks[FINISH]];
  let lead: number; // positive when A is ahead
  if (time >= finishA || time >= finishB) {
    lead = finishB - finishA;
  } else {
    const [legA, legB] = [legAt(a.marks, time), legAt(b.marks, time)];
    lead = legA.checkpoint - legB.checkpoint || legA.progress - legB.progress;
  }
  return lead > 0 ? "A" : lead < 0 ? "B" : null;
}

/**
 * Gap at the last timing mat both teams have crossed: positive when A is ahead.
 * Mats that either team is missing are skipped, so it's always a real split diff.
 */
export function gapAt(a: ReplayTeam, b: ReplayTeam, time: number): { seconds: number; after: string } | null {
  for (let i = FINISH; i > 0; i--) {
    if (a.marks[i] <= time && b.marks[i] <= time && a.recorded[i] && b.recorded[i]) {
      return { seconds: b.marks[i] - a.marks[i], after: checkpointLabel(i) };
    }
  }
  return null;
}
