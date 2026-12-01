import { describe, expect, it } from 'vitest';

import { Engine } from '../../src/engine/engine';
import { parseJsInjectionRules } from '../../src/filterlist/parse-js-rules';

const FILTER_LIST_ID = 1;

describe('Engine.getJsRules', () => {
    it('returns JS injection rules in filter list order', () => {
        const engine = Engine.createSync({
            filters: [{
                id: FILTER_LIST_ID,
                content: [
                    '||ads.example^',
                    'example.com#%#console.log(1)',
                    'example.org##.banner',
                    'example.net$script,domain=example.net',
                    'example.com#%#console.log(2)',
                ].join('\n'),
            }],
        });

        expect(engine.getJsRules().map((rule) => rule.getContent())).toEqual([
            'console.log(1)',
            'console.log(2)',
        ]);
    });

    it('includes allowlist exceptions so the shipped allowlist keeps them', () => {
        const engine = Engine.createSync({
            filters: [{
                id: FILTER_LIST_ID,
                content: [
                    'example.com#%#console.log(1)',
                    'example.com#@%#console.log(2)',
                ].join('\n'),
            }],
        });

        expect(engine.getJsRules().map((rule) => rule.getContent())).toEqual([
            'console.log(1)',
            'console.log(2)',
        ]);
    });

    it('returns scriptlet rules, marked as scriptlets', () => {
        const engine = Engine.createSync({
            filters: [{
                id: FILTER_LIST_ID,
                content: 'example.com#%#//scriptlet(\'set-constant\', \'foo\', \'bar\')',
            }],
        });

        const [rule] = engine.getJsRules();

        expect(rule?.isScriptlet).toBe(true);
        expect(rule?.getContent()).toBe('//scriptlet(\'set-constant\', \'foo\', \'bar\')');
    });

    it('returns domain scopes with the rules', () => {
        const engine = Engine.createSync({
            filters: [{
                id: FILTER_LIST_ID,
                content: 'example.com,~sub.example.com#%#console.log(1)',
            }],
        });

        const [rule] = engine.getJsRules();

        expect(rule?.getPermittedDomains()).toEqual(['example.com']);
        expect(rule?.getRestrictedDomains()).toEqual(['sub.example.com']);
    });
});

describe('parseJsInjectionRules', () => {
    it('parses JS injection rules and keeps the order of the list', () => {
        const rules = parseJsInjectionRules(FILTER_LIST_ID, [
            'example.com#%#console.log(1)',
            '||ads.example^',
            'example.org##.banner',
            'example.com#@%#console.log(2)',
        ].join('\n'));

        expect(rules.map((rule) => rule.getContent())).toEqual([
            'console.log(1)',
            'console.log(2)',
        ]);
    });

    it('resolves the domain scopes the runtime compares', () => {
        const [rule] = parseJsInjectionRules(FILTER_LIST_ID, '~www.example.com#%#console.log(1)');

        expect(rule?.getPermittedDomains()).toBeNull();
        expect(rule?.getRestrictedDomains()).toEqual(['www.example.com']);
    });

    it('returns an empty array for a list without JS rules', () => {
        expect(parseJsInjectionRules(FILTER_LIST_ID, '||ads.example^\nexample.org##.banner')).toEqual([]);
    });
});
