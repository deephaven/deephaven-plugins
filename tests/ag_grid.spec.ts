import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPanel, gotoPage } from './utils';

/**
 * Open the filter popup for a column header. AG Grid keeps the popup open after
 * clicking Apply, and clicking the filter button again toggles it closed, so close
 * any open popup first.
 */
async function openFilterPopup(page: Page, header: Locator): Promise<Locator> {
  const filterPopup = page.locator('.ag-filter');
  if (await filterPopup.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(filterPopup).toBeHidden();
  }
  await header.locator('.ag-header-cell-filter-button').click();
  await expect(filterPopup).toBeVisible();
  return filterPopup;
}

test('AgGrid loads', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_random');
  const agRoot = page.locator('.ag-root');
  // Wait for rows to render so the screenshot isn't of an empty grid
  await expect(
    agRoot.locator('.ag-grid-scrolling-container .ag-row').first()
  ).toBeVisible();
  await expect(agRoot).toHaveScreenshot();
});

test('AgGrid with RollupTable loads', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_rollup');
  const agRoot = page.locator('.ag-root');
  // Wait for rows to render so the screenshot isn't of an empty grid
  await expect(
    agRoot.locator('.ag-grid-scrolling-container .ag-row').first()
  ).toBeVisible();
  await expect(agRoot).toHaveScreenshot();
});

/**
 * Drag a column from the Columns tool panel to one of its drop zones.
 * AG Grid only starts a drag once the pointer moves, so move in steps.
 */
async function dragColumnToZone(
  page: Page,
  agRoot: Locator,
  columnName: string,
  zone: 'rowgroup' | 'aggregation'
): Promise<void> {
  const handle = agRoot
    .locator('.ag-column-select-column', {
      has: page.getByText(columnName, { exact: true }),
    })
    .locator('.ag-column-select-column-drag-handle');
  const handleBox = await handle.boundingBox();
  const zoneBox = await agRoot
    .locator(`.ag-column-drop-vertical-${zone}`)
    .boundingBox();
  if (handleBox == null || zoneBox == null) {
    throw new Error(`Unable to drag ${columnName} to ${zone}`);
  }
  await page.mouse.move(
    handleBox.x + handleBox.width / 2,
    handleBox.y + handleBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(handleBox.x + 10, handleBox.y + 10, { steps: 5 });
  await page.mouse.move(
    zoneBox.x + zoneBox.width / 2,
    zoneBox.y + zoneBox.height / 2,
    { steps: 20 }
  );
  await page.mouse.up();
}

test('AgGrid with the viewport row model loads', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_random_viewport');
  const agRoot = page.locator('.ag-root');
  await expect(
    agRoot.locator('.ag-row[row-index="3"] [col-id="Y"]')
  ).toHaveText('9');
});

test('AgGrid with RollupTable expands and collapses rows', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_rollup');
  const agRoot = page.locator('.ag-root');
  const rows = agRoot.locator('.ag-grid-scrolling-container .ag-row');
  // The root row and the 5 groups
  await expect(rows).toHaveCount(6);

  const group0 = agRoot.locator('.ag-row[row-index="1"]');
  await group0.locator('.ag-icon-tree-closed').click();
  // Group 0 has 3 subgroups, shown after it
  await expect(rows).toHaveCount(9);
  await expect(group0.locator('.ag-icon-tree-open')).toBeVisible();
  await expect(
    agRoot.locator('.ag-row[row-index="2"] [col-id="Subgroup"]')
  ).toHaveText('0');
  await expect(
    agRoot.locator('.ag-row[row-index="5"] [col-id="Group"]')
  ).toHaveText('1');

  await group0.locator('.ag-icon-tree-open').click();
  await expect(rows).toHaveCount(6);
  await expect(
    agRoot.locator('.ag-row[row-index="2"] [col-id="Group"]')
  ).toHaveText('1');
});

test('AgGrid groups and aggregates rows on the server', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_grouping');
  const agRoot = page.locator('.ag-root-wrapper');
  await expect(agRoot.locator('.ag-row').first()).toBeVisible();

  await agRoot.locator('.ag-side-button', { hasText: 'Columns' }).click();
  await dragColumnToZone(page, agRoot, 'Sym', 'rowgroup');
  const groupRows = agRoot.locator('.ag-row.ag-row-group');
  await expect(groupRows).toHaveCount(3);

  await dragColumnToZone(page, agRoot, 'Val', 'aggregation');
  // Groups are in order of first appearance
  const s1 = agRoot.locator('.ag-row[row-index="1"]');
  await expect(s1).toContainText('S1');
  // Sum of the values 1, 4, 7, ..., 97
  await expect(s1.locator('[col-id="Val"]')).toHaveText('1,617');

  await s1.locator('.ag-group-contracted').click();
  await expect(
    agRoot.locator('.ag-row[row-index="2"] [col-id="Val"]')
  ).toHaveText('1');
});

