import { ConsumerCursor, ConsumerEntry, type ConsumerRequirement } from './consumer-api';
import { ConsumerInputName } from './consumer-input';

/**
 * Consumer scenarios. The value is the family of the report cells.
 */
export enum ConsumerScenario {
    Structural = 'A-structural-access',
    Values = 'B-modifier-values',
    Domains = 'C-domain-lists',
    Compile = 'D-record-compile',
    Selectors = 'E-cosmetic-classification',
    Conversion = 'F-conversion',
    Incremental = 'G-incremental',
}

/**
 * Work items that one cost is divided by. Every input has one such item per line.
 */
export enum ConsumerUnit {
    Rule = 'rule',
    Value = 'value',
    Line = 'line',
}

/**
 * Report workloads. A suffix names the 6.x development API that the row uses.
 * A row without a suffix uses the v6 contract API.
 */
export enum ConsumerWorkload {
    ScanKind = 'scan-kind',
    ScanKindCallback = 'scan-kind/callback-scan',
    Exception = 'exception',
    PatternSpan = 'pattern-span',
    ModifierIds = 'modifier-ids',
    CheckModifier = 'check-modifier',
    ValueSpans = 'value-spans',
    Structural = 'structural-access',
    StructuralDataReaders = 'structural-access/data-readers',
    AdvancedValues = 'advanced-values',
    DomainLists = 'domain-lists',
    DomainListsAst = 'domain-lists/parse-domain-list',
    RecordCompile = 'record-compile',
    RecordCompileDataReaders = 'record-compile/data-readers',
    SelectorFacts = 'selector-facts',
    CosmeticScan = 'cosmetic-scan-control',
    CosmeticCompile = 'cosmetic-record-compile',
    Convert = 'convert',
    ConvertRaw = 'convert/raw-converter',
    ConversionText = 'conversion-text',
    ConversionRead = 'conversion-read',
    Rescan = 'rescan',
    RescanCallback = 'rescan/callback-scan',
}

/**
 * Loop source of one row, compiled separately for each row.
 *
 * Available names: `api` (entry namespaces), `items`, `counts` (lines per item),
 * `list`, `options`. A step adds observable values to `sink`, adds its target
 * reads to `reads`, and passes results that a consumer keeps to `keep(value)`.
 */
export interface ConsumerProgram {
    /**
     * Runs once: input derived with the API under test, outside timing.
     */
    prelude?: string;

    /**
     * Creates the instances that a consumer reuses.
     */
    setup?: string;

    /**
     * Handles one item: `item` at position `index`.
     */
    step: string;
}

/**
 * One measured row of a scenario.
 */
export interface ConsumerRow {
    /**
     * Owning scenario.
     */
    scenario: ConsumerScenario;

    /**
     * Report workload name.
     */
    workload: ConsumerWorkload;

    /**
     * Input selection. It is the list of the report cell.
     */
    input: ConsumerInputName;

    /**
     * Cost unit.
     */
    unit: ConsumerUnit;

    /**
     * Public APIs that the row calls.
     */
    requires: readonly ConsumerRequirement[];

    /**
     * What the row does.
     */
    description: string;

    /**
     * Loop source.
     */
    program: ConsumerProgram;
}

/**
 * Lists required members of one public entry.
 *
 * @param entry Public entry.
 * @param members Dotted member paths.
 *
 * @returns Requirements.
 */
const need = (entry: ConsumerEntry, ...members: string[]): ConsumerRequirement[] => (
    members.map((member) => ({ entry, member }))
);

/**
 * Lists required members of one rule cursor.
 *
 * @param cursor Cursor kind.
 * @param members Member names.
 *
 * @returns Requirements.
 */
const onCursor = (cursor: ConsumerCursor, ...members: string[]): ConsumerRequirement[] => (
    members.map((member) => ({ entry: ConsumerEntry.Cursor, member, cursor }))
);

/* Requirements of the v6 contract API. */

