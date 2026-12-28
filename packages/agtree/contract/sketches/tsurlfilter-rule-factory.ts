/**
 * @file Sketch of `RuleFactory.createRule` of `@adguard/tsurlfilter` on the contract. It only has to compile: it
 * shows that the contract has an accessor for every field that the package reads from the data readers of 5.x, and no
 * step needs a cast or a second parse.
 *
 * The rule classes are reduced to the data that they take from the parser. Their checks stay as they are.
 */

import {
    type CosmeticCursor,
    materialize,
    type NetworkCursor,
    StructuralParser,
    ValueListReader,
} from '../cursor';
import {
    type AnyCosmeticRule,
    CosmeticRuleType,
    Dialect,
    DomainItemKind,
    generateCosmeticRuleBody,
    generateNetworkPattern,
    type HostRule,
    type NetworkRule,
    NodeType,
    type ParseOptions,
    ProductCode,
    QuoteType,
    RuleKind,
} from '../index';
import { isResourceName, ResourceKind } from '../vocabulary';

/**
 * Kinds of the data that the factory returns.
 */
enum FactoryResultKind {
    /**
     * Network rule without nodes.
     */
    Network = 'network',

    /**
     * Cosmetic rule without nodes.
     */
    Cosmetic = 'cosmetic',

    /**
     * Node of a host rule.
     */
    Host = 'host',

    /**
     * Node of a network rule.
     */
    NetworkNode = 'network-node',

    /**
     * Node of a cosmetic rule.
     */
    CosmeticNode = 'cosmetic-node',
}

/**
 * Domain of a cosmetic rule or of a modifier.
 */
interface DomainData {
    /**
     * Text without the `~`.
     */
    value: string;

    /**
     * Whether it had a `~`.
     */
    exception: boolean;

    /**
     * Form of the text, which replaces the check for a regular expression.
     */
    kind: DomainItemKind;
}

/**
 * Data of a network rule.
 */
interface NetworkRuleData {
    /**
     * Kind of the data.
     */
    kind: FactoryResultKind.Network;

    /**
     * Whether the rule starts with `@@`.
     */
    exception: boolean;

    /**
     * Pattern as written.
     */
    pattern: string;

    /**
     * Modifiers as name, value and negation, in order.
     */
    options: [string, string, boolean][];

    /**
     * Domains of `$domain`, `$from`, `$denyallow` and `$to`, by index of the modifier.
     */
    domains: Map<number, DomainData[]>;
}

/**
 * Data of a cosmetic rule that needs no nodes.
 */
interface CosmeticRuleData {
    /**
     * Kind of the data.
     */
    kind: FactoryResultKind.Cosmetic;

    /**
     * Whether the separator is one of an exception.
     */
    exception: boolean;

    /**
     * Whether the separator selects ExtendedCss.
     */
    extendedCssSeparator: boolean;

    /**
     * Domains in front of the separator.
     */
    domains: DomainData[];

    /**
     * Selector, or the scriptlet call in its usual form.
     */
    content: string;

    /**
     * Unescaped name and arguments of a scriptlet, `null` for a selector.
     */
    scriptlet: string[] | null;
}

/**
 * Data of a rule that is built from its node.
 */
type NodeData =
    | { kind: FactoryResultKind.Host; node: HostRule }
    | { kind: FactoryResultKind.NetworkNode; node: NetworkRule; pattern: string }
    | { kind: FactoryResultKind.CosmeticNode; node: AnyCosmeticRule; content: string };

/**
 * What the factory gives to the constructors of the rules.
 */
type RuleData = NetworkRuleData | CosmeticRuleData | NodeData;

const DOMAIN_MODIFIERS: ReadonlySet<string> = new Set(['domain', 'from', 'denyallow', 'to']);

/**
 * Product for the check of names. A real rule factory has to know the product in which it runs.
 */
const PRODUCT = ProductCode.AdgExtChrome;

const SCRIPTLET_MASK = '//scriptlet';

/**
 * Sketch of the rule factory.
 */
export class RuleFactorySketch {
    /**
     * Replaces the shared parser pipeline. `release()` at the end of a list replaces its `reset()`.
     */
    private readonly parser = new StructuralParser();

    /**
     * Replaces `parseDomainList` of 5.x, which parsed the domain modifiers a second time.
     */
    private readonly lists = new ValueListReader();

