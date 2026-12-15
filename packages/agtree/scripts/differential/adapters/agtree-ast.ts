import { RuleKind, RuleParserPipeline } from '../../../src';
import {
    AdapterAspect,
    type AdapterCapabilities,
    type AdapterOptions,
    type CanonicalAdapter,
} from '../adapter';
import {
    CANONICAL_FIELDS,
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalSentinel,
} from '../canon';

import { AgTreeCanon } from './agtree-canon';

const EXPOSED_FIELDS = CANONICAL_FIELDS.filter((field) => ![
    CanonicalField.NetAnchors,
    CanonicalField.NetTypes,
    CanonicalField.RhHeader,
].includes(field));

/**
 * Canonical adapter backed by the current AGTree AST parser.
 */
export class AgTreeAstAdapter implements CanonicalAdapter {
    /**
     * Static adapter capabilities.
     */
    public static readonly capabilities: AdapterCapabilities = {
        enabled: true,
        fields: EXPOSED_FIELDS,
        aspects: [AdapterAspect.Canonical],
    };

    /**
     * Static adapter capabilities.
     */
    public readonly capabilities = AgTreeAstAdapter.capabilities;

    /**
     * Reused parser pipeline.
     */
    private readonly parser = new RuleParserPipeline();

    /**
     * Converts lines with the current AST parser.
     *
     * @param lines Input lines.
     *
     * @returns One canonical record per input line.
     */
    public toCanonical(lines: readonly string[]): CanonicalRecord[] {
        return lines.map((line) => {
            try {
                const node = this.parser.parse(line, { isLocIncluded: true });
                return AgTreeCanon.toRecord(node, line);
            } catch (error) {
                return AgTreeCanon.toErrorRecord(error, this.classify(line));
            }
        });
    }

    /**
     * Classifies a rejected line when the structural parser can do so.
     *
     * @param line Input line.
     *
     * @returns Canonical class or not-exposed.
     */
    private classify(line: string): CanonicalClass | CanonicalSentinel {
        if (line.trim() === '') {
            return CanonicalClass.Empty;
        }
        try {
            switch (this.parser.parseStructural(line).kind) {
                case RuleKind.Network:
                    return CanonicalClass.Network;
                case RuleKind.Comment:
                    return CanonicalClass.Comment;
                case RuleKind.Cosmetic:
                    return CanonicalClass.Cosmetic;
                default:
                    return CanonicalSentinel.NotExposed;
            }
        } catch {
            return CanonicalSentinel.NotExposed;
        }
    }
}

/**
 * Shared current AST adapter.
 */
export const agtreeAstAdapter = new AgTreeAstAdapter();

/**
 * Options accepted by the current AST adapter.
 */
export type AgTreeAstOptions = AdapterOptions;
