import { expect, test, type Page } from '@playwright/test';
import {
  SELECTORS,
  openPanel,
  gotoPage,
  clickGridRow,
  waitForGridRender,
  clickGridColumnHeader,
  clickGridQuickFilterCell,
  setGridQuickFilter,
  waitForLoad,
} from './utils';

test.describe('UI table', () => {
  [
    't_alignment',
    't_background_color',
    't_color',
    't_color_column_source',
    't_priority',
    't_value_format',
    't_display_names',
    't_single_agg',
    't_bottom_agg',
    't_top_agg',
    't_databar_basic',
    't_databar_multi_cols',
    't_databar_full_options',
    't_databar_conditional',
    't_databar_priority',
    't_databar_mixed',
    't_databar_gradient',
    't_databar_text_color',
    't_databar_gradient_text_color',
    't_databar_pos_neg_text_color',
    't_heatmap_basic',
    't_heatmap_diverging',
    't_heatmap_multistop',
    't_heatmap_positioned_stops',
    't_heatmap_text_color',
    't_heatmap_both',
    't_heatmap_databar_overlay',
    't_heatmap_databar_mixed',
    't_programmatic_sort_asc',
    't_programmatic_sort_abs_desc',
    't_rollup_format',
  ].forEach(name => {
    test(name, async ({ page }) => {
      await gotoPage(page, '');
      await openPanel(page, name, SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

      const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
      await waitForGridRender(locator);

      await expect(locator).toHaveScreenshot();
    });
  });
});

test('UI table responds to prop changes', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    'toggle_table',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  // Wait for the grid to paint its data so the screenshot isn't of a blank grid
  await waitForGridRender(locator);

  await expect(locator).toHaveScreenshot();

  // Each toggle round-trips to the server, and the buttons are inside the
  // screenshot region. Wait for the button to relabel itself before shooting:
  // the label and the table's new props arrive in the same render, so a
  // relabelled button means the toggle landed. Without this, a screenshot can
  // stabilize on the pre-click frame -- harmless when comparing against a
  // baseline (the mismatch just retries) but silently baked in by
  // --update-snapshots, which has nothing to compare against.
  await locator.getByRole('button', { name: 'formatting' }).click();
  await expect(
    locator.getByRole('button', { name: 'Turn formatting on' })
  ).toBeVisible();
  await expect(locator).toHaveScreenshot();

  await locator.getByRole('button', { name: 'databars' }).click();
  await expect(
    locator.getByRole('button', { name: 'Turn databars on' })
  ).toBeVisible();
  await expect(locator).toHaveScreenshot();

  await locator.getByRole('button', { name: 'case' }).click();
  await expect(
    locator.getByRole('button', { name: 'Original case' })
  ).toBeVisible();
  await expect(locator).toHaveScreenshot();
});

test('UI table on_selection_change', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 't_selection', SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const locator = page.locator(
    `${SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE} .iris-grid`
  );

  await clickGridRow(locator, 3);
  await expect(page.getByText('Selection: CAT/PETX')).toBeVisible();

  await clickGridRow(locator, 0, { modifiers: ['ControlOrMeta'] });
  await expect(page.getByText('Selection: BIRD/TPET, CAT/PETX')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByText('Selection: None')).toBeVisible();
});

/**
 * Opens a keyed selection panel, clicks row 3, and asserts the Idx values that
 * on_selection_change received.
 */
async function expectKeyedSelectionChange(
  page: Page,
  panel: string,
  expected: string
) {
  await gotoPage(page, '');
  await openPanel(page, panel, SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const panelEl = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = panelEl.locator('.iris-grid');

  await clickGridRow(grid, 3);
  await expect(panelEl.getByText(`Selection: ${expected}`)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(panelEl.getByText('Selection: None')).toBeVisible();
}

test('UI table on_selection_change with table keys', async ({ page }) => {
  // Every row with the clicked row's Sym is selected
  await expectKeyedSelectionChange(page, 't_selection_server_keys', '3, 7, 11');
});

test('UI table on_selection_change with ui.table keys', async ({ page }) => {
  await expectKeyedSelectionChange(page, 't_selection_ui_keys', '3, 7, 11');
});

test('UI table on_selection_change with ui.table unique keys', async ({
  page,
}) => {
  await expectKeyedSelectionChange(page, 't_selection_ui_unique_keys', '3');
});

test('UI table selection after switching between ranged and keyed', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_selection_key_toggle',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panelEl = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = panelEl.locator('.iris-grid');
  const keyedSwitch = panelEl.getByRole('switch', { name: 'Keyed' });

  await clickGridRow(grid, 3);
  await expect(panelEl.getByText('Selection: 3')).toBeVisible();

  // Changing the keys clears the selection; the next one is keyed
  await keyedSwitch.click();
  await expect(panelEl.getByText('Selection: None')).toBeVisible();
  await clickGridRow(grid, 3);
  await expect(panelEl.getByText('Selection: 3, 7, 11')).toBeVisible();

  // Removing the keys clears the selection; the next one is ranged again
  await keyedSwitch.click();
  await expect(panelEl.getByText('Selection: None')).toBeVisible();
  await clickGridRow(grid, 3);
  await expect(panelEl.getByText('Selection: 3')).toBeVisible();
});

test('UI table keys override table keys', async ({ page }) => {
  // The table is keyed on Sym, but ui.table keys it on the unique Idx
  await expectKeyedSelectionChange(page, 't_selection_ui_keys_override', '3');
});

test('UI table with rollup table', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 't_rollup', SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  await expect(locator.locator('.iris-grid')).toBeVisible();
});

