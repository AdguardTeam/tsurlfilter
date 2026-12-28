import { describe, expect, test } from 'vitest';

import {
    ExtendedCssPseudoClassArgumentType,
    extendedCssPseudoClassesCompatibilityTable,
    ExtendedCssPseudoClassParentheses,
    Platform,
    ValidationContext,
    type ValidationIssue,
} from '../../src/compatibility-tables';
import { extendedCssPseudoClassDataSchema } from '../../src/compatibility-tables/schemas';
import { NodeType, type PseudoClassSelector } from '../../src/nodes';

const table = extendedCssPseudoClassesCompatibilityTable;

/**
 * Validates a pseudo-class.
 *
 * @param data Pseudo-class string or node.
 * @param platform Platform.
 *
 * @returns Issues, or an empty list.
 */
const getIssues = (data: string | PseudoClassSelector, platform: Platform): ValidationIssue[] => {
    const ctx = new ValidationContext();
    table.validate(data, ctx, platform);
    return ctx.issues ?? [];
};

/**
 * Validates a pseudo-class and gets only the message ids.
 *
 * @param data Pseudo-class string or node.
 * @param platform Platform.
 *
 * @returns Message ids.
 */
const getIds = (data: string | PseudoClassSelector, platform: Platform): string[] => (
    getIssues(data, platform).map(({ messageId }) => messageId)
);

