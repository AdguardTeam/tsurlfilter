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
 *
 * The guarantee pinned here is for a single-select and its `<option>`; the
 * other form controls from the same guard are covered by the jsdom unit tests.
 */
const BAIT_STYLE = [
    "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
    "div.adguard-bait { display: none !important; --adguard-hit: 'adguard3%3B7' !important; }",
].join('\n');

describe('CssHitsCounter: <select> state (AdguardBrowserExtension#3684)', () => {
    let counter: CssHitsCounter | undefined;
    let style: HTMLStyleElement | undefined;

    afterEach(() => {
        counter?.stop();
        counter = undefined;
        style?.remove();
        style = undefined;
        document.body.innerHTML = '';
    });

    test('keeps the selection when a page swaps a placeholder option for the saved one in one task', async () => {
        style = document.createElement('style');
        style.textContent = BAIT_STYLE;
        document.head.appendChild(style);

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

        const hits: Array<{ filterId: number; ruleIndex: number }> = [];
        let resolveHit: (() => void) | undefined;
        const hitSeen = new Promise<void>((resolve) => {
            resolveHit = resolve;
        });

        // The counter observes the page before the rebuild happens.
        counter = new CssHitsCounter((stats) => {
            stats.forEach((stat) => hits.push(stat));
            resolveHit?.();
        });

        // The counter must not fire a change event on the select either: the
        // page changes the selection programmatically, which never fires one.
        let changeCount = 0;
        select.addEventListener('change', () => {
            changeCount += 1;
        });

        // One task, like a SPA restoring its saved selection on load: the page
        // adds a placeholder option, selects it, removes it and selects the
        // saved preset. The removed placeholder is a detached probe that still
        // holds its selectedness.
        const placeholder = document.createElement('option');
        placeholder.value = 'placeholder';
        placeholder.text = 'Loading...';

        // Count insertions of the placeholder into the select. One is the
        // page's own append below; a second one would be a counter restore.
        const placeholderAdditions: Node[] = [];
        const selectObserver = new MutationObserver((records) => {
            records.forEach((record) => {
                record.addedNodes.forEach((node) => {
                    if (node === placeholder) {
                        placeholderAdditions.push(node);
                    }
                });
            });
        });
        selectObserver.observe(select, { childList: true });

        select.appendChild(placeholder);
        placeholder.selected = true;
        placeholder.remove();
        select.options[3].selected = true;

        expect(placeholder.selected).toBe(true);
        expect(select.value).toBe('3');

        // A regular bait added and removed in the same task. The counter
        // restores and counts it in the same mutation batch, so its hit is the
        // barrier: when it arrives, the counter has already processed the
        // placeholder too. Without it the assertions below could pass on a
        // counter that never ran.
        const bait = document.createElement('div');
        bait.className = 'adguard-bait';
        document.body.appendChild(bait);
        bait.remove();

        await hitSeen;

        // Deferred restorations run after the hit callback: the removed
        // collector retried a pending probe every 100 ms, so waiting one retry
        // window lets such a path fire before the assertions. The selection
        // must survive it too, not only the synchronous same-task restore.
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 150);
        });

        selectObserver.disconnect();

        // The bait was restored and counted in the same batch, so the counter
        // definitely ran: the assertions below cannot pass on a silent counter.
        expect(hits).toContainEqual(expect.objectContaining({ filterId: 3, ruleIndex: 7 }));
        // Only the page's own append. A second addition would mean the counter
        // put the removed option back into the live select.
        expect(placeholderAdditions).toHaveLength(1);
        // Re-inserting the selected placeholder would drop the selection to
        // the first option here, without a change event.
        expect(select.selectedIndex).toBe(3);
        expect(select.value).toBe('3');
        expect(changeCount).toBe(0);
    }, 5000);
});
