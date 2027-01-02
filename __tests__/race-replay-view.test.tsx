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

const slides = vi.fn();
let reducedMotion = false;

beforeEach(() => {
  // jsdom has no animations, layout or media queries.
  slides.mockClear();
  reducedMotion = false;
  Element.prototype.animate = slides;
  Element.prototype.getAnimations = () => [];
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  vi.stubGlobal("DOMMatrix", class { m42 = 0; });
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
    expect(screen.getByTestId("replay-gap").textContent).toContain("Aahead by 10 safter Run 1");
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

  describe("1st and 2nd", () => {
    // Bea is 20 s behind Ann at the first mat, then 20 s ahead from the second.
    const overtake: ReplayData = {
      a: team(1, "Ann", 100),
      b: { ...team(2, "Bea", 100), marks: replay.b.marks.map((_, i) => (i === 1 ? 120 : i > 1 ? i * 100 - 20 : 0)) },
    };
    const standings = () =>
      [...screen.getByTestId("replay-standings").children].map(
        (el) => `${el.textContent!.slice(0, 4)} ${el.textContent!.match(/1st|2nd/)?.[0] ?? "-"}`,
      );
    const jumpTo = (t: number) => fireEvent.change(slider(), { target: { value: String(t) } });

    it("shows no places at the start", () => {
      show(overtake);
      expect(standings()).toEqual(["AAnn -", "BBea -"]);
    });

    it("swaps the teams when the lead changes, in both directions", () => {
      show(overtake);
      jumpTo(140);
      expect(standings()).toEqual(["AAnn 1st", "BBea 2nd"]);
      expect(slides).not.toHaveBeenCalled();

      jumpTo(160);
      expect(standings()).toEqual(["BBea 1st", "AAnn 2nd"]);
      expect(slides).toHaveBeenCalledTimes(2); // both entries slide

      jumpTo(3100);
      expect(standings()).toEqual(["BBea 1st", "AAnn 2nd"]);
      jumpTo(140);
      expect(standings()).toEqual(["AAnn 1st", "BBea 2nd"]);
    });

    it("keeps the order while level, and goes back to A first at the start", () => {
      show(overtake);
      jumpTo(160);
      jumpTo(150);
      expect(standings()).toEqual(["BBea -", "AAnn -"]);
      jumpTo(0);
      expect(standings()).toEqual(["AAnn -", "BBea -"]);
    });

    it("swaps without sliding under reduced motion", () => {
      reducedMotion = true;
      show(overtake);
      jumpTo(160);
      expect(standings()).toEqual(["BBea 1st", "AAnn 2nd"]);
      expect(slides).not.toHaveBeenCalled();
    });
  });
});