const PULL_SCAN = need(
    ConsumerEntry.Cursor,
    'FilterListScanner.prototype.open',
    'FilterListScanner.prototype.next',
);
const EXCEPTION = [
    ...onCursor(ConsumerCursor.Network, 'isException'),
    ...onCursor(ConsumerCursor.Cosmetic, 'isException'),
];
const PATTERN = onCursor(ConsumerCursor.Network, 'patternStart', 'patternEnd');
const MODIFIER_IDS = onCursor(ConsumerCursor.Network, 'modifierCount', 'modifierId');
const CHECK_MODIFIER = [
    ...onCursor(ConsumerCursor.Network, 'modifierCount'),
    ...need(
        ConsumerEntry.Vocabulary,
        'checkModifierAt',
        'ModifierCheck.Ok',
        'ProductCode.AdgExtChrome',
    ),
];
const VALUE_SPANS = onCursor(
    ConsumerCursor.Network,
    'modifierCount',
    'hasModifierValue',
    'modifierValueStart',
    'modifierValueEnd',
);
const STRUCTURAL = [
    ...PULL_SCAN,
    ...EXCEPTION,
    ...PATTERN,
    ...MODIFIER_IDS,
    ...CHECK_MODIFIER,
    ...VALUE_SPANS,
];
const VALUE_GRAMMAR = need(ConsumerEntry.Vocabulary, 'getValueGrammar');
const VALUE_READER = [
    ...VALUE_GRAMMAR,
    ...need(ConsumerEntry.Vocabulary, 'ValueGrammar.RegexSubstitution', 'ValueGrammar.RemoveParam'),
    ...need(
        ConsumerEntry.Values,
        'ValueReader.prototype.readRegexSubstitution',
        'ValueReader.prototype.readRemoveParam',
        'ValuePart.Flags',
    ),
];
const LIST_READER = [
    ...VALUE_GRAMMAR,
    ...need(ConsumerEntry.Vocabulary, 'ValueGrammar.DomainList'),
    ...need(ConsumerEntry.Cursor, 'ValueListReader.prototype.readDomainList', 'DomainItemKind.Plain'),
];
const SELECTOR_READER = need(ConsumerEntry.Cursor, 'SelectorReader.prototype.read');
const COSMETIC = onCursor(
    ConsumerCursor.Cosmetic,
    'ruleType',
    'hasModifiers',
    'bodyStart',
    'bodyEnd',
    'domainCount',
    'domainStart',
    'domainEnd',
    'isDomainNegated',
);
const COMPILE = [
    ...STRUCTURAL,
    ...onCursor(ConsumerCursor.Network, 'isModifierNegated'),
    ...VALUE_READER,
    ...LIST_READER,
    ...COSMETIC,
    ...SELECTOR_READER,
];
const CONVERTER = [
    ...PULL_SCAN,
    ...need(
        ConsumerEntry.Converter,
        'StructuralConverter.prototype.convert',
        'ListConversionBuilder.prototype.add',
        'ListConversionBuilder.prototype.finish',
    ),
];

/* Requirements of the API that v6 development builds export before the contract API lands. */

const CALLBACK_SCAN = need(
    ConsumerEntry.Root,
    'FilterListScanner.prototype.scan',
    'RuleKind.Network',
    'RuleKind.Cosmetic',
);
const NETWORK_DATA_READER = need(
    ConsumerEntry.Root,
    'NetworkRuleDataReader.prototype.getPattern',
    'NetworkRuleDataReader.prototype.getModifierName',
    'NetworkRuleDataReader.prototype.getModifierValue',
);
const COSMETIC_DATA_READER = need(
    ConsumerEntry.Root,
    'CosmeticRuleDataReader.prototype.getBody',
    'CosmeticRuleDataReader.prototype.getDomains',
);
const PARSE_DOMAIN_LIST = need(ConsumerEntry.Root, 'parseDomainList');
const RAW_CONVERTER = need(
    ConsumerEntry.Root,
    'RawFilterListConverter.convertToAdg',
    'FilterListConversionResult',
);

/**
 * Creates the source expression of one loaded entry.
 *
 * @param entry Public entry.
 *
 * @returns Namespace expression.
 */
