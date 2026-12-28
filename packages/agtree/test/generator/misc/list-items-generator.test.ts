import { describe, expect, it } from 'vitest';

import { ListItemsGenerator } from '../../../src/generator/misc/list-items-generator';
import { type Domain, ListItemNodeType } from '../../../src/nodes';
import { COMMA, NEGATION_MARKER, PIPE } from '../../../src/shared/constants';

/**
 * Creates the items of a domain list.
 *
 * @param domains Domains. A `~` at the start marks an exception.
 *
 * @returns List items.
 */
const items = (...domains: string[]): Domain[] => domains.map((domain) => {
    const exception = domain.startsWith(NEGATION_MARKER);

    return { type: ListItemNodeType.Domain, value: exception ? domain.slice(1) : domain, exception };
});

describe('ListItemsGenerator', () => {
    it.each([
        [[], ''],
        [['example.com'], 'example.com'],
        [['~example.com'], '~example.com'],
        [['example.com', '~example.net', 'example.org'], 'example.com|~example.net|example.org'],
    ])('generates %j', (domains, expected) => {
        expect(ListItemsGenerator.generate(items(...domains), PIPE)).toBe(expected);
    });

    it('uses the given separator', () => {
        expect(ListItemsGenerator.generate(items('example.com', 'example.net'), COMMA)).toBe('example.com,example.net');
    });
});
