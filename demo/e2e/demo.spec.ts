import { expect, test } from '@playwright/test';

test('loads cleanly, self-contained, with a build stamp and provenance', async ({ page, baseURL }) => {
  const errors: string[] = [];
  const foreign: string[] = [];
  const origin = new URL(baseURL ?? '').origin;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('requestfailed', (request) => errors.push(`request failed: ${request.url()}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== origin) foreign.push(request.url());
  });

  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('footer')).toContainText(/commit [0-9a-f]{7}/);
  await expect(page.locator('footer')).toContainText('License');

  const version = await (await page.request.get('./version.json')).json();
  expect(version.commit).toMatch(/^[0-9a-f]{40}$/);

  await expect(page.locator('body')).not.toContainText('TODO');
  expect(errors, 'console errors and failed requests').toEqual([]);
  expect(foreign, 'requests to other origins').toEqual([]);
});

test('gates real recorded models: block, pass, and refuse bad evidence', async ({ page }) => {
  await page.goto('./');
  const stat = (key: string) => page.locator(`.stat[data-key="${key}"] .value`);

  // Default pair: GPT-4 0613 (pinned baseline) to 1106-preview. Critical cases regress.
  await expect(page.locator('#decision')).toHaveAttribute('data-decision', 'block');
  await expect(page.locator('#decision')).toContainText('BLOCK');
  await expect(stat('critical')).toHaveText('3');
  await expect(stat('newly_failing')).toHaveText('20');
  await expect(stat('fixed')).toHaveText('3');
  await expect(page.locator('#totals')).toContainText('baseline 119/140, candidate 102/140');
  await expect(page.locator('#totals')).toContainText('Critical cases passing: baseline 14/15, candidate 12/15');
  await expect(page.locator('#critical-list li')).toHaveCount(3);

  // Claude 2.0 to 2.1: eight noncritical cases newly fail, no critical case does, so the gate passes.
  await page.locator('button.preset', { hasText: 'Claude 2.0 to 2.1' }).click();
  await expect(page.locator('#decision')).toHaveAttribute('data-decision', 'pass');
  await expect(stat('newly_failing')).toHaveText('8');
  await expect(stat('fixed')).toHaveText('7');
  await expect(stat('critical')).toHaveText('0');

  // Strict mode makes every case critical, so the same pair now blocks.
  await page.locator('#strict').check();
  await expect(page.locator('#decision')).toHaveAttribute('data-decision', 'block');
  await expect(stat('critical')).toHaveText('8');
  await page.locator('#strict').uncheck();

  // Better overall, but one critical flip still blocks.
  await page.locator('button.preset', { hasText: 'Claude Instant to GPT-4 0613' }).click();
  await expect(page.locator('#decision')).toHaveAttribute('data-decision', 'block');
  await expect(stat('critical')).toHaveText('1');
  await expect(stat('fixed')).toHaveText('25');
  await expect(stat('newly_failing')).toHaveText('6');

  // An unchanged failure is labelled continuously failing, never newly failing.
  await page.locator('button.preset', { hasText: 'Claude Instant v1 to 1.2' }).click();
  await expect(page.locator('#decision')).toHaveAttribute('data-decision', 'pass');
  await expect(stat('continuously_failing')).toHaveText('40');
  await expect(stat('newly_failing')).toHaveText('0');
  await page.locator('#filter').selectOption('continuously_failing');
  await expect(page.locator('#cases tbody tr[data-case]')).toHaveCount(40);

  // Evidence drill-down names the recorded files and shows the recorded completion.
  await page.locator('#filter').selectOption('all');
  await page.locator('#cases tbody tr[data-case]').first().getByRole('button', { name: 'Evidence' }).click();
  await expect(page.locator('#cases')).toContainText('baseline/');

  // Tamper tests run the real engine on damaged copies of the recordings.
  await page.locator('#t-input').click();
  await expect(page.locator('#tamper-decision')).toHaveAttribute('data-decision', 'quarantined');
  await expect(page.locator('#tamper-detail')).toContainText('input hash mismatch');
  await page.locator('#t-missing').click();
  await expect(page.locator('#tamper-decision')).toHaveAttribute('data-decision', 'insufficient_evidence');
  await page.locator('#retries').selectOption('2');
  await page.locator('#t-timeout').click();
  await expect(page.locator('#tamper-detail')).toContainText('candidate timeout after 3 attempts; retries configured 2');
  await page.locator('#t-markup').click();
  await expect(page.locator('#tamper-detail')).toContainText('Live img or script tags in the exported gate.html: 0');
  await expect(page.locator('#tamper-detail')).toContainText('Escaped text present: yes');
});

test('usable at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
});

test('still renders when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
  });
  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await page.getByRole('button', { name: /theme/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);
});
