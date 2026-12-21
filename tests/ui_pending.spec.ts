import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoPage, openPanel, SELECTORS, waitForGridRender } from './utils';

// The `ui_pending` panel renders each component that shows a pending state, each with a handler that sleeps 1s.
// While a handler runs, the component gets the `ui-callback-pending` class, and after a short delay its ::before
// indicator shows: a ring around bordered components, or a bar under open ones (links, radios, checkboxes, quiet).

type Indicator = 'ring' | 'bar';

type PendingCase = {
  name: string;
  /** The element the user interacts with. The pending element must contain it. */
  target: (panel: Locator, page: Page) => Locator;
  /** Triggers the component's slow handler */
  trigger: (target: Locator, page: Page) => Promise<void>;
  indicator: Indicator;
};

const GRID_HEADER_HEIGHT = 30;
const GRID_ROW_HEIGHT = 19;

const click = (target: Locator) => target.click();

// Radios and checkboxes hide their input under a styled box, so force the click on the input
const forceClick = (target: Locator) => target.click({ force: true });

const fill =
  (value: string, key?: string) =>
  async (target: Locator): Promise<void> => {
    await target.fill(value);
    if (key != null) {
      await target.press(key);
    }
  };

const stepSegment = async (target: Locator): Promise<void> => {
  await target.click();
  await target.press('ArrowUp');
};

