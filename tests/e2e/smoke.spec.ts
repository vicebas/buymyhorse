import { expect, test } from "@playwright/test";

test("root redirects to the public dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Horse Marketplace" })).toBeVisible();
});

test("marketplace is publicly available", async ({ page }) => {
  await page.goto("/marketplace");
  await expect(page.getByRole("heading", { name: "Browse Horses" })).toBeVisible();
});

test("protected buyer pages redirect to login", async ({ page }) => {
  await page.goto("/buyer/saved");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("a local test buyer can sign in and navigate authenticated pages", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(process.env.E2E_BUYER_EMAIL!);
  await page.getByLabel("Password").fill(process.env.E2E_BUYER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/buyer/saved");
  await expect(page.getByRole("heading", { name: "Favorites", exact: true })).toBeVisible();
});