const apiOf = (entry: ConsumerEntry): string => `api[${JSON.stringify(entry)}]`;

/* Loop source over the v6 contract API. */

const PULL_SETUP = `const scanner = new ${apiOf(ConsumerEntry.Cursor)}.FilterListScanner();`;
const VOCABULARY = `const {
        checkModifierAt, ModifierCheck, ProductCode, getValueGrammar, ValueGrammar,
    } = ${apiOf(ConsumerEntry.Vocabulary)};
    const product = ProductCode.AdgExtChrome;`;

/**
 * Creates a pull-scan step.
 *
 * @param network Statements for a network cursor.
 * @param cosmetic Statements for a cosmetic cursor.
 *
 * @returns Step source.
 */
const pullScan = (network: string, cosmetic = ''): string => `scanner.open(item);
    for (let cursor = scanner.next(); cursor !== null; cursor = scanner.next()) {
        const kind = cursor.kind;
        sink += kind.length;
        if (kind === 'Network') {
            ${network}
        } else if (kind === 'Cosmetic') {
            ${cosmetic}
        } else if (kind === 'Invalid') {
            errors += 1;
        }
    }`;

const READ_EXCEPTION = 'sink += cursor.isException ? 2 : 1; reads += 1;';
const READ_PATTERN = 'sink += cursor.patternEnd - cursor.patternStart; reads += 1;';

/**
 * Creates a loop over the modifiers of a network cursor.
 *
 * @param body Statements for modifier `i`.
 *
 * @returns Loop source.
 */
const eachModifier = (body: string): string => `const count = cursor.modifierCount;
    for (let i = 0; i < count; i += 1) {
        ${body}
    }`;

const READ_ID = 'const id = cursor.modifierId(i); sink += id + 2; reads += 1;';
const READ_CHECK = `const usable = checkModifierAt(cursor, i, product) === ModifierCheck.Ok;
    sink += usable ? 2 : 1; reads += 1;`;

/**
 * Creates a value-span read.
 *
 * @param body Statements that use `start` and `end` of the value.
 *
 * @returns Read source.
 */
const readValue = (body = ''): string => `if (cursor.hasModifierValue(i)) {
        const start = cursor.modifierValueStart(i);
        const end = cursor.modifierValueEnd(i);
        sink += end - start;
        ${body}
    }`;

/**
 * Creates Scenario A, optionally with work on each value.
 *
 * @param value Statements for one modifier value.
 *
 * @returns Network cursor source.
 */
const structuralAccess = (value = 'reads += 1;'): string => `sink += cursor.isException ? 2 : 1;
    sink += cursor.patternEnd - cursor.patternStart;
    ${eachModifier(`const id = cursor.modifierId(i);
        const usable = checkModifierAt(cursor, i, product) === ModifierCheck.Ok;
        sink += id + (usable ? 2 : 1);
        ${readValue(value)}`)}`;

const COSMETIC_EXCEPTION = 'sink += cursor.isException ? 2 : 1;';
const READ_GRAMMAR = 'const grammar = getValueGrammar(id);';
const VALUES_SETUP = `const values = new ${apiOf(ConsumerEntry.Values)}.ValueReader();
    const { ValuePart } = ${apiOf(ConsumerEntry.Values)};`;
const READ_ADVANCED = `if (grammar === ValueGrammar.RegexSubstitution || grammar === ValueGrammar.RemoveParam) {
        const code = grammar === ValueGrammar.RemoveParam
            ? values.readRemoveParam(cursor.source, start, end)
            : values.readRegexSubstitution(cursor.source, start, end);
        reads += 1;
        if (code === null) {
            const parts = values.partCount;
            sink += values.isNegated ? 2 : 1;
            for (let part = 0; part < parts; part += 1) {
                const from = values.partStart(part);
                const to = values.partEnd(part);
                sink += to - from + (values.partHasEscapes(part) ? 2 : 1);
                sink += values.partKind(part) === ValuePart.Flags ? 2 : 1;
                put(from); put(to);
            }
        } else {
            errors += 1;
        }
    }`;
