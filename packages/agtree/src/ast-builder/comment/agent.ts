/**
 * @file Agent comment AST parser.
 *
 * Builds {@link AgentCommentRule} nodes from parsed data.
 */

import { getAdblockSyntax } from '../../common/agent-common';
import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import {
    type Agent,
    type AgentCommentRule,
    CommentRuleType,
    NodeType,
    RuleCategory,
} from '../../nodes';
import {
    AGENT_FIELD_END,
    AGENT_FIELD_START,
    AGENT_RECORD_STRIDE,
    CM_AGENT_COUNT_OFFSET,
    CM_AGENT_RECORDS_OFFSET,
    MAX_AGENT_COUNT,
} from '../../parser/comment/agent';
import { isAgentVersion } from '../../parser/comment/agent-version';
import { CHAR_SPACE, CHAR_TAB } from '../../tokenizer/char-codes';
import { SYNTAX_ALL } from '../../utils/syntax-flags';
import { ValueAstBuilder } from '../misc/value';
import type { ParseOptions } from '../options';

/**
 * Builds {@link AgentCommentRule} AST nodes from parsed data.
 */
export class AgentCommentAstBuilder {
    /**
     * Parses the agent span `source[start..end]` into an {@link Agent} node.
     *
     * Works directly on the source string without allocating the agent
     * substring. Only the name string is sliced for {@link getAdblockSyntax}.
     *
     * @param source Full source string.
     * @param start Start offset of the agent span (inclusive).
     * @param end End offset of the agent span (exclusive).
     * @param options Parse options.
     *
     * @returns Agent AST node.
     *
     * @throws If the agent name is empty.
     */
    private static parseOneAgent(source: string, start: number, end: number, options: ParseOptions): Agent {
        let offset = start;

        while (
            offset < end
            && (source.charCodeAt(offset) === CHAR_SPACE
                || source.charCodeAt(offset) === CHAR_TAB)
        ) {
            offset += 1;
        }

        const nameStart = offset;
        let nameEnd = end;
        let versionStart = -1;

        // Only the last word can be the version. Any other text belongs to the
        // name, so nothing is lost when the comment is generated.
        let wordStart = end;
        while (
            wordStart > nameStart
            && source.charCodeAt(wordStart - 1) !== CHAR_SPACE
            && source.charCodeAt(wordStart - 1) !== CHAR_TAB
        ) {
            wordStart -= 1;
        }

        if (isAgentVersion(source, wordStart, end)) {
            versionStart = wordStart;
            nameEnd = wordStart;
            while (
                nameEnd > nameStart
                && (source.charCodeAt(nameEnd - 1) === CHAR_SPACE
                    || source.charCodeAt(nameEnd - 1) === CHAR_TAB)
            ) {
                nameEnd -= 1;
            }
        }

        if (nameEnd === nameStart) {
            throw new AdblockSyntaxError('Agent name cannot be empty', start, end);
        }

        const isLoc = options.isLocIncluded ?? false;
        const name = ValueAstBuilder.parse(source, nameStart, nameEnd, isLoc);
        const syntax = getAdblockSyntax(source.slice(nameStart, nameEnd));

        const result: Agent = { type: NodeType.Agent, adblock: name, syntax };

        if (versionStart !== -1) {
            result.version = ValueAstBuilder.parse(source, versionStart, end, isLoc);
        }

        if (isLoc) {
            result.start = start;
            result.end = end;
        }

        return result;
    }

    /**
     * Builds an {@link AgentCommentRule} node from parsed buffer data.
     *
     * @param source Original source string.
     * @param data Buffer written by `AgentCommentParser.parse`.
     * @param dataOffset Offset within `data` where the comment header starts.
     * @param options Parse options.
     *
     * @returns AgentCommentRule AST node.
     */
    public static parse(
        source: string,
        data: Int32Array,
        dataOffset = 0,
        options: ParseOptions = {},
    ): AgentCommentRule {
        // Never read past the fixed comment-record capacity, even if a caller
        // builds from a buffer the parser did not write (defensive bound).
        const count = Math.min(data[dataOffset + CM_AGENT_COUNT_OFFSET], MAX_AGENT_COUNT);
        const children: Agent[] = new Array(count);

        for (let i = 0; i < count; i += 1) {
            const base = dataOffset + CM_AGENT_RECORDS_OFFSET + i * AGENT_RECORD_STRIDE;
            const agentStart = data[base + AGENT_FIELD_START];
            const agentEnd = data[base + AGENT_FIELD_END];

            children[i] = AgentCommentAstBuilder.parseOneAgent(source, agentStart, agentEnd, options);
        }

        const result: AgentCommentRule = {
            type: CommentRuleType.AgentCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ALL,
            children,
        };

        if (options.isLocIncluded) {
            result.start = 0;
            result.end = source.length;
        }

        return result;
    }
}
