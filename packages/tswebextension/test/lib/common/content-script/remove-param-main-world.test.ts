// @vitest-environment-options { "url": "https://example.com/dir/start" }

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { RemoveParamModifier } from '@adguard/tsurlfilter';

import { patchHistoryForRemoveParam } from '../../../../src/lib/common/content-script/remove-param-main-world';
import { type RemoveParamDescriptor } from '../../../../src/lib/common/utils/remove-param-rules';

describe('patchHistoryForRemoveParam', () => {
    let TEST_NONCE = 'test-nonce-xyz789';
    const TEST_SECRET = 'test-secret-abc123';
    const savePushState = History.prototype.pushState;
    const saveReplaceState = History.prototype.replaceState;
    let mockReplaceState: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        TEST_NONCE = `test-nonce-${Math.random()}`;
        History.prototype.pushState = savePushState;
        History.prototype.replaceState = saveReplaceState;

        // Mock replaceState so we can verify it is called with the cleaned URL.
        // Keep real pushState so jsdom updates window.location.href.
        mockReplaceState = vi.fn();
        History.prototype.replaceState = mockReplaceState as unknown as typeof History.prototype.replaceState;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    /**
     * Descriptor fields that differ from the defaults.
     */
    interface DescriptorOptions {
        /**
         * Whether the rule is an allowlist rule.
         */
        isAllowlist?: boolean;

        /**
         * Filter ID.
         */
        filterId?: number;

        /**
         * Rule index inside the filter.
         */
        ruleIndex?: number;

        /**
         * Whether the rule pattern matches the whole host regardless of the
         * path and the query.
         */
        isPathIndependent?: boolean;
    }

    /**
     * Creates a `$removeparam` descriptor for tests.
     *
     * The rule text is generated from the same flags as the descriptor, so a
     * path-scoped descriptor cannot carry a host-wide rule text.
     *
     * @param value Modifier value.
     * @param options Descriptor fields that differ from the defaults.
     *
     * @returns A descriptor for `patchHistoryForRemoveParam`.
     */
    const descriptor = (
        value: string,
        options: DescriptorOptions = {},
    ): RemoveParamDescriptor => {
        const {
            isAllowlist = false,
            filterId = 1,
            ruleIndex = 0,
            isPathIndependent = true,
        } = options;
        const pattern = isPathIndependent ? '||example.com^' : '||example.com/path^';

        return {
            value,
            isAllowlist,
            isImportant: false,
            isPathIndependent,
            filterId,
            ruleIndex,
            ruleText: `${isAllowlist ? '@@' : ''}${pattern}$removeparam${value ? `=${value}` : ''}`,
        };
    };

    it('is self-contained (no external references in serialized body)', () => {
        const body = patchHistoryForRemoveParam.toString();
        // Wrap in a Function constructor and invoke the result: if the body
        // references any outer-scope variables (e.g. imported types leaking as
        // values), this throws a SyntaxError or ReferenceError, confirming the
        // function is NOT self-contained and cannot be safely used for MV2
        // <script> injection.
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        const createFunction = new Function(`return (${body})`) as () => typeof patchHistoryForRemoveParam;
        const serializedFunction = createFunction();

        // A regexp descriptor makes the serialized body run `parseValue` and
        // the per-descriptor `catch`. A module-level identifier inside the
        // parser throws a `ReferenceError` that the catch swallows, so pass a
        // regexp descriptor and check that the parameter is removed, not only
        // that the call does not throw: otherwise a broken MV2 build becomes
        // a silent no-op.
        expect(() => serializedFunction(
            [descriptor('/^utm_/')],
            TEST_NONCE,
            TEST_SECRET,
            window.location.href,
        )).not.toThrow();
        mockReplaceState.mockClear();
        window.history.pushState({}, '', '/page?utm_source=g&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_source');
    });

    it('patches History API even when descriptors are empty', () => {
        const prePatch = History.prototype.pushState;
        patchHistoryForRemoveParam([], TEST_NONCE, TEST_SECRET, window.location.href);

        // History API should be patched even with no descriptors,
        // so that the updater property is available for later SPA navigations.
        expect(History.prototype.pushState).not.toBe(prePatch);
    });

    it('patches History API when descriptors are provided', () => {
        const prePatch = History.prototype.pushState;
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        expect(History.prototype.pushState).not.toBe(prePatch);
    });

    it('removes named parameter', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm_source=google&safe=1');

        expect(mockReplaceState).toHaveBeenCalledWith({}, '', expect.stringContaining('/page?safe=1'));
    });

    it('removes all parameters with bare removeparam', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor(''),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?a=1&b=2');

        expect(mockReplaceState).toHaveBeenCalledWith({}, '', expect.stringContaining('/page'));
        // Should not contain query params
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).not.toContain('?');
    });

    it('skips allowlisted parameters', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source', { isAllowlist: true, filterId: 2, ruleIndex: 1 }),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm_source=google');

        // No removal — the only descriptor is an allowlist rule (skipped)
        expect(mockReplaceState).not.toHaveBeenCalled();
    });

    it('skips URLs without query parameters', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source'),
        ];

        window.history.pushState({}, '', '/page');

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        expect(mockReplaceState).not.toHaveBeenCalled();
    });

    it('handles negated removeparam (~param)', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('~safe'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm=1&safe=keep&fbclid=abc');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        // Only 'safe' should remain
        expect(calledUrl).toContain('safe=keep');
        expect(calledUrl).not.toContain('utm=1');
        expect(calledUrl).not.toContain('fbclid=abc');
    });

    it('handles regex removeparam', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('/^utm_/'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm_source=g&utm_medium=c&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_source');
        expect(calledUrl).not.toContain('utm_medium');
    });

    it('parses a regexp literal with an escaped slash and names other params', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('/utm_\\/(a|b)'),
            descriptor('utm_source', { ruleIndex: 1 }),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);
        mockReplaceState.mockClear();

        window.history.pushState({}, '', '/page?utm_/(a)=x&utm_/a=y&utm_source=z&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_source');
        // The escaped-slash pattern matches `utm_/a` but not the literal
        // `utm_/(a)` parameter, so the latter must survive.
        expect(calledUrl).toContain('utm_/(a)=x');
        // The regexp matches `utm_/a`, so this parameter is removed.
        expect(calledUrl).not.toContain('utm_/a');
    });

    it.each([
        ['utm_source', '/page?utm_source=g&safe=1'],
        ['/^utm_/', '/page?utm_source=g&utm_medium=c&safe=1'],
        ['/utm_/y', '/page?utm_medium=foo&safe=1'],
        ['/utm_\\/(a|b)', '/page?utm_/a=y&utm_/(a)=x&safe=1'],
        ['/a\\//', '/page?a/b=1&safe=1'],
        // The engine keeps only the flags between the first and second
        // unescaped slashes: `/x/i/` -> `/x/gi`, `/a/g/i` -> `/a/g`.
        ['/x/i/', '/page?X=1&y=2'],
        ['/a/g/i', '/page?abc=1&a=2&safe=3'],
        // A lone `/` is an empty regexp for the engine, so it matches every
        // parameter. This case must not fall back to a literal pattern.
        ['/', '/page?a=1&b=2'],
    ])('matches the engine for the %s removeparam value', (value, url) => {
        const absoluteUrl = new URL(url, document.baseURI).href;
        const expected = new RemoveParamModifier(value).removeParameters(absoluteUrl);

        patchHistoryForRemoveParam([descriptor(value)], TEST_NONCE, TEST_SECRET, window.location.href);
        mockReplaceState.mockClear();

        window.history.pushState({}, '', url);

        const actual = mockReplaceState.mock.calls.length > 0
            ? mockReplaceState.mock.calls[0][2] as string
            : window.location.href;

        expect(actual).toBe(expected);
    });

    it('skips invalid removeparam regexp literals during initial injection', () => {
        const descriptors: RemoveParamDescriptor[] = [
            // Invalid pattern: an unterminated group.
            descriptor('/utm_('),
            // Invalid flags.
            descriptor('/utm_/zz'),
            descriptor('utm_source', { ruleIndex: 2 }),
        ];

        expect(
            () => patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href),
        ).not.toThrow();
        mockReplaceState.mockClear();

        window.history.pushState({}, '', '/page?utm_source=g&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_source');
    });

    it.each(['g', 'y'])(
        'removes all matching regexp params with the %s flag on repeated pushState navigations',
        (flag) => {
            const descriptors: RemoveParamDescriptor[] = [
                descriptor(`/^utm_.*%2F/${flag}`),
            ];

            patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);
            // Ignore any cleanup of the previous URL performed during patching.
            mockReplaceState.mockClear();

            window.history.pushState(
                {},
                '',
                '/page?utm_source=foo%2Fbar&utm_medium=baz%2Fqux&safe=1',
            );
            window.history.pushState(
                {},
                '',
                '/other?utm_source=foo%2Fbar&utm_medium=baz%2Fqux&safe=2',
            );

            expect(mockReplaceState).toHaveBeenCalledTimes(2);
            const firstUrl = mockReplaceState.mock.calls[0][2] as string;
            const secondUrl = mockReplaceState.mock.calls[1][2] as string;

            expect(firstUrl).toContain('safe=1');
            expect(firstUrl).not.toContain('utm_source');
            expect(firstUrl).not.toContain('utm_medium');

            expect(secondUrl).toContain('safe=2');
            expect(secondUrl).not.toContain('utm_source');
            expect(secondUrl).not.toContain('utm_medium');
        },
    );

    it('preserves the sticky y flag semantics', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('/utm_/y'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);
        // Ignore any cleanup of the previous URL performed during patching.
        mockReplaceState.mockClear();

        window.history.pushState({}, '', '/page?x=utm_source&utm_medium=foo&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        // A sticky regexp only matches at index 0, so the value containing
        // `utm_` in the middle must be kept, exactly as the engine keeps it.
        expect(calledUrl).toContain('x=utm_source');
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_medium');
    });

    it.each(['g', 'y'])('inverts a negated regexp removeparam with the %s flag', (flag) => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor(`~/^keep_.*%2F/${flag}`),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);
        // Ignore any cleanup of the previous URL performed during patching.
        mockReplaceState.mockClear();

        window.history.pushState({}, '', '/page?keep_a=1%2Fx&keep_b=2%2Fy&drop=3');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('keep_a=1%2Fx');
        expect(calledUrl).toContain('keep_b=2%2Fy');
        expect(calledUrl).not.toContain('drop=3');
    });

    it('preserves hash fragment with bare removeparam', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor(''),
        ];

        window.history.pushState({}, '', '/page?a=1&b=2#section');

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('#section');
        expect(calledUrl).not.toContain('?');
    });

    it.each([
        ['/page#route?x=1', null],
        ['/page?a=1&b=2#section', '/page#section'],
        ['/page#route', null],
        ['/page?a=1#route?b=2', '/page#route?b=2'],
    ])('applies bare removeparam to %s without corrupting the fragment', (url, expected) => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor(''),
        ];

        window.history.pushState({}, '', url);

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        if (expected === null) {
            expect(mockReplaceState).not.toHaveBeenCalled();
            return;
        }

        expect(mockReplaceState).toHaveBeenCalledWith(
            {},
            '',
            new URL(expected, document.baseURI).href,
        );
    });

    it('removes value-less parameter not matching negated descriptor', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('~safe'),
        ];

        window.history.pushState({}, '', '/page?noval&safe=1');

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('noval');
    });

    it('preserves hash fragment with named removeparam', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source'),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm_source=g&safe=1#anchor');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).toContain('#anchor');
        expect(calledUrl).not.toContain('utm_source');
    });

    it('applies multiple descriptors cumulatively', () => {
        const descriptors: RemoveParamDescriptor[] = [
            descriptor('utm_source'),
            descriptor('utm_medium', { ruleIndex: 1 }),
        ];

        patchHistoryForRemoveParam(descriptors, TEST_NONCE, TEST_SECRET, window.location.href);

        window.history.pushState({}, '', '/page?utm_source=g&utm_medium=c&safe=1');

        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('safe=1');
        expect(calledUrl).not.toContain('utm_source');
        expect(calledUrl).not.toContain('utm_medium');
    });

    it('cleans URL immediately when descriptors are first provided via updater', () => {
        patchHistoryForRemoveParam([], TEST_NONCE, TEST_SECRET, window.location.href);

        // Set up a URL with a tracking param
        window.history.pushState({}, '', '/page?track=1&keep=ok');

        // Simulate background sending descriptors via updater (as in onHistoryStateUpdated)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updater = (window as any)[TEST_NONCE];
        expect(typeof updater).toBe('function');

        updater(TEST_SECRET, [
            descriptor('track'),
        ], window.location.href);

        // The updater should have immediately cleaned the current URL
        expect(mockReplaceState).toHaveBeenCalled();
        const calledUrl = mockReplaceState.mock.calls[0][2] as string;
        expect(calledUrl).toContain('keep=ok');
        expect(calledUrl).not.toContain('track=1');
    });

    describe('descriptor update via updater property', () => {
        let NONCE = 'update-test-nonce';
        const SECRET = 'updater-secret';

        beforeEach(() => {
            NONCE = `update-test-nonce-${Math.random()}`;

            // Patch with initial descriptor
            const descriptors: RemoveParamDescriptor[] = [
                descriptor('initial_param'),
            ];
            patchHistoryForRemoveParam(descriptors, NONCE, SECRET, window.location.href);
        });

        it('updates descriptors when updater is called', () => {
            // Call the updater directly with new descriptors
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[NONCE];
            expect(typeof updater).toBe('function');

            updater(SECRET, [
                descriptor('new_param', { filterId: 2 }),
            ], window.location.href);

            // Clear any replaceState calls from the updater applying to current URL
            mockReplaceState.mockClear();

            // Now pushState — should remove new_param, not initial_param
            window.history.pushState({}, '', '/page?new_param=val&keep=1');

            expect(mockReplaceState).toHaveBeenCalled();
            const calledUrl = mockReplaceState.mock.calls[0][2] as string;
            expect(calledUrl).toContain('keep=1');
            expect(calledUrl).not.toContain('new_param');
        });

        it('applies new descriptors to the current URL when updater is called', () => {
            // Set up: patch with empty descriptors (simulating initial
            // injection with no matching rules).
            const NONCE2 = 'update-current-url-nonce';
            patchHistoryForRemoveParam([], NONCE2, SECRET, window.location.href);

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[NONCE2];
            expect(typeof updater).toBe('function');

            // Navigate to a URL with a tracking param (use pushState to
            // update location.href in jsdom).
            window.history.pushState({}, '', '/page?utm_source=ad&q=test');

            // Clear any replaceState calls from the pushState above.
            mockReplaceState.mockClear();

            // Now the background sends updated descriptors.
            updater(SECRET, [
                descriptor('utm_source'),
            ], window.location.href);

            // The updater should have applied the new descriptors to the
            // current URL and called replaceState with the cleaned URL.
            expect(mockReplaceState).toHaveBeenCalled();
            const calledUrl = mockReplaceState.mock.calls[0][2] as string;
            expect(calledUrl).toContain('q=test');
            expect(calledUrl).not.toContain('utm_source');
        });

        it('skips invalid descriptors in the updater and applies valid ones', () => {
            // Navigate to a URL that the updater must clean immediately.
            window.history.pushState({}, '', '/page?utm_source=g&safe=1');
            mockReplaceState.mockClear();

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[NONCE];
            expect(typeof updater).toBe('function');

            const invalidDescriptors: RemoveParamDescriptor[] = [
                descriptor('/utm_('),
                descriptor('/utm_/zz'),
            ];

            // Broken descriptors must not abort the update.
            expect(() => updater(SECRET, [
                ...invalidDescriptors,
                descriptor('utm_source', { filterId: 2, ruleIndex: 2 }),
            ], window.location.href)).not.toThrow();

            // The valid descriptor is applied to the current URL.
            expect(mockReplaceState).toHaveBeenCalled();
            const calledUrl = mockReplaceState.mock.calls[0][2] as string;
            expect(calledUrl).toContain('safe=1');
            expect(calledUrl).not.toContain('utm_source');

            // The updater works for later navigations as well.
            mockReplaceState.mockClear();
            window.history.pushState({}, '', '/other?utm_source=ad&safe=2');

            expect(mockReplaceState).toHaveBeenCalled();
            const secondUrl = mockReplaceState.mock.calls[0][2] as string;
            expect(secondUrl).toContain('safe=2');
            expect(secondUrl).not.toContain('utm_source');
        });

        it('clears descriptors when empty array is received', () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (window as any)[NONCE](SECRET, [], window.location.href);

            // pushState with initial_param — should NOT be removed (descriptors cleared)
            window.history.pushState({}, '', '/page?initial_param=val');

            // No replaceState call (no params removed)
            expect(mockReplaceState).not.toHaveBeenCalled();
        });

        it('rejects updater call with wrong secret', () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[NONCE];
            expect(typeof updater).toBe('function');

            // Call with wrong token — should be silently ignored
            updater('wrong-secret', [
                descriptor('injected_param', { filterId: 99 }),
            ], window.location.href);

            mockReplaceState.mockClear();

            // pushState — should still use original descriptors (initial_param), not injected
            window.history.pushState({}, '', '/page?initial_param=val&injected_param=val');

            expect(mockReplaceState).toHaveBeenCalled();
            const calledUrl = mockReplaceState.mock.calls[0][2] as string;
            // initial_param should be removed (original descriptor still active)
            expect(calledUrl).not.toContain('initial_param');
            // injected_param should be kept (attacker's descriptor was rejected)
            expect(calledUrl).toContain('injected_param');
        });
    });

    describe('token-free re-application (MV2)', () => {
        it('does not install a page-callable updater when nonce and secret are omitted', () => {
            const windowPropertiesBefore = new Set(Object.getOwnPropertyNames(window));

            patchHistoryForRemoveParam(
                [descriptor('utm_source')],
                undefined,
                undefined,
                window.location.href,
            );

            // The shared descriptor state is an object, not a callable updater
            // keyed by a nonce.
            const addedFunctions = Object.getOwnPropertyNames(window)
                .filter((property) => !windowPropertiesBefore.has(property))
                .filter((property) => typeof (window as unknown as Record<string, unknown>)[property] === 'function');
            expect(addedFunctions).toEqual([]);
        });

        it('serializes without a page-visible updater call', () => {
            // The MV2 service embeds the real function source in a `<script>`
            // element. The MV2 service suite mocks the function, so assert the
            // real source here instead.
            const body = patchHistoryForRemoveParam.toString();
            expect(body).not.toContain('window[');
        });

        it('applies the latest descriptor list through a wrapper captured before re-application', () => {
            // Keep the real `replaceState` so that the patch updates the
            // address bar and the assertions can inspect it.
            History.prototype.replaceState = saveReplaceState;

            patchHistoryForRemoveParam(
                [descriptor('first_param')],
                undefined,
                undefined,
                window.location.href,
            );
            // A router or analytics library can capture the wrapper installed
            // by the first application.
            const capturedPushState = History.prototype.pushState;

            patchHistoryForRemoveParam(
                [descriptor('second_param')],
                undefined,
                undefined,
                window.location.href,
            );

            // The captured wrapper must read the shared descriptor state, so
            // it applies the new list, not the one from its own application.
            capturedPushState.call(
                window.history,
                {},
                '',
                '/page?first_param=1&second_param=2&keep=1',
            );
            expect(window.location.href).toBe('https://example.com/page?first_param=1&keep=1');

            // Clearing the shared state also stops the captured wrapper.
            patchHistoryForRemoveParam(
                [],
                undefined,
                undefined,
                window.location.href,
            );
            capturedPushState.call(window.history, {}, '', '/page?second_param=3&keep=2');
            expect(window.location.href).toBe('https://example.com/page?second_param=3&keep=2');
        });

        it('does not abort when the previous method has a throwing marker getter', () => {
            const realPushState = History.prototype.pushState;
            const wrappedPushState = function wrappedPushState(
                this: History,
                state: unknown,
                title: string,
                url?: string | URL | null,
            ): void {
                realPushState.call(this, state, title, url);
            };
            Object.defineProperty(wrappedPushState, '__tswebextensionOriginalHistoryMethod__', {
                get(): never {
                    throw new Error('marker getter must not run');
                },
                configurable: true,
            });
            History.prototype.pushState = wrappedPushState as unknown as typeof History.prototype.pushState;

            expect(() => patchHistoryForRemoveParam(
                [descriptor('utm_source')],
                undefined,
                undefined,
                window.location.href,
            )).not.toThrow();

            mockReplaceState.mockClear();
            window.history.pushState({}, '', '/page?utm_source=g&safe=1');

            expect(mockReplaceState).toHaveBeenCalled();
            expect(mockReplaceState.mock.calls[0][2]).not.toContain('utm_source');
        });

        it('applies a changed list when a re-application arrives for an earlier route', () => {
            // Keep the real `replaceState` so that the assertions read the
            // actual address bar.
            History.prototype.replaceState = saveReplaceState;

            patchHistoryForRemoveParam(
                [descriptor('first_param')],
                undefined,
                undefined,
                window.location.href,
            );
            // A router can capture the wrapper installed by the first
            // application.
            const capturedPushState = History.prototype.pushState;

            window.history.pushState({}, '', '/page?keep=1');

            // The background matched this list for `/start?second_param=1`,
            // but the page had already navigated to `/page` when the
            // re-application ran. The list must still replace the shared one:
            // the background records the list it sent, and a later route that
            // resolves to the same list would otherwise keep the older list.
            // The wrapper applies only path-independent descriptors, so the
            // list matched for another route of the same host is safe here.
            patchHistoryForRemoveParam(
                [descriptor('second_param')],
                undefined,
                undefined,
                'https://example.com/start?second_param=1',
            );

            capturedPushState.call(
                window.history,
                {},
                '',
                '/other?first_param=1&second_param=2&keep=2',
            );
            expect(window.location.href).toBe('https://example.com/other?first_param=1&keep=2');
        });

        it('replaces the descriptor list instead of accumulating it', () => {
            // Keep the real `replaceState` so that the patch updates the
            // address bar and the assertions can inspect it.
            History.prototype.replaceState = saveReplaceState;

            patchHistoryForRemoveParam(
                [descriptor('first_param')],
                undefined,
                undefined,
                window.location.href,
            );
            window.history.pushState({}, '', '/page?first_param=1&second_param=2&keep=1');

            // The first list removes only `first_param`.
            expect(window.location.href).toBe('https://example.com/page?second_param=2&keep=1');

            // A second application replaces the list and applies it to the
            // current URL immediately.
            patchHistoryForRemoveParam(
                [descriptor('second_param')],
                undefined,
                undefined,
                window.location.href,
            );
            expect(window.location.href).toBe('https://example.com/page?keep=1');

            // The first list no longer applies, so `first_param` survives.
            window.history.pushState({}, '', '/page?first_param=1&second_param=2&keep=3');
            expect(window.location.href).toBe('https://example.com/page?first_param=1&keep=3');
        });

        it('keeps methods patched with their name and length and does not nest wrappers', () => {
            const originalPushState = History.prototype.pushState;
            const originalReplaceState = History.prototype.replaceState;
            const originalPushStateLength = originalPushState.length;
            const originalReplaceStateLength = originalReplaceState.length;

            patchHistoryForRemoveParam(
                [descriptor('first_param')],
                undefined,
                undefined,
                window.location.href,
            );
            patchHistoryForRemoveParam(
                [descriptor('second_param')],
                undefined,
                undefined,
                window.location.href,
            );

            expect(History.prototype.pushState).not.toBe(originalPushState);
            expect(History.prototype.replaceState).not.toBe(originalReplaceState);
            expect(History.prototype.pushState.name).toBe('pushState');
            expect(History.prototype.replaceState.name).toBe('replaceState');
            expect(History.prototype.pushState.length).toBe(originalPushStateLength);
            expect(History.prototype.replaceState.length).toBe(originalReplaceStateLength);

            // Each wrapper stores the true original as a non-enumerable
            // property. A nested wrapper would store the previous wrapper
            // instead.
            const storedOriginalPushState = Object.values(
                Object.getOwnPropertyDescriptors(History.prototype.pushState),
            ).find((propertyDescriptor) => propertyDescriptor.value === originalPushState);
            expect(storedOriginalPushState).toBeDefined();
            expect(storedOriginalPushState?.enumerable).toBe(false);

            const storedOriginalReplaceState = Object.values(
                Object.getOwnPropertyDescriptors(History.prototype.replaceState),
            ).find((propertyDescriptor) => propertyDescriptor.value === originalReplaceState);
            expect(storedOriginalReplaceState).toBeDefined();
            expect(storedOriginalReplaceState?.enumerable).toBe(false);

            // A nested wrapper would process the navigation twice and remove
            // both parameters: one call per applied descriptor list.
            mockReplaceState.mockClear();
            window.history.pushState({}, '', '/page?first_param=1&second_param=2');
            expect(mockReplaceState).toHaveBeenCalledTimes(1);
            expect(mockReplaceState.mock.calls[0][2]).toContain('first_param=1');
            expect(mockReplaceState.mock.calls[0][2]).not.toContain('second_param');
        });

        it('rejects a partial nonce/secret pair', () => {
            expect(() => patchHistoryForRemoveParam(
                [],
                TEST_NONCE,
                undefined,
                window.location.href,
            )).toThrow(
                'nonce and secret must be provided together',
            );
            expect(() => patchHistoryForRemoveParam(
                [],
                undefined,
                TEST_SECRET,
                window.location.href,
            )).toThrow(
                'nonce and secret must be provided together',
            );
        });
    });

    describe('MV3 token path', () => {
        it('does not install the re-application marker on the wrappers', () => {
            const originalPushState = History.prototype.pushState;
            const originalReplaceState = History.prototype.replaceState;

            patchHistoryForRemoveParam(
                [descriptor('utm_source')],
                TEST_NONCE,
                TEST_SECRET,
                window.location.href,
            );

            const pushStateDescriptors = Object.getOwnPropertyDescriptors(History.prototype.pushState);
            const replaceStateDescriptors = Object.getOwnPropertyDescriptors(History.prototype.replaceState);

            expect(
                Object.values(pushStateDescriptors).some(
                    (propertyDescriptor) => propertyDescriptor.value === originalPushState,
                ),
            ).toBe(false);
            expect(
                Object.values(replaceStateDescriptors).some(
                    (propertyDescriptor) => propertyDescriptor.value === originalReplaceState,
                ),
            ).toBe(false);
        });
    });

    describe('path-relative History API URLs', () => {
        beforeEach(() => {
            // Keep the real `replaceState` so that the patched method updates
            // `window.location.href`, which the assertions use.
            History.prototype.replaceState = saveReplaceState;
            window.history.pushState({}, '', '/dir/start');

            patchHistoryForRemoveParam([descriptor('utm_source')], TEST_NONCE, TEST_SECRET, window.location.href);
        });

        it('removes a parameter from a path-relative pushState URL', () => {
            window.history.pushState({}, '', 'sub/page?utm_source=g&safe=1');

            expect(window.location.href).toBe('https://example.com/dir/sub/page?safe=1');
        });

        it('removes a parameter from a path-relative replaceState URL', () => {
            window.history.replaceState({}, '', 'sub/page?utm_source=g&safe=1');

            expect(window.location.href).toBe('https://example.com/dir/sub/page?safe=1');
        });

        it.each([
            '/page?utm_source=g&safe=1',
            'https://example.com/page?utm_source=g&safe=1',
        ])('keeps removing parameters from the %s URL', (url) => {
            window.history.pushState({}, '', url);

            expect(window.location.href).toBe('https://example.com/page?safe=1');
        });
    });

    describe('path independence of descriptors', () => {
        // Keep the real `replaceState` so that the assertions read the actual
        // address bar, as a page would see it.
        beforeEach(() => {
            History.prototype.replaceState = saveReplaceState;
            window.history.replaceState({}, '', '/dir/start');
        });

        /**
         * Patches the History API with one `source` descriptor.
         *
         * @param isPathIndependent Whether the descriptor is path-independent.
         */
        function patchWithDescriptor(isPathIndependent: boolean): void {
            patchHistoryForRemoveParam(
                [descriptor('source', { isPathIndependent })],
                TEST_NONCE,
                TEST_SECRET,
                window.location.href,
            );
        }

        it.each([
            ['path-relative', 'checkout/?source=partner&x=1', 'https://example.com/dir/checkout/?source=partner&x=1'],
            ['root-relative', '/checkout/?source=partner&x=1', 'https://example.com/checkout/?source=partner&x=1'],
            [
                'absolute',
                'https://example.com/checkout/?source=partner&x=1',
                'https://example.com/checkout/?source=partner&x=1',
            ],
        ])('keeps a parameter for the %s path-scoped pushState URL', (_, url, expected) => {
            patchWithDescriptor(false);

            window.history.pushState({}, '', url);

            expect(window.location.href).toBe(expected);
        });

        it.each([
            ['path-relative', 'checkout/?source=partner&x=1', 'https://example.com/dir/checkout/?source=partner&x=1'],
            ['root-relative', '/checkout/?source=partner&x=1', 'https://example.com/checkout/?source=partner&x=1'],
            [
                'absolute',
                'https://example.com/checkout/?source=partner&x=1',
                'https://example.com/checkout/?source=partner&x=1',
            ],
        ])('keeps a parameter for the %s path-scoped replaceState URL', (_, url, expected) => {
            patchWithDescriptor(false);

            window.history.replaceState({}, '', url);

            expect(window.location.href).toBe(expected);
        });

        it('removes the parameter after the background sends the re-matched list', () => {
            patchWithDescriptor(false);

            window.history.pushState({}, '', '/checkout/?source=partner&x=1');
            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[TEST_NONCE];
            expect(typeof updater).toBe('function');

            updater(TEST_SECRET, [descriptor('source', { isPathIndependent: false })], window.location.href);

            expect(window.location.href).toBe('https://example.com/checkout/?x=1');
        });

        it.each([
            ['path-relative', 'checkout/?source=partner&x=1', 'https://example.com/dir/checkout/?x=1'],
            ['root-relative', '/checkout/?source=partner&x=1', 'https://example.com/checkout/?x=1'],
            [
                'absolute',
                'https://example.com/checkout/?source=partner&x=1',
                'https://example.com/checkout/?x=1',
            ],
        ])('removes a parameter for the %s path-independent pushState URL', (_, url, expected) => {
            patchWithDescriptor(true);

            window.history.pushState({}, '', url);

            expect(window.location.href).toBe(expected);
        });

        it.each([
            ['path-relative', 'checkout/?source=partner&x=1', 'https://example.com/dir/checkout/?x=1'],
            ['root-relative', '/checkout/?source=partner&x=1', 'https://example.com/checkout/?x=1'],
            [
                'absolute',
                'https://example.com/checkout/?source=partner&x=1',
                'https://example.com/checkout/?x=1',
            ],
        ])('removes a parameter for the %s path-independent replaceState URL', (_, url, expected) => {
            patchWithDescriptor(true);

            window.history.replaceState({}, '', url);

            expect(window.location.href).toBe(expected);
        });

        it('applies only the path-independent descriptor synchronously', () => {
            patchHistoryForRemoveParam([
                descriptor('utm_source'),
                descriptor('source', { ruleIndex: 1, isPathIndependent: false }),
            ], TEST_NONCE, TEST_SECRET, window.location.href);

            window.history.pushState({}, '', '/checkout/?utm_source=a&source=partner&x=1');

            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');
        });

        it('applies a path-scoped descriptor during the initial pass', () => {
            window.history.replaceState({}, '', '/start?source=partner&x=1');

            patchWithDescriptor(false);

            expect(window.location.href).toBe('https://example.com/start?x=1');
        });

        it('skips the initial pass when the page left the matched URL', () => {
            window.history.replaceState({}, '', '/checkout/?source=partner&x=1');

            // The background matched the list for `/suche/`, but the page had
            // already navigated to `/checkout/` when the injection ran.
            patchHistoryForRemoveParam(
                [descriptor('source', { isPathIndependent: false })],
                TEST_NONCE,
                TEST_SECRET,
                'https://example.com/suche/?q=1',
            );

            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');
        });

        it('skips the initial pass when the fragment differs from the matched URL', () => {
            window.history.replaceState({}, '', '/start?source=partner&x=1#checkout');

            // The rule pattern includes `#search`, so its list must not clean
            // the URL after the fragment changed to `#checkout`.
            patchHistoryForRemoveParam(
                [descriptor('source', { isPathIndependent: false })],
                TEST_NONCE,
                TEST_SECRET,
                'https://example.com/start?source=partner&x=1#search',
            );

            expect(window.location.href).toBe('https://example.com/start?source=partner&x=1#checkout');
        });

        it('drops a pending update when the fragment changed since the match', () => {
            patchWithDescriptor(false);

            window.history.pushState({}, '', '/start?source=partner&x=1#checkout');
            expect(window.location.href).toBe('https://example.com/start?source=partner&x=1#checkout');

            // The background matched this list for `#search`. The fragment
            // changed before the update arrived, so the list is stale. The
            // background re-matches `#checkout` on
            // `onReferenceFragmentUpdated` and sends the list for it.
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[TEST_NONCE];
            updater(
                TEST_SECRET,
                [descriptor('source', { isPathIndependent: false })],
                'https://example.com/start?source=partner&x=1#search',
            );

            expect(window.location.href).toBe('https://example.com/start?source=partner&x=1#checkout');
        });

        it('applies an update re-matched for the current fragment', () => {
            patchWithDescriptor(false);

            window.history.pushState({}, '', '/start?source=partner&x=1#checkout');
            expect(window.location.href).toBe('https://example.com/start?source=partner&x=1#checkout');

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[TEST_NONCE];
            updater(
                TEST_SECRET,
                [descriptor('source', { isPathIndependent: false })],
                window.location.href,
            );

            expect(window.location.href).toBe('https://example.com/start?x=1#checkout');
        });

        it('ignores an update whose matched URL is no longer current', () => {
            patchWithDescriptor(false);

            window.history.pushState({}, '', '/checkout/?source=partner&x=1');
            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');

            // The background matched this list for `/suche/`, but the page
            // already redirected to `/checkout/` before the update arrived.
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[TEST_NONCE];
            updater(
                TEST_SECRET,
                [descriptor('source', { isPathIndependent: false })],
                'https://example.com/suche/?source=partner&x=1',
            );

            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');
        });

        it('keeps the active descriptors when a stale update arrives', () => {
            patchHistoryForRemoveParam([descriptor('utm_source')], TEST_NONCE, TEST_SECRET, window.location.href);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[TEST_NONCE];

            window.history.pushState({}, '', '/checkout/?utm_source=a&source=partner&x=1');
            expect(window.location.href).toBe('https://example.com/checkout/?source=partner&x=1');

            updater(
                TEST_SECRET,
                [descriptor('source', { isPathIndependent: false })],
                'https://example.com/suche/?source=partner',
            );

            window.history.pushState({}, '', '/other?utm_source=b&source=partner');
            expect(window.location.href).toBe('https://example.com/other?source=partner');
        });
    });
});
