import { test, expect } from "@playwright/test";

test("two compared results can be replayed on the course map", async ({ page }) => {
  await page.goto("/results/45300?compare=45301");
  await page.getByRole("button", { name: "Replay", exact: true }).click();

  const clock = page.getByTestId("replay-clock");
  await expect(clock).toHaveText("0:00");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(clock).not.toHaveText("0:00");
  await page.getByRole("button", { name: "Pause" }).click();

  await page.getByRole("slider", { name: "Race position" }).press("End");
  await expect(page.getByTestId("replay-team-A")).toContainText("Finished in 52:42");
  await expect(page.getByTestId("replay-team-B")).toContainText("Finished in 52:59");
});

test("replay is only offered when comparing divisions that can be replayed", async ({ page }) => {
  await page.goto("/results/45300");
  await expect(page.getByRole("button", { name: "Workout Result" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay", exact: true })).toHaveCount(0);

  // 20975 is a Clan result
  await page.goto("/results/45300?compare=20975");
  await expect(page.getByRole("button", { name: "Chart" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay", exact: true })).toHaveCount(0);
});
