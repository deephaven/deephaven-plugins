import { expect, test, type TestInfo } from '@playwright/test';
import { openPanel, gotoPage, SELECTORS } from './utils';

// Tests share global server-side state, so they run serially within each
// browser project, and each project uses its own widget (with its own global
// state) so parallel browser projects don't interfere with each other.
test.describe.configure({ mode: 'serial' });

function widgetName(testInfo: TestInfo): string {
  return `ui_shared_state_${testInfo.project.name}`;
}

test('shared state displays initial value', async ({ page }, testInfo) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    widgetName(testInfo),
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // Reset to known state (earlier tests may have changed it)
  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 0' })).toBeVisible();
  await expect(panel.getByText('Mirror: 0')).toBeVisible();
});

test('shared state syncs when increment button is clicked', async ({
  page,
}, testInfo) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    widgetName(testInfo),
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // Reset to known state
  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 0' })).toBeVisible();

  // Click increment
  await panel.getByRole('button', { name: 'Count: 0' }).click();

  // Both should show updated count
  await expect(panel.getByRole('button', { name: 'Count: 1' })).toBeVisible();
  await expect(panel.getByText('Mirror: 1')).toBeVisible();

  // Click again
  await panel.getByRole('button', { name: 'Count: 1' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 2' })).toBeVisible();
  await expect(panel.getByText('Mirror: 2')).toBeVisible();
});

test('shared state resets correctly', async ({ page }, testInfo) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    widgetName(testInfo),
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // Reset to known state
  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 0' })).toBeVisible();

  // Increment then reset
  await panel.getByRole('button', { name: 'Count: 0' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 1' })).toBeVisible();

  await panel.getByRole('button', { name: 'Reset' }).click();
  await expect(panel.getByRole('button', { name: 'Count: 0' })).toBeVisible();
  await expect(panel.getByText('Mirror: 0')).toBeVisible();
});

test('shared state with callable initializer displays initial value', async ({
  page,
}, testInfo) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    widgetName(testInfo),
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // The callable initializer returns ["initial"], so text always starts with "initial"
  await expect(panel.getByText('List: initial')).toBeVisible();
});

test('shared state with callable initializer updates correctly', async ({
  page,
}, testInfo) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    widgetName(testInfo),
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // Get the current list text before clicking
  const listText = panel.getByText('List: ');
  const textBefore = await listText.textContent();

  // Click "Add item" to append to the list
  await panel.getByRole('button', { name: 'Add item' }).click();

  // Verify the list now has more content than before
  await expect(listText).not.toHaveText(textBefore!);
});
