import type { DomainListSeparator } from '../../src/nodes';
import type { CaseOptions, Facts } from '../cases/_schema';
import type { ParameterComponentDialect } from '../helpers/parse';
import type { SafetyCaseObserver } from '../release/outcomes';

/**
 * Independent grammar families.
 */
export enum GrammarFamily {
    Network = 'network',
    Cosmetic = 'cosmetic',
    Comment = 'comment',
    Host = 'host',
    LargeBody = 'large-body',
    Lenient = 'lenient',
    CrossFamily = 'cross-family',
}

/**
 * Generated component kinds.
 */
export enum GrammarComponentKind {
    Domain = 'domain',
    Modifier = 'modifier',
    ModifierList = 'modifier-list',
    App = 'app',
    Method = 'method',
    Stealth = 'stealth',
    Scriptlet = 'scriptlet',
    Parameters = 'parameters',
    Selector = 'selector',
    Declarations = 'declarations',
    Logical = 'logical',
}

/**
 * One generated component source range.
 */
export interface GrammarComponent {
    /**
     * Component parser kind.
     */
    kind: GrammarComponentKind;

    /**
     * Inclusive source start.
     */
    start: number;

    /**
     * Exclusive source end.
     */
    end: number;

    /**
     * Optional list or parameter index.
     */
    index?: number;

    /**
     * Domain-list separator.
     */
    separator?: DomainListSeparator;

    /**
     * Scriptlet or parameter dialect.
     */
    dialect?: ParameterComponentDialect;
}

/**
 * One rendered grammar model.
 */
export interface GrammarModel {
    /**
     * Owning family.
     */
    family: GrammarFamily;

    /**
     * Stable variant name.
     */
    variant: string;

    /**
     * Rendered rule text.
     */
    text: string;

    /**
     * Expected behavior facts.
     */
    facts: Facts;

    /**
     * Planned parser options.
     */
    options?: CaseOptions;

    /**
     * Components with exact source ranges.
     */
    components: GrammarComponent[];

    /**
     * Valid grammar-selection input for a forced cross-family parser.
     */
    selection?: string;
}

/**
 * Grammar run settings.
 */
export interface GrammarRunOptions {
    /**
     * Run seed.
     */
    seed?: number;

    /**
     * Cases per selected family.
     */
    cases?: number;

    /**
     * Optional family restriction.
     */
    family?: GrammarFamily;

    /**
     * Optional ordered family list for release checks.
     */
    families?: GrammarFamily[];

    /**
     * Optional single case index.
     */
    caseIndex?: number;

    /**
     * Whether to run fast-check shrinking for regex values.
     */
    shrink?: boolean;

    /**
     * Optional observer for complete per-input release outcomes.
     */
    observe?: SafetyCaseObserver;
}