test('UI table with tree table', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(page, 't_tree', SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  await expect(locator.locator('.iris-grid')).toBeVisible();
});

// DH-22976: Explicit controlled props re-apply when their values change
// programmatically. The quick-filter change exercises IrisGrid's
// `updateQuickFilters` path.
test('UI table sorts and filters update programmatically', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_controlled',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  await expect(locator.locator('.iris-grid')).toBeVisible();
  await expect(locator).toHaveScreenshot();

  await locator.getByRole('button', { name: 'Update sort and filter' }).click();
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();
});

// DH-22976: User changes to default sorts and quick filters persist after refresh.
test('UI table user sorts and filters persist after refresh', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(page, 't_default', SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();

  // User changes the sort by clicking a column header and sets a quick filter.
  await clickGridColumnHeader(grid, 50);
  await waitForLoad(page);
  await setGridQuickFilter(grid, 10, 'DOG');
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();

  // Disable "Close Panels on Disconnect" so the layout is persisted on refresh.
  await page
    .getByRole('button', { name: 'More Actions...', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Close Panels on Disconnect', exact: true })
    .click();
  // Wait for the debounced setting to save before refreshing.
  await page.waitForTimeout(2000);

  await page.reload();
  await waitForLoad(page);

  // The user's sort and quick filter are restored from the persisted layout.
  await expect(locator).toHaveScreenshot();
});

// DH-22976: Controlled sorts and quick filters report user changes back to the
// server, and the round-tripped values become the new controlled values.
test('UI table controlled sorts and filters round-trip user changes', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_controlled_roundtrip',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();
  await expect(locator.getByText('Sorts: Size:ASC')).toBeVisible();
  await expect(locator.getByText('Filters: Sym=CAT')).toBeVisible();

  // Editing the `Sym` quick filter invokes `on_quick_filters_change`.
  await setGridQuickFilter(grid, 10, 'DOG');
  await waitForLoad(page);
  await expect(locator.getByText('Filters: Sym=DOG')).toBeVisible();

  // Sorting by clicking the `Sym` header invokes `on_sorts_change`.
  await clickGridColumnHeader(grid, 50);
  await waitForLoad(page);
  await expect(locator.getByText('Sorts: Sym:ASC')).toBeVisible();

  await expect(locator).toHaveScreenshot();
});

// DH-22976: `sorts` is controlled, `default_quick_filters` is not. A server update
// re-applies the sort but must leave the user's quick filter alone.
test('UI table controlled sorts with uncontrolled filters', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_sorts_controlled',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();

  // User owns the quick filter, so replace the initial `CAT` with `DOG`.
  await setGridQuickFilter(grid, 10, 'DOG');
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();

  // The server sets sorts to `Size:DESC` and quick filters to `Sym=BEAR`. Only
  // the sort applies; the filter stays on the user's `DOG`.
  await locator.getByRole('button', { name: 'Update sort and filter' }).click();
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();
});

// DH-22976: `quick_filters` is controlled, `default_sorts` is not. A server update
// re-applies the quick filter but must leave the user's sort alone.
test('UI table controlled filters with uncontrolled sorts', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_quick_filters_controlled',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();

  // User owns the sort, so replace the initial `Size:ASC` with `Sym:ASC`.
  await clickGridColumnHeader(grid, 50);
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();

  // The server sets sorts to `Size:DESC` and quick filters to `Sym=BEAR`. Only
  // the filter applies; the sort stays on the user's `Sym:ASC`.
  await locator.getByRole('button', { name: 'Update sort and filter' }).click();
  await waitForLoad(page);
  await expect(locator).toHaveScreenshot();
});