    /**
     * Reads a rule.
     *
     * @param text Text of a rule that is already converted to AdGuard syntax.
     * @param hostRules Whether lines of hosts files are rules.
     * @param html Whether to parse the bodies of HTML filtering rules.
     *
     * @returns Data for the constructor, or `null` for comments and blank lines.
     *
     * @throws If the rule is invalid. The caller has to catch and log the error.
     */
    public createRule(text: string, hostRules = true, html = false): RuleData | null {
        // The real code keeps one frozen object per combination.
        const options: ParseOptions = {
            dialects: [Dialect.AdGuard],
            hostRules,
            components: { html },
        };
        const cursor = this.parser.parse(text, options);
        // The kind selects the type of the cursor, so no cast is needed.
        switch (cursor.kind) {
            case RuleKind.Network:
                return hostRules && cursor.isHostCandidate
                    ? RuleFactorySketch.fromHostCandidate(cursor)
                    : this.fromNetworkCursor(cursor);
            case RuleKind.Cosmetic:
                return RuleFactorySketch.supportsBinaryPath(cursor)
                    ? RuleFactorySketch.fromCosmeticCursor(cursor)
                    : RuleFactorySketch.fromCosmeticNode(cursor);
            default:
                return null;
        }
    }

    /**
     * Drops the reference to the last rule.
     */
    public release(): void {
        this.parser.release();
        this.lists.release();
    }

    /**
     * Checks whether the engine reads the rule without nodes: element hiding and AdGuard scriptlets, without modifiers.
     *
     * @param cursor Cursor on the rule.
     *
     * @returns Whether no node is needed.
     */
    private static supportsBinaryPath(cursor: CosmeticCursor): boolean {
        return !cursor.hasModifiers && (
            cursor.ruleType === CosmeticRuleType.ElementHidingRule
            || cursor.ruleType === CosmeticRuleType.ScriptletInjectionRule
        );
    }

    /**
     * Reads a line that can belong to a hosts file. Only the node knows whether it does.
     *
     * @param cursor Cursor on the rule.
     *
     * @returns Data of a host rule or of a network rule.
     */
    private static fromHostCandidate(cursor: NetworkCursor): NodeData {
        const node = materialize(cursor);
        return node.type === NodeType.HostRule
            ? { kind: FactoryResultKind.Host, node }
            : { kind: FactoryResultKind.NetworkNode, node, pattern: generateNetworkPattern(node.pattern) };
    }

    /**
     * Reads a network rule.
     *
     * @param cursor Cursor on the rule.
     *
     * @returns Data of the rule.
     *
     * @throws If a list of domains is invalid.
     */
    private fromNetworkCursor(cursor: NetworkCursor): NetworkRuleData {
        const options: NetworkRuleData['options'] = [];
        const domains: NetworkRuleData['domains'] = new Map();
        for (let i = 0; i < cursor.modifierCount; i += 1) {
            const name = cursor.modifierName(i);
            options.push([name, cursor.modifierValue(i) ?? '', cursor.isModifierNegated(i)]);
            if (DOMAIN_MODIFIERS.has(name) && cursor.hasModifierValue(i)) {
                domains.set(i, this.readDomains(
                    cursor.source,
                    cursor.modifierValueStart(i),
                    cursor.modifierValueEnd(i),
                ));
            }
        }
        return {
            kind: FactoryResultKind.Network,
            exception: cursor.isException,
            pattern: cursor.pattern(),
            options,
            domains,
        };
    }

    /**
     * Reads the domains of a modifier from the text of the rule.
     *
     * @param source Text of the rule.
     * @param start First offset of the value.
     * @param end Offset after the value.
     *
     * @returns Domains.
     *
     * @throws If the list is invalid.
     */
    private readDomains(source: string, start: number, end: number): DomainData[] {
        const code = this.lists.readDomainList(source, start, end);
        if (code !== null) {
            throw new SyntaxError(`${code}: ${source.slice(this.lists.errorStart, this.lists.errorEnd)}`);
        }
        return Array.from({ length: this.lists.itemCount }, (_, i) => ({
            value: source.slice(this.lists.itemStart(i), this.lists.itemEnd(i)),
            exception: this.lists.isItemNegated(i),
            kind: this.lists.itemKind(i),
        }));
    }