const selectOption = async (target: Locator, page: Page): Promise<void> => {
  // The first click on a combo box button can just focus the input, so click until the menu opens
  await expect(async () => {
    await target.click();
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('option', { name: 'Banana' }).click();
  // Multi select stays open after picking an option
  await page.keyboard.press('Escape');
};

const button = (name: string | RegExp) => (panel: Locator) =>
  panel.getByRole('button', {
    name,
    exact: typeof name === 'string' ? true : undefined,
  });

const dateSegment = (name: string) => (panel: Locator) =>
  panel
    .getByRole('group', { name, exact: true })
    .getByRole('spinbutton')
    .first();

const CASES: PendingCase[] = [
  {
    name: 'button',
    target: button('Button'),
    trigger: click,
    indicator: 'ring',
  },
  {
    name: 'action_button',
    target: button('Action button'),
    trigger: click,
    indicator: 'ring',
  },
  {
    name: 'quiet action_button',
    target: button('Quiet action button'),
    trigger: click,
    indicator: 'bar',
  },
  {
    name: 'toggle_button',
    target: button('Toggle button'),
    trigger: click,
    indicator: 'ring',
  },
  {
    name: 'logic_button',
    target: button('Logic button'),
    trigger: click,
    indicator: 'ring',
  },
  {
    name: 'link',
    target: panel => panel.getByRole('link', { name: 'Link', exact: true }),
    trigger: click,
    indicator: 'bar',
  },
  {
    name: 'text_field',
    target: panel =>
      panel.getByRole('textbox', { name: 'Text field', exact: true }),
    trigger: fill('abc'),
    indicator: 'ring',
  },
  {
    name: 'text_area',
    target: panel =>
      panel.getByRole('textbox', { name: 'Text area', exact: true }),
    trigger: fill('abc'),
    indicator: 'ring',
  },
  {
    name: 'number_field',
    target: panel =>
      panel.getByRole('textbox', { name: 'Number field', exact: true }),
    trigger: fill('5', 'Enter'),
    indicator: 'ring',
  },
  {
    name: 'search_field',
    target: panel =>
      panel.getByRole('searchbox', { name: 'Search field', exact: true }),
    trigger: fill('abc', 'Enter'),
    indicator: 'ring',
  },
  {
    name: 'date_field',
    target: dateSegment('Date field'),
    trigger: stepSegment,
    indicator: 'ring',
  },
  {
    name: 'time_field',
    target: dateSegment('Time field'),
    trigger: stepSegment,
    indicator: 'ring',
  },
  {
    name: 'date_picker',
    target: dateSegment('Date picker'),
    trigger: stepSegment,
    indicator: 'ring',
  },
  {
    name: 'date_range_picker',
    target: dateSegment('Date range picker'),
    trigger: stepSegment,
    indicator: 'ring',
  },
  {
    name: 'picker',
    target: button(/Picker$/),
    trigger: selectOption,
    indicator: 'ring',
  },
  {
    name: 'quiet picker',
    target: button(/Quiet picker$/),
    trigger: selectOption,
    indicator: 'bar',
  },
  {
    name: 'combo_box',
    target: button('Show suggestions Combo box'),
    trigger: selectOption,
    indicator: 'ring',
  },
  {
    name: 'multi_select',
    target: button('Toggle dropdown'),
    trigger: selectOption,
    indicator: 'ring',
  },
  {
    name: 'radio_group',
    target: panel => panel.getByRole('radio', { name: 'Banana', exact: true }),
    trigger: forceClick,
    indicator: 'bar',
  },
  {
    name: 'radio',
    target: panel =>
      panel.getByRole('radio', { name: 'Focus radio', exact: true }),
    trigger: target => target.focus(),
    indicator: 'bar',
  },
  {
    name: 'checkbox',
    target: panel =>
      panel.getByRole('checkbox', { name: 'Checkbox', exact: true }),
    trigger: forceClick,
    indicator: 'bar',
  },
  {
    name: 'checkbox_group',
    target: panel =>
      panel.getByRole('checkbox', { name: 'Group Banana', exact: true }),
    trigger: forceClick,
    indicator: 'bar',
  },
  {
    name: 'table',
    target: panel => panel.locator('.iris-grid .grid-wrapper'),
    trigger: async target => {
      await waitForGridRender(target);
      await target.dblclick({
        position: { x: 20, y: GRID_HEADER_HEIGHT + GRID_ROW_HEIGHT / 2 },
      });
    },
    indicator: 'ring',
  },
];

/**
 * Reads the pending indicator drawn by the ::before of the pending element,
 * or of the input wrapper for fields
 */
function getIndicator(
  pending: Locator
): Promise<{ kind: Indicator; isVisible: boolean }> {
  return pending.evaluate(el => {
    const host = el.classList.contains('ui-callback-pending-field')
      ? el.querySelector(":scope > [class*='spectrum-Field-field']")
      : el;
    if (host == null) {
      throw new Error('Pending field has no input wrapper');
    }
    const before = getComputedStyle(host, '::before');
    // The ring is masked to the border; the bar is a plain strip
    const kind: Indicator = before.maskImage !== 'none' ? 'ring' : 'bar';
    return { kind, isVisible: before.opacity === '1' };
  });
}

test.describe('ui callback pending state', () => {
  // Handlers for every widget on the server run on one thread, so running these slow handlers in parallel would
  // queue them behind each other. Run them in order instead.
  test.describe.configure({ mode: 'default' });

  CASES.forEach(({ name, target: getTarget, trigger, indicator }) => {
    test(`${name} shows a ${indicator} while its handler runs`, async ({
      page,
    }) => {
      await gotoPage(page, '');
      await openPanel(
        page,
        'ui_pending',
        SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE
      );

      const panel = page.locator(SELECTORS.WIDGET_LOADER_ELEMENT_VISIBLE);
      const target = getTarget(panel, page);
      const pending = panel.locator('.ui-callback-pending');
      await expect(target).toBeVisible();
      await expect(pending).toHaveCount(0);

      await trigger(target, page);

      await expect(pending).toHaveCount(1);
      const targetHandle = await target.elementHandle();
      expect(
        await pending.evaluate((el, t) => el.contains(t), targetHandle)
      ).toBe(true);
      await expect
        .poll(() => getIndicator(pending))
        .toEqual({ kind: indicator, isVisible: true });

      // Clears once the handler finishes
      await expect(pending).toHaveCount(0, { timeout: 30000 });
    });
  });
});
