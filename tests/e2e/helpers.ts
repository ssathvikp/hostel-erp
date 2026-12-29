import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// Next.js renders its own role="alert" route announcer, so page messages are
// always looked up inside <main>.
export const inMain = (page: Page) => page.getByRole("main");

/** Submits the sign-in form; waits until the app has moved past /login. */
export async function signIn(page: Page, email: string, password: string) {
  await submitSignIn(page, email, password);
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Submits the sign-in form without waiting, for tests that expect it to fail. */
export async function submitSignIn(page: Page, email: string, password: string) {
  if (!page.url().includes("/login")) await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signOut(page: Page) {
  const openNav = page.getByRole("button", { name: "Open navigation" });
  if (await openNav.isVisible()) await openNav.click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** The hostel panel lives in the sidebar, or the drawer on small screens. */
export async function openNavigation(page: Page) {
  const openNav = page.getByRole("button", { name: "Open navigation" });
  if (await openNav.isVisible()) await openNav.click();
}

/** Unfolds a section that starts folded on phones and is always open on larger screens. */
export async function unfold(page: Page, title: string) {
  const toggle = inMain(page).getByRole("button", { name: title, exact: true });
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.click();
  }
}

/** No WCAG 2.1 A or AA problem that a machine can find. */
export async function expectAccessible(page: Page) {
  // Next.js can stream the title in just after the page.
  await expect(page).toHaveTitle(/./);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect
    .soft(
      violations.map((v) => v.id),
      `accessibility on ${page.url()}`,
    )
    .toEqual([]);
}
