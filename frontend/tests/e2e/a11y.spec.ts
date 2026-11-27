import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')} → ${v.nodes[0]?.failureSummary?.split('\n')[1] ?? ''}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

const PAGES: Array<[string, string, string]> = [
  ['home', '/', 'If the stove is still hot'],
  ['simulator', '/simulator?engine=local&scenario=04-walked-away-and-left', 'Kitchen Simulator'],
  ['journeys (Amina)', '/journeys/amina', 'Use-case journeys'],
  ['journeys (Grace)', '/journeys/grace', 'Use-case journeys'],
  ['family app sign-in', '/app', 'Family app'],
  ['setup', '/setup', 'Set up StillHot'],
  ['hardware', '/hardware', 'Hardware explorer'],
  ['economics', '/economics', 'Economics calculator'],
  ['privacy', '/privacy', 'Privacy, in plain language'],
  ['not found', '/nope', 'Page not found'],
];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`axe WCAG 2.2 AA, ${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('stillhot-prefs', JSON.stringify({ state: { theme: t, fontScale: 1 }, version: 0 })), theme);
    });

    for (const [label, path, heading] of PAGES) {
      test(label, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading }).first()).toBeAttached();
        await page.waitForTimeout(400);
        await audit(page, `${label} (${theme})`);
      });
    }

    test('simulator mid-alert (phone actions, alert colours)', async ({ page }) => {
      await page.goto('/simulator?engine=local&scenario=04-walked-away-and-left');
      await page.getByRole('slider', { name: 'Speed' }).press('End');
      await page.getByTestId('play').click();
      await expect(page.getByRole('figure', { name: /Amina's phone/ }).getByText("Dad's stove is still hot")).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('play').click();
      await audit(page, `simulator mid-alert (${theme})`);
    });

    test('family app household view', async ({ page }) => {
      await page.goto('/app');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('link', { name: /Dad's place/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: "Dad's place" })).toBeVisible();
      await audit(page, `household (${theme})`);
      for (const tab of ['People & order', 'Weekly summary', 'Agreement & privacy']) {
        await page.getByRole('tab', { name: tab }).click();
        await page.waitForTimeout(300);
        await audit(page, `household / ${tab} (${theme})`);
      }
    });
  });
}

test('text can be enlarged to 130% and the layout still works', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stillhot-prefs', JSON.stringify({ state: { theme: 'light', fontScale: 1.3 }, version: 0 })));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/simulator?engine=local');
  await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Simulator' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await audit(page, 'simulator at 130% on mobile');
});