// DH-22976: `is_sorts_read_only` disables sorting without disabling filtering.
// The successful filter edit afterwards proves the widget was live, so the
// unchanged sort is the prop taking effect rather than a dropped interaction.
test('UI table read-only sorts', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_sorts_read_only',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();
  await expect(locator.getByText('Sorts: Size:ASC')).toBeVisible();

  // Clicking the `Sym` header would normally sort by it.
  await clickGridColumnHeader(grid, 50);
  await waitForLoad(page);

  // Filtering is still allowed.
  await setGridQuickFilter(grid, 10, 'DOG');
  await waitForLoad(page);
  await expect(locator.getByText('Filters: Sym=DOG')).toBeVisible();

  await expect(locator.getByText('Sorts: Size:ASC')).toBeVisible();
  await expect(locator).toHaveScreenshot();
});

// DH-22976: `is_quick_filters_read_only` disables filtering without disabling
// sorting. The successful sort afterwards proves the widget was live.
test('UI table read-only quick filters', async ({ page }) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_quick_filters_read_only',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const locator = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = locator.locator('.iris-grid');
  await expect(grid).toBeVisible();
  await expect(locator.getByText('Filters: Sym=CAT')).toBeVisible();

  // Editing the `Sym` filter cell would normally replace `CAT` with `DOG`.
  await clickGridQuickFilterCell(grid, 10);
  await page.keyboard.type('DOG');
  await page.keyboard.press('Enter');
  await waitForLoad(page);

  // Sorting is still allowed.
  await clickGridColumnHeader(grid, 50);
  await waitForLoad(page);
  await expect(locator.getByText('Sorts: Sym:ASC')).toBeVisible();

  await expect(locator.getByText('Filters: Sym=CAT')).toBeVisible();
  await expect(locator).toHaveScreenshot();
});

/**
 * Selects two non-contiguous rows, runs the server-side context menu action and
 * asserts the rows the callback received.
 */
async function expectContextMenuSelection(page: Page, panel: string) {
  await gotoPage(page, '');
  await openPanel(page, panel, SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);

  const panelEl = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = page.locator(
    `${SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE} .iris-grid`
  );

  await clickGridRow(grid, 3);
  await clickGridRow(grid, 0, { modifiers: ['ControlOrMeta'] });
  await clickGridRow(grid, 3, { button: 'right' });

  // The server-supplied items arrive after the menu opens, and inserting them
  // shifts every item below down a row. Clicking before that lands on whatever
  // was previously at those coordinates.
  await expect(page.locator('.loading-spinner-vertical-align')).toHaveCount(0);
  await page.locator('.btn-context-menu', { hasText: 'Set selection' }).click();

  // Rows come back in table order, not the order they were clicked.
  await expect(panelEl.getByRole('row')).toHaveText(['S0', 'S3']);
}

test('UI table context menu selection', async ({ page }) => {
  await expectContextMenuSelection(page, 't_context_menu_selection');
});

test('UI table context menu selection with keys', async ({ page }) => {
  await expectContextMenuSelection(page, 't_context_menu_keyed_selection');
});

test('UI table context menu selection with ui.table keys', async ({ page }) => {
  await expectContextMenuSelection(page, 't_context_menu_ui_keyed_selection');
});

test('UI table sends long and Instant values to Python as ints', async ({
  page,
}) => {
  await gotoPage(page, '');
  await openPanel(
    page,
    't_numeric_values',
    SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
  );

  const panelEl = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
  const grid = panelEl.locator('.iris-grid');

  // Row 1's Big is odd and above 2^53, so a JS number would round it to an even
  // value. An exact value proves it was not sent as a JS number.
  await clickGridRow(grid, 1);
  await expect(
    panelEl.getByText(
      'Row: Big=int:9007199254740995 Small=int:10000000001 Inst=int:1794306601000000002'
    )
  ).toBeVisible();

  // The table is keyed on Big, so selected_rows resolves by long key values.
  await clickGridRow(grid, 0, { modifiers: ['ControlOrMeta'] });
  await clickGridRow(grid, 1, { button: 'right' });
  await expect(page.locator('.loading-spinner-vertical-align')).toHaveCount(0);
  await page
    .locator('.btn-context-menu', { hasText: 'Describe values' })
    .click();

  await expect(
    panelEl.getByText(
      'Menu: Big=int:9007199254740995 Inst=int:1794306601000000002 [9007199254740994, 9007199254740995]'
    )
  ).toBeVisible();
});
