import { describe, expect, test } from 'vitest';

import {
    cssPseudoClassesCompatibilityTable,
    Platform,
    type Platform as PlatformType,
    ValidationContext,
    type ValidationIssue,
} from '../../src/compatibility-tables';
import { cssPseudoClassDataSchema } from '../../src/compatibility-tables/schemas';
import { NodeType, type PseudoClassSelector } from '../../src/nodes';

/**
 * Validates a pseudo-class.
 *
 * @param data Pseudo-class string or node.
 * @param platform Platform.
 *
 * @returns Issues, or an empty list.
 */
const getIssues = (data: string | PseudoClassSelector, platform: PlatformType): ValidationIssue[] => {
    const ctx = new ValidationContext();
    cssPseudoClassesCompatibilityTable.validate(data, ctx, platform);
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
const getIds = (data: string | PseudoClassSelector, platform: PlatformType): string[] => (
    getIssues(data, platform).map(({ messageId }) => messageId)
);

describe('CSS pseudo-classes compatibility table', () => {
    describe('lookup', () => {
        test('has() finds names of every product', () => {
            expect(cssPseudoClassesCompatibilityTable.has('contains')).toBe(true);
            expect(cssPseudoClassesCompatibilityTable.has('matches-prop')).toBe(true);
            expect(cssPseudoClassesCompatibilityTable.has('-abp-properties')).toBe(true);
            // Only browsers handle it
            expect(cssPseudoClassesCompatibilityTable.has('where')).toBe(false);
        });

        test('a name of another product is not supported', () => {
            expect(cssPseudoClassesCompatibilityTable.supports('matches-property', Platform.AdgAny)).toBe(true);
            expect(cssPseudoClassesCompatibilityTable.supports('matches-property', Platform.UboAny)).toBe(false);
            expect(cssPseudoClassesCompatibilityTable.supports('contains', Platform.AbpAny)).toBe(false);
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
            expect(cssPseudoClassesCompatibilityTable.translate(name, platform)?.name).toBe(expected);
        });

        test('translate() finds nothing if the product has no such feature', () => {
            expect(cssPseudoClassesCompatibilityTable.translate('style', Platform.AdgAny)).toBeNull();
            expect(cssPseudoClassesCompatibilityTable.translate('-abp-properties', Platform.AdgAny)).toBeNull();
        });

        test('only AdGuard ignores the case of names', () => {
            expect(cssPseudoClassesCompatibilityTable.get('Has-Text', Platform.AdgExtChrome)?.name).toBe('contains');
            expect(cssPseudoClassesCompatibilityTable.supports('HAS', Platform.AdgCbAndroid)).toBe(true);
            expect(cssPseudoClassesCompatibilityTable.supports('Has-Text', Platform.UboAny)).toBe(false);
            expect(cssPseudoClassesCompatibilityTable.supports('Has-Text', Platform.AbpAny)).toBe(false);
            expect(cssPseudoClassesCompatibilityTable.has('Has-Text')).toBe(false);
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
            cssPseudoClassesCompatibilityTable.validate(node, ctx, Platform.AdgAny);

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

        test('a deprecated pseudo-class is valid', () => {
            const ctx = new ValidationContext();
            cssPseudoClassesCompatibilityTable.validate(':matches-css-after(content: ad)', ctx, Platform.AdgAny);

            expect(ctx.valid).toBe(true);
            expect(ctx.issues).toMatchObject([{
                type: 'warn',
                data: {
                    pseudoClass: 'matches-css-after',
                    message: 'Use `:matches-css(after, ...)` instead.',
                },
            }]);
        });

        test('needs a platform', () => {
            expect(() => cssPseudoClassesCompatibilityTable.validate(':has(.ad)', new ValidationContext()))
                .toThrow('Platform is required for pseudo-class validation');
        });
    });

    describe('schema', () => {
        test('default values', () => {
            expect(cssPseudoClassDataSchema.parse({ name: 'test' })).toMatchObject({
                native: false,
                extended: true,
                action: false,
                endOnly: false,
                htmlFiltering: false,
                argumentType: null,
                argumentFormat: null,
                parentheses: 'required',
            });
        });

        test.each([
            [{ extended: false }, 'native or extended must be true'],
            [{ action: true }, 'end_only is required for actions'],
            [
                { argument_type: 'text', parentheses: 'forbidden' },
                'argument_type is not allowed if the parentheses are forbidden',
            ],
            [{ argument_format: '^a$' }, 'argument_type is required for argument_format'],
            [{ argument_type: 'text', argument_format: '(' }, 'Invalid regular expression'],
            [{ argument_type: 'unknown' }, 'Invalid enum value'],
            [{ parentheses: 'unknown' }, 'Invalid enum value'],
            [{ deprecated: true }, 'deprecation_message is required'],
        ])('rejects %j', (data, message) => {
            expect(() => cssPseudoClassDataSchema.parse({ name: 'test', ...data })).toThrow(message);
        });
    });
});