const LISTS_SETUP = `const lists = new ${apiOf(ConsumerEntry.Cursor)}.ValueListReader();
    const { DomainItemKind } = ${apiOf(ConsumerEntry.Cursor)};`;
const READ_DOMAINS = `if (grammar === ValueGrammar.DomainList) {
        reads += 1;
        if (lists.readDomainList(cursor.source, start, end) === null) {
            const domains = lists.itemCount;
            for (let j = 0; j < domains; j += 1) {
                const from = lists.itemStart(j);
                const to = lists.itemEnd(j);
                sink += to - from + (lists.isItemNegated(j) ? 2 : 1);
                sink += lists.itemKind(j) === DomainItemKind.Plain ? 2 : 1;
                put(from); put(to);
            }
        } else {
            errors += 1;
        }
    }`;
const NO_RECORD = 'const put = () => {};';
const SELECTORS_SETUP = `const selectors = new ${apiOf(ConsumerEntry.Cursor)}.SelectorReader();`;
const READ_SELECTOR = `const facts = selectors.read(cursor);
    const pseudos = selectors.pseudoCount;
    sink += facts + pseudos;
    reads += 1;
    for (let i = 0; i < pseudos; i += 1) {
        sink += selectors.pseudoNameEnd(i) - selectors.pseudoNameStart(i) + selectors.pseudoFlags(i);
    }`;

/* A record keeps numbers in one reused Int32Array. A consumer stores a copy per list text. */
const RECORD_SETUP = `let record = new Int32Array(65536);
    let at = 0;
    const put = (value) => {
        if (at === record.length) {
            const grown = new Int32Array(record.length * 2);
            grown.set(record);
            record = grown;
        }
        record[at] = value;
        at += 1;
    };`;
const RECORD_FINISH = `sink += at;
    if (at > 0) { sink += record[at - 1] & 1; }
    if (keeping) { keep(record.slice(0, at)); }`;
const COMPILE_PROGRAM: ConsumerProgram = {
    setup: `${PULL_SETUP} ${VOCABULARY} ${VALUES_SETUP} ${LISTS_SETUP} ${SELECTORS_SETUP} ${RECORD_SETUP}`,
    step: `at = 0;
    ${pullScan(
        `reads += 1;
        put(cursor.isException ? 1 : 0); put(cursor.patternStart); put(cursor.patternEnd);
        ${eachModifier(`const id = cursor.modifierId(i);
            const usable = checkModifierAt(cursor, i, product) === ModifierCheck.Ok;
            put(id); put((usable ? 2 : 0) | (cursor.isModifierNegated(i) ? 1 : 0));
            if (usable) {
                ${readValue(`put(start); put(end);
                ${READ_GRAMMAR}
                ${READ_ADVANCED}
                ${READ_DOMAINS}`)}
            }`)}`,
        `reads += 1;
        put(cursor.isException ? 1 : 0); put(cursor.hasModifiers ? 1 : 0);
        put(cursor.bodyStart); put(cursor.bodyEnd);
        sink += cursor.ruleType.length;
        const domains = cursor.domainCount;
        for (let j = 0; j < domains; j += 1) {
            put(cursor.domainStart(j)); put(cursor.domainEnd(j)); put(cursor.isDomainNegated(j) ? 1 : 0);
        }
        const facts = selectors.read(cursor);
        const pseudos = selectors.pseudoCount;
        put(facts);
        for (let i = 0; i < pseudos; i += 1) {
            put(selectors.pseudoNameStart(i)); put(selectors.pseudoNameEnd(i)); put(selectors.pseudoFlags(i));
        }`,
    )}
    ${RECORD_FINISH}`,
};

const CONVERT_SETUP = `${PULL_SETUP}
    const { StructuralConverter, ListConversionBuilder } = ${apiOf(ConsumerEntry.Converter)};
    const converter = new StructuralConverter();
    const builder = new ListConversionBuilder();
    const convertList = (text, lineCount) => {
        scanner.open(text);
        for (let cursor = scanner.next(); cursor !== null; cursor = scanner.next()) {
            builder.add(scanner.line, converter.convert(cursor));
        }
        return builder.finish(lineCount);
    };`;
