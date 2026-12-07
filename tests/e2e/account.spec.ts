import { expect, test } from '@playwright/test';

test('public home stays responsive and exposes the apoen PWA shell', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Današnji kviz je spreman' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pokreni današnji kviz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'MOJA BANKA' })).toBeVisible();

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), `horizontal overflow at ${width}px`).toBe(false);
  }

  const manifestResponse = await request.get('/manifest.webmanifest');
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('apoen');
  expect(manifest.short_name).toBe('apoen');
  expect(manifest.start_url).toBe('/');
  expect(manifest.icons.some((icon: { sizes: string }) => icon.sizes === '192x192')).toBe(true);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  const worker = await request.get('/sw.js').then((response) => response.text());
  expect(worker).toContain("const OFFLINE_PAGE = '/offline'");
  expect(worker).not.toContain('skipWaiting');
});

test('registered player keeps bank and leaderboard rewards after the mapped challenge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stamp = Date.now();
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `127.0.0.${1 + stamp % 200}` });
  await page.goto('/register');
  await page.getByLabel('Email').fill(`daily-map-${stamp}@example.test`);
  await page.getByLabel('Nadimak').fill(`mapa${stamp}`);
  await page.getByLabel('Grad ili opština').selectOption('Novi Sad');
  await page.getByLabel('Lozinka').fill('Local-E2E-Daily-Map-2026!');
  const registrationResponse = page.waitForResponse((response) => response.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Registracija' }).click();
  const registered = await registrationResponse;
  expect(registered.ok(), await registered.text()).toBe(true);
  await expect(page).toHaveURL('http://localhost:3000/');

  await page.goto('/kviz');
  await expect(page.getByRole('heading', { name: 'Izaberi grad' })).toBeVisible();
  await page.getByRole('button', { name: /Subotica/ }).click();
  await page.getByRole('button', { name: 'Započni izazov' }).click();
  await expect(page.locator('.gameprompt')).toBeVisible();
  await page.getByRole('button', { name: 'Opcija A', exact: true }).click();
  await page.getByRole('button', { name: 'Opcija B', exact: true }).click();
  await page.getByRole('button', { name: 'Potvrdi odgovor' }).click();
  await expect(page.getByRole('status')).toContainText('Osvojeno: 5.000 RSD');

  await page.goto('/banka');
  await expect(page.getByRole('region', { name: 'Ukupno stanje banke' })).toContainText('5.000');
  const leaderboard = await page.request.get('/api/leaderboard?page=1').then((response) => response.json());
  expect(leaderboard).toHaveProperty('me');
  expect(leaderboard).toHaveProperty('gap');
  expect(leaderboard).toHaveProperty('asOf');
  expect(leaderboard).toHaveProperty('totalRows');
  await page.goto('/rang-lista');
  await expect(page.getByRole('heading', { name: 'Rang-lista' })).toBeVisible();
});
