import { test, expect } from "@playwright/test";

test("two compared results can be replayed on the course map", async ({ page }) => {
  await page.goto("/results/45300?compare=45301");
  const clock = page.getByTestId("replay-clock");
  await expect(clock).toHaveText("0:00");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(clock).not.toHaveText("0:00");
  await page.getByRole("button", { name: "Pause" }).click();

  await page.getByRole("slider", { name: "Race position" }).press("End");
  await expect(page.getByTestId("replay-team-A")).toContainText("Finished in 52:42");
  await expect(page.getByTestId("replay-team-B")).toContainText("Finished in 52:59");
});

test("replay is only shown when comparing divisions that can be replayed", async ({ page }) => {
  await page.goto("/results/45300");
  await expect(page.getByRole("button", { name: "Workout Result" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Race Replay" })).toHaveCount(0);

  // 20975 is a Clan result
  await page.goto("/results/45300?compare=20975");
  await expect(page.getByRole("button", { name: "Chart" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Race Replay" })).toHaveCount(0);
});

test("teams slide past each other when the lead changes", async ({ page }) => {
  await page.goto("/results/45300?compare=45301");
  const teams = page.getByTestId("replay-standings").locator("> div");
  const slider = page.getByRole("slider", { name: "Race position" });
  await slider.fill("1000");
  await expect(teams).toHaveText([/^ALonergan.*1st/, /^BSyme.*2nd/]);

  // Jump past the overtake and look at the entries before the slide has moved on.
  const offsets = await slider.evaluate(async (el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "1800");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((done) => setTimeout(done));
    return [...document.querySelectorAll("[data-testid=replay-standings] > div")].map((team) => {
      const [slide] = team.getAnimations();
      slide.pause();
      slide.currentTime = 0;
      const offset = new DOMMatrix(getComputedStyle(team).transform).m42;
      slide.finish();
      return offset;
    });
  });
  expect(offsets[0]).toBeGreaterThan(30); // the new leader comes up from 2nd
  expect(offsets[1]).toBeLessThan(-30);
  await expect(teams).toHaveText([/^BSyme.*1st/, /^ALonergan.*2nd/]);
});

for (const width of [360, 390, 800, 1100]) {
  test(`nothing moves during a replay at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // 20970 is a relay that takes over an hour, so it has a long name and a long clock.
    await page.goto("/results/20970?compare=45301");
    const slider = page.getByRole("slider", { name: "Race position" });
    await expect(slider).toBeEnabled();

    const seen = await slider.evaluate(async (el: HTMLInputElement) => {
      const card = el.closest(".rounded-lg")!;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      const layouts = new Set<string>();
      const clocks = new Set<string>();
      const cutOff = new Set<string>();
      for (let t = 0; t <= Number(el.max); t += 10) {
        setValue.call(el, String(t));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((done) => setTimeout(done)); // let React render
        const top = card.getBoundingClientRect().top;
        const parts = card.querySelectorAll("svg, [data-testid=replay-clock], [data-testid=replay-gap], [data-testid=replay-standings]");
        // Teams swap places inside the standings, but the standings must keep their place and height.
        layouts.add(
          [...parts].map((p) => p.getBoundingClientRect()).map((r) => `${Math.round(r.top - top)}+${Math.round(r.height)}`).join(),
        );
        clocks.add(card.querySelector("[data-testid=replay-clock]")!.textContent!);
        for (const line of card.querySelectorAll(".truncate, [data-testid=replay-clock]")) {
          if (line.scrollWidth > line.clientWidth) cutOff.add(line.textContent!);
        }
      }
      return { layouts: [...layouts], clocks: clocks.size, cutOff: [...cutOff] };
    });
    expect(seen.clocks).toBeGreaterThan(300); // the replay really was stepped through
    expect(seen.layouts).toHaveLength(1);
    expect(seen.cutOff).toEqual([]);
  });
}
