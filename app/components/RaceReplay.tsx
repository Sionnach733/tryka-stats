"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WORKOUT_STATIONS } from "@/lib/constants";
import {
  STATION_X,
  formatClock,
  gapAt,
  leaderAt,
  positionAt,
  stationProgress,
  type Position,
  type ReplayTeam,
} from "@/lib/raceReplay";

const LENGTHS = [
  { seconds: 30, label: "30 s" },
  { seconds: 45, label: "45 s" },
  { seconds: 60, label: "1 min" },
  { seconds: 90, label: "90 s" },
  { seconds: 120, label: "2 min" },
  { seconds: 180, label: "3 min" },
];
const DEFAULT_LENGTH = 60;
const FINISH_HOLD = 2.5; // seconds to stay on the finish before the replay ends

const LABEL = "text-xs uppercase tracking-wide text-slate-400";
// SVG text is in map units, so it needs to be larger when the map is small.
const MAP_TEXT = "font-medium sm:text-[17px]";

export default function RaceReplay({ a, b }: { a: ReplayTeam; b: ReplayTeam }) {
  const [time, setTime] = useState(0); // race seconds; runs past the finish during the hold
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState(DEFAULT_LENGTH);

  const finish = Math.max(a.marks[a.marks.length - 1], b.marks[b.marks.length - 1]);
  const speed = finish / length;
  const end = finish + FINISH_HOLD * speed;
  const ended = time >= end;

  useEffect(() => {
    if (!playing || ended) return;
    let last: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      // Cap the step so a stalled or backgrounded tab resumes where it left off.
      const dt = last == null ? 0 : Math.min((now - last) / 1000, 0.25);
      last = now;
      setTime((t) => Math.min(end, t + dt * speed));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, ended, speed, end]);

  const running = playing && !ended;
  const clock = Math.min(time, finish);
  const posA = positionAt(a, clock);
  const posB = positionAt(b, clock);
  const gap = gapAt(a, b, clock);

  function togglePlay() {
    if (ended) setTime(0);
    setPlaying(!running);
  }

  function scrub(to: number) {
    if (ended) setPlaying(false); // jumping back from the end shouldn't restart it
    setTime(to);
  }

  function changeLength(seconds: number) {
    // Race time is kept, so the moment on screen doesn't move. During the hold,
    // go back to the finish because the hold is measured in replay seconds.
    scrub(clock);
    setLength(seconds);
  }

  return (
    <div className="rounded-lg border border-tryka-navy-light bg-tryka-navy-light px-4 py-4 shadow-sm">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <svg
          viewBox="290 238 950 680"
          role="img"
          aria-label="Course map: a running track around the workout stations, with each team shown as a dot"
          className="order-2 w-full md:order-1"
        >
          <Course />
          {WORKOUT_STATIONS.map((name, i) => (
            <Station
              key={name}
              k={i + 1}
              progressA={stationProgress(a, i + 1, clock)}
              progressB={stationProgress(b, i + 1, clock)}
              busyA={posA.station === i + 1}
              busyB={posB.station === i + 1}
            />
          ))}
          <Dot slot="B" name={b.name} position={posB} />
          <Dot slot="A" name={a.name} position={posA} />
        </svg>

        {/* Lines that change during a replay must never wrap, or the map below moves on phones. */}
        <div className="order-1 grid grid-cols-[5.5rem_minmax(0,1fr)] content-center gap-x-3 gap-y-2 text-sm md:order-2 md:grid-cols-1 md:gap-4">
          <div>
            <div className={LABEL}>Race clock</div>
            <div className="text-xl leading-8 font-semibold tabular-nums sm:text-2xl" data-testid="replay-clock">
              {formatClock(clock)}
            </div>
          </div>
          <div className="min-w-0 md:order-last" data-testid="replay-gap">
            <div className={LABEL}>Gap at last mat</div>
            <div className="flex h-6 items-center gap-1.5 text-base font-semibold tabular-nums">
              {gap && gap.seconds !== 0 && <Marker slot={gap.seconds > 0 ? "A" : "B"} />}
              <span className="truncate">{gap ? formatGap(gap.seconds) : "—"}</span>
            </div>
            <div className="truncate text-xs leading-5 text-slate-400 sm:text-sm">
              {gap ? `after ${gap.after}` : "Waiting for the first mat"}
            </div>
          </div>
          <Standings
            leader={leaderAt(a, b, clock)}
            atStart={clock === 0}
            teams={{
              A: { name: a.name, activity: posA.activity },
              B: { name: b.name, activity: posB.activity },
            }}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button
          type="button"
          onClick={togglePlay}
          className="w-20 rounded-md bg-tryka-green px-3 py-1.5 text-sm font-medium text-tryka-navy hover:bg-tryka-green/90"
        >
          {running ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          min={0}
          max={finish}
          step={1}
          value={clock}
          onChange={(e) => scrub(Number(e.target.value))}
          aria-label="Race position"
          aria-valuetext={formatClock(clock)}
          className="h-2 min-w-40 flex-1 cursor-pointer accent-tryka-green"
        />
        <label className="flex items-center gap-2 text-sm text-slate-400">
          Replay length
          <select
            value={length}
            onChange={(e) => changeLength(Number(e.target.value))}
            className="rounded-lg border border-slate-500 bg-tryka-navy px-2 py-1.5 text-sm text-white focus:border-tryka-green focus:outline-none focus:ring-1 focus:ring-tryka-green"
          >
            {LENGTHS.map((l) => (
              <option key={l.seconds} value={l.seconds}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <span className="text-sm tabular-nums text-slate-400">≈{Math.round(speed)}× real time</span>
      </div>
    </div>
  );
}

function formatGap(seconds: number): string {
  const s = Math.abs(seconds);
  if (s === 0) return "Level";
  return `ahead by ${s < 60 ? `${s} s` : formatClock(s)}`;
}

function Marker({ slot }: { slot: "A" | "B" }) {
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-tryka-navy ${
        slot === "A" ? "bg-tryka-green" : "bg-blue-400"
      }`}
    >
      {slot}
    </span>
  );
}

type Slot = "A" | "B";
type TeamNow = { name: string; activity: string };

const SWAP = { duration: 300, easing: "ease-in-out" };

/** Both teams, leader first. They slide past each other when the lead changes. */
function Standings({
  leader,
  atStart,
  teams,
}: {
  leader: Slot | null;
  atStart: boolean;
  teams: Record<Slot, TeamNow>;
}) {
  // While the teams are level the order stays as it was, except that A starts first.
  const [first, setFirst] = useState<Slot>("A");
  const nextFirst = leader ?? (atStart ? "A" : first);
  if (nextFirst !== first) setFirst(nextFirst);

  const list = useRef<HTMLDivElement>(null);
  const shown = useRef(first);
  useLayoutEffect(() => {
    if (shown.current === first) return;
    shown.current = first;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // The entries have already swapped, so start each one from where it was.
    // Their heights can differ when a long name wraps.
    const [top, bottom] = Array.from(list.current!.children) as HTMLElement[];
    const moved = bottom.offsetTop - top.offsetTop;
    slideFrom(top, moved + bottom.offsetHeight - top.offsetHeight);
    slideFrom(bottom, -moved);
  }, [first]);

  const order: Slot[] = first === "A" ? ["A", "B"] : ["B", "A"];
  return (
    <div ref={list} className="relative col-span-full grid gap-2 md:gap-4" data-testid="replay-standings">
      {order.map((slot, i) => (
        <TeamStatus key={slot} slot={slot} place={leader && (i === 0 ? "1st" : "2nd")} {...teams[slot]} />
      ))}
    </div>
  );
}

function slideFrom(el: HTMLElement, offset: number) {
  // If the lead changes again mid-swap, carry on from where the entry is now.
  const current = new DOMMatrix(getComputedStyle(el).transform).m42;
  el.getAnimations().forEach((animation) => animation.cancel());
  el.animate([{ transform: `translateY(${offset + current}px)` }, { transform: "none" }], SWAP);
}

function TeamStatus({
  slot,
  place,
  name,
  activity,
}: TeamNow & { slot: Slot; place: "1st" | "2nd" | null }) {
  return (
    <div
      // The leader passes in front during a swap.
      className={`flex min-w-0 gap-2 bg-tryka-navy-light ${place === "1st" ? "relative z-10" : ""}`}
      data-testid={`replay-team-${slot}`}
    >
      <Marker slot={slot} />
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-2 font-medium">
          <span className="min-w-0">{name}</span>
          {/* Keeps its width when empty, so the name never rewraps. */}
          <span className={`w-7 shrink-0 text-right ${place === "1st" ? "text-yellow-400" : "text-slate-400"}`}>
            {place}
          </span>
        </div>
        <div className="truncate tabular-nums text-slate-400">{activity}</div>
      </div>
    </div>
  );
}

function Dot({ slot, name, position }: { slot: "A" | "B"; name: string; position: Position }) {
  if (position.station != null) return null; // the station's bar shows progress instead
  const offset = slot === "A" ? -5 : 5; // keep both visible when they're side by side
  const color = slot === "A" ? "fill-tryka-green" : "fill-blue-400";
  return (
    <g
      data-testid={`replay-dot-${slot}`}
      transform={`translate(${(position.xy[0] + offset).toFixed(1)} ${(position.xy[1] + offset).toFixed(1)})`}
    >
      <title>{`${name}: ${position.activity}`}</title>
      <circle r={20} className={color} opacity={0.28} />
      <circle r={13} strokeWidth={3} className={`${color} stroke-tryka-navy`} />
      <text textAnchor="middle" dominantBaseline="central" className="fill-tryka-navy text-[14px] font-semibold">
        {slot}
      </text>
    </g>
  );
}

const START_TEXT = "fill-yellow-400 text-[20px] font-semibold sm:text-[16px]";

/** The parts of the map that never change. */
const Course = memo(function Course() {
  return (
    <>
      <defs>
        <pattern id="replay-finish-check" x={1062} y={262} width={16} height={16} patternUnits="userSpaceOnUse">
          <rect width={16} height={16} className="fill-tryka-navy" />
          <rect width={8} height={8} className="fill-white" />
          <rect x={8} y={8} width={8} height={8} className="fill-white" />
        </pattern>
      </defs>
      <g className="fill-none stroke-slate-400/20" strokeLinejoin="round" strokeLinecap="round">
        <path d="M1034,380 L1034,265 L630,265 L314,390 L314,863 L1034,863 Z" strokeWidth={30} />
        <path d="M1049,685 L1088,672 L1088,348" strokeWidth={12} />
      </g>
      <rect x={518} y={878} width={84} height={32} rx={4} strokeWidth={3} className="fill-yellow-400/20 stroke-yellow-400" />
      <text x={560} y={894} textAnchor="middle" dominantBaseline="central" className={START_TEXT}>
        START
      </text>
      <g className="stroke-yellow-400" strokeWidth={6} strokeLinecap="round">
        <path d="M1019,345 L1019,395" />
        <path d="M635.5,278.9 L579.7,301" />
      </g>
      <text x={1008} y={370} textAnchor="end" dominantBaseline="central" className={START_TEXT}>
        IN
      </text>
      <text transform="translate(613 305) rotate(-21.6)" textAnchor="middle" dominantBaseline="central" className={START_TEXT}>
        OUT
      </text>
      <rect x={1062} y={262} width={133} height={66} rx={6} fill="url(#replay-finish-check)" className="stroke-slate-500" />
      <rect x={1086} y={281} width={85} height={28} rx={4} className="fill-tryka-navy" />
      <text x={1128.5} y={295} textAnchor="middle" dominantBaseline="central" className="fill-white text-[18px] font-semibold">
        FINISH
      </text>
    </>
  );
});

type Box = { x: number; y: number; width: number; height: number };

/** Where station k's box, its two progress bars and its label go. */
function stationLayout(k: number): { box: Box; barA: Box; barB: Box; label: string } {
  if (k === 1) {
    const bar = { x: 737, width: 261, height: 9 };
    return {
      box: { x: 725, y: 288, width: 285, height: 52 },
      barA: { ...bar, y: 293 },
      barB: { ...bar, y: 326 },
      label: "translate(867 314)",
    };
  }
  if (k === 8) {
    const bar = { y: 345, width: 14, height: 335 };
    return {
      box: { x: 1100, y: 335, width: 95, height: 355 },
      barA: { ...bar, x: 1108 },
      barB: { ...bar, x: 1128 },
      label: "translate(1167 512) rotate(-90)",
    };
  }
  const cx = STATION_X[k - 2];
  const bar = { y: 408, width: 14, height: 417 };
  return {
    box: { x: cx - 50, y: 398, width: 100, height: 437 },
    barA: { ...bar, x: cx - 40 },
    barB: { ...bar, x: cx + 26 },
    label: `translate(${cx} 616) rotate(-90)`,
  };
}

const Station = memo(function Station({
  k,
  progressA,
  progressB,
  busyA,
  busyB,
}: {
  k: number;
  progressA: number;
  progressB: number;
  busyA: boolean;
  busyB: boolean;
}) {
  const { box, barA, barB, label } = stationLayout(k);
  const busy = busyA || busyB;
  const outline =
    busyA && busyB ? "stroke-white" : busyA ? "stroke-tryka-green" : busyB ? "stroke-blue-400" : "stroke-slate-500/50";
  return (
    <g data-testid={`replay-station-${k}`}>
      <rect {...box} rx={6} strokeWidth={busy ? 4 : 1.5} className={`fill-tryka-navy ${outline}`} />
      {[
        { slot: "A", bar: barA, progress: progressA, color: "fill-tryka-green" },
        { slot: "B", bar: barB, progress: progressB, color: "fill-blue-400" },
      ].map(({ slot, bar, progress, color }) => (
        <g key={slot}>
          <rect {...bar} rx={2} className="fill-slate-500/30" />
          <rect {...filled(bar, progress, k === 1)} rx={2} className={color} data-progress={progress.toFixed(2)} />
        </g>
      ))}
      <text
        transform={label}
        textAnchor="middle"
        dominantBaseline="central"
        className={`${MAP_TEXT} ${k === 1 ? "text-[20px]" : "text-[24px]"} ${busy ? "fill-white" : "fill-slate-400"}`}
      >
        {k} · {WORKOUT_STATIONS[k - 1]}
        {k === 8 && " + sprint"}
      </text>
    </g>
  );
});

/** The filled part of a bar: top to bottom, or right to left on the SkiErg. */
function filled(bar: Box, progress: number, fromRight: boolean): Box {
  if (!fromRight) return { ...bar, height: bar.height * progress };
  const width = bar.width * progress;
  return { ...bar, x: bar.x + bar.width - width, width };
}
