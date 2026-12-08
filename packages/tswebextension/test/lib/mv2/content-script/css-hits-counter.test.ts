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

describe('CssHitsCounter', () => {
    const originalMutationObserver = window.MutationObserver;

    // A test below replaces `window.MutationObserver` with a mock. Restore the
    // real constructor after every test, so a mock never leaks into later
    // tests, including when an assertion fails.
    afterEach(() => {
        window.MutationObserver = originalMutationObserver;
    });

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
            expect(observerCount).toBe(0);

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
            expect(observerCount).toBe(0);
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

    it('counts --adguard-hit marker without leaking marker text (AG-265)', () => {
        // Emitter output under the new design: stylesheet carries an
        // `@property` declaration and the marker is a custom property.
        // No `adguard` string ever renders as visible text.
        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.ag265 { --adguard-hit: 'adguard0%3B99' !important; }",
        ].join('\n');
        document.head.appendChild(style);

        const target = document.createElement('div');
        target.className = 'ag265';
        document.body.appendChild(target);

        // jsdom implements `getComputedStyle(el)` for author stylesheets
        // parsed from a <style> tag, which is what we exercise here.
        const onCssHitsFound = vi.fn();
        const counter = new CssHitsCounter(onCssHitsFound);

        expect(onCssHitsFound).toHaveBeenCalled();
        const flat = onCssHitsFound.mock.calls.flatMap((c) => c[0]);
        expect(flat).toContainEqual(expect.objectContaining({ filterId: 0, ruleIndex: 99 }));

        // No marker text leaked into any visible rendering surface.
        expect(target.textContent).toBe('');

        counter.stop();
        target.remove();
        style.remove();
    });
});
