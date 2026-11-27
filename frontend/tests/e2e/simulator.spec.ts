import { expect, test } from '@playwright/test';
import { setSpeed } from './helpers';

test.describe('Kitchen Simulator: "walked away and left"', () => {
  test('offline demo: the family phone receives the alert and acknowledges it', async ({ page }) => {
    await page.goto('/simulator?engine=local&scenario=04-walked-away-and-left');
    await expect(page.getByText('Simulated device').first()).toBeVisible();
    await expect(page.getByText('Offline demo, running in your browser')).toBeVisible();
    await expect(page.getByText('Story: Walked away and left')).toBeVisible();
    await setSpeed(page);
    await page.getByTestId('play').click();

    const state = page.getByTestId('sim-state');
    await expect(state).toHaveAttribute('data-state', 'LOCAL_ALERT', { timeout: 30_000 });
    await expect(page.getByText('Chiming in the kitchen').first()).toBeVisible();

    const phone = page.getByRole('figure', { name: /Amina's phone/ });
    await expect(phone.getByText("Dad's stove is still hot")).toBeVisible({ timeout: 30_000 });
    await expect(state).toHaveAttribute('data-state', 'FAMILY_ALERT');
    await phone.getByRole('button', { name: 'Acknowledge' }).click();

    await expect(state).toHaveAttribute('data-state', 'ACKNOWLEDGED', { timeout: 10_000 });
    await expect(phone.getByText('You acknowledged this')).toBeVisible();
    // The story continues: the neighbour arrives and the alert resolves itself.
    await expect(phone.getByText('All good', { exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test('backend mode: the real backend simulator delivers the alert over WebSocket', async ({ page }) => {
    await page.goto('/simulator?scenario=04-walked-away-and-left');
    await expect(page.getByText('Running on the StillHot backend')).toBeVisible({ timeout: 15_000 });
    await setSpeed(page);
    await page.getByTestId('play').click();
    const phone = page.getByRole('figure', { name: /Amina's phone/ });
    await expect(phone.getByText("Dad's stove is still hot")).toBeVisible({ timeout: 45_000 });
    await phone.getByRole('button', { name: 'Acknowledge' }).first().click();
    await expect(page.getByTestId('sim-state')).toHaveAttribute('data-state', 'ACKNOWLEDGED', { timeout: 15_000 });
  });

  test('free play controls work from the keyboard', async ({ page }) => {
    await page.goto('/simulator?engine=local');
    await page.getByRole('slider', { name: 'Front left knob' }).focus();
    await page.keyboard.press('End');
    await expect(page.getByRole('slider', { name: 'Front left knob' })).toHaveAttribute('aria-valuenow', '10');
    await page.getByLabel('Where is Dad?').selectOption('out');
    await page.getByRole('button', { name: 'Step 10 seconds forward' }).click();
    await expect(page.getByTestId('sim-state')).toHaveAttribute('data-state', /IDLE|HEATING/);
  });
});
