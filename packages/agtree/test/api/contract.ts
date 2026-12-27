/**
 * @file Guarantees of the 6.0.0 API: one id, one text and one test for each.
 *
 * A guarantee starts as `Planned`: `contract.test.ts` shows it as a todo. The change that implements it writes the test
 * in `file`, with `guaranteeTitle(id)` as its title, and sets the state to `Tested`. `contract.test.ts` checks that
 * every tested id has one such test, and that a planned one has none.
 *
 * The rows with the file `test/api/non-guarantees.test.ts` are no guarantees: they record behavior that the API
 * documents, but that can change.
 */

/**
 * State of a guarantee.
 */
export enum GuaranteeState {
    /**
     * It has no test yet.
     */
    Planned = 'planned',

    /**
     * A test proves it.
     */
    Tested = 'tested',
}

/**
 * One guarantee, or one behavior that the API documents but does not promise.
 */
export interface Guarantee {
    /**
     * What holds.
     */
    text: string;

    /**
     * File of the test.
     */
    file: string;

    /**
     * State of the test.
     */
    state: GuaranteeState;
}

/**
 * Guarantees by id.
 */
export const GUARANTEES = {
    'cursor.current-rule': {
        text: 'Accessors read the current rule; after a parse that threw there is none',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.kind-check': {
        text: 'An accessor of another rule kind throws a TypeError',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.bounds-check': {
        text: 'An index that is no integer from 0 to count - 1 throws a RangeError',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.no-current-rule': {
        text: 'Every accessor and materialize() throw a TypeError before the first parse, after release() and after '
            + 'the last rule of a scan. On a skipped rule, only the fields of SkippedCursor can be read',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.ownership': {
        text: 'A cursor belongs to its parser or scanner, and only open(), next(), parse() and release() of the '
            + 'owner change it',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.identity': {
        text: 'next() and parse() return the same object for every rule of one instance',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.materialize-invalid': {
        text: 'materialize() of an invalid or a skipped rule throws a TypeError and does not compile',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.materialize-options': {
        text: 'materialize() honours the options that the parser or the scanner got',
        file: 'test/api/cursor-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'selector.reader-purity': {
        text: 'SelectorReader.read() changes no accessor and no result of materialize()',
        file: 'test/api/selector-reader.test.ts',
        state: GuaranteeState.Planned,
    },
    'selector.reader-lifetime': {
        text: 'The results of a SelectorReader are valid until its next read() or release()',
        file: 'test/api/selector-reader.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.materialize-equivalence': {
        text: 'For every fixture line and option set, materialize() equals RuleParser.parseTolerant(), and the '
            + 'accessors equal its fields',
        file: 'test/equivalence/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.materialize-purity': {
        text: 'materialize() changes no accessor',
        file: 'test/equivalence/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'scanner.list-equals-line': {
        text: 'A scan equals the parse of each single line, with LF, CRLF, CR, FF, VT, mixed line ends and a BOM',
        file: 'test/equivalence/scanner.test.ts',
        state: GuaranteeState.Planned,
    },
    'lines.policy': {
        text: 'Only LF, CRLF and a lone CR end a line, and the line functions, the scanner, the list parser '
            + 'and the list converters agree on it',
        file: 'test/api/lines.test.ts',
        state: GuaranteeState.Planned,
    },
    'list.byte-order-mark': {
        text: 'A byte order mark sets byteOrderMark and is written back, byte by byte with preferRaws, and a '
            + 'list with only the mark has no lines',
        file: 'test/api/lines.test.ts',
        state: GuaranteeState.Planned,
    },
    'scanner.no-consumer-code': {
        text: 'A scan calls no code of the consumer',
        file: 'test/api/scanner-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'scanner.async-suspension': {
        text: 'A scan that is held across an await continues correctly',
        file: 'test/api/scanner-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'scanner.independent-instances': {
        text: 'Another parser, scanner, reader or one-shot call during a scan changes nothing',
        file: 'test/api/scanner-contract.test.ts',
        state: GuaranteeState.Planned,
    },
    'oneshot.equivalence': {
        text: 'A one-shot function equals a new parser, also when an options getter calls it again',
        file: 'test/api/one-shot.test.ts',
        state: GuaranteeState.Planned,
    },
    'oneshot.options-read-once': {
        text: 'Options are read once, before any state is touched',
        file: 'test/api/one-shot.test.ts',
        state: GuaranteeState.Planned,
    },
    'ownership.release': {
        text: 'After release() an instance holds no reference to its input and works again',
        file: 'test/api/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'instance.release-size': {
        text: 'After release() an instance is no larger than a new one',
        file: 'test/api/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'limits.validation': {
        text: 'A limit that is no integer from 1 to its cap throws a RangeError',
        file: 'test/api/options.test.ts',
        state: GuaranteeState.Planned,
    },
    'options.dialects-empty': {
        text: 'An empty list of dialects throws a RangeError, and an unknown dialect throws a TypeError',
        file: 'test/api/options.test.ts',
        state: GuaranteeState.Planned,
    },
    'dialects.css-injection-marker': {
        text: '#$# and #@$# with a CSS body give a CssInjectionRule with the syntax AdGuard in every set of '
            + 'dialects, also without AdGuard',
        file: 'test/equivalence/dialects.test.ts',
        state: GuaranteeState.Planned,
    },
    'dialects.damaged-css-body': {
        text: 'A body of #$# or #@$# that is neither CSS nor a snippet gives the same error in every set of dialects '
            + 'if it contains { or starts with @, and else DialectNotAccepted without Adblock Plus',
        file: 'test/equivalence/dialects.test.ts',
        state: GuaranteeState.Planned,
    },
    'dialects.scriptlet-marker': {
        text: 'Only +js( is a marker, so +js and +js (a) give an ElementHidingRule without uBlock Origin',
        file: 'test/equivalence/dialects.test.ts',
        state: GuaranteeState.Planned,
    },
    'values.reader-lifetime': {
        text: 'The items of a value reader are valid until its next read() or release()',
        file: 'test/api/values.test.ts',
        state: GuaranteeState.Planned,
    },
    'values.list-reader-equals-ast': {
        text: 'The items of ValueListReader equal the AST of the list parsers: ranges, negation, kinds, error '
            + 'code and range',
        file: 'test/equivalence/values.test.ts',
        state: GuaranteeState.Planned,
    },
    'values.equivalence': {
        text: 'ValueReader gives the parts of every $replace and $removeparam value of the lists, and it accepts every '
            + 'value that the validator accepts, except for values.unsupported-forms and a reviewed list',
        file: 'test/equivalence/values.test.ts',
        state: GuaranteeState.Planned,
    },
    'values.unsupported-forms': {
        text: 'A value in quotes, $replace=json:… and $replace=jsonl:… give UnexpectedToken at the first character '
            + 'and no parts',
        file: 'test/api/values.test.ts',
        state: GuaranteeState.Planned,
    },
    // Waits for a schema of the compatibility tables that has the products of every alias.
    'vocabulary.alias-per-spelling': {
        text: 'checkModifierName() follows the source code of the adblockers for every spelling of a modifier',
        file: 'test/vocabulary/modifiers.test.ts',
        state: GuaranteeState.Planned,
    },
    'vocabulary.check-equals-validator': {
        text: 'checkModifierAt() and checkModifierName() equal the verdict of the validator, except for InvalidValue',
        file: 'test/vocabulary/modifiers.test.ts',
        state: GuaranteeState.Planned,
    },
    'vocabulary.combinations': {
        text: 'checkCombination() is independent of the order, equals the validator, also for negated modifiers, '
            + 'and reports the first conflicting pair. Only the validator reports two different $domain lists for '
            + 'AdGuard Browser Extension, and a missing modifier',
        file: 'test/vocabulary/modifiers.test.ts',
        state: GuaranteeState.Planned,
    },
    'vocabulary.resource-names': {
        text: 'The sets of resource names equal the @adguard/scriptlets version in the catalog, except for a '
            + 'reviewed list',
        file: 'test/vocabulary/resource-names.test.ts',
        state: GuaranteeState.Planned,
    },
    'vocabulary.raw-argument-names': {
        text: 'isExtendedCssPseudoClass() is true for exactly the pseudo-classes whose argument the dialect AdGuard '
            + 'reads as raw text',
        file: 'test/api/vocabulary.test.ts',
        state: GuaranteeState.Planned,
    },
    'selector-facts.errors': {
        text: 'A bit of SelectorFact.ErrorMask is set for exactly the selectors that parseCssSelectorList() rejects, '
            + 'and for comments',
        file: 'test/api/selector-reader.test.ts',
        state: GuaranteeState.Planned,
    },
    'selector-facts.equals-css-tokenizer': {
        text: 'On valid selectors, the facts and pseudo-class names equal a reading with css-tokenizer, '
            + 'except for a reviewed list. On invalid text, only the verdict is equal',
        file: 'test/equivalence/selector-facts.test.ts',
        state: GuaranteeState.Planned,
    },
    'conversion.no-retention': {
        text: 'A ListConversion and a released StructuralConverter hold no reference to the source',
        file: 'test/api/conversion.test.ts',
        state: GuaranteeState.Planned,
    },
    'conversion.list-text': {
        text: 'The converted text keeps the line ends and the BOM, and a second conversion finds nothing to convert',
        file: 'test/api/conversion.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.identity': {
        text: 'An unchanged rule gives one form, which is the input cursor itself',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.input-purity': {
        text: 'A conversion changes no accessor of its input',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.lifetimes': {
        text: 'All forms of one result can be read together until the next convert() or release(), or until the input '
            + 'advances. A form that is kept longer is not detected',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.dialect-precondition': {
        text: 'A cursor that was read with fewer dialects than the converter needs throws a TypeError',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.kept-diagnostic': {
        text: 'A rule that a limit keeps is Unchanged, has the diagnostic KeptUnchanged, and is no changed line',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.partial-one-to-many': {
        text: 'One part that cannot be converted makes the whole line Unsupported',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.reuse': {
        text: '100,000 conversions with one instance equal conversions with new ones, also after errors and growth',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.order': {
        text: 'The forms of a one-to-many conversion have a fixed order: rules outside, path groups inside',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.options-independent': {
        text: 'Options other than dialects do not change a conversion',
        file: 'test/api/structural-converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.no-allocation': {
        text: 'The conversion of an unchanged rule allocates nothing',
        file: 'test/perf/allocation/converter.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.form-equals-parse': {
        text: 'Every accessor of a form equals a parse of the text of the form',
        file: 'test/equivalence/converter-forms.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.form-dialect': {
        text: 'Every form parses with the AdGuard dialect only, and the validator accepts all that the converter wrote',
        file: 'test/equivalence/converter-forms.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.api-equivalence': {
        text: 'A scan with StructuralConverter, convertFilterList(), convertRuleText() and convertRule() '
            + 'agree on every line',
        file: 'test/equivalence/converter-apis.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.ast-reference': {
        text: 'convertRule() returns an unchanged node by reference and never changes its input',
        file: 'test/equivalence/converter-apis.test.ts',
        state: GuaranteeState.Planned,
    },
    'generator.network-text': {
        text: 'generateRule() gives the trimmed text of every network rule that was parsed',
        file: 'test/api/generator.test.ts',
        state: GuaranteeState.Planned,
    },
    'conversion.lines-without-forms': {
        text: 'listConversionToText() keeps a line that is Unsupported or Invalid as it is',
        file: 'test/api/conversion.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.round-trip': {
        text: 'A uBlock Origin rule that is converted to AdGuard and back keeps its meaning, except for '
            + 'registered cases',
        file: 'test/equivalence/converter-apis.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.byte-compat': {
        text: 'Status, number and text of the forms equal the list converter of 5.x on the fixture lists. Only '
            + 'the formatting of CSS injection rules can differ',
        file: 'test/converter/byte-compat.test.ts',
        state: GuaranteeState.Planned,
    },
    'consumer.record-compiler': {
        text: 'A compiler with public entries only reads both fixture lists as the AST does and allocates '
            + 'nothing per valid rule',
        file: 'test/consumers/record-compiler/record-compiler.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.compile-equivalence': {
        text: 'The compiler reads a converted form with the same code and result as a scanned rule',
        file: 'test/consumers/record-compiler/record-compiler.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.read-allocation': {
        text: 'Reading numbers and flags through a cursor allocates nothing, reading a string only the string, and '
            + 'parsing a rule at most 2 bytes on average',
        file: 'test/perf/allocation/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'selector.no-allocation': {
        text: 'SelectorReader allocates nothing per selector',
        file: 'test/perf/allocation/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'options.no-allocation': {
        text: 'Options and dialects allocate nothing per rule',
        file: 'test/perf/allocation/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'vocabulary.no-allocation': {
        text: 'The functions of the vocabulary entry allocate nothing',
        file: 'test/perf/allocation/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'values.no-allocation': {
        text: 'ValueListReader and ValueReader allocate nothing per value',
        file: 'test/perf/allocation/cursor.test.ts',
        state: GuaranteeState.Planned,
    },
    'oneshot.retention': {
        text: 'After a one-shot call returned or threw, nothing holds the source or a grown buffer',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'library.no-module-state': {
        text: 'No module holds a cursor or a text, and only the module of the one-shot functions holds a parser',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'version.build-id': {
        text: 'A change of a source or data file changes AGTREE_BUILD_ID, and the same files give the same id',
        file: 'test/package/build-id.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.fingerprint': {
        text: 'A change of the converter, its data, its target or the structural parser changes '
            + 'getConverterFingerprint(), and a change of the validator does not',
        file: 'test/package/build-id.test.ts',
        state: GuaranteeState.Planned,
    },
    'generator.text': {
        text: 'generateRule() gives the trimmed text of network rules and plain comments, and also of JavaScript rules '
            + 'and cosmetic rules with unparsed CSS, except for the whitespace and the nested :not(…) that its comment '
            + 'names',
        file: 'test/api/generator.test.ts',
        state: GuaranteeState.Planned,
    },
    'generator.operator-place': {
        text: 'Operators of uBlock Origin are written back at their place, with parsed and with unparsed selectors, so '
            + 'the rule keeps its meaning',
        file: 'test/api/generator.test.ts',
        state: GuaranteeState.Planned,
    },
    'generator.any-operator-place': {
        text: 'With any OperatorPlace, the written rule is read back with the same selector list and the same '
            + 'operators',
        file: 'test/api/generator.test.ts',
        state: GuaranteeState.Planned,
    },
    'generator.text-checks': {
        text: 'The generator throws a TypeError for a line break in a rule, for quoted text that does not end at its '
            + 'closing quote, and for the closing mark in a CssComment; it writes other text as it is',
        file: 'test/api/generator.test.ts',
        state: GuaranteeState.Planned,
    },
    'converter.modifier-aliases': {
        text: 'getModifierAliases() returns exactly the modifiers that the conversion to AdGuard syntax replaces with '
            + 'the given one or its negation',
        file: 'test/equivalence/converter-apis.test.ts',
        state: GuaranteeState.Planned,
    },
    'conversion.stored-source-map': {
        text: 'parseConversionSourceMap() reads the data that version 5 stored, and throws a TypeError for a key that '
            + 'is no offset and a value that is no index of originals',
        file: 'test/api/conversion.test.ts',
        state: GuaranteeState.Planned,
    },
    'list.trailing-line-break': {
        text: 'A line break after the last line sets trailingLineBreak and is written back',
        file: 'test/api/lines.test.ts',
        state: GuaranteeState.Planned,
    },
    'ast.plain-data': {
        text: 'structuredClone() and JSON keep every node of a tree',
        file: 'test/api/ast-data.test.ts',
        state: GuaranteeState.Planned,
    },
    'ast.detach': {
        text: 'A detached tree does not keep the source alive',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'instance.history-independence': {
        text: 'The result of a parse does not depend on earlier parses of the instance',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.retention': {
        text: 'After a specialized parser returned or threw, nothing holds the source or a grown buffer',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.reentrancy': {
        text: 'A specialized parser that is called during another parse changes nothing',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.history-independence': {
        text: 'Alternating specialized and rule parsers equal calls in a new process',
        file: 'test/memory/lifetime.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.classes': {
        text: 'Problems of the input are AdblockSyntaxError or ParserLimitError, wrong arguments are '
            + 'TypeError or RangeError',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.range': {
        text: 'The range of an error covers the problem and lies inside the input',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.range-in-list': {
        text: 'The error of an invalid rule in a list or a scan has the range that the rule alone gives, moved to '
            + 'its line',
        file: 'test/equivalence/list-errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.codes': {
        text: 'Every syntax error has the code of the catalog',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.tolerant-equivalence': {
        text: 'Tolerant and throwing functions give the same code and range',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.bugs-propagate': {
        text: 'An internal error propagates and never becomes an invalid rule',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.expression-depth': {
        text: 'A logical expression with 256 levels parses, and one more is a ParserLimitError for maxDepth, '
            + 'also in a chain of operators without parentheses',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'errors.limit-actual': {
        text: 'ParserLimitError.actual is the real size of the input, for maxDepth the first level that is too deep',
        file: 'test/api/errors.test.ts',
        state: GuaranteeState.Planned,
    },
    'offsets.source-indexed': {
        text: 'Every offset is an index of the string that the caller passed, also in a list with a BOM',
        file: 'test/invariants/locations.test.ts',
        state: GuaranteeState.Planned,
    },
    'trim.definition': {
        text: 'The whitespace around a rule is the one that String.prototype.trim() removes',
        file: 'test/invariants/locations.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.complete-input': {
        text: 'A specialized parser reads its whole range, or throws UnexpectedText',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.empty-range': {
        text: 'An empty range gives an empty list or a coded error, as documented for each function',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.range-validation': {
        text: 'A range that is reversed, negative, no integer or outside of the source throws a RangeError',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.dialect-required': {
        text: 'A function that needs a dialect throws a TypeError without one and does not compile',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.locations': {
        text: 'Locations are nested, disjoint indexes of the source, and absent without the option',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.long-input': {
        text: 'Lists of 5,000 items parse without an option for the capacity',
        file: 'test/api/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'perkind.grammar-selection': {
        text: 'A per-kind parser reads every text with its own grammar and never tries another one',
        file: 'test/api/per-kind.test.ts',
        state: GuaranteeState.Planned,
    },
    'perkind.grammar-requirements': {
        text: 'Text without a required part throws EmptyRule, MissingCosmeticSeparator or MissingCommentMarker',
        file: 'test/api/per-kind.test.ts',
        state: GuaranteeState.Planned,
    },
    'perkind.options': {
        text: 'A per-kind parser accepts only the options of its kind, and hostRules decides the return type',
        file: 'test/api/per-kind.test.ts',
        state: GuaranteeState.Planned,
    },
    'perkind.equivalence': {
        text: 'For every fixture line, the per-kind parser of the kind that parseRule() chose equals it, '
            + 'errors included',
        file: 'test/equivalence/per-kind.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.equivalence.direct': {
        text: 'A specialized parser on the range of a field equals the field of the parsed rule, locations included, '
            + 'except for selector lists of rules with operators of uBlock Origin',
        file: 'test/equivalence/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.equivalence.materialize': {
        text: 'A specialized parser on the range of a Raw gives the node of its kind, except for selector lists of '
            + 'rules with operators of uBlock Origin, a doubled quote or unbalanced parentheses in an AdGuard HTML '
            + 'rule, a scriptlet rule without a call, and wrong list values',
        file: 'test/equivalence/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'fragment.equivalence.semantic': {
        text: 'The node that a specialized parser gives for a Raw is generated as the text of the Raw, except for '
            + 'whitespace in selectors and declarations',
        file: 'test/equivalence/fragments.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.grammar': {
        text: 'Every combination of anchors, wildcards, separators, escapes, whitespace and other text has a '
            + 'defined list of parts',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.option-isolation': {
        text: 'The option for patterns changes no other node, no verdict and no error',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.positions': {
        text: 'Locations are indexes of the passed string, also for a range and for a rule in a list',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.round-trip': {
        text: 'generateNetworkPattern() returns the exact text for all three forms',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.limits': {
        text: 'The limit of parts, the reported size and linear time hold at every size',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.reader-lifetime': {
        text: 'The parts of a NetworkPatternReader are valid until its next read() or release()',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.reader-kinds': {
        text: 'NetworkPatternReader has a defined state for plain, empty and regular expression patterns',
        file: 'test/api/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.coverage': {
        text: 'The parts cover the pattern without gaps and in order',
        file: 'test/equivalence/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.equivalence': {
        text: 'All ways to parse a pattern give the same parts',
        file: 'test/equivalence/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.regex-agreement': {
        text: 'All functions agree on which patterns are regular expressions',
        file: 'test/equivalence/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.off-no-scan': {
        text: 'With the option off, no pattern is scanned for parts',
        file: 'test/perf/work-counts/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.no-allocation': {
        text: 'NetworkPatternReader allocates nothing per pattern',
        file: 'test/perf/allocation/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'pattern.retention': {
        text: 'After a call or a release(), nothing holds the source or a grown buffer',
        file: 'test/memory/network-pattern.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.tokenizer-cases': {
        text: 'The tokenizer passes all listed cases of css-tokenizer',
        file: 'test/unit/tokenizer/css/tokens.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.standard-tokens': {
        text: 'The tokens equal the ones of @csstools/css-tokenizer, except for documented deviations',
        file: 'test/unit/tokenizer/css/tokens.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.rule-equals-fragment': {
        text: 'The CSS lists of a rule equal the result of the CSS functions on their range, or on the text without '
            + 'the operators of uBlock Origin',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.ubo-modifiers-equal-text-without': {
        text: 'A selector with operators of uBlock Origin equals the selector of the text without them',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.fast-path-equal': {
        text: 'Fast paths change no node, record, position or error',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.invalid-body-isolated': {
        text: 'A damaged CSS part changes nothing outside of its field',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.values-are-standard': {
        text: 'The tokens and nodes of a declaration are equal in both dialects',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.nodes-equal-records': {
        text: 'Nodes and readers agree on kinds, texts, ranges, comments and errors',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.shared-tokens-equal-text': {
        text: 'A reader that borrows tokens equals a reader of the text',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.browser-stylesheets': {
        text: 'Generated stylesheets are read as Chromium does, except for documented deviations',
        file: 'test/equivalence/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.raw-argument-end': {
        text: 'A raw argument ends where ExtendedCSS and css-tokenizer end it, except for a reviewed list',
        file: 'test/equivalence/css-raw-arguments.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.raw-argument-once': {
        text: 'The end of a raw argument is searched once per rule, for all parsers that read it',
        file: 'test/perf/work-counts/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.range-cost': {
        text: 'The work of a function with a range depends on the length of the range, not of the source',
        file: 'test/perf/work-counts/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.linear-time': {
        text: 'The work grows linearly on large and on hostile inputs',
        file: 'test/perf/work-counts/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.comment-positions': {
        text: 'A comment at any place survives a round trip',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.escape-before-space': {
        text: 'The generator writes the space that ends an escape',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.invalid-body-error': {
        text: 'CssInvalid has the text and range of the Raw, and the error of the strict functions, never a limit',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.invalid-body-round-trip': {
        text: 'A rule with CssInvalid is generated as it was written, and walk, clone and detach accept it',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.pseudo-argument': {
        text: 'The name and the argument of every pseudo-class and pseudo-element have the documented range '
            + 'and trimming',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.limits': {
        text: 'A limit gives the same error for the same input on every run',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.index-check': {
        text: 'An index that is no valid item of a reader throws a RangeError',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.dialect-required': {
        text: 'A function whose result depends on the dialect has no default for it',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.dialect-difference': {
        text: 'The dialects differ only in raw arguments of selectors and preludes',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.reader-lifetime': {
        text: 'A call that takes borrowed tokens throws a TypeError when they changed, accessors do not check it',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.node-names': {
        text: 'The name of every CSS node type starts with Css, and every kind of Raw is a node type',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.clean-text': {
        text: 'The return value, errorCount, the error fields and the strict mode agree on whether a text is clean',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.preludes-are-text': {
        text: 'The prelude of every rule and at-rule is a Value, or null for an at-rule without one',
        file: 'test/api/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.no-allocation': {
        text: 'The accessors of the CSS readers allocate nothing',
        file: 'test/perf/allocation/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'css.retention': {
        text: 'After a call or a release(), nothing holds the source or a grown buffer',
        file: 'test/memory/css.test.ts',
        state: GuaranteeState.Planned,
    },
    'ast.raw-value': {
        text: 'Every Raw has the kind that its field allows, and the parser for this kind gives that node '
            + 'type or a coded error, for HtmlFilteringRuleBody its selector list. A field whose option is on has no '
            + 'Raw, and a field that is only a Value never has one',
        file: 'test/equivalence/raw-value.test.ts',
        state: GuaranteeState.Planned,
    },
    'ast.domain-modifiers': {
        text: 'The values of $domain, $from, $denyallow, $to and $top are a Raw of the kind DomainList',
        file: 'test/equivalence/domain-modifiers.test.ts',
        state: GuaranteeState.Planned,
    },
    'ast.css-comments': {
        text: 'A parsed list with comments keeps them on a round trip, with and without locations',
        file: 'test/equivalence/raw-value.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.products': {
        text: 'Every product of 5.x keeps its name, and so do the groups, except for those of Safari, of Chromium and '
            + 'of all products, which 6.0.0 does not have',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.modifier-check': {
        text: 'The check of a modifier equals checkModifierName(), plus InvalidValue, and every code has a message',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.rule-check': {
        text: 'Every kind of problem in a rule is reported with its exact range, in the order of the text',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.supported-products': {
        text: 'getSupportedProducts() follows its table and loads no compatibility table',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.child-keys': {
        text: 'childKeys lists the fields with nodes of every type, and a walk by it equals walk()',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.frozen-input': {
        text: 'Every function that only reads accepts a deep-frozen tree, without a cast',
        file: 'test/api/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.rule-check-valid': {
        text: 'All rules without a problem give the same frozen, empty array',
        file: 'test/equivalence/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.conversion-loss': {
        text: 'Every known loss of a conversion gives Lossy with its range',
        file: 'test/equivalence/tooling.test.ts',
        state: GuaranteeState.Planned,
    },
    'tooling.engine-untouched': {
        text: 'Bundles for cursors, compilers and the structural converter contain no module for linters',
        file: 'test/package/bundle.test.ts',
        state: GuaranteeState.Planned,
    },
    'bundle.cursor-only-no-builders': {
        text: 'A bundle with cursors only contains no AST builder, and a cursor with a toAst() method fails the check',
        file: 'test/package/bundle.test.ts',
        state: GuaranteeState.Planned,
    },
    'bundle.fragment-isolation': {
        text: 'A bundle with one specialized parser contains no other grammar',
        file: 'test/package/bundle.test.ts',
        state: GuaranteeState.Planned,
    },
    'bundle.per-kind-isolation': {
        text: 'A bundle with one per-kind parser contains no other rule kind; that of parseNetworkRule() has the host '
            + 'rules',
        file: 'test/package/bundle.test.ts',
        state: GuaranteeState.Planned,
    },
    'consumer.linter': {
        text: 'A linter with public entries only gives the expected reports on both fixture lists',
        file: 'test/consumers/linter/linter.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.stale-not-detected': {
        text: 'A cursor that is kept after its owner went on reads the new rule, without an error',
        file: 'test/api/non-guarantees.test.ts',
        state: GuaranteeState.Planned,
    },
    'cursor.narrowing-not-invalidated': {
        text: 'TypeScript keeps the narrowed kind of a cursor after its owner went on',
        file: 'test/api/non-guarantees.test.ts',
        state: GuaranteeState.Planned,
    },
    'scanner.stale-not-detected': {
        text: 'Data that is kept from an earlier rule of a scan is wrong, without an error',
        file: 'test/api/non-guarantees.test.ts',
        state: GuaranteeState.Planned,
    },
    'oneshot.not-allocation-free': {
        text: 'A one-shot function can allocate, and creates a parser for a call inside another call',
        file: 'test/api/non-guarantees.test.ts',
        state: GuaranteeState.Planned,
    },
} as const satisfies Readonly<Record<string, Guarantee>>;

/**
 * Id of a guarantee.
 */
export type GuaranteeId = keyof typeof GUARANTEES;

/**
 * Creates the title of the test of a guarantee.
 *
 * @param id Id of the guarantee.
 *
 * @returns Title.
 */
export function guaranteeTitle(id: GuaranteeId): string {
    return `${id}: ${GUARANTEES[id].text}`;
}