test('Column headers match column names match exactly', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_foo_bar');
  await expect(page.locator('.ag-header-cell-text')).toHaveText([
    'Foo_Bar',
    'FooBar',
  ]);
});

test('Grid restores rows after clearing a filter that returned zero rows', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_random');

  const agRoot = page.locator('.ag-root');
  await expect(agRoot).toBeVisible();

  // Wait for rows to load
  const rows = agRoot.locator('.ag-grid-scrolling-container .ag-row');
  await expect(rows.first()).toBeVisible();
  const initialRowCount = await rows.count();
  expect(initialRowCount).toBeGreaterThan(0);

  // Open the filter popup on the X column by clicking its filter icon
  const xHeader = agRoot.locator('.ag-header-cell').first();
  // Change the filter type dropdown from "Equals" to "Greater than"
  const filterPopup = await openFilterPopup(page, xHeader);
  await filterPopup.locator('.ag-filter-select').click();
  await page.getByRole('option', { name: 'Greater than', exact: true }).click();

  // Type a value that matches zero rows (X only goes up to 99)
  const filterInput = filterPopup.getByLabel('Filter Value');
  await filterInput.fill('99999');

  // Click Apply
  await filterPopup.getByRole('button', { name: 'Apply' }).click();

  // Wait for the grid to show no rows
  await expect(rows).toHaveCount(0, { timeout: 5000 });

  // Re-open the filter popup and click Reset to clear the filter
  await openFilterPopup(page, xHeader);
  await filterPopup.getByRole('button', { name: 'Reset' }).click();

  // Rows should be restored
  await expect(rows.first()).toBeVisible({ timeout: 5000 });
  const restoredRowCount = await rows.count();
  expect(restoredRowCount).toBeGreaterThan(0);
});

test('Text filters are case-insensitive by default', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_mixed_case');

  const agRoot = page.locator('.ag-root');
  await expect(agRoot).toBeVisible();

  // Wait for all 5 rows to load
  const rows = agRoot.locator('.ag-grid-scrolling-container .ag-row');
  await expect(rows).toHaveCount(5);

  // Open the filter popup on the Fruit column
  const fruitHeader = agRoot.locator('.ag-header-cell').first();
  const filterPopup = await openFilterPopup(page, fruitHeader);

  // Select the "Equals" filter type
  await filterPopup.locator('.ag-filter-select').click();
  await page.getByRole('option', { name: 'Equals', exact: true }).click();

  // Filter for "apple" and apply - should match "Apple", "apple", and "APPLE"
  const filterInput = filterPopup.getByLabel('Filter Value');
  await filterInput.fill('apple');
  await filterPopup.getByRole('button', { name: 'Apply' }).click();
  await expect(rows).toHaveCount(3, { timeout: 5000 });

  // Change to a "Starts with" filter - should match "Banana" and "banana"
  await openFilterPopup(page, fruitHeader);
  // Once a filter is applied, AG Grid shows an extra condition row, so target the first one
  await filterPopup.locator('.ag-filter-select').first().click();
  await page.getByRole('option', { name: 'Begins with', exact: true }).click();
  await filterInput.first().fill('ban');
  await filterPopup.getByRole('button', { name: 'Apply' }).click();
  await expect(rows).toHaveCount(2, { timeout: 5000 });
});

test('Text filters are case-sensitive when caseSensitive is set in column_defs', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(page, 'ag_case_sensitive');

  const agRoot = page.locator('.ag-root');
  await expect(agRoot).toBeVisible();

  // Wait for all 5 rows to load
  const rows = agRoot.locator('.ag-grid-scrolling-container .ag-row');
  await expect(rows).toHaveCount(5);

  // Open the filter popup on the Fruit column
  const fruitHeader = agRoot.locator('.ag-header-cell').first();
  const filterPopup = await openFilterPopup(page, fruitHeader);

  // Select the "Equals" filter type
  await filterPopup.locator('.ag-filter-select').click();
  await page.getByRole('option', { name: 'Equals', exact: true }).click();

  // Filter for "apple" and apply - should only match the lowercase "apple"
  const filterInput = filterPopup.getByLabel('Filter Value');
  await filterInput.fill('apple');
  await filterPopup.getByRole('button', { name: 'Apply' }).click();
  await expect(rows).toHaveCount(1, { timeout: 5000 });

  // Change to a "Begins with" filter - should only match the lowercase "banana"
  await openFilterPopup(page, fruitHeader);
  // Once a filter is applied, AG Grid shows an extra condition row, so target the first one
  await filterPopup.locator('.ag-filter-select').first().click();
  await page.getByRole('option', { name: 'Begins with', exact: true }).click();
  await filterInput.first().fill('ban');
  await filterPopup.getByRole('button', { name: 'Apply' }).click();
  await expect(rows).toHaveCount(1, { timeout: 5000 });
});
