/**
 * @vitest-environment jsdom
 */

/* eslint-disable max-classes-per-file -- Tests declare a MutationObserver mock and a custom element locally. */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CssHitsCounter } from '../../../../src/lib';
import { mockMutationObserver, MutationObserverMock } from '../../../helpers/mutation-observer';

describe('CssHitsCounter', () => {
    const originalMutationObserver = window.MutationObserver;

    // A test below replaces `window.MutationObserver` with a mock. Restore the
    // real constructor after every test, so a mock never leaks into later
    // tests, including when an assertion fails.
    afterEach(() => {
        window.MutationObserver = originalMutationObserver;
    });

    /**
     * Temporarily removes the fixture elements with inline markers, so the
     * full scan does not report hits in tests that exercise a single path.
     *
     * @returns Function restoring the removed elements.
     */
    const removeFixtureMarkerElements = (): (() => void) => {
        const elements = ['hiddenDiv1', 'hiddenDiv2']
            .map((id) => document.getElementById(id))
            .filter((element): element is HTMLElement => element !== null)
            .map((element) => ({ element, parent: element.parentElement }));

        elements.forEach(({ element }) => element.remove());

        return () => {
            elements.forEach(({ element, parent }) => {
                parent?.appendChild(element);
            });
        };
    };

    // Mock document
    document.body.innerHTML = `
        <p>test</p>
        <div id="testDiv">
            <div id="childDiv"></div>
            <div id="hiddenDiv1" style="display: none; --adguard-hit:'adguard1%3B1';"></div>
            <div id="hiddenDiv2" style="display: none !important; --adguard-hit:'adguard2%3B2' !important;"></div>
         </div>
        `;

    it('checks class parameters', () => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const cssHitsCounter = new CssHitsCounter((stats: any): void => {});
        cssHitsCounter.stop();

        const elementToCount = {
            rules: [{ style: { content: 'adguard4;test-rule-ext-css' } }],
            node: document.getElementById('testDiv')!,
        };
        cssHitsCounter.countAffectedByExtendedCss(elementToCount);
    });

    it('checks counting', () => {
        const onCssHitsFound = vi.fn((stats: any): void => {
            expect(stats).toHaveLength(2);

            expect(stats[0].filterId).toBe(1);
            expect(stats[0].ruleIndex).toBe(1);
            expect(stats[0].element)
                .toBe('<div id="hiddenDiv1" style="display: none; --adguard-hit:\'adguard1%3B1\';">');

            expect(stats[1].filterId).toBe(2);
            expect(stats[1].ruleIndex).toBe(2);
            // eslint-disable-next-line max-len
            expect(stats[1].element).toBe('<div id="hiddenDiv2" style="display: none !important; --adguard-hit:\'adguard2%3B2\' !important;">');
        });

        const cssHitsCounter = new CssHitsCounter(onCssHitsFound);

        expect(onCssHitsFound).toHaveBeenCalled();

        cssHitsCounter.stop();
    });

    it('checks counting with mutations', () => {
        const onCssHitsFound = vi.fn((stats: any): void => {
            expect(stats).not.toBeNull();
        });

        let mutationObserverRef: any;

        /**
         * Mock mutation observer class.
         * In case original class doesn't work properly in vitest jsdom environment.
         */
        window.MutationObserver = class {
            private callback: MutationCallback;

            /**
             * Mock constructor.
             *
             * @param callback Mutation callback.
             */
            constructor(callback: MutationCallback) {
                this.callback = callback;

                // Keep the link to current instance
                // eslint-disable-next-line @typescript-eslint/no-this-alias
                mutationObserverRef = this;
            }

            /**
             * Disconnect mock.
             */
            // eslint-disable-next-line class-methods-use-this
            disconnect(): void {
                // do nothing;
            }

            /**
             * Observe mock.
             */
            // eslint-disable-next-line class-methods-use-this
            observe(): void {
                // do nothing;
            }

            /**
             * Take records mock.
             *
             * @returns Empty array.
             */
            // eslint-disable-next-line class-methods-use-this
            takeRecords(): MutationRecord[] {
                // do nothing;
                return [];
            }

            /**
             * Mock trigger mutations.
             *
             * @param mutations Mutations to trigger.
             */
            public trigger(mutations: MutationRecord[]): void {
                this.callback(mutations, this);
            }
        };

        const cssHitsCounter = new CssHitsCounter(onCssHitsFound);

        const template = document.createElement('div');
        // eslint-disable-next-line max-len
        template.innerHTML = '<div id="mutationDiv" style="display: none !important; --adguard-hit:\'adguard3%3B3\';"></div>';

        const mutationRecord = {
            addedNodes: [template],
            type: 'childList',
            attributeName: 'style',
            target: document.body,
        };
        mutationObserverRef!.trigger([mutationRecord]);

        expect(onCssHitsFound).toHaveBeenCalledTimes(2);
        expect(onCssHitsFound).toHaveBeenLastCalledWith([{
            filterId: 3,
            ruleIndex: 3,
            element: '<div id="mutationDiv" style="display: none !important; --adguard-hit:\'adguard3%3B3\';">',
        }]);

        cssHitsCounter.stop();
    });

    it('checks if countAffectedByExtendedCss is ok', () => {
        const onCssHitsFound = vi.fn((stats: any): void => {
            expect(stats).not.toBeNull();
        });

        const cssHitsCounter = new CssHitsCounter(onCssHitsFound);

        const elementToCount = {
            rules: [{ style: { content: 'some' } }],
            node: document.getElementById('testDiv')!,
        };

        let affectedElement = cssHitsCounter.countAffectedByExtendedCss(elementToCount);
        expect(affectedElement).toBe(elementToCount);

        elementToCount.rules[0].style.content = 'adguard4;4';

        affectedElement = cssHitsCounter.countAffectedByExtendedCss(elementToCount);

        expect(affectedElement).toBe(elementToCount);

        expect(onCssHitsFound).toHaveBeenCalledTimes(3);
        expect(onCssHitsFound).toHaveBeenLastCalledWith([{
            filterId: 4,
            ruleIndex: 4,
            element: '<div id="testDiv">',
        }]);
        // The reader is expected to clear the marker so it cannot be
        // painted on rules that don't also hide the element.
        expect(elementToCount.rules[0].style.content).toBe('');

        cssHitsCounter.stop();
    });

    it('does not restore elements removed by ExtendedCss (AG-56915)', async () => {
        const bait = document.createElement('div');

        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            // ExtendedCss reports the hit and removes the element itself.
            counter.countAffectedByExtendedCss({
                node: bait,
                rules: [{ style: { remove: 'true' } }],
            });

            // The element was added and removed in one task, so the observer
            // sees it as a probe and would put it back without the guard.
            document.body.appendChild(bait);
            bait.remove();

            // The spies are installed after the test's own append, so only a
            // restore by the counter can be recorded.
            const appendSpy = vi.spyOn(document.body, 'appendChild');
            const insertSpy = vi.spyOn(document.body, 'insertBefore');

            try {
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 0);
                });

                const restoredIntoBody = [...appendSpy.mock.calls, ...insertSpy.mock.calls]
                    .some(([node]) => node === bait);

                expect(restoredIntoBody).toBe(false);
                expect(bait.parentNode).toBeNull();
            } finally {
                appendSpy.mockRestore();
                insertSpy.mockRestore();
            }
        } finally {
            counter.stop();
        }
    });

    it('uses the elementToString default when options omit it', async () => {
        const style = document.createElement('style');
        style.textContent = [
            'div.default-string-bait',
            "{ display: none !important; --adguard-hit: 'adguard27%3B27' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'default-string-bait';
        document.body.appendChild(bait);

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound, {});

            await new Promise<void>((resolve) => {
                setTimeout(resolve, 50);
            });

            const flat = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            const hit = flat.find((stat) => stat.filterId === 27);

            expect(hit).toBeDefined();
            expect(typeof hit?.element).toBe('string');

            counter.stop();
        } finally {
            bait.remove();
            style.remove();
        }
    });

    it('does not restore a removed option into its select in the same task (AG-63343)', async () => {
        const select = document.createElement('select');
        const selected = document.createElement('option');
        selected.textContent = 'Preset C';
        select.appendChild(selected);
        document.body.appendChild(select);

        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            const placeholder = document.createElement('option');
            placeholder.textContent = 'Loading...';

            // The page adds and removes the placeholder in one task, so the
            // observer sees it as a probe and would put it back.
            select.appendChild(placeholder);
            placeholder.remove();

            // The spy is installed after the page's own append, so only a
            // restore by the counter can be recorded.
            const appendSpy = vi.spyOn(select, 'appendChild');

            try {
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 0);
                });

                const restoredIntoSelect = appendSpy.mock.calls
                    .some(([node]) => node === placeholder);
                expect(restoredIntoSelect).toBe(false);
                expect(placeholder.parentNode).toBeNull();
            } finally {
                appendSpy.mockRestore();
            }
        } finally {
            counter.stop();
            select.remove();
        }
    });

    it('counts a form control that stays in the page (AG-63343)', async () => {
        const style = document.createElement('style');
        style.textContent = [
            'input.form-bait',
            "{ display: none !important; --adguard-hit: 'adguard28%3B28' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        const input = document.createElement('input');
        input.className = 'form-bait';

        try {
            document.body.appendChild(input);

            // The element stays in the page, so the observer counts it in
            // place: only the re-insertion path skips form controls.
            await new Promise<void>((resolve) => {
                setTimeout(resolve, 0);
            });

            const flat = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            expect(flat).toContainEqual(expect.objectContaining({ filterId: 28, ruleIndex: 28 }));
        } finally {
            input.remove();
            counter.stop();
            style.remove();
        }
    });

    it('does not re-insert a custom element probe (AG-63343)', async () => {
        let connectedCount = 0;

        /**
         * Probe custom element that counts its insertions.
         */
        class ReviewProbe extends HTMLElement {
            /**
             * Counts insertions into the document.
             */
            // eslint-disable-next-line class-methods-use-this
            public connectedCallback(): void {
                connectedCount += 1;
            }
        }

        customElements.define('x-review-probe', ReviewProbe);

        const probe = document.createElement('x-review-probe');
        const counter = new CssHitsCounter(vi.fn());

        try {
            document.body.appendChild(probe);
            probe.remove();

            await new Promise<void>((resolve) => {
                setTimeout(resolve, 0);
            });

            // Only the page's own insertion ran the callback: re-inserting a
            // custom element would run it a second time.
            expect(connectedCount).toBe(1);
            expect(probe.parentNode).toBeNull();
        } finally {
            counter.stop();
        }
    });

    it('does not restore a probe whose subtree loads resources (AG-63343)', async () => {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = '<iframe title="probe"></iframe>';

        const counter = new CssHitsCounter(vi.fn());

        try {
            document.body.appendChild(wrapper);
            wrapper.remove();

            // The spy is installed after the page's own append, so only a
            // restore by the counter can be recorded.
            const appendSpy = vi.spyOn(document.body, 'appendChild');

            try {
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 0);
                });

                // Re-inserting the wrapper would reload the frame.
                const restored = appendSpy.mock.calls.some(([node]) => node === wrapper);
                expect(restored).toBe(false);
                expect(wrapper.parentNode).toBeNull();
            } finally {
                appendSpy.mockRestore();
            }
        } finally {
            counter.stop();
        }
    });

    it('does not restore a wrapper holding a form control (AG-63343)', async () => {
        const form = document.createElement('form');
        const pageRadio = document.createElement('input');
        pageRadio.type = 'radio';
        pageRadio.name = 'group';
        pageRadio.checked = true;
        form.appendChild(pageRadio);
        document.body.appendChild(form);

        const counter = new CssHitsCounter(vi.fn());

        try {
            const wrapper = document.createElement('div');
            const probeRadio = document.createElement('input');
            probeRadio.type = 'radio';
            probeRadio.name = 'group';
            probeRadio.checked = true;
            wrapper.appendChild(probeRadio);

            // The page adds and removes the wrapper in one task. Restoring it
            // would re-insert the checked radio and uncheck the page's own one.
            form.appendChild(wrapper);
            wrapper.remove();

            const appendSpy = vi.spyOn(form, 'appendChild');

            try {
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 0);
                });

                // The guard must look at the subtree, not only at the probe's
                // own tag.
                const restored = appendSpy.mock.calls.some(([node]) => node === wrapper);
                expect(restored).toBe(false);
                expect(wrapper.parentNode).toBeNull();
            } finally {
                appendSpy.mockRestore();
            }
        } finally {
            counter.stop();
            form.remove();
        }
    });

    it('ignores a malformed --adguard-hit marker instead of throwing (AG-63343)', () => {
        const style = document.createElement('style');
        style.textContent = [
            'div.broken-marker',
            "{ display: none !important; --adguard-hit: 'adguard%ZZ' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const target = document.createElement('div');
        target.className = 'broken-marker';
        document.body.appendChild(target);

        let counter: CssHitsCounter | undefined;

        try {
            // jsdom reports a complete document here, so the constructor runs
            // the full scan synchronously and decodes the marker. A malformed
            // percent-encoding throws `URIError` in `decodeURIComponent`, and
            // that must not escape the counter.
            expect(() => {
                counter = new CssHitsCounter(vi.fn());
            }).not.toThrow();
        } finally {
            counter?.stop();
            target.remove();
            style.remove();
        }
    });

    it('stop() detaches the readystatechange listener (AG-63343)', () => {
        let observerCount = 0;

        window.MutationObserver = class {
            private callback: MutationCallback;

            /**
             * Mock constructor.
             *
             * @param callback Mutation callback.
             */
            constructor(callback: MutationCallback) {
                this.callback = callback;
                observerCount += 1;
            }

            /**
             * Disconnect mock.
             */
            // eslint-disable-next-line class-methods-use-this
            disconnect(): void {
                // do nothing;
            }

            /**
             * Observe mock.
             */
            // eslint-disable-next-line class-methods-use-this
            observe(): void {
                // do nothing;
            }

            /**
             * Take records mock.
             *
             * @returns Empty array.
             */
            // eslint-disable-next-line class-methods-use-this
            takeRecords(): MutationRecord[] {
                return [];
            }
        };

        const readyStateDescriptor = Object.getOwnPropertyDescriptor(document, 'readyState');

        const restoreReadyState = (): void => {
            if (readyStateDescriptor) {
                Object.defineProperty(document, 'readyState', readyStateDescriptor);
            } else {
                delete (document as unknown as Record<string, unknown>).readyState;
            }
        };

        const addListenerSpy = vi.spyOn(document, 'addEventListener');
        const removeListenerSpy = vi.spyOn(document, 'removeEventListener');

        try {
            // A loading document makes the counter wait for
            // `readystatechange` instead of counting immediately.
            Object.defineProperty(document, 'readyState', {
                configurable: true,
                value: 'loading',
            });

            const counter = new CssHitsCounter(vi.fn());

            // A loading document starts only the counter's own mutation
            // observer and waits for `readystatechange` to run the full scan.
            expect(observerCount).toBe(1);

            const listener = addListenerSpy.mock.calls
                .find(([type]) => type === 'readystatechange')?.[1];

            counter.stop();
            Object.defineProperty(document, 'readyState', {
                configurable: true,
                value: 'complete',
            });
            document.dispatchEvent(new Event('readystatechange'));

            // The listener is removed by the same reference it was added with,
            // otherwise it stays on `document` and the counter keeps it alive.
            expect(removeListenerSpy).toHaveBeenCalledWith('readystatechange', listener);

            // A stopped counter must not resume counting when the document
            // becomes interactive.
            expect(observerCount).toBe(1);
        } finally {
            addListenerSpy.mockRestore();
            removeListenerSpy.mockRestore();
            restoreReadyState();
        }
    });

    it('does not reattach the observer when stopped from the hits callback (AG-63343)', () => {
        const style = document.createElement('style');
        style.textContent = [
            'div.callback-stop-bait',
            "{ display: none !important; --adguard-hit: 'adguard29%3B29' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        let observeCount = 0;
        let trigger: ((mutations: MutationRecord[]) => void) | undefined;

        window.MutationObserver = class {
            /**
             * Mock constructor.
             *
             * @param callback Mutation callback.
             */
            constructor(callback: MutationCallback) {
                trigger = (mutations): void => callback(mutations, this as unknown as MutationObserver);
            }

            /**
             * Disconnect mock.
             */
            // eslint-disable-next-line class-methods-use-this
            disconnect(): void {
                // do nothing;
            }

            /**
             * Observe mock.
             */
            // eslint-disable-next-line class-methods-use-this
            observe(): void {
                observeCount += 1;
            }

            /**
             * Take records mock.
             *
             * @returns Empty array.
             */
            // eslint-disable-next-line class-methods-use-this
            takeRecords(): MutationRecord[] {
                return [];
            }
        };

        let counter: CssHitsCounter | undefined;
        const probe = document.createElement('div');
        probe.className = 'callback-stop-bait';

        try {
            // A consumer that stops counting as soon as the first hit arrives:
            // the counter must not reattach the observer after its own
            // callback disabled it.
            counter = new CssHitsCounter(() => {
                counter?.stop();
            });

            expect(observeCount).toBe(1);

            trigger!([{
                addedNodes: [probe],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(observeCount).toBe(1);
        } finally {
            counter?.stop();
            style.remove();
        }
    });

    it('reports an ExtendedCss hit once per element and rule', () => {
        const restoreFixtureMarkers = removeFixtureMarkerElements();
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            const element = document.getElementById('testDiv')!;
            const firstRule = { style: { content: 'adguard50%3B50' } };
            const secondRule = { style: { content: 'adguard55%3B55' } };
            const affectedElement = { rules: [firstRule, secondRule], node: element };

            counter.countAffectedByExtendedCss(affectedElement);
            counter.countAffectedByExtendedCss(affectedElement);

            const hits = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            expect(hits.filter((stat: any) => stat.filterId === 50)).toHaveLength(1);
            expect(hits.filter((stat: any) => stat.filterId === 55)).toHaveLength(1);
            expect(firstRule.style.content).toBe('');
            expect(secondRule.style.content).toBe('');

            counter.stop();
        } finally {
            restoreFixtureMarkers();
        }
    });

    it('queues an ExtendedCss hit once per rule while paused', () => {
        const restoreFixtureMarkers = removeFixtureMarkerElements();
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            counter.pause();

            const element = document.getElementById('testDiv')!;
            const firstRule = { style: { content: 'adguard51%3B51' } };
            const secondRule = { style: { content: 'adguard56%3B56' } };
            const affectedElement = { rules: [firstRule, secondRule], node: element };

            counter.countAffectedByExtendedCss(affectedElement);
            counter.countAffectedByExtendedCss(affectedElement);

            expect(onCssHitsFound).not.toHaveBeenCalled();

            counter.resume();

            const hits = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            expect(hits.filter((stat: any) => stat.filterId === 51)).toHaveLength(1);
            expect(hits.filter((stat: any) => stat.filterId === 56)).toHaveLength(1);

            counter.stop();
        } finally {
            restoreFixtureMarkers();
        }
    });

    it('queues ExtendedCss hits when the counter starts paused', () => {
        const restoreFixtureMarkers = removeFixtureMarkerElements();
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound, { paused: true });

        try {
            const rule = { style: { content: 'adguard57%3B57' } };
            counter.countAffectedByExtendedCss({
                rules: [rule],
                node: document.getElementById('testDiv')!,
            });

            // The marker is cleared so it cannot be painted. The hit waits
            // for resume instead of being lost.
            expect(rule.style.content).toBe('');
            expect(onCssHitsFound).not.toHaveBeenCalled();

            counter.resume();
            const hits = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            expect(hits.filter((stat: any) => stat.filterId === 57)).toHaveLength(1);

            counter.stop();
        } finally {
            restoreFixtureMarkers();
        }
    });

    it('keeps a content value that only mentions the marker', () => {
        // `attr(data-adguard)` contains the marker text without being a
        // marker: blanking it would change what the rule paints.
        const onCssHitsFound = vi.fn();
        const cssHitsCounter = new CssHitsCounter(onCssHitsFound);
        onCssHitsFound.mockClear();

        const rules = [{ style: { content: 'attr(data-adguard)' } }];
        const node = document.createElement('div');

        cssHitsCounter.countAffectedByExtendedCss({ rules, node });

        expect(onCssHitsFound).toHaveBeenCalledWith([]);
        expect(rules[0].style.content).toBe('attr(data-adguard)');

        cssHitsCounter.stop();
    });

    it('does not run the full scan while the document is loading', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        let readyState = 'loading';
        Object.defineProperty(document, 'readyState', {
            configurable: true,
            get: () => readyState,
        });

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            MutationObserverMock.last!.trigger([{
                addedNodes: [],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            // The debounced full scan must be skipped while loading.
            vi.advanceTimersByTime(1000);
            expect(onCssHitsFound).not.toHaveBeenCalled();

            readyState = 'interactive';
            document.dispatchEvent(new Event('readystatechange'));

            expect(onCssHitsFound).toHaveBeenCalled();

            counter.stop();
        } finally {
            delete (document as unknown as { readyState?: string }).readyState;
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('stops counting mutations while paused and counts them after resume', () => {
        const restoreMutationObserver = mockMutationObserver();

        const style = document.createElement('style');
        style.textContent = "div.pause-bait { display: none !important; --adguard-hit: 'adguard30%3B30' !important; }";
        document.head.appendChild(style);

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            const getBaitHits = (): unknown[] => onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 30);

            counter.pause();

            const pausedBait = document.createElement('div');
            pausedBait.className = 'pause-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [pausedBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(getBaitHits()).toHaveLength(0);

            counter.resume();

            const resumedBait = document.createElement('div');
            resumedBait.className = 'pause-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [resumedBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(getBaitHits()).toHaveLength(1);

            counter.stop();
        } finally {
            style.remove();
            restoreMutationObserver();
        }
    });

    it('restarts its own observer on resume while loading', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const readyState = 'loading';
        Object.defineProperty(document, 'readyState', {
            configurable: true,
            get: () => readyState,
        });

        const style = document.createElement('style');
        style.textContent = [
            'div.own-observer-bait',
            "{ display: none !important; --adguard-hit: 'adguard35%3B35' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            // The constructor attaches the counter's own observer while
            // loading, so probes created during loading are counted.
            expect(MutationObserverMock.last).toBeDefined();

            counter.pause();
            expect(MutationObserverMock.last!.isDisconnected).toBe(true);

            counter.resume();

            const bait = document.createElement('div');
            bait.className = 'own-observer-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 35);
            expect(hits).toHaveLength(1);

            counter.stop();
        } finally {
            delete (document as unknown as { readyState?: string }).readyState;
            style.remove();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('clears the debounced full scan timer on stop', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();

        try {
            const counter = new CssHitsCounter(vi.fn());

            expect(vi.getTimerCount()).toBe(0);

            // Any mutation callback arms the debounced full scan.
            MutationObserverMock.last!.trigger([{
                addedNodes: [],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(vi.getTimerCount()).toBe(1);
            counter.stop();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('reports hits from an interrupted full scan after resume', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.rollback-bait',
            "{ display: none !important; --adguard-hit: 'adguard40%3B40' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const container = document.createElement('div');
        for (let i = 0; i < 60; i += 1) {
            const bait = document.createElement('div');
            bait.className = 'rollback-bait';
            container.appendChild(bait);
        }
        document.body.appendChild(container);

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            // The first batches have already recorded provisional hits, but
            // the scan has not committed or reported them.
            counter.pause();
            counter.resume();

            vi.advanceTimersByTime(1000);

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 40);
            expect(hits).toHaveLength(60);

            counter.stop();
        } finally {
            container.remove();
            style.remove();
            restoreFixtureMarkers();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('commits a hit counted by a mutation before an interrupted scan is discarded', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.scan-mutation-bait',
            "{ display: none !important; --adguard-hit: 'adguard41%3B41' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'scan-mutation-bait';
        document.body.prepend(bait);

        // Keep the first batch from finishing the scan, so the bait stays
        // provisional when the mutation arrives.
        const fillers = Array.from({ length: 40 }, () => document.createElement('div'));
        fillers.forEach((filler) => document.body.appendChild(filler));

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            // The first scan batch has recorded the bait provisionally, so
            // the mutation path must still commit and report it.
            MutationObserverMock.last!.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 41)).toHaveLength(1);

            // Remove the bait and interrupt the scan. The provisional entry
            // is discarded, but the mutation-reported hit must survive.
            bait.remove();
            counter.pause();
            counter.resume();

            vi.advanceTimersByTime(1000);

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 41);
            expect(hits).toHaveLength(1);

            counter.stop();
        } finally {
            bait.remove();
            fillers.forEach((filler) => filler.remove());
            style.remove();
            restoreFixtureMarkers();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('keeps a full-scan hit when a mutation counts another rule', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.scan-switch-bait',
            "{ display: none !important; --adguard-hit: 'adguard53%3B53' !important; }",
            'div.scan-switch-bait.switched',
            "{ --adguard-hit: 'adguard54%3B54' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'scan-switch-bait';
        document.body.prepend(bait);

        // Keep the first scan batch from finishing, so the bait stays
        // provisional when the mutation arrives.
        const fillers = Array.from({ length: 40 }, () => document.createElement('div'));
        fillers.forEach((filler) => document.body.appendChild(filler));

        const onCssHitsFound = vi.fn();

        const getHits = (filterId: number): Array<{ filterId: number }> => {
            return onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === filterId);
        };

        try {
            const counter = new CssHitsCounter(onCssHitsFound);

            // The first scan batch has read rule 53 for the bait.
            bait.classList.add('switched');

            // The mutation path reports rule 54 and stores it.
            MutationObserverMock.last!.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(getHits(54)).toHaveLength(1);

            vi.advanceTimersByTime(1000);

            // Rule 53 was read by the scan and rule 54 was counted by the
            // mutation. They are different rules, so both are valid hits.
            expect(getHits(53)).toHaveLength(1);
            expect(getHits(54)).toHaveLength(1);

            // A later scan must see both rules as already counted.
            counter.pause();
            counter.resume();
            vi.advanceTimersByTime(1000);

            expect(getHits(53)).toHaveLength(1);
            expect(getHits(54)).toHaveLength(1);

            counter.stop();
        } finally {
            bait.remove();
            fillers.forEach((filler) => filler.remove());
            style.remove();
            restoreFixtureMarkers();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('does not duplicate a full-scan hit counted by a same-rule mutation', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.scan-same-bait',
            "{ display: none !important; --adguard-hit: 'adguard63%3B63' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'scan-same-bait';
        document.body.prepend(bait);

        const fillers = Array.from({ length: 40 }, () => document.createElement('div'));
        fillers.forEach((filler) => document.body.appendChild(filler));

        const onCssHitsFound = vi.fn();

        try {
            const counter = new CssHitsCounter(onCssHitsFound);

            // The first scan batch has read rule 63 into its pending state.
            // The mutation path counts the same rule before the scan commits.
            MutationObserverMock.last!.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            vi.advanceTimersByTime(1000);

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 63);
            expect(hits).toHaveLength(1);

            counter.stop();
        } finally {
            bait.remove();
            fillers.forEach((filler) => filler.remove());
            style.remove();
            restoreFixtureMarkers();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('reports native and ExtendedCss hits for the same element', () => {
        vi.useFakeTimers();
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.mixed-hit-bait',
            "{ display: none !important; --adguard-hit: 'adguard60%3B60' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'mixed-hit-bait';
        document.body.prepend(bait);

        // Keep the first scan batch from finishing, so the native hit stays
        // provisional when the ExtendedCss hook runs.
        const fillers = Array.from({ length: 40 }, () => document.createElement('div'));
        fillers.forEach((filler) => document.body.appendChild(filler));

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound);

            counter.countAffectedByExtendedCss({
                node: bait,
                rules: [{ style: { content: 'adguard61%3B61' } }],
            });

            vi.advanceTimersByTime(1000);

            const hits = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
            expect(hits.filter((stat: any) => stat.filterId === 60)).toHaveLength(1);
            expect(hits.filter((stat: any) => stat.filterId === 61)).toHaveLength(1);

            counter.stop();
        } finally {
            bait.remove();
            fillers.forEach((filler) => filler.remove());
            style.remove();
            restoreFixtureMarkers();
            restoreMutationObserver();
            vi.useRealTimers();
        }
    });

    it('blanks ExtendedCss markers while paused and reports the hits on resume', () => {
        const restoreMutationObserver = mockMutationObserver();
        const restoreFixtureMarkers = removeFixtureMarkerElements();
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            counter.pause();

            const rule = { style: { content: 'adguard32;32' } };
            counter.countAffectedByExtendedCss({
                rules: [rule],
                node: document.getElementById('testDiv')!,
            });

            expect(rule.style.content).toBe('');
            expect(onCssHitsFound).not.toHaveBeenCalled();

            counter.resume();

            expect(onCssHitsFound).toHaveBeenCalledTimes(1);
            expect(onCssHitsFound).toHaveBeenLastCalledWith([
                expect.objectContaining({
                    filterId: 32,
                    ruleIndex: 32,
                }),
            ]);

            // The same rule object is reused for a new element after the
            // marker declaration was blanked.
            const secondElement = document.createElement('div');
            document.body.appendChild(secondElement);
            counter.countAffectedByExtendedCss({
                rules: [rule],
                node: secondElement,
            });

            expect(onCssHitsFound).toHaveBeenCalledTimes(2);
            expect(onCssHitsFound).toHaveBeenLastCalledWith([
                expect.objectContaining({
                    filterId: 32,
                    ruleIndex: 32,
                }),
            ]);

            secondElement.remove();
            counter.stop();
        } finally {
            restoreFixtureMarkers();
            restoreMutationObserver();
        }
    });

    it('caps the ExtendedCss hits queued while paused', () => {
        const restoreFixtureMarkers = removeFixtureMarkerElements();
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        try {
            counter.pause();

            const rule = { style: { content: 'adguard62%3B62' } };
            const elements = Array.from({ length: 501 }, () => document.createElement('div'));

            elements.forEach((element) => {
                counter.countAffectedByExtendedCss({ rules: [rule], node: element });
            });

            counter.resume();

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 62);
            expect(hits).toHaveLength(500);

            // The hit that did not fit in the queue was not marked as
            // counted, so a later hook call can still report it.
            counter.countAffectedByExtendedCss({
                rules: [rule],
                node: elements[elements.length - 1],
            });
            const allHits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 62);
            expect(allHits).toHaveLength(501);

            counter.stop();
        } finally {
            restoreFixtureMarkers();
        }
    });

    it('starts paused without scanning the DOM and resumes on demand', () => {
        const restoreFixtureMarkers = removeFixtureMarkerElements();

        const style = document.createElement('style');
        style.textContent = [
            'div.paused-constructor-bait',
            "{ display: none !important; --adguard-hit: 'adguard52%3B52' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const bait = document.createElement('div');
        bait.className = 'paused-constructor-bait';
        document.body.appendChild(bait);

        try {
            const onCssHitsFound = vi.fn();
            const counter = new CssHitsCounter(onCssHitsFound, { paused: true });

            expect(onCssHitsFound).not.toHaveBeenCalled();

            counter.resume();

            const hits = onCssHitsFound.mock.calls
                .flatMap((c) => c[0])
                .filter((stat: any) => stat.filterId === 52);
            expect(hits).toHaveLength(1);

            counter.stop();
        } finally {
            bait.remove();
            style.remove();
            restoreFixtureMarkers();
        }
    });
});
