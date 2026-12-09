import {
    afterEach,
    describe,
    expect,
    test,
} from 'vitest';

import { CssHitsCounter } from '../../src/lib/common/content-script/css-hits-counter';

/**
 * Pins the user-visible outcome of
 * [AdguardBrowserExtension#3684](https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3684):
 * the counter restores a detached probe only in the same-task path, and it
 * must never put a form control back into a live `<select>`.
 *
 * In Chromium, inserting a detached `<option>` that still holds its
 * selectedness into a single-select unselects every other option. Removing it
 * again leaves the select with no selected option, so the browser silently
 * resets it to the first option without a `change` event, and the page state
 * desyncs. Only a real browser has this behavior: the jsdom unit tests can
 * assert that the node is not re-inserted, but not that the user's selection
 * survives.
 */
describe('CssHitsCounter: <select> state (AdguardBrowserExtension#3684)', () => {
    let counter: CssHitsCounter | undefined;

    afterEach(() => {
        counter?.stop();
        counter = undefined;
        document.body.innerHTML = '';
    });

    test('keeps the selection when a page rebuilds its options in one task', async () => {
        document.body.innerHTML = '<select id="presets"></select>';
        const select = document.getElementById('presets') as HTMLSelectElement;

        ['Default', 'Preset A', 'Preset B', 'Preset C'].forEach((name, index) => {
            const option = document.createElement('option');
            option.value = String(index);
            option.text = name;
            select.appendChild(option);
        });
        select.selectedIndex = 3;
        expect(select.value).toBe('3');

        // The counter observes the page before the rebuild happens.
        counter = new CssHitsCounter(() => {});

        // One task, like a SPA restoring its saved selection on load: the page
        // adds a placeholder option, selects it, removes it and selects the
        // saved preset. The removed placeholder is a detached probe that still
        // holds its selectedness.
        const placeholder = document.createElement('option');
        placeholder.value = 'placeholder';
        placeholder.text = 'Loading...';
        select.appendChild(placeholder);
        placeholder.selected = true;
        placeholder.remove();
        select.options[3].selected = true;

        expect(placeholder.selected).toBe(true);
        expect(select.value).toBe('3');

        // MutationObserver callbacks run as microtasks, so one macrotask is
        // enough for the counter to process the rebuild and restore the probe
        // if it is allowed to. Re-inserting the selected placeholder drops the
        // selection to the first option here.
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 0);
        });

        expect(select.selectedIndex).toBe(3);
        expect(select.value).toBe('3');
    });
});
