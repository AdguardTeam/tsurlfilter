import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';

import { type AnyRule, QuoteUtils } from '../../../src';
import {
    AdapterAspect,
    type AdapterCapabilities,
    type CanonicalAdapter,
    type ValidatorProduct,
} from '../adapter';
import { CanonicalClass, type CanonicalRecord, CanonicalSentinel } from '../canon';

import { AgTreeAstAdapter } from './agtree-ast';
import { AgTreeCanon, type AstDomain } from './agtree-canon';

/**
 * Exact released AGTree aliases supported by this adapter.
 */
export enum ReleasedVersion {
    V5 = 'agtree-v5',
    V4 = 'agtree-v4',
}

/**
 * Parser verdict captured before other released aspects.
 */
export enum ReleasedVerdict {
    Accepted = 'accepted',
    Rejected = 'rejected',
}

/**
 * Released syntax mapped to a common vocabulary.
 */
export enum ReleasedSyntax {
    Common = 'common',
    Adg = 'adg',
    Ubo = 'ubo',
    Abp = 'abp',
}

/**
 * Conversion outcome for one target dialect.
 */
export enum ReleasedConversionStatus {
    Converted = 'converted',
    Unchanged = 'unchanged',
    Invalid = 'invalid',
    Error = 'error',
}

/**
 * Target dialect supported by released AGTree converters.
 */
export enum ReleasedConversionTarget {
    Adg = 'Adg',
    Ubo = 'Ubo',
}

/**
 * Byte-exact conversion output for one target dialect.
 */
export interface ReleasedConversion {
    /**
     * Conversion status.
     */
    readonly status: ReleasedConversionStatus;

    /**
     * Generated forms in converter result order.
     */
    readonly forms: string[];

    /**
     * Number of generated forms.
     */
    readonly formCount: number;

    /**
     * Conversion or generation error.
     */
    readonly error?: string;
}

/**
 * Conversion outputs grouped by target dialect.
 */
export interface ReleasedConversions {
    /**
     * AdGuard target output.
     */
    readonly adg: ReleasedConversion;

    /**
     * UBlock Origin target output.
     */
    readonly ubo: ReleasedConversion;
}

/**
 * Released-only aspects attached to a canonical record.
 */
export interface ReleasedDetails {
    /**
     * Exact npm package version.
     */
    readonly version: string;

    /**
     * Parser verdict.
     */
    readonly verdict: ReleasedVerdict;

    /**
     * Released AST rule type.
     */
    readonly type: string | null;

    /**
     * Released syntax mapped to a common name.
     */
    readonly syntax: ReleasedSyntax | string | null;

    /**
     * Deterministically serialized normalized AST facts.
     */
    readonly facts: string | null;

    /**
     * Regenerated rule text.
     */
    readonly generated: string | null;

    /**
     * Byte-exact conversion output per target.
     */
    readonly conversions: ReleasedConversions;

    /**
     * Parser error.
     */
    readonly error?: string;

    /**
     * Generator error.
     */
    readonly generationError?: string;
}

/**
 * Canonical record with released AST and conversion aspects.
 */
export interface ReleasedCanonicalRecord extends CanonicalRecord {
    /**
     * Released-only comparison aspects.
     */
    readonly released: ReleasedDetails;
}

/**
 * Documentation for one intended released-AST normalization.
 */
export interface ReleasedNormalization {
    /**
     * Stable normalization identifier.
     */
    readonly id: string;

    /**
     * Difference erased by this normalization.
     */
    readonly description: string;

    /**
     * Changelog location that owns the user-visible change.
     */
    readonly changelog: string;
}

/**
 * Prefix used to locate the changelog bullet for the structural AST rewrite.
 */
const STRUCTURAL_AST_CHANGE_PREFIX = 'CHANGELOG.md: The parser, generator and converter stack was '
    + 'rewritten around a zero-AST';

/**
 * Intended AST differences erased before released facts are compared.
 */
