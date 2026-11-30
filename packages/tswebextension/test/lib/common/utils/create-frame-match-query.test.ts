import { describe, expect, it } from 'vitest';

import { type NetworkRule, RequestType } from '@adguard/tsurlfilter';

import { MessageSenderFrameType } from '../../../../src/lib/common/interfaces';
import { createFrameMatchQuery } from '../../../../src/lib/common/utils/create-frame-match-query';
import { type TabContext as TabContextMV3 } from '../../../../src/lib/mv3/tabs/tab-context';

/**
 * Creates a fake rule with the given filtering-disabled flag.
 *
 * @param isFilteringDisabled Whether the rule disables filtering.
 *
 * @returns Fake network rule.
 */
const createAllowlistRule = (isFilteringDisabled: boolean): NetworkRule => ({
    isFilteringDisabled: (): boolean => isFilteringDisabled,
} as unknown as NetworkRule);

/**
 * Creates a fake tab context for the given previous page.
 *
 * @param url Url of the tab's active main frame.
 * @param mainFrameRule Main frame rule of the tab context.
 *
 * @returns Fake tab context.
 */
const createTabContext = (
    url: string,
    mainFrameRule: NetworkRule | null,
): TabContextMV3 => ({
    info: { url },
    mainFrameRule,
} as unknown as TabContextMV3);

const PREVIOUS_PAGE_URL = 'https://previous.example.org/page';
const PRERENDERED_PAGE_URL = 'https://allowlisted.example.com/page';

const STALE_RULE = createAllowlistRule(false);
const ALLOWLIST_RULE = createAllowlistRule(true);

describe('createFrameMatchQuery', () => {
    describe('document-level sender (outermost frame)', () => {
        it('classifies a prerendered main document by its own url and rule', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);
            const matchFrameRule = (frameUrl: string): NetworkRule | null => (
                frameUrl === PRERENDERED_PAGE_URL ? ALLOWLIST_RULE : null
            );

            const matchQuery = createFrameMatchQuery(
                PRERENDERED_PAGE_URL,
                1234,
                tabContext,
                {
                    frameType: MessageSenderFrameType.OutermostFrame,
                    matchFrameRule,
                },
            );

            // A prerendered main frame can have a non-zero frame id, so the
            // legacy classification would treat it as a sub document with
            // the stale frame rule.
            expect(matchQuery.requestType).toBe(RequestType.Document);
            expect(matchQuery.requestUrl).toBe(PRERENDERED_PAGE_URL);
            expect(matchQuery.frameUrl).toBe(PRERENDERED_PAGE_URL);
            expect(matchQuery.frameRule).toBe(ALLOWLIST_RULE);
        });

        it('derives the rule from the url for an active main document', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);
            const matchFrameRule = (frameUrl: string): NetworkRule | null => (
                frameUrl === PREVIOUS_PAGE_URL ? STALE_RULE : null
            );

            const matchQuery = createFrameMatchQuery(
                PREVIOUS_PAGE_URL,
                0,
                tabContext,
                {
                    frameType: MessageSenderFrameType.OutermostFrame,
                    matchFrameRule,
                },
            );

            expect(matchQuery.requestType).toBe(RequestType.Document);
            expect(matchQuery.frameRule).toBe(STALE_RULE);
        });

        it('keeps a null rule when no rule matches the document url', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);

            const matchQuery = createFrameMatchQuery(
                PRERENDERED_PAGE_URL,
                0,
                tabContext,
                {
                    frameType: MessageSenderFrameType.OutermostFrame,
                    matchFrameRule: () => null,
                },
            );

            expect(matchQuery.requestType).toBe(RequestType.Document);
            expect(matchQuery.frameRule).toBeNull();
        });
    });

    describe('legacy classification (no sender context)', () => {
        it('treats a mismatched non-zero frame as a sub document', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);

            const matchQuery = createFrameMatchQuery(PRERENDERED_PAGE_URL, 1234, tabContext);

            expect(matchQuery.requestType).toBe(RequestType.SubDocument);
            expect(matchQuery.frameRule).toBe(STALE_RULE);
        });

        it('treats frame id 0 as a document with the tab context rule', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);

            const matchQuery = createFrameMatchQuery(PREVIOUS_PAGE_URL, 0, tabContext);

            expect(matchQuery.requestType).toBe(RequestType.Document);
            expect(matchQuery.frameRule).toBe(STALE_RULE);
        });

        it('ignores the outermost frame type when no resolver is provided', () => {
            const tabContext = createTabContext(PREVIOUS_PAGE_URL, STALE_RULE);

            // The options object is never built without a resolver, this
            // only guards against a partially built one.
            const matchQuery = createFrameMatchQuery(
                PRERENDERED_PAGE_URL,
                1234,
                tabContext,
                {
                    frameType: MessageSenderFrameType.SubFrame,
                    matchFrameRule: () => ALLOWLIST_RULE,
                },
            );

            expect(matchQuery.requestType).toBe(RequestType.SubDocument);
            expect(matchQuery.frameRule).toBe(STALE_RULE);
        });
    });

    it('throws when the tab context url is missing', () => {
        const tabContext = createTabContext('', STALE_RULE);

        expect(() => createFrameMatchQuery(PRERENDERED_PAGE_URL, 0, tabContext)).toThrowError('Tab url is required');
    });
});
