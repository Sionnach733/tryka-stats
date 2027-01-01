/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import ComparisonSplits from "@/app/components/ComparisonSplits";
import type { ReplayData, ReplayTeam } from "@/lib/raceReplay";

// A mat every 100 s for A (finish 3100) and every 110 s for B (finish 3410).
const team = (id: number, name: string, step: number): ReplayTeam => ({
  id,
  name,
  laps: 3,
  marks: Array.from({ length: 32 }, (_, i) => i * step),
  recorded: Array(32).fill(true),
});
const replay: ReplayData = { a: team(1, "Ann", 100), b: team(2, "Bea", 110) };

function show(data: ReplayData | null) {
  render(
    <ComparisonSplits splits={[]} primaryName="Ann" primaryRace="R" secondaryName="Bea" secondaryRace="R" replay={data} />,
  );
}
const clock = () => screen.getByTestId("replay-clock").textContent;
const play = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const button = (name: string) => screen.getByRole("button", { name });
const slider = () => screen.getByRole("slider");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Race replay section", () => {
  it("comes first, with the chart and table underneath", () => {
    show(replay);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Race Replay", "Race Comparison"]);
    fireEvent.click(button("Table"));
    expect(screen.getByTestId("replay-clock")).toBeTruthy();
  });

  it("is shown only when there is replay data", () => {
    show(null);
    expect(screen.queryByText("Race Replay")).toBeNull();
    expect(button("Chart")).toBeTruthy();
  });

  it("explains why when a result can't be replayed", () => {
    show({ unavailable: "Bea has no finish time." });
    expect(screen.getByText(/can't be replayed. Bea has no finish time/)).toBeTruthy();
  });

  it("waits for Play, then pauses and resumes", () => {
    show(replay);
    play(1000);
    expect(clock()).toBe("0:00");

    fireEvent.click(button("Play"));
    play(3000);
    const paused = clock();
    expect(paused).not.toBe("0:00");
    fireEvent.click(button("Pause"));
    play(1000);
    expect(clock()).toBe(paused);
  });

  it("scrubs, showing the dots, bars and gap for that moment", () => {
    show(replay);
    fireEvent.change(slider(), { target: { value: "210" } });
    expect(clock()).toBe("3:30");
    expect(screen.queryByTestId("replay-dot-A")).toBeNull(); // on the SkiErg
    expect(screen.getByTestId("replay-dot-B")).toBeTruthy();
    expect(screen.getByTestId("replay-station-1").querySelector("[data-progress]")?.getAttribute("data-progress")).toBe("0.10");
    expect(screen.getByTestId("replay-gap").textContent).toContain("10 sAnn ahead after Run 1");
  });

  it("keeps the race moment when the length changes", () => {
    show(replay);
    expect(screen.getByText("≈57× real time")).toBeTruthy();
    fireEvent.change(slider(), { target: { value: "1000" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "30" } });
    expect(clock()).toBe("16:40");
    expect(screen.getByText("≈114× real time")).toBeTruthy();
  });

  it("holds at the finish, then can be played again", () => {
    show(replay);
    fireEvent.change(slider(), { target: { value: "3410" } });
    fireEvent.click(button("Play"));
    play(2000);
    expect(button("Pause")).toBeTruthy();
    play(1000);
    expect(screen.getByTestId("replay-team-B").textContent).toContain("Finished in 56:50");
    fireEvent.click(button("Play"));
    expect(clock()).toBe("0:00");
  });
});
