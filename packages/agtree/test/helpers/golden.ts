import { CssAtRulePipeline } from '../../src/ast-builder/cosmetic/atrule';
import { CssRuleAstBuilder } from '../../src/ast-builder/cosmetic/rule';
import {
    parseAppList,
    parseDomainList,
    parseMethodList,
    parseModifier,
    parseStealthOptionList,
} from '../../src/ast-utils/parsing';
import { CapacityOverflowError, REGION_TOKENS } from '../../src/errors/capacity-overflow-error';
import { MAX_TOKEN_CAPACITY } from '../../src/limits';
import { createParserContext, initParserContext } from '../../src/parser/context';
import { CssRuleParser } from '../../src/parser/css/rule';
import { Tokenizer } from '../../src/tokenizer/tokenizer';
import type { CaseOptions } from '../cases/_schema';

import { parseAst, parseList } from './parse';

/**
 * A parser call represented in the golden input table.
 */
export interface GoldenParseInstruction {
    /**
     * Unique golden input identifier.
     */
    id: string;

    /**
     * Source text to parse.
     */
    input: string;

    /**
     * Parser entry point, defaulting to a single rule.
     */
    kind?: 'rule' | 'list' | 'domainList' | 'appList' | 'methodList'
    | 'stealthOptionList' | 'modifier' | 'atRule' | 'cssRule';

    /**
     * Planned parser options for the input.
     */
    options?: CaseOptions;

    /**
     * Whether list parsing should retain invalid rules.
     */
    tolerant?: boolean;
}

/**
 * Removes location properties from a plain AST.
 *
 * @param value AST to project.
 *
 * @returns AST without location properties.
 */
function withoutLocations(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value, (key, item) => (
        key === 'start' || key === 'end' ? undefined : item
    )));
}

/**
 * Parses one golden input through its public or current fragment API.
 *
 * @param instruction Parser call to execute.
 * @param locations Whether locations are requested.
 *
 * @returns Complete plain AST.
 */
export function parseGolden(instruction: GoldenParseInstruction, locations: boolean): unknown {
    const options = { ...instruction.options, locations };
    switch (instruction.kind ?? 'rule') {
        case 'rule':
            return parseAst(instruction.input, options);
        case 'list':
            return parseList(instruction.input, options, instruction.tolerant);
        case 'domainList': {
            const result = parseDomainList(instruction.input);
            return locations ? result : withoutLocations(result);
        }
        case 'appList':
            return parseAppList(instruction.input, locations);
        case 'methodList':
            return parseMethodList(instruction.input, locations);
        case 'stealthOptionList':
            return parseStealthOptionList(instruction.input, locations);
        case 'modifier':
            return parseModifier(instruction.input, locations);
        case 'atRule':
            return new CssAtRulePipeline().parse(instruction.input, { isLocIncluded: locations });
        case 'cssRule': {
            const tokenizer = new Tokenizer(1024);
            tokenizer.setSource(instruction.input, 0);
            while (!tokenizer.eof()) {
                const requested = Math.min(tokenizer.types.length * 2, MAX_TOKEN_CAPACITY);
                if (requested <= tokenizer.types.length) {
                    throw new CapacityOverflowError(REGION_TOKENS, requested, MAX_TOKEN_CAPACITY);
                }
                tokenizer.growCapacity(requested);
                tokenizer.setSource(instruction.input, 0);
            }
            const ctx = createParserContext(1024);
            initParserContext(ctx, instruction.input, tokenizer, 0);
            CssRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
            return CssRuleAstBuilder.parse(
                ctx,
                instruction.input,
                ctx.data,
                0,
                0,
                instruction.input.length,
                { isLocIncluded: locations },
            );
        }
        default:
            throw new Error('Unknown golden parser kind');
    }
}
