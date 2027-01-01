"use client";

import { useState } from "react";
import ComparisonChart from "./ComparisonChart";
import ComparisonTable from "./ComparisonTable";
import RaceReplay from "./RaceReplay";
import type { CompareSplit } from "./ComparisonChart";
import type { ReplayData } from "@/lib/raceReplay";

export type { CompareSplit };

export default function ComparisonSplits({
  splits,
  primaryName,
  primaryRace,
  secondaryName,
  secondaryRace,
  replay = null,
}: {
  splits: CompareSplit[];
  primaryName: string;
  primaryRace: string;
  secondaryName: string;
  secondaryRace: string;
  /** Null when these divisions can't be replayed; the section is then hidden. */
  replay?: ReplayData | null;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const options = [
    { id: "chart", label: "Chart" },
    { id: "table", label: "Table" },
  ] as const;

  return (
    <div className="space-y-8">
      {replay && (
        <section>
          <h3 className="text-lg font-semibold">Race Replay</h3>
          <div className="mt-4">
            {"unavailable" in replay ? (
              <p className="text-sm text-slate-400">
                This race can&apos;t be replayed. {replay.unavailable}
              </p>
            ) : (
              <RaceReplay key={`${replay.a.id}-${replay.b.id}`} a={replay.a} b={replay.b} />
            )}
          </div>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">Race Comparison</h3>
          </div>
          <div className="flex rounded-lg border border-tryka-navy-light">
            {options.map((o) => (
              <button
                key={o.id}
                onClick={() => setView(o.id)}
                className={`px-3 py-1.5 text-xs font-medium first:rounded-l-lg last:rounded-r-lg ${
                  view === o.id
                    ? "bg-tryka-green text-tryka-navy"
                    : "text-slate-400 hover:bg-tryka-navy-light"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {view === "chart" ? (
            <ComparisonChart
              splits={splits}
              primaryName={primaryName}
              secondaryName={secondaryName}
            />
          ) : (
            <ComparisonTable
              splits={splits}
              primaryName={primaryName}
              primaryRace={primaryRace}
              secondaryName={secondaryName}
              secondaryRace={secondaryRace}
            />
          )}
        </div>
      </section>
    </div>
  );
}
