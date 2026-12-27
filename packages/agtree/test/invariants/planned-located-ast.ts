/**
 * @file Example of a complete AST of 6.0.0 with locations. The type is the one of the contract.
 */

import type { NetworkRule } from '../../contract';

/**
 * Text of the example.
 */
export const LOCATED_RULE = '@@||example.com^$script,~third-party,domain=a.com|~b.com';

/**
 * What `parseRule(LOCATED_RULE, { locations: true })` has to return.
 */
export const LOCATED_AST: NetworkRule = {
    type: 'NetworkRule',
    category: 'Network',
    syntax: 'Common',
    exception: true,
    isRegexPattern: false,
    pattern: {
        type: 'Raw', kind: 'NetworkPattern', value: '||example.com^', start: 2, end: 16,
    },
    modifiers: {
        type: 'ModifierList',
        children: [
            {
                type: 'Modifier',
                name: {
                    type: 'Value', value: 'script', start: 17, end: 23,
                },
                exception: false,
                value: null,
                place: null,
                start: 17,
                end: 23,
            },
            {
                type: 'Modifier',
                name: {
                    type: 'Value', value: 'third-party', start: 25, end: 36,
                },
                exception: true,
                value: null,
                place: null,
                start: 24,
                end: 36,
            },
            {
                type: 'Modifier',
                name: {
                    type: 'Value', value: 'domain', start: 37, end: 43,
                },
                exception: false,
                value: {
                    type: 'Raw', kind: 'DomainList', value: 'a.com|~b.com', start: 44, end: 56,
                },
                place: null,
                start: 37,
                end: 56,
            },
        ],
        start: 17,
        end: 56,
    },
    start: 0,
    end: 56,
};