export const RELEASED_NORMALIZATIONS: readonly ReleasedNormalization[] = [
    {
        id: 'raw-node-to-value',
        description: 'Maps raw body nodes to the Value nodes used by released AST versions.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'drop-raw-node-source',
        description: 'Drops the current raw source cache from Raw body nodes after mapping them to Value nodes.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'parameter-node-to-value',
        description: 'Maps Parameter nodes to Value nodes and removes released outer argument quotes.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'drop-locations-and-raws',
        description: 'Drops source locations, raw source caches, and generation-only source spelling fields.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'syntax-as-separate-aspect',
        description: 'Drops syntax from facts because the adapter compares it as its own aspect.',
        changelog: 'CHANGELOG.md: `syntax` is a numeric `SyntaxFlags` bitmask, not the legacy string',
    },
    {
        id: 'drop-undefined-values',
        description: 'Drops absent optional properties instead of treating them as AST facts.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'drop-false-remove',
        description: 'Drops the released default remove flag when no removal action is present.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'drop-remove-declaration-list',
        description: 'Drops the released declaration list that accompanies a remove action.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'default-modifier-exception',
        description: 'Supplies the false modifier negation default omitted by released AST versions.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
    {
        id: 'trim-comment-text',
        description: 'Trims released comment text after dropping separate marker spacing metadata.',
        changelog: STRUCTURAL_AST_CHANGE_PREFIX,
    },
];

/**
 * Minimal AST shape shared by released AGTree versions.
 */
interface ReleasedRule {
    /**
     * Released AST node type.
     */
    type: string;

    /**
     * Released AST node category.
     */
    category: string;

    /**
     * Released syntax value.
     */
    syntax?: unknown;
}

/**
 * Parser options used by the released-library boundary.
 */
interface ReleasedParserOptions {
    /**
     * Whether source locations are included.
     */
    isLocIncluded?: boolean;

    /**
     * Whether raw source fields are included.
     */
    includeRaws?: boolean;

    /**
     * Whether invalid rules are returned instead of thrown.
     */
    tolerant?: boolean;

    /**
     * Whether ABP-specific rules are parsed.
     */
    parseAbpSpecificRules?: boolean;

    /**
     * Whether uBO-specific rules are parsed.
     */
    parseUboSpecificRules?: boolean;

    /**
     * Whether comments are ignored.
     */
    ignoreComments?: boolean;

    /**
     * Whether host rules are parsed.
     */
    parseHostRules?: boolean;

    /**
     * Whether HTML filtering bodies are parsed.
     */
    parseHtmlFilteringRuleBodies?: boolean;

    /**
     * Tolerant parser error callback.
     */
    onParseError?: (error: unknown) => void;
}

/**
 * Released network modifier fields read by the validator boundary.
 */
interface ReleasedModifier {
    /**
     * Modifier name node.
     */
    name: { value: string };
}

/**
 * Released modifier validation result.
 */
interface ReleasedValidation {
    /**
     * Whether the modifier is valid for the product.
     */
    valid: boolean;

    /**
     * Validation error.
     */
    error?: string;
}

/**
 * Released node-conversion result.
 */
interface ReleasedNodeConversion {
    /**
     * Converted or original nodes.
     */
    result: ReleasedRule[];

    /**
     * Whether conversion changed the node.
     */
    isConverted: boolean;
}

/**
 * Released domain-list result.
 */
interface ReleasedDomainList {
    /**
     * Parsed domains with source locations.
     */
    children: AstDomain[];
}

/**
 * Minimal released-library surface used by the adapter.
 */
interface ReleasedLibrary {
    /**
     * Exact released package version.
     */
    readonly AGTREE_VERSION: string;

    /**
     * Default released parser options.
     */
    readonly defaultParserOptions: Readonly<ReleasedParserOptions>;

    /**
     * Network modifier domain-list separator.
     */
    readonly PIPE_MODIFIER_SEPARATOR: string;

    /**
     * Released static rule parser.
     */
    readonly RuleParser: {
        /**
         * Parses one rule.
         *
         * @param raw Raw rule text.
         * @param options Parser options.
         *
         * @returns Released AST.
         */
        parse(raw: string, options: ReleasedParserOptions): ReleasedRule;
    };

    /**
     * Released rule generator.
     */
    readonly RuleGenerator: {
        /**
         * Generates one rule.
         *
         * @param ast Released AST.
         *
         * @returns Generated text.
         */
        generate(ast: ReleasedRule): string;
    };

    /**
     * Released rule converter.
     */
    readonly RuleConverter: {
        /**
         * Converts a rule to AdGuard syntax.
         *
         * @param rule Released AST.
         *
         * @returns Conversion result.
         */
        convertToAdg(rule: ReleasedRule): ReleasedNodeConversion;

        /**
         * Converts a rule to uBO syntax.
         *
         * @param rule Released AST.
         *
         * @returns Conversion result.
         */
        convertToUbo(rule: ReleasedRule): ReleasedNodeConversion;
    };

    /**
     * Released platform bits keyed by platform name.
     */
    readonly SpecificPlatform: Readonly<Record<ValidatorProduct, number>>;

    /**
     * Released network modifier validator.
     */
    readonly modifierValidator: {
        /**
         * Validates one modifier.
         *
         * @param platforms Platform bits.
         * @param modifier Released modifier node.
         * @param isException Whether the rule is an exception.
         *
         * @returns Validation result.
         */
        validate(platforms: number, modifier: ReleasedModifier, isException: boolean): ReleasedValidation;
    };

    /**
     * Released domain-list parser.
     */
    readonly DomainListParser: {
        /**
         * Parses one domain list.
         *
         * @param raw Raw domain list.
         * @param options Parser options.
         * @param baseOffset Source base offset.
         * @param separator Domain separator.
         *
         * @returns Released domain list.
         */
        parse(
            raw: string,
            options: ReleasedParserOptions,
            baseOffset?: number,
            separator?: string,
        ): ReleasedDomainList;
    };
}

/**
 * Adapter for the exact released AGTree packages behind {@link ReleasedVersion}.
 */
export class AgTreeReleasedAdapter implements CanonicalAdapter {
    /**
     * Static capabilities for canonical and released-only aspects.
     */
    public static readonly capabilities: AdapterCapabilities = {
        ...AgTreeAstAdapter.capabilities,
        aspects: [
            AdapterAspect.Canonical,
            AdapterAspect.Verdict,
            AdapterAspect.Type,
            AdapterAspect.Syntax,
            AdapterAspect.Facts,
            AdapterAspect.Text,
            AdapterAspect.Conversion,
        ],
    };

    /**
     * Adapter capabilities.
     */
    public readonly capabilities = AgTreeReleasedAdapter.capabilities;

    /**
     * Selected exact release alias.
     */
    public readonly version: ReleasedVersion;

    /**
     * Exact released package version loaded from its module.
     *
     * @returns Released package version string.
     */
    public get packageVersion(): string {
        return this.library.AGTREE_VERSION;
    }

    /**
     * Released module namespace.
     */
    private readonly library: ReleasedLibrary;

    /**
     * Creates an adapter for one exact release.
     *
     * @param version Released package alias.
     */
    constructor(version: ReleasedVersion) {
        this.version = version;
        this.library = version === ReleasedVersion.V5 ? AGTreeV5 : AGTreeV4;
    }

    /**
     * Converts lines with the selected released parser, generator, and converter.
     *
     * @param lines Input lines.
     *
     * @returns One canonical record with released aspects per input line.
     */
    public toCanonical(lines: readonly string[]): ReleasedCanonicalRecord[] {
        return lines.map((line) => this.convertLine(line));
    }

    /**
     * Applies the released modifier validator to records of the same release.
     *
     * The workspace validator adapter must be compared with this result. A comparison with the plain
     * parser verdict reports every modifier that the product does not support as a difference.
     *
     * @param lines Input lines.
     * @param records Records returned by {@link toCanonical} for the same lines.
     * @param product Product that decides the verdict.
     *
     * @returns Records with the parser and validator verdict.
     */
    public validate(
        lines: readonly string[],
        records: readonly ReleasedCanonicalRecord[],
        product: ValidatorProduct,
    ): ReleasedCanonicalRecord[] {
        return records.map((record, index) => {
            if (record.cls !== CanonicalClass.Network || record.accepted !== true) {
                return record;
            }
            const error = this.modifierError(lines[index], product);
            return error === null ? record : { ...record, accepted: false, error };
        });
    }

    /**
     * Gets the first released modifier validation error of a network rule.
     *
     * @param line Input line that the released parser accepts.
     * @param product Product that decides the verdict.
     *
     * @returns Validation error, or null for a valid rule.
     */
    private modifierError(line: string, product: ValidatorProduct): string | null {
        const node = this.library.RuleParser.parse(line, this.library.defaultParserOptions) as ReleasedRule & {
            exception?: boolean;
            modifiers?: { children: ReleasedModifier[] };
        };
        const platform = this.library.SpecificPlatform[product];
        for (const modifier of node.modifiers?.children ?? []) {
            try {
                const result = this.library.modifierValidator.validate(platform, modifier, node.exception === true);
                if (!result.valid) {
                    return `validator: ${modifier.name.value}: ${result.error ?? 'invalid modifier'}`;
                }
            } catch (error) {
                return `validator: ${error instanceof Error ? error.message : String(error)}`;
            }
        }
        return null;
    }

    /**
     * Captures all released aspects for one line.
     *
     * @param line Input line.
     *
     * @returns Canonical record with released aspects.
     */
    private convertLine(line: string): ReleasedCanonicalRecord {
        let node: ReleasedRule;
        try {
            node = this.library.RuleParser.parse(line, {
                ...this.library.defaultParserOptions,
                isLocIncluded: true,
                includeRaws: true,
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return {
                ...AgTreeCanon.toErrorRecord(error, CanonicalSentinel.NotExposed),
                released: {
                    version: this.library.AGTREE_VERSION,
                    verdict: ReleasedVerdict.Rejected,
                    type: null,
                    syntax: null,
                    facts: null,
                    generated: null,
                    conversions: {
                        adg: AgTreeReleasedAdapter.invalidConversion(),
                        ubo: AgTreeReleasedAdapter.invalidConversion(),
                    },
                    error: message,
                },
            };
        }

        const canonical = AgTreeCanon.toRecord(node as AnyRule, line, {
            parseDomains: (value) => this.parseDomains(value),
        });
        let generated: string | null = null;
        let generationError: string | undefined;
        try {
            generated = this.library.RuleGenerator.generate(node);
        } catch (error) {
            generationError = error instanceof Error ? error.message : String(error);
        }
        return {
            ...canonical,
            released: {
                version: this.library.AGTREE_VERSION,
                verdict: ReleasedVerdict.Accepted,
                type: node.type,
                syntax: AgTreeReleasedAdapter.syntaxName(node.syntax),
                facts: AgTreeReleasedAdapter.facts(node),
                generated,
                conversions: {
                    adg: this.convert(node, ReleasedConversionTarget.Adg),
                    ubo: this.convert(node, ReleasedConversionTarget.Ubo),
                },
                generationError,
            },
        };
    }

    /**
     * Parses a domain list with the selected released parser.
     *
     * @param value Raw domain list.
     *
     * @returns Domain items or a parser error.
     */
    private parseDomains(value: string): AstDomain[] | string {
        try {
            return this.library.DomainListParser.parse(
                value,
                {
                    ...this.library.defaultParserOptions,
                    isLocIncluded: true,
                    includeRaws: true,
                },
                0,
                this.library.PIPE_MODIFIER_SEPARATOR,
            ).children;
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
    }

    /**
     * Converts one AST and generates every result form.
     *
     * @param node Parsed AST.
     * @param target Target dialect.
     *
     * @returns Byte-exact conversion output.
     */
    private convert(node: ReleasedRule, target: ReleasedConversionTarget): ReleasedConversion {
        try {
            const converter = target === ReleasedConversionTarget.Adg
                ? this.library.RuleConverter.convertToAdg
                : this.library.RuleConverter.convertToUbo;
            const result = converter(node);
            const forms = result.result.map((form) => this.library.RuleGenerator.generate(form));
            return {
                status: result.isConverted
                    ? ReleasedConversionStatus.Converted
                    : ReleasedConversionStatus.Unchanged,
                forms,
                formCount: forms.length,
            };
        } catch (error) {
            return {
                status: ReleasedConversionStatus.Error,
                forms: [],
                formCount: 0,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    /**
     * Creates conversion output for a rejected input.
     *
     * @returns Invalid conversion output.
     */
    private static invalidConversion(): ReleasedConversion {
        return {
            status: ReleasedConversionStatus.Invalid,
            forms: [],
            formCount: 0,
        };
    }

    /**
     * Maps old string syntax and new bitmasks to common names.
     *
     * @param syntax Released syntax value.
     *
     * @returns Common syntax name.
     */
    public static syntaxName(syntax: unknown): ReleasedSyntax | string | null {
        if (typeof syntax === 'string') {
            return {
                Common: ReleasedSyntax.Common,
                AdGuard: ReleasedSyntax.Adg,
                UblockOrigin: ReleasedSyntax.Ubo,
                AdblockPlus: ReleasedSyntax.Abp,
            }[syntax] ?? syntax;
        }
        if (typeof syntax === 'number') {
            return {
                7: ReleasedSyntax.Common,
                1: ReleasedSyntax.Adg,
                2: ReleasedSyntax.Ubo,
                4: ReleasedSyntax.Abp,
            }[syntax] ?? `mask${syntax}`;
        }
        return null;
    }

    /**
     * Serializes normalized AST facts with stable object key order.
     *
     * @param node Parsed AST.
     *
     * @returns Stable normalized AST JSON.
     */
    private static facts(node: ReleasedRule): string {
        return AgTreeReleasedAdapter.normalizeFacts(node);
    }

    /**
     * Serializes any AST-shaped value with the documented normalization mappings.
     *
     * @param value AST-shaped value.
     *
     * @returns Stable normalized JSON.
     */
    public static normalizeFacts(value: unknown): string {
        return JSON.stringify(AgTreeReleasedAdapter.sort(AgTreeReleasedAdapter.normalize(value)));
    }

    /**
     * Erases only the documented intended AST differences.
     *
     * @param value AST value.
     * @param parentType Parent AST node type.
     * @param key Property name in the parent.
     *
     * @returns Normalized value.
     */
    private static normalize(value: unknown, parentType?: string, key?: string): unknown {
        if (value === null || typeof value !== 'object') {
            return value;
        }
        if (Array.isArray(value)) {
            return value.map((child) => AgTreeReleasedAdapter.normalize(child, parentType, key));
        }
        const source = value as Record<string, unknown>;
        const output: Record<string, unknown> = {};
        let { type } = source;
        if (type === 'Raw' || type === 'Parameter') {
            type = 'Value';
        }
        for (const [childKey, child] of Object.entries(source)) {
            if (['start', 'end', 'kind', 'markerSpacing', 'quoteType', 'raws', 'syntax'].includes(childKey)
                || (childKey === 'raw' && source.type === 'Raw')
                || (childKey === 'declarationList' && source.remove === true)) {
                continue;
            }
            if (child === undefined || (childKey === 'remove' && child === false)) {
                continue;
            }
            output[childKey] = AgTreeReleasedAdapter.normalize(child, String(source.type ?? ''), childKey);
        }
        if (type !== undefined) {
            output.type = type;
        }
        if (source.type === 'Modifier' && output.exception === undefined) {
            output.exception = false;
        }
        if (source.type === 'Value'
            && parentType === 'ParameterList'
            && typeof output.value === 'string') {
            output.value = QuoteUtils.removeQuotesAndUnescape(output.value);
        }
        if (source.type === 'Value'
            && parentType === 'CommentRule'
            && key === 'text'
            && typeof output.value === 'string') {
            output.value = output.value.trim();
        }
        return output;
    }

    /**
     * Sorts object keys for deterministic normalized AST facts.
     *
     * @param value Normalized value.
     *
     * @returns Value with sorted object keys.
     */
    private static sort(value: unknown): unknown {
        if (Array.isArray(value)) {
            return value.map((child) => AgTreeReleasedAdapter.sort(child));
        }
        if (value && typeof value === 'object') {
            const source = value as Record<string, unknown>;
            return Object.fromEntries(Object.keys(source).sort().map((key) => [
                key,
                AgTreeReleasedAdapter.sort(source[key]),
            ]));
        }
        return value;
    }
}
