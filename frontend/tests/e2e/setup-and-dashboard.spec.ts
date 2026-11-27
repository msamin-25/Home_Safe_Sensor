import { expect, test } from '@playwright/test';
import { API, demoToken, playVectorIntoDevice } from './helpers';

test('setup wizard: scan → name → mount → invite → test, with a simulated device', async ({ page }) => {
  await page.goto('/setup');
  await expect(page.getByText(/practice household/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'No device? Use a simulated one' }).click();
  await expect(page.getByAltText(/QR code for simulated StillHot/)).toBeVisible();
  await page.getByTestId('setup-next').click();

  await expect(page.getByRole('heading', { name: 'Give it a name' })).toBeVisible();
  await page.getByRole('button', { name: "Dad's kitchen" }).click();
  await page.getByTestId('setup-next').click();

  await expect(page.getByRole('heading', { name: 'Mount it above the stove' })).toBeVisible();
  const height = page.getByRole('slider', { name: 'Height above the cooktop' });
  for (let i = 0; i < 2; i++) await height.press('PageUp'); // Radix PageUp = 10 steps → 68 cm
  const tilt = page.getByRole('slider', { name: 'Tilt toward the front' });
  for (let i = 0; i < 15; i++) await tilt.press('ArrowRight');
  await expect(page.getByText('Aimed at the burners ✓')).toBeVisible();
  await page.getByTestId('setup-next').click();

  await expect(page.getByRole('heading', { name: 'Who should StillHot tell?' })).toBeVisible();
  await page.getByTestId('setup-next').click();

  await expect(page.getByRole('heading', { name: 'Send a test message' })).toBeVisible();
  await page.getByTestId('send-test').click();
  await expect(page.getByText(/Sent to .*Amina/)).toBeVisible();
  await page.getByTestId('setup-finish').click();
  await expect(page.getByRole('heading', { name: /All set/ })).toBeVisible();
  await expect(page.getByText(/Set up in \d+ min/)).toBeVisible();
});

test('family app: one-tap acknowledgement of a real alert', async ({ page, request }) => {
  const token = await demoToken(request);
  const hh = (await (await request.get(`${API}/api/households`, { headers: { Authorization: `Bearer ${token}` } })).json()) as Array<{ id: number; name: string }>;
  const dads = hh.find((h) => h.name === "Dad's place")!;
  const devices = (await (await request.get(`${API}/api/households/${dads.id}/devices`, { headers: { Authorization: `Bearer ${token}` } })).json()) as Array<{ id: number }>;
  await playVectorIntoDevice(request, token, devices[0].id, '04-walked-away-and-left', 1010);

  await page.goto('/app');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: /Dad's place/ }).click();
  const banner = page.getByTestId('alert-banner');
  await expect(banner).toHaveAttribute('data-status', 'open');
  await expect(banner.getByRole('heading', { name: "Dad's stove is still hot and no one's in the kitchen" })).toBeVisible();
  await expect(page.getByTestId('timeline').getByText(/StillHot let Amina know/)).toBeVisible();

  await banner.getByRole('button', { name: /calling Dad/ }).click();
  await expect(banner).toHaveAttribute('data-status', 'acknowledged');
  await expect(banner.getByText(/Someone is calling/)).toBeVisible();
  await expect(page.getByTestId('timeline').getByText(/Amina is calling/)).toBeVisible();
});
