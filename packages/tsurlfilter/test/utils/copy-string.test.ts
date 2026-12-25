import { getHeapStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { getRuleSourceText } from '../../src/filterlist/source-map/utils';
import { StringRuleList } from '../../src/filterlist/string-rule-list';
import { copyString } from '../../src/utils/copy-string';

/**
 * Number of characters in the list, one byte each. It is much more than what the test itself needs.
 */
const LIST_SIZE = 16 * 1024 * 1024;

/**
 * V8 copies shorter strings than 13 characters anyway.
 */
const RULE = '||example.com^$script';

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc') as () => void;

/**
 * Measures the memory after a garbage collection.
 *
 * @returns Used heap size in bytes.
 */
const getUsedMemory = (): number => {
    collectGarbage();
    return getHeapStatistics().used_heap_size;
};

/**
 * Takes the first rule of a list.
 */
type RuleGetter = (list: string) => string | null;

describe('copyString', () => {
    it.each(['', '||a.com^', 'ő \uD83D\uDE00 \uD83D'])('keeps the characters of %j', (str) => {
        expect(copyString(str)).toBe(str);
    });

    it.each<[string, RuleGetter]>([
        ['copyString()', (list) => copyString(list.slice(0, RULE.length))],
        ['getRuleSourceText()', (list) => getRuleSourceText(0, list)],
        ['StringRuleList.retrieveRuleText()', (list) => new StringRuleList(1, list).retrieveRuleText(0)],
    ])('%s does not keep the whole list in memory', (_, getRule) => {
        const before = getUsedMemory();
        // The list is made in its own function, so the test itself does not keep it
        const rule = (() => getRule(`${RULE}\n${'a'.repeat(LIST_SIZE)}`))();
        const after = getUsedMemory();

        expect(rule).toBe(RULE);
        expect(after - before).toBeLessThan(LIST_SIZE / 4);
    });
});
