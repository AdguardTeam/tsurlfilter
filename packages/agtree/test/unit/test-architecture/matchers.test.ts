import { describe, expect, it } from 'vitest';

import '../../setup/custom-matchers';
import { parseAst } from '../../helpers/parse';

describe('compliance matchers', () => {
    it('matches facts as a subset', () => {
        expect(parseAst('||example.com^$script')).toHaveFacts({
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
            pattern: '||example.com^',
        });
    });

    it('matches a synthetic coded error and exact range', () => {
        const input = '||example.com^$';
        const throwError = (): never => {
            throw Object.assign(new SyntaxError('synthetic'), {
                code: 'UnexpectedText',
                start: 14,
                end: 15,
            });
        };

        expect(throwError).toThrowSyntaxError(input, { code: 'UnexpectedText', at: '$' });
    });

    it('matches an error substring at the requested occurrence', () => {
        const input = '$script,,image';
        const throwError = (): never => {
            throw Object.assign(new SyntaxError('synthetic'), {
                code: 'EmptyModifier',
                start: 8,
                end: 9,
            });
        };

        expect(throwError).toThrowSyntaxError(input, { code: 'EmptyModifier', at: ',', occurrence: 2 });
    });

    it('prints expected and actual ranges for an error mismatch', () => {
        const input = '||example.com^$';
        const throwError = (): never => {
            throw Object.assign(new SyntaxError('synthetic'), {
                code: 'MissingDelimiter',
                start: 13,
                end: 15,
            });
        };

        expect(() => {
            expect(throwError).toThrowSyntaxError(input, { code: 'UnexpectedText', at: '$' });
        }).toThrow(/expected range: 14\.\.15 "\$"[\s\S]*actual range: 13\.\.15 "\^\$"/);
    });

    it('converts a rule to the requested target', () => {
        expect(parseAst('||example.com^$script')).toConvertTo(['||example.com^$script'], { target: 'adg' });
    });
});