describe('Extended CSS pseudo-classes compatibility table', () => {
    describe('lookup', () => {
        test('has() finds names of every product', () => {
            expect(table.has('contains')).toBe(true);
            expect(table.has('matches-prop')).toBe(true);
            expect(table.has('-abp-properties')).toBe(true);
            // Only browsers handle it
            expect(table.has('where')).toBe(false);
        });

        test('a name of another product is not supported', () => {
            expect(table.supports('matches-property', Platform.AdgAny)).toBe(true);
            expect(table.supports('matches-property', Platform.UboAny)).toBe(false);
            expect(table.supports('contains', Platform.AbpAny)).toBe(false);
        });

        test.each([
            ['matches-property', Platform.UboAny, 'matches-prop'],
            ['matches-prop', Platform.AdgAny, 'matches-property'],
            ['contains', Platform.AbpAny, 'has-text'],
            ['has-text', Platform.AdgAny, 'contains'],
            // A separate feature in AdGuard, but an alias in uBlock Origin
            ['nth-ancestor', Platform.AdgAny, 'nth-ancestor'],
            ['nth-ancestor', Platform.UboAny, 'upward'],
            ['upward', Platform.AdgAny, 'upward'],
        ])('translate(%s, %s) finds %s', (name, platform, expected) => {
            expect(table.translate(name, platform)?.name).toBe(expected);
        });

        test('translate() finds nothing if the product has no such feature', () => {
            expect(table.translate('style', Platform.AdgAny)).toBeNull();
            expect(table.translate('-abp-properties', Platform.AdgAny)).toBeNull();
        });

        test('Platform.Any finds the names of every product', () => {
            const find = (name: string) => ({
                supported: table.supports(name, Platform.Any),
                names: [...new Set(table.queryAll(name, Platform.Any)
                    .map((entry) => entry.name))],
                query: table.query(name, Platform.Any)?.name,
                translated: table.translate(name, Platform.Any)?.name,
            });

            expect(find('contains')).toEqual({
                supported: true, names: ['contains', 'has-text'], query: 'contains', translated: 'contains',
            });
            // Only AdGuard ignores the case
            expect(find('Contains')).toEqual({
                supported: true, names: ['contains'], query: 'contains', translated: 'contains',
            });
            expect(find('matches-prop')).toEqual({
                supported: true, names: ['matches-prop'], query: 'matches-prop', translated: 'matches-prop',
            });
            expect(find('-abp-properties')).toEqual({
                supported: true, names: ['-abp-properties'], query: '-abp-properties', translated: '-abp-properties',
            });

            for (const name of ['STYLE', 'Matches-Prop', 'hover']) {
                expect(find(name)).toEqual({
                    supported: false, names: [], query: undefined, translated: undefined,
                });
            }
        });

        test('queryAll() returns an entry only once', () => {
            for (const name of table.getAll(Platform.Any).keys()) {
                const entries = table.queryAll(name, Platform.Any);

                expect(entries).not.toEqual([]);
                expect(new Set(entries).size).toBe(entries.length);
            }
        });

        test('only AdGuard ignores the case of names', () => {
            expect(table.get('Has-Text', Platform.AdgExtChrome)?.name).toBe('contains');
            expect(table.supports('HAS', Platform.AdgCbAndroid)).toBe(true);
            expect(table.supports('Has-Text', Platform.UboAny)).toBe(false);
            expect(table.supports('Has-Text', Platform.AbpAny)).toBe(false);
            expect(table.has('Has-Text')).toBe(false);
        });
    });

    describe('validate()', () => {
        test.each([
            [':contains(ad)', Platform.AdgExtChrome],
            ['contains(ad)', Platform.AdgExtChrome],
            [':CONTAINS(ad)', Platform.AdgExtChrome],
            [':contains((a)\n(b))', Platform.AdgExtChrome],
            [':-abp-has(.ad)', Platform.AdgOsWindows],
            [':empty-trimmed', Platform.AdgAny],
            [':remove()', Platform.AdgAny],
            [':matches-css(display: block)', Platform.AdgAny],
            [':matches-css(before, content: /^ad$/)', Platform.AdgAny],
            [':matches-css(display:)', Platform.UboAny],
            [':matches-css(after, content: ad)', Platform.UboAny],
            [':matches-css-before(content: ad)', Platform.UboAny],
            [':matches-css-after(content:)', Platform.UboAny],
            [':remove', Platform.UboAny],
            [':remove()', Platform.UboAny],
            [':others', Platform.UboAny],
            [':others()', Platform.UboAny],
            [':watch-attr', Platform.UboAny],
            [':watch-attr()', Platform.UboAny],
            [':watch-attr(id, class)', Platform.UboAny],
            [':style(color: red)', Platform.UboAny],
            [':content(.ad)', Platform.UboExtFirefox],
            [':xpath(//div)', Platform.AbpAny],
        ])('%s is valid in %s', (data, platform) => {
            expect(getIssues(data, platform)).toEqual([]);
        });

        test.each([
            [':', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_SYNTAX'],
            ['::before', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_SYNTAX'],
            [':contains(ad', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_SYNTAX'],
            ['div:contains(ad)', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_SYNTAX'],
            [':contains(ad)', Platform.AbpAny, 'PSEUDO_CLASS_NOT_SUPPORTED'],
            [':contains(ad)', Platform.AdgCbAndroid, 'PSEUDO_CLASS_NOT_SUPPORTED'],
            [':Has-Text(ad)', Platform.UboAny, 'PSEUDO_CLASS_NOT_SUPPORTED'],
            [':content(.ad)', Platform.UboExtChromeMv3, 'PSEUDO_CLASS_NOT_SUPPORTED'],
            [':if(.ad)', Platform.AdgAny, 'PSEUDO_CLASS_REMOVED'],
            [':if', Platform.AdgAny, 'PSEUDO_CLASS_REMOVED'],
            [':remove', Platform.AdgAny, 'PSEUDO_CLASS_PARENTHESES_REQUIRED'],
            [':empty-trimmed()', Platform.AdgAny, 'PSEUDO_CLASS_PARENTHESES_NOT_ALLOWED'],
            [':contains', Platform.AdgAny, 'PSEUDO_CLASS_ARGUMENT_REQUIRED'],
            [':contains()', Platform.AdgAny, 'PSEUDO_CLASS_ARGUMENT_REQUIRED'],
            [':has( )', Platform.UboAny, 'PSEUDO_CLASS_ARGUMENT_REQUIRED'],
            [':watch-attr( )', Platform.UboAny, 'PSEUDO_CLASS_ARGUMENT_REQUIRED'],
            [':remove(ad)', Platform.AdgAny, 'PSEUDO_CLASS_ARGUMENT_NOT_ALLOWED'],
            [':others( )', Platform.UboAny, 'PSEUDO_CLASS_ARGUMENT_NOT_ALLOWED'],
            [':matches-css(display)', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':matches-css(display:)', Platform.AdgAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':matches-css(display)', Platform.UboAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':matches-css-before(before, content: ad)', Platform.UboAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':matches-css-after(after, content: ad)', Platform.UboAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':style(red)', Platform.UboAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
            [':style(background: URL(//example.com))', Platform.UboAny, 'PSEUDO_CLASS_INVALID_ARGUMENT'],
        ])('%s in %s: %s %s', (data, platform, messageId) => {
            expect(getIds(data, platform)).toEqual([messageId]);
        });

        test.each(['before', 'after'])('checks the argument of the obsolete :matches-css-%s() too', (pseudoElement) => {
            const name = `:matches-css-${pseudoElement}`;

            expect(getIds(`${name}(content: ad)`, Platform.AdgAny)).toEqual(['PSEUDO_CLASS_DEPRECATED']);
            expect(getIds(`${name}(content:)`, Platform.AdgAny))
                .toEqual(['PSEUDO_CLASS_DEPRECATED', 'PSEUDO_CLASS_INVALID_ARGUMENT']);
        });

        test.each([
            // name, platform, valid arguments, invalid arguments
            ['nth-ancestor', Platform.AdgAny, ['1', '9', '10', '99', '199', '249', '255', '007', ' 2 '],
                ['0', '000', '256', '260', '300', '1000', '-1', '+1', '1.5', '.ad']],
            ['upward', Platform.AdgAny, ['1', '255', '007', ' 2 ', '.ad', ' .ad', 'div, p'],
                ['0', ' 0', '256', ' 256 ', '-1', '+1', '1.5', '2a']],
            ['upward', Platform.UboAny, ['1', '9', '10', '99', '199', '249', '255', '007', '.ad', ' .ad', 'div, p'],
                ['0', ' 0', '256', '260', '300', '-1', '+1', '1.5', ' 2', '2 ', '2a']],
            ['nth-ancestor', Platform.UboAny, ['2', '.ad'], ['0']],
            ['min-text-length', Platform.UboAny, ['0', '1000'], ['-1', '1.5', ' 2', '2 ', 'a']],
        ])(':%s() checks its number in %s', (name, platform, valid, invalid) => {
            expect(valid.filter((argument) => getIds(`:${name}(${argument})`, platform).length > 0)).toEqual([]);
            expect(invalid.filter((argument) => (
                getIds(`:${name}(${argument})`, platform).join() !== 'PSEUDO_CLASS_INVALID_ARGUMENT'
            ))).toEqual([]);
        });

        test('Platform.Any needs only one product where the pseudo-class is valid', () => {
            // Removed from AdGuard
            expect(getIds(':if(.ad)', Platform.Any)).toEqual([]);
            // Invalid in AdGuard
            expect(getIds(':remove', Platform.Any)).toEqual([]);
            // The case matters except in AdGuard
            expect(getIds(':Contains(ad)', Platform.Any)).toEqual([]);
            // Only in Adblock Plus
            expect(getIds(':-abp-properties(ad)', Platform.Any)).toEqual([]);
            expect(getIds(':upward(0)', Platform.Any)).toEqual(['PSEUDO_CLASS_INVALID_ARGUMENT']);
            // Valid in AdGuard, so the other products are not checked
            expect(getIds(':matches-css-after(content: ad)', Platform.Any)).toEqual(['PSEUDO_CLASS_DEPRECATED']);
            // Invalid everywhere, so the issues are those of AdGuard
            expect(getIds(':if', Platform.UboAny)).toEqual(['PSEUDO_CLASS_ARGUMENT_REQUIRED']);
            expect(getIds(':if', Platform.Any)).toEqual(['PSEUDO_CLASS_REMOVED']);
            expect(getIds(':hover', Platform.Any)).toEqual(['PSEUDO_CLASS_NOT_SUPPORTED']);
        });

        test('issues have the name, the reason and the location', () => {
            const node: PseudoClassSelector = {
                type: NodeType.PseudoClassSelector,
                name: {
                    type: NodeType.Value, value: 'upward', start: 5, end: 11,
                },
                argument: {
                    type: NodeType.Value, value: '0', start: 12, end: 13,
                },
            };
            const ctx = new ValidationContext(100);
            table.validate(node, ctx, Platform.AdgAny);

            expect(ctx.valid).toBe(false);
            expect(ctx.issues).toEqual([{
                type: 'error',
                messageId: 'PSEUDO_CLASS_INVALID_ARGUMENT',
                data: { pseudoClass: 'upward', argument: '0' },
                start: 112,
                end: 113,
            }]);

            expect(getIssues({ ...node, name: { ...node.name, value: 'hover' } }, Platform.UboAny)).toEqual([{
                type: 'error',
                messageId: 'PSEUDO_CLASS_NOT_SUPPORTED',
                data: { pseudoClass: 'hover', platform: 'Any uBlock Origin product' },
                start: 5,
                end: 11,
            }]);

            expect(getIssues({ ...node, name: { ...node.name, value: 'if' } }, Platform.AdgAny)).toEqual([{
                type: 'error',
                messageId: 'PSEUDO_CLASS_REMOVED',
                data: { pseudoClass: 'if', message: 'Use `:has()` instead.' },
                start: 5,
                end: 11,
            }]);
        });

        test.each([
            // data, platform, the part with the issue
            [':upward(0)', Platform.AdgAny, '0'],
            ['upward(0)', Platform.AdgAny, '0'],
            [':matches-css( display )', Platform.AdgAny, ' display '],
            [':hover(a)', Platform.AdgAny, 'hover'],
            ['hover', Platform.Any, 'hover'],
            [':if(.ad)', Platform.AdgAny, 'if'],
            ['div:has(.ad)', Platform.AdgAny, 'div:has(.ad)'],
        ])('the issue of the string %s in %s is at %j', (data, platform, part) => {
            const ctx = new ValidationContext(50);
            table.validate(data, ctx, platform);

            const start = 50 + data.indexOf(part);
            expect(ctx.issues).toMatchObject([{ start, end: start + part.length }]);
        });

        test('a deprecated pseudo-class is valid', () => {
            const ctx = new ValidationContext();
            table.validate(':matches-css-after(content: ad)', ctx, Platform.AdgAny);

            expect(ctx.valid).toBe(true);
            expect(ctx.issues).toMatchObject([{
                type: 'warn',
                data: {
                    pseudoClass: 'matches-css-after',
                    message: 'Use `:matches-css(after, ...)` instead.',
                },
                start: 1,
                end: 18,
            }]);
        });

        test('needs a platform', () => {
            expect(() => table.validate(':has(.ad)', new ValidationContext()))
                .toThrow('Platform is required for pseudo-class validation');
        });
    });

    describe('schema', () => {
        test('default values', () => {
            expect(extendedCssPseudoClassDataSchema.parse({ name: 'test' })).toMatchObject({
                native: false,
                extended: true,
                action: false,
                endOnly: false,
                htmlFiltering: false,
                argumentType: null,
                argumentFormat: null,
                parentheses: ExtendedCssPseudoClassParentheses.Required,
            });
        });

        test.each([
            [{ extended: false }, 'native or extended must be true'],
            [{ action: true }, 'end_only is required for actions'],
            [
                {
                    argument_type: ExtendedCssPseudoClassArgumentType.Text,
                    parentheses: ExtendedCssPseudoClassParentheses.Forbidden,
                },
                'argument_type is not allowed if the parentheses are forbidden',
            ],
            [{ argument_format: '^a$' }, 'argument_type is required for argument_format'],
            [
                { argument_type: ExtendedCssPseudoClassArgumentType.Text, argument_format: '(' },
                'Invalid regular expression',
            ],
            [{ argument_type: 'unknown' }, 'Invalid enum value'],
            [{ parentheses: 'unknown' }, 'Invalid enum value'],
            [{ aliases: ['ad', 'ad'] }, 'Aliases must be unique'],
            [{ deprecated: true }, 'deprecation_message is required for deprecated entries'],
            [{ deprecation_message: 'ad' }, 'deprecation_message is only allowed for deprecated entries'],
        ])('rejects %j', (data, message) => {
            expect(() => extendedCssPseudoClassDataSchema.parse({ name: 'test', ...data })).toThrow(message);
        });
    });
});
