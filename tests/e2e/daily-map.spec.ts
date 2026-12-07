import { expect, test } from '@playwright/test';

test('daily map is usable on mobile and starts a city challenge with private puzzle data', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `127.0.0.${1 + Date.now() % 200}` });
  await page.goto('/kviz');

  await expect(page.getByRole('region', { name: 'Mapa dnevnog kviza' })).toBeVisible();
  await expect(page.locator('.daily-map-back')).toBeVisible();
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.site-footer')).toBeHidden();
  await expect(page.getByRole('region', { name: 'Napredak dnevnog kviza' })).toBeVisible();
  await page.locator('.daily-map-territories > summary').click();
  for (const city of ['Subotica', 'Novi Sad', 'Beograd', 'Ub', 'Užice', 'Kragujevac', 'Niš', 'Priština']) {
    await expect(page.getByRole('button', { name: new RegExp(city) })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);

  const guestToken = await page.evaluate(() => JSON.parse(localStorage.getItem('apoen.guest-session.v1') ?? '{}').token as string);
  expect(guestToken).toBeTruthy();
  const mapResponse = await page.request.get('/api/daily/map', { headers: { 'x-apoen-guest-token': guestToken } });
  expect(mapResponse.ok()).toBe(true);
  const map = await mapResponse.json();
  expect(map.map.territories).toHaveLength(8);
  expect(map.mystery).toMatchObject({ revealedCount: 0, answer: null, solved: false });
  expect(JSON.stringify(map)).not.toMatch(/acceptedAnswers|originalAsset|sourceFile/i);

  const suboticaPin = page.locator('.leaflet-marker-icon[title="Grad Subotica"]');
  await suboticaPin.click();
  const pinDialog = page.getByRole('dialog', { name: 'Grad Subotica' });
  await expect(pinDialog).toBeVisible();
  await expect(suboticaPin.locator('.apoen-map-pin-preview')).toContainText('Subotica');
  const pinBox = await suboticaPin.boundingBox();
  const popupBox = await page.locator('.apoen-city-popup').boundingBox();
  expect(pinBox && popupBox).toBeTruthy();
  expect(Math.abs((pinBox!.x + pinBox!.width / 2) - (popupBox!.x + popupBox!.width / 2))).toBeLessThan(280);
  await page.keyboard.press('Escape');
  await expect(pinDialog).not.toBeVisible();

  await page.getByRole('button', { name: /Subotica/ }).click();
  const cityDialog = page.getByRole('dialog', { name: 'Grad Subotica' });
  await expect(cityDialog).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zatvori prikaz grada' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(cityDialog).not.toBeVisible();
  await page.getByRole('button', { name: /Subotica/ }).click();
  await expect(page.getByRole('heading', { name: 'Na ivici' })).toBeVisible();
  await expect(page.getByLabel(/Iskoristi dnevni džoker/)).toBeVisible();
  await page.getByLabel(/Iskoristi dnevni džoker/).check();
  await expect(page.getByText('15.000 RSD', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Započni izazov' }).click();
  await expect(page).toHaveURL(/\/kviz\/[0-9a-f-]+/);
  await expect(page.locator('.gamehead')).toContainText('Na ivici');
  await expect(page.locator('.gameprompt')).toBeVisible();
  await page.getByRole('button', { name: 'Opcija A', exact: true }).click();
  await page.getByRole('button', { name: 'Opcija B', exact: true }).click();
  await page.getByRole('button', { name: 'Potvrdi odgovor' }).click();
  await expect(page.getByRole('status')).toContainText('Osvojeno: 15.000 RSD');
  await page.getByRole('link', { name: 'Nazad na mapu' }).click();
  await expect(page.getByRole('region', { name: 'Mapa dnevnog kviza' })).toBeVisible();
  await page.getByRole('button', { name: /Slika dana/ }).click();
  await expect(page.locator('.daily-mystery-grid img')).toHaveCount(10);
  await page.getByLabel('Tvoj odgovor').fill('pogrešan odgovor');
  await page.getByRole('button', { name: 'Pogodi', exact: true }).click();
  await expect(page.getByText(/Odgovor nije tačan/).first()).toBeVisible();
});

test('daily map layout has no horizontal overflow from 320px through desktop', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `127.0.0.${1 + Date.now() % 200}` });
  await page.goto('/kviz');
  await expect(page.getByRole('region', { name: 'Mapa dnevnog kviza' })).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), `horizontal overflow at ${width}px`).toBe(false);
  }
  const mapWidth = await page.locator('.daily-map-canvas').evaluate((element) => element.getBoundingClientRect().width);
  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(Math.abs(mapWidth - viewportWidth)).toBeLessThan(2);
});

test('desktop map opens territory details and the mystery panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/kviz');
  await expect(page.getByRole('region', { name: 'Mapa dnevnog kviza' })).toBeVisible();
  const pin = page.locator('.leaflet-marker-icon[title="Grad Beograd"]');
  await pin.click();
  const dialog = page.getByRole('dialog', { name: 'Grad Beograd' });
  await expect(dialog).toBeVisible();
  await expect(pin.locator('.apoen-map-pin-preview')).toContainText('Beograd');
  const pinBox = await pin.boundingBox();
  const popupBox = await page.locator('.apoen-city-popup').boundingBox();
  expect(pinBox && popupBox).toBeTruthy();
  expect(Math.abs((pinBox!.x + pinBox!.width / 2) - (popupBox!.x + popupBox!.width / 2))).toBeLessThan(280);
  await expect(dialog.getByText('Format', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  const toggle = page.getByRole('button', { name: /Slika dana/ });
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Zatvori sliku' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'Pogodi sliku dana' })).toBeVisible();
});