const PREPARE_CONVERSIONS = `${CONVERT_SETUP}
    const conversions = items.map((text, index) => convertList(text, counts[index]));`;

/* Loop source over the callback scanner, the data readers, and the raw converter. */

const CALLBACK_SETUP = `const m = ${apiOf(ConsumerEntry.Root)};
    const { RuleKind } = m;
    const scanner = new m.FilterListScanner();`;

/**
 * Creates a callback-scan step.
 *
 * @param network Statements for a network rule context `ctx`.
 * @param cosmetic Statements for a cosmetic rule context `ctx`.
 *
 * @returns Step source.
 */
const callbackScan = (network = '', cosmetic = ''): string => `scanner.scan(
        item,
        (kind, start, end, ctx) => {
            sink += kind + 1;
            if (kind === RuleKind.Network) {
                ${network}
            } else if (kind === RuleKind.Cosmetic) {
                ${cosmetic}
            }
        },
        () => { sink += 1; },
        () => { errors += 1; },
        options,
    );`;

const DATA_READER_COMPILE: ConsumerProgram = {
    setup: `${CALLBACK_SETUP} ${RECORD_SETUP}
    const ids = new Map();
    let strings = [];
    const text = (value) => { put(strings.length); strings.push(value); };
    const identify = (name) => {
        let id = ids.get(name);
        if (id === undefined) { id = ids.size; ids.set(name, id); }
        return id;
    };
    const isDomainModifier = (name) => name === 'domain' || name === 'from' || name === 'denyallow' || name === 'to';`,
    step: `at = 0;
    strings = [];
    ${callbackScan(
        `const reader = new m.NetworkRuleDataReader(ctx, 0);
        reads += 1;
        put(reader.exception ? 1 : 0);
        text(reader.getPattern());
        const count = reader.modifierCount;
        for (let i = 0; i < count; i += 1) {
            const name = reader.getModifierName(i);
            const value = reader.getModifierValue(i);
            put(identify(name)); put(reader.isModifierNegated(i) ? 1 : 0);
            if (value !== null && isDomainModifier(name)) {
                for (const domain of m.parseDomainList(value, 0, '|').children) {
                    text(domain.value); put(domain.exception ? 1 : 0);
                }
            } else if (value !== null) {
                text(value);
            }
        }`,
        `const reader = new m.CosmeticRuleDataReader(ctx, 0);
        reads += 1;
        put(reader.exception ? 1 : 0); put(reader.separatorKind); put(reader.hasModifiers ? 1 : 0);
        text(reader.getBody());
        for (const domain of reader.getDomains()) { text(domain.value); put(domain.exception ? 1 : 0); }`,
    )}
    ${RECORD_FINISH}
    sink += strings.length;
    if (keeping) { keep(strings); }`,
};

/**
 * Differences between the Scenario A rows over the contract API.
 */
interface StructuralRowOptions {
    workload: ConsumerWorkload;
    requires: readonly ConsumerRequirement[];
    description: string;
    setup?: string;
    network: string;
    cosmetic?: string;
}

/**
 * Creates a row of Scenario A over the contract API.
 *
 * @param options Workload, required members besides the scanner, and cursor source.
 *
 * @returns Scenario row.
 */
const structuralRow = (options: StructuralRowOptions): ConsumerRow => ({
    scenario: ConsumerScenario.Structural,
    workload: options.workload,
    input: ConsumerInputName.AdGuardBase,
    unit: ConsumerUnit.Rule,
    requires: [...PULL_SCAN, ...options.requires],
    description: options.description,
    program: {
        setup: `${PULL_SETUP} ${options.setup ?? ''}`,
        step: pullScan(options.network, options.cosmetic),
    },
});

/**
 * Creates the Scenario F rows of one list.
 *
 * @param input List selection.
 *
 * @returns Scenario rows.
 */
