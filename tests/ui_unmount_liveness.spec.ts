import { expect, test, type Locator } from '@playwright/test';
import { gotoPage, openPanel, SELECTORS } from './utils';

// DH-24614: tables built by a component must be released when it unmounts.
// Server-side state is keyed by run so tests running in parallel don't share tables.

/** Clicks Check until the status shows the expected built/alive table counts */
async function expectTableCounts(
  panel: Locator,
  built: number,
  alive: number
): Promise<void> {
  const expected = `Built: ${built}, Alive: ${alive}`;
  // Releasing a table is asynchronous (the client closes its export after the document update), so retry
  await expect(async () => {
    await panel.getByRole('button', { name: 'Check' }).click();
    await expect(panel.getByText(/^Built: \d+, Alive: \d+$/)).toHaveText(
      expected,
      { timeout: 1000 }
    );
  }).toPass({ timeout: 15000 });
}

test('unmounting a component releases the tables it built', async ({
  page,
}, testInfo) => {
  const runId = `${testInfo.testId}-${Date.now()}`;
  await gotoPage(page, `?run=${runId}`);
  await openPanel(
    page,
    'ui_unmount_liveness',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );
  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const mountCount = 3;
  /* eslint-disable no-await-in-loop */
  for (let i = 1; i <= mountCount; i += 1) {
    await panel.getByRole('button', { name: 'Mount', exact: true }).click();
    await expect(panel.locator('.iris-grid')).toBeVisible();
    // The table that is mounted now must still be alive
    await expectTableCounts(panel, i, 1);

    await panel.getByRole('button', { name: 'Unmount', exact: true }).click();
    await expect(panel.getByText('Unmounted', { exact: true })).toBeVisible();
    await expect(panel.locator('.iris-grid')).toHaveCount(0);
  }
  /* eslint-enable no-await-in-loop */

  await expectTableCounts(panel, mountCount, 0);
});

test('closing a widget releases the tables its components built', async ({
  page,
}, testInfo) => {
  const runId = `${testInfo.testId}-${Date.now()}`;
  await gotoPage(page, `?run=${runId}`);
  await openPanel(
    page,
    'ui_unmount_liveness',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );
  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  await panel.getByRole('button', { name: 'Mount', exact: true }).click();
  await expect(panel.locator('.iris-grid')).toBeVisible();
  await expectTableCounts(panel, 1, 1);

  // Closing the only panel closes the widget, which unmounts the whole component tree
  await page
    .locator('.lm_tab', { hasText: /^ui_unmount_liveness$/ })
    .locator('.lm_close_tab')
    .click();
  await expect(
    page.locator('.lm_tab', { hasText: /^ui_unmount_liveness$/ })
  ).toHaveCount(0);

  await openPanel(
    page,
    'ui_unmount_liveness_status',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );
  await expectTableCounts(
    page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE),
    1,
    0
  );
});
