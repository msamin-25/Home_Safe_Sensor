/**
 * The online demo (static build, no backend), as deployed to Vercel.
 * Every page must work, no request may leave the site, and nothing may log an error.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://localhost:5175';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Fail the test if the page talks to anything but its own origin, or logs an error. */
function guard(page: Page) {
  const problems: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== ORIGIN) problems.push(`request to ${r.url()}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console error: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  return () => expect(problems, 'the online demo must stay on its own origin and log no errors').toEqual([]);
}

async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

async function signIn(page: Page) {
  await page.goto('/app');
  await expect(page.getByText(/This online demo runs entirely in your browser/)).toBeVisible();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Online demo', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Hi Amina' })).toBeVisible();
}

test.describe('every route loads directly (static hosting with an SPA fallback)', () => {
  const ROUTES: Array<[string, string]> = [
    ['/', 'If the stove is still hot'],
    ['/simulator?scenario=04-walked-away-and-left', 'Kitchen Simulator'],
    ['/journeys', 'Use-case journeys'],
    ['/journeys/amina', 'Use-case journeys'],
    ['/app', 'Family app'],
    ['/setup', 'Set up StillHot'],
    ['/hardware', 'Hardware explorer'],
    ['/economics', 'Economics calculator'],
    ['/privacy', 'Privacy, in plain language'],
    ['/no-such-page', 'Page not found'],
  ];
  for (const [path, heading] of ROUTES) {
    test(path, async ({ page }) => {
      const check = guard(page);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      check();
    });
  }
});

test('family app: sign in, see the live alert, reply, and the timeline updates', async ({ page }) => {
  const check = guard(page);
  await signIn(page);
  await expect(page.getByRole('link', { name: /Dad's place/ })).toBeVisible();
  await page.getByRole('link', { name: /Dad's place/ }).click();

  const banner = page.getByTestId('alert-banner');
  await expect(banner).toHaveAttribute('data-status', 'open');
  await expect(banner.getByRole('heading', { name: "Dad's stove is still hot and no one's in the kitchen" })).toBeVisible();
  await expect(page.getByTestId('timeline').getByText(/StillHot let Amina know/).first()).toBeVisible();

  await banner.getByRole('button', { name: /calling Dad/ }).click();
  await expect(banner).toHaveAttribute('data-status', 'acknowledged');
  await expect(page.getByTestId('timeline').getByText(/Amina is calling at \d{1,2}:\d{2} (am|pm)\./)).toBeVisible();

  await page.getByRole('button', { name: /Send a test/ }).first().click();
  await expect(page.getByText('Sent to Amina, Omar, Lena. Check that everyone received it.')).toBeVisible();
  await expect(page.getByTestId('timeline').getByText(/Test message sent at/)).toBeVisible();

  // Reload: the demo starts over (nothing was saved anywhere).
  await page.reload();
  await expect(page.getByTestId('alert-banner')).toHaveAttribute('data-status', 'open');
  check();
});

test('kitchen simulator: the "walked away and left" story runs in the browser', async ({ page }) => {
  const check = guard(page);
  await page.goto('/simulator?scenario=04-walked-away-and-left');
  await expect(page.getByText('Offline demo, running in your browser')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect to backend' })).toHaveCount(0);
  await page.getByRole('slider', { name: 'Speed' }).press('End');
  await page.getByTestId('play').click();
  const phone = page.getByRole('figure', { name: /Amina's phone/ });
  await expect(phone.getByText("Dad's stove is still hot")).toBeVisible({ timeout: 30_000 });
  await phone.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(phone.getByText('You acknowledged this')).toBeVisible();
  check();
});

test('setup wizard: a labelled preview where nothing is saved', async ({ page }) => {
  const check = guard(page);
  await page.goto('/setup');
  await expect(page.getByText('Online demo: nothing is saved')).toBeVisible();
  await page.getByRole('button', { name: 'No device? Use a simulated one' }).click();
  await page.getByTestId('setup-next').click();
  await page.getByRole('button', { name: "Dad's kitchen" }).click();
  await page.getByTestId('setup-next').click();
  const height = page.getByRole('slider', { name: 'Height above the cooktop' });
  for (let i = 0; i < 2; i++) await height.press('PageUp');
  const tilt = page.getByRole('slider', { name: 'Tilt toward the front' });
  for (let i = 0; i < 15; i++) await tilt.press('ArrowRight');
  await page.getByTestId('setup-next').click();
  await page.getByTestId('setup-next').click();
  await page.getByTestId('send-test').click();
  await page.getByTestId('setup-finish').click();
  await expect(page.getByRole('heading', { name: /All set/ })).toBeVisible();
  check();
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe WCAG 2.2 AA on the demo family app (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('stillhot-prefs', JSON.stringify({ state: { theme: t, fontScale: 1 }, version: 0 })), theme);
    await signIn(page);
    await page.waitForTimeout(300);
    await audit(page, `households (${theme})`);
    await page.getByRole('link', { name: /Dad's place/ }).click();
    await expect(page.getByTestId('alert-banner')).toBeVisible();
    await page.waitForTimeout(300);
    await audit(page, `Dad's place with a live alert (${theme})`);
  });
}