const conversionRows = (input: ConsumerInputName): ConsumerRow[] => {
    const shared = { scenario: ConsumerScenario.Conversion, input, unit: ConsumerUnit.Line };
    return [
        {
            ...shared,
            workload: ConsumerWorkload.Convert,
            requires: CONVERTER,
            description: 'scan, StructuralConverter, and ListConversionBuilder',
            program: {
                setup: CONVERT_SETUP,
                step: `const conversion = convertList(item, counts[index]);
                reads += 1;
                converted += conversion.lines.length;
                sink += conversion.forms.length + conversion.lines.length + 1;
                if (keeping) { keep(conversion); }`,
            },
        },
        {
            ...shared,
            workload: ConsumerWorkload.ConversionText,
            requires: [...CONVERTER, ...need(ConsumerEntry.Converter, 'listConversionToText')],
            description: 'listConversionToText on conversions prepared outside timing',
            program: {
                prelude: PREPARE_CONVERSIONS,
                step: `const text = ${apiOf(ConsumerEntry.Converter)}.listConversionToText(conversions[index], item);
                reads += 1;
                converted += conversions[index].lines.length;
                sink += text.length + (text.charCodeAt(text.length >> 1) | 0);
                if (keeping) { keep(text); }`,
            },
        },
        {
            ...shared,
            workload: ConsumerWorkload.ConversionRead,
            requires: CONVERTER,
            description: 'line, status, and form spans read from conversions prepared outside timing',
            program: {
                prelude: PREPARE_CONVERSIONS,
                step: `const { lines, status, formCounts, formEnds, forms } = conversions[index];
                let form = 0;
                reads += 1;
                sink += 1;
                converted += lines.length;
                for (let line = 0; line < lines.length; line += 1) {
                    sink += lines[line] + status[line];
                    for (let k = 0; k < formCounts[line]; k += 1) {
                        const start = form === 0 ? 0 : formEnds[form - 1] + 1;
                        sink += formEnds[form] - start + forms.charCodeAt(start);
                        form += 1;
                    }
                }`,
            },
        },
        {
            ...shared,
            workload: ConsumerWorkload.ConvertRaw,
            requires: RAW_CONVERTER,
            description: 'RawFilterListConverter.convertToAdg, text to text',
            program: {
                step: `const result = ${apiOf(ConsumerEntry.Root)}.RawFilterListConverter.convertToAdg(item);
                const text = result.converted;
                reads += 1;
                errors += result.errors.length;
                sink += text.length + (text.charCodeAt(text.length >> 1) | 0) + 1;
                if (inspecting) { converted += Object.keys(result.sourceMap.conversions).length; }
                if (keeping) { keep(result); }`,
            },
        },
    ];
};

/**
 * Creates the Scenario G rows of one change size.
 *
 * @param input Changed lines.
 *
 * @returns Scenario rows.
 */
const incrementalRows = (input: ConsumerInputName): ConsumerRow[] => {
    const shared = { scenario: ConsumerScenario.Incremental, input, unit: ConsumerUnit.Line };
    const description = 'a scanner that has read the complete list reads each changed line separately';
    return [
        {
            ...shared,
            workload: ConsumerWorkload.Rescan,
            requires: PULL_SCAN,
            description,
            program: {
                setup: `${PULL_SETUP}
                scanner.open(list);
                while (scanner.next() !== null) { /* Read the complete list. */ }`,
                step: `reads += 1; ${pullScan('')}`,
            },
        },
        {
            ...shared,
            workload: ConsumerWorkload.RescanCallback,
            requires: CALLBACK_SCAN,
            description: `${description}; callback FilterListScanner.scan`,
            program: {
                setup: `${CALLBACK_SETUP}
                scanner.scan(list, () => {}, () => {}, () => {}, options);`,
                step: `reads += 1; ${callbackScan()}`,
            },
        },
    ];
};

/**
 * Every row of Scenarios A to G in report order.
 */