    /**
     * Reads a cosmetic rule without nodes.
     *
     * @param cursor Cursor on the rule.
     *
     * @returns Data of the rule.
     *
     * @throws If the name of a scriptlet is unknown.
     */
    private static fromCosmeticCursor(cursor: CosmeticCursor): CosmeticRuleData {
        const { source, separatorStart, separatorEnd } = cursor;
        const isScriptlet = cursor.ruleType === CosmeticRuleType.ScriptletInjectionRule;
        return {
            kind: FactoryResultKind.Cosmetic,
            exception: cursor.isException,
            extendedCssSeparator: source.slice(separatorStart, separatorEnd).includes('?'),
            domains: Array.from({ length: cursor.domainCount }, (_, i) => ({
                value: cursor.domain(i),
                exception: cursor.isDomainNegated(i),
                kind: cursor.domainKind(i),
            })),
            content: isScriptlet ? RuleFactorySketch.getScriptletContent(cursor) : cursor.body(),
            scriptlet: isScriptlet ? RuleFactorySketch.getScriptletArguments(cursor) : null,
        };
    }

    /**
     * Writes a scriptlet call with one space after each comma, which the engine uses as a key.
     *
     * @param cursor Cursor on the scriptlet rule.
     *
     * @returns Text of the body.
     */
    private static getScriptletContent(cursor: CosmeticCursor): string {
        const parameters = Array.from({ length: cursor.argumentCount }, (_, i) => {
            const quote = cursor.argumentQuote(i) === QuoteType.Double ? '"' : "'";
            // The text inside the quotes is still escaped, so the quotes can be added again as they were.
            return `${quote}${cursor.source.slice(cursor.argumentStart(i), cursor.argumentEnd(i))}${quote}`;
        });
        return `${SCRIPTLET_MASK}(${parameters.join(', ')})`;
    }

    /**
     * Reads the arguments of a scriptlet and checks its name.
     *
     * @param cursor Cursor on the scriptlet rule.
     *
     * @returns Unescaped name and arguments, empty for `//scriptlet()`.
     *
     * @throws If the name is unknown.
     */
    private static getScriptletArguments(cursor: CosmeticCursor): string[] {
        // Replaces the name check of `@adguard/scriptlets/validators`, which contains a second copy of AGTree.
        // An exception for all scriptlets can have an empty name.
        if (
            cursor.argumentCount > 0
            && cursor.argumentStart(0) < cursor.argumentEnd(0)
            && !isResourceName(
                ResourceKind.Scriptlet,
                cursor.source,
                cursor.argumentStart(0),
                cursor.argumentEnd(0),
                PRODUCT,
            )
        ) {
            throw new SyntaxError(`Unknown scriptlet: ${cursor.argument(0)}`);
        }
        return Array.from({ length: cursor.argumentCount }, (_, i) => cursor.argument(i));
    }

    /**
     * Reads a cosmetic rule whose fields the engine takes from its node.
     *
     * @param cursor Cursor on the rule.
     *
     * @returns Data of the rule.
     */
    private static fromCosmeticNode(cursor: CosmeticCursor): NodeData {
        const node = materialize(cursor);
        return { kind: FactoryResultKind.CosmeticNode, node, content: generateCosmeticRuleBody(node) };
    }
}

/**
 * Removes modifiers from the text as written, for the comparison of `$badfilter` rules.
 *
 * The offsets of the cursor replace `findNetworkRuleSeparatorIndex` and a separate split at commas.
 *
 * @param cursor Cursor on the rule as written.
 * @param shouldStrip Selects the names to remove.
 *
 * @returns Text without these modifiers.
 */
export function stripWrittenModifiers(cursor: NetworkCursor, shouldStrip: (name: string) => boolean): string {
    const kept: string[] = [];
    for (let i = 0; i < cursor.modifierCount; i += 1) {
        if (!shouldStrip(cursor.modifierName(i))) {
            const end = cursor.hasModifierValue(i) ? cursor.modifierValueEnd(i) : cursor.modifierNameEnd(i);
            const text = cursor.source.slice(cursor.modifierNameStart(i), end);
            kept.push(cursor.isModifierNegated(i) ? `~${text}` : text);
        }
    }
    const pattern = cursor.source.slice(cursor.start, cursor.patternEnd);
    return kept.length > 0 ? `${pattern}$${kept.join(',')}` : pattern;
}

/**
 * Checks whether a domain has to be tested as text, without a regular expression in it.
 *
 * @param domain Domain to check.
 *
 * @returns Whether it is not a regular expression.
 */
export function isTextDomain(domain: DomainData): boolean {
    return domain.kind !== DomainItemKind.Regex;
}