export const CONSUMER_ROWS: readonly ConsumerRow[] = [
    structuralRow({
        workload: ConsumerWorkload.ScanKind,
        requires: [],
        description: 'scan and rule kind',
        network: 'reads += 1;',
        cosmetic: 'reads += 1;',
    }),
    structuralRow({
        workload: ConsumerWorkload.Exception,
        requires: EXCEPTION,
        description: 'scan-kind and exception flag',
        network: READ_EXCEPTION,
        cosmetic: READ_EXCEPTION,
    }),
    structuralRow({
        workload: ConsumerWorkload.PatternSpan,
        requires: PATTERN,
        description: 'scan-kind and pattern span',
        network: READ_PATTERN,
    }),
    structuralRow({
        workload: ConsumerWorkload.ModifierIds,
        requires: MODIFIER_IDS,
        description: 'scan-kind and modifierId of every modifier',
        network: eachModifier(READ_ID),
    }),
    structuralRow({
        workload: ConsumerWorkload.CheckModifier,
        requires: CHECK_MODIFIER,
        description: 'scan-kind and checkModifierAt of every modifier',
        setup: VOCABULARY,
        network: eachModifier(READ_CHECK),
    }),
    structuralRow({
        workload: ConsumerWorkload.ValueSpans,
        requires: VALUE_SPANS,
        description: 'scan-kind and every modifier value span',
        network: eachModifier(readValue('reads += 1;')),
    }),
    structuralRow({
        workload: ConsumerWorkload.Structural,
        requires: STRUCTURAL,
        description: 'all reads of Scenario A',
        setup: VOCABULARY,
        network: structuralAccess(),
        cosmetic: COSMETIC_EXCEPTION,
    }),
    {
        scenario: ConsumerScenario.Structural,
        workload: ConsumerWorkload.ScanKindCallback,
        input: ConsumerInputName.AdGuardBase,
        unit: ConsumerUnit.Rule,
        requires: CALLBACK_SCAN,
        description: 'callback FilterListScanner.scan and rule kind',
        program: { setup: CALLBACK_SETUP, step: callbackScan('reads += 1;', 'reads += 1;') },
    },
    {
        scenario: ConsumerScenario.Structural,
        workload: ConsumerWorkload.StructuralDataReaders,
        input: ConsumerInputName.AdGuardBase,
        unit: ConsumerUnit.Rule,
        requires: [...CALLBACK_SCAN, ...NETWORK_DATA_READER],
        description: 'callback scan and NetworkRuleDataReader strings; no spans, ids, or modifier checks',
        program: {
            setup: CALLBACK_SETUP,
            step: callbackScan(`const reader = new m.NetworkRuleDataReader(ctx, 0);
                reads += 1;
                sink += reader.getPattern().length + (reader.exception ? 2 : 1);
                const count = reader.modifierCount;
                for (let i = 0; i < count; i += 1) {
                    const value = reader.getModifierValue(i);
                    sink += reader.getModifierName(i).length + (value === null ? 1 : value.length);
                }`),
        },
    },
    {
        scenario: ConsumerScenario.Values,
        workload: ConsumerWorkload.AdvancedValues,
        input: ConsumerInputName.AdvancedValues,
        unit: ConsumerUnit.Value,
        requires: [...STRUCTURAL, ...VALUE_READER],
        description: 'Scenario A and ValueReader on $replace and $removeparam values',
        program: {
            setup: `${PULL_SETUP} ${VOCABULARY} ${VALUES_SETUP} ${NO_RECORD}`,
            step: pullScan(structuralAccess(`${READ_GRAMMAR} ${READ_ADVANCED}`), COSMETIC_EXCEPTION),
        },
    },
    {
        scenario: ConsumerScenario.Domains,
        workload: ConsumerWorkload.DomainLists,
        input: ConsumerInputName.DomainValues,
        unit: ConsumerUnit.Value,
        requires: [...STRUCTURAL, ...LIST_READER],
        description: 'Scenario A and ValueListReader on domain-list values',
        program: {
            setup: `${PULL_SETUP} ${VOCABULARY} ${LISTS_SETUP} ${NO_RECORD}`,
            step: pullScan(structuralAccess(`${READ_GRAMMAR} ${READ_DOMAINS}`), COSMETIC_EXCEPTION),
        },
    },
    {
        scenario: ConsumerScenario.Domains,
        workload: ConsumerWorkload.DomainListsAst,
        input: ConsumerInputName.DomainValues,
        unit: ConsumerUnit.Value,
        requires: [...CALLBACK_SCAN, ...NETWORK_DATA_READER, ...PARSE_DOMAIN_LIST],
        description: 'callback scan, NetworkRuleDataReader strings, and parseDomainList nodes',
        program: {
            setup: CALLBACK_SETUP,
            step: callbackScan(`const reader = new m.NetworkRuleDataReader(ctx, 0);
                sink += reader.getPattern().length + (reader.exception ? 2 : 1);
                const count = reader.modifierCount;
                for (let i = 0; i < count; i += 1) {
                    const name = reader.getModifierName(i);
                    const value = reader.getModifierValue(i);
                    sink += name.length;
                    if (value !== null
                        && (name === 'domain' || name === 'from' || name === 'denyallow' || name === 'to')) {
                        reads += 1;
                        for (const domain of m.parseDomainList(value, 0, '|').children) {
                            sink += domain.value.length + (domain.exception ? 2 : 1);
                        }
                    }
                }`),
        },
    },
    {
        scenario: ConsumerScenario.Compile,
        workload: ConsumerWorkload.RecordCompile,
        input: ConsumerInputName.AdGuardBase,
        unit: ConsumerUnit.Rule,
        requires: COMPILE,
        description: 'numeric records of spans, ids, checks, values, domains, and selector facts',
        program: COMPILE_PROGRAM,
    },
    {
        scenario: ConsumerScenario.Compile,
        workload: ConsumerWorkload.RecordCompileDataReaders,
        input: ConsumerInputName.AdGuardBase,
        unit: ConsumerUnit.Rule,
        requires: [...CALLBACK_SCAN, ...NETWORK_DATA_READER, ...COSMETIC_DATA_READER, ...PARSE_DOMAIN_LIST],
        description: 'records with a string pool from data readers; no modifier checks or selector facts',
        program: DATA_READER_COMPILE,
    },
    {
        scenario: ConsumerScenario.Selectors,
        workload: ConsumerWorkload.SelectorFacts,
        input: ConsumerInputName.Cosmetic,
        unit: ConsumerUnit.Rule,
        requires: [...PULL_SCAN, ...SELECTOR_READER],
        description: 'scan and SelectorReader.read on cosmetic rules',
        program: { setup: `${PULL_SETUP} ${SELECTORS_SETUP}`, step: pullScan('', READ_SELECTOR) },
    },
    {
        scenario: ConsumerScenario.Selectors,
        workload: ConsumerWorkload.CosmeticScan,
        input: ConsumerInputName.Cosmetic,
        unit: ConsumerUnit.Rule,
        requires: [...PULL_SCAN, ...SELECTOR_READER],
        description: 'the same scan without SelectorReader, subtracted for the share of Scenario D',
        program: { setup: PULL_SETUP, step: pullScan('', 'reads += 1;') },
    },
    {
        scenario: ConsumerScenario.Selectors,
        workload: ConsumerWorkload.CosmeticCompile,
        input: ConsumerInputName.Cosmetic,
        unit: ConsumerUnit.Rule,
        requires: COMPILE,
        description: 'Scenario D on the same cosmetic rules',
        program: COMPILE_PROGRAM,
    },
    ...conversionRows(ConsumerInputName.AdGuardBase),
    ...conversionRows(ConsumerInputName.UboFilters),
    ...conversionRows(ConsumerInputName.HtmlAndCss),
    ...incrementalRows(ConsumerInputName.Changed1),
    ...incrementalRows(ConsumerInputName.Changed10),
    ...incrementalRows(ConsumerInputName.Changed100),
    ...incrementalRows(ConsumerInputName.Changed1000),
];
