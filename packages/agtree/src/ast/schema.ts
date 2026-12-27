/**
 * @file Shape of every AST node type of 6.0.0, as data.
 *
 * This is the one description of the nodes. The generated constructors, `cloneNode` and the child keys of the walker
 * will be built from it, and the shape check of the tests uses it. No source file imports it yet, and it is not part of
 * the package. `test/api/ast-schema.test.ts` checks that it equals the interfaces of the contract.
 *
 * For every type:
 *
 * - `fields` are the own keys in their order. `type` comes first and is not listed. The option `locations` adds
 *   `start` and `end`, and the option `raws` adds `raws` to rules. There are no other keys, and no key has the value
 *   `undefined`.
 * - `isRule` marks the types that can have `raws`.
 * - `canBeEmpty` marks the types whose location can have the length 0.
 *
 * A field with `nullable` can be `null`. The contract says when. It is also narrower than the schema where it limits
 * the text of a `Value`, as for the marker of a comment, or the code of an error.
 */

/**
 * Kinds of fields.
 */
export enum FieldKind {
    /**
     * Exact text of the source, or one of `values`.
     */
    String = 'string',

    /**
     * `true` or `false`.
     */
    Boolean = 'boolean',

    /**
     * A number.
     */
    Number = 'number',

    /**
     * One node of `types`. `rawKinds` are the values of `kind` that a `Raw` can have there.
     */
    Node = 'node',

    /**
     * An array with nodes of `types`, never with holes.
     */
    List = 'list',

    /**
     * Plain data of a syntax error.
     */
    Error = 'error',

    /**
     * Plain data of a syntax error or of an exceeded limit.
     */
    RuleError = 'ruleError',

    /**
     * Plain data of the place of an operator in a selector list.
     */
    Place = 'place',
}

/**
 * Shape of every node type.
 */
export const AST_SCHEMA = {
    FilterList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: {
                kind: FieldKind.List,
                types: [
                    'EmptyRule',
                    'InvalidRule',
                    'RawRule',
                    'CommentRule',
                    'MetadataCommentRule',
                    'PreProcessorCommentRule',
                    'AgentCommentRule',
                    'HintCommentRule',
                    'NetworkRule',
                    'HostRule',
                    'ElementHidingRule',
                    'CssInjectionRule',
                    'ScriptletInjectionRule',
                    'HtmlFilteringRule',
                    'JsInjectionRule',
                ],
            },
            byteOrderMark: { kind: FieldKind.Boolean },
            trailingLineBreak: { kind: FieldKind.Boolean },
        },
    },
    EmptyRule: {
        isRule: true,
        canBeEmpty: true,
        fields: {
            category: { kind: FieldKind.String, values: ['Empty'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
        },
    },
    InvalidRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Invalid'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            raw: { kind: FieldKind.String },
            error: { kind: FieldKind.RuleError },
        },
    },
    RawRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Skipped'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            raw: { kind: FieldKind.String },
            kind: { kind: FieldKind.String, values: ['Network', 'Cosmetic'] },
        },
    },
    CommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Comment'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            marker: { kind: FieldKind.Node, types: ['Value'] },
            markerSpacing: { kind: FieldKind.String },
            text: { kind: FieldKind.Node, types: ['Value'] },
        },
    },
    MetadataCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Comment'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            marker: { kind: FieldKind.Node, types: ['Value'] },
            header: { kind: FieldKind.Node, types: ['Value'] },
            value: { kind: FieldKind.Node, types: ['Value'] },
        },
    },
    PreProcessorCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Comment'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard'] },
            name: { kind: FieldKind.Node, types: ['Value'] },
            params: {
                kind: FieldKind.Node,
                types: ['Value', 'ParameterList', 'Variable', 'Operator', 'Parenthesis'],
                nullable: true,
            },
        },
    },
    AgentCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Comment'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            children: { kind: FieldKind.List, types: ['Agent'] },
        },
    },
    HintCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Comment'] },
            syntax: { kind: FieldKind.String, values: ['AdGuard'] },
            children: { kind: FieldKind.List, types: ['Hint'] },
        },
    },
    NetworkRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Network'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            exception: { kind: FieldKind.Boolean },
            isRegexPattern: { kind: FieldKind.Boolean },
            pattern: { kind: FieldKind.Node, types: ['Raw', 'NetworkPattern', 'Value'], rawKinds: ['NetworkPattern'] },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'], nullable: true },
        },
    },
    HostRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Network'] },
            syntax: { kind: FieldKind.String, values: ['Common'] },
            ip: { kind: FieldKind.Node, types: ['Value'], nullable: true },
            hostnames: { kind: FieldKind.Node, types: ['HostnameList'] },
            comment: { kind: FieldKind.Node, types: ['Value'], nullable: true },
        },
    },
    ElementHidingRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Cosmetic'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: FieldKind.Boolean },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'] },
            domains: { kind: FieldKind.Node, types: ['DomainList'] },
            separator: { kind: FieldKind.Node, types: ['Value'] },
            body: { kind: FieldKind.Node, types: ['ElementHidingRuleBody'] },
        },
    },
    CssInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Cosmetic'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: FieldKind.Boolean },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'] },
            domains: { kind: FieldKind.Node, types: ['DomainList'] },
            separator: { kind: FieldKind.Node, types: ['Value'] },
            body: { kind: FieldKind.Node, types: ['CssInjectionRuleBody'] },
        },
    },
    ScriptletInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Cosmetic'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: FieldKind.Boolean },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'] },
            domains: { kind: FieldKind.Node, types: ['DomainList'] },
            separator: { kind: FieldKind.Node, types: ['Value'] },
            body: { kind: FieldKind.Node, types: ['ScriptletInjectionRuleBody'] },
        },
    },
    HtmlFilteringRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Cosmetic'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: FieldKind.Boolean },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'] },
            domains: { kind: FieldKind.Node, types: ['DomainList'] },
            separator: { kind: FieldKind.Node, types: ['Value'] },
            body: {
                kind: FieldKind.Node,
                types: ['Raw', 'HtmlFilteringRuleBody', 'CssInvalid'],
                rawKinds: ['HtmlFilteringRuleBody'],
            },
        },
    },
    JsInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: FieldKind.String, values: ['Cosmetic'] },
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: FieldKind.Boolean },
            modifiers: { kind: FieldKind.Node, types: ['ModifierList'] },
            domains: { kind: FieldKind.Node, types: ['DomainList'] },
            separator: { kind: FieldKind.Node, types: ['Value'] },
            body: { kind: FieldKind.Node, types: ['Value'] },
        },
    },
    Value: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: FieldKind.String },
        },
    },
    Raw: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            kind: {
                kind: FieldKind.String,
                values: [
                    'DomainList',
                    'AppList',
                    'MethodList',
                    'StealthOptionList',
                    'CssSelectorList',
                    'CssDeclarationList',
                    'HtmlFilteringRuleBody',
                    'NetworkPattern',
                ],
            },
            value: { kind: FieldKind.String },
        },
    },
    Agent: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            syntax: { kind: FieldKind.String, values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            adblock: { kind: FieldKind.Node, types: ['Value'] },
            version: { kind: FieldKind.Node, types: ['Value'], nullable: true },
        },
    },
    Hint: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            params: { kind: FieldKind.Node, types: ['ParameterList'], nullable: true },
        },
    },
    Variable: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.String },
        },
    },
    Operator: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            operator: { kind: FieldKind.String, values: ['!', '&&', '||'] },
            left: { kind: FieldKind.Node, types: ['Variable', 'Operator', 'Parenthesis'] },
            right: { kind: FieldKind.Node, types: ['Variable', 'Operator', 'Parenthesis'], nullable: true },
        },
    },
    Parenthesis: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            expression: { kind: FieldKind.Node, types: ['Variable', 'Operator', 'Parenthesis'] },
        },
    },
    Parameter: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: FieldKind.String },
            quoteType: { kind: FieldKind.String, values: ['none', 'single', 'double', 'backtick'] },
        },
    },
    ParameterList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: FieldKind.List, types: ['Parameter'] },
        },
    },
    HostnameList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: { kind: FieldKind.List, types: ['Value'] },
        },
    },
    ModifierList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: FieldKind.List, types: ['Modifier'] },
        },
    },
    Modifier: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            exception: { kind: FieldKind.Boolean },
            value: {
                kind: FieldKind.Node,
                types: ['Value', 'Raw'],
                rawKinds: ['DomainList', 'AppList', 'MethodList', 'StealthOptionList'],
                nullable: true,
            },
            place: { kind: FieldKind.Place, nullable: true },
        },
    },
    DomainList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            separator: { kind: FieldKind.String, values: [',', '|'] },
            children: { kind: FieldKind.List, types: ['Domain'] },
        },
    },
    Domain: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            kind: { kind: FieldKind.String, values: ['Plain', 'Entity', 'Regex', 'Ancestor', 'Path'] },
            value: { kind: FieldKind.String },
            exception: { kind: FieldKind.Boolean },
        },
    },
    AppList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: FieldKind.String, values: ['|'] },
            children: { kind: FieldKind.List, types: ['App'] },
        },
    },
    App: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
            exception: { kind: FieldKind.Boolean },
        },
    },
    MethodList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: FieldKind.String, values: ['|'] },
            children: { kind: FieldKind.List, types: ['Method'] },
        },
    },
    Method: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
            exception: { kind: FieldKind.Boolean },
        },
    },
    StealthOptionList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: FieldKind.String, values: ['|'] },
            children: { kind: FieldKind.List, types: ['StealthOption'] },
        },
    },
    StealthOption: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
            exception: { kind: FieldKind.Boolean },
        },
    },
    ElementHidingRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            selectorList: {
                kind: FieldKind.Node,
                types: ['Raw', 'CssSelectorList', 'CssInvalid'],
                rawKinds: ['CssSelectorList'],
            },
        },
    },
    CssInjectionRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            mediaQueryList: { kind: FieldKind.Node, types: ['Value'], nullable: true },
            mediaQueryPlace: { kind: FieldKind.Place, nullable: true },
            selectorList: {
                kind: FieldKind.Node,
                types: ['Raw', 'CssSelectorList', 'CssInvalid'],
                rawKinds: ['CssSelectorList'],
            },
            declarationList: {
                kind: FieldKind.Node,
                types: ['Raw', 'CssDeclarationList', 'CssInvalid'],
                rawKinds: ['CssDeclarationList'],
                nullable: true,
            },
        },
    },
    ScriptletInjectionRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: { kind: FieldKind.List, types: ['ParameterList'] },
            legacyMarker: { kind: FieldKind.Boolean },
            trailingSemicolon: { kind: FieldKind.Boolean },
        },
    },
    HtmlFilteringRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            selectorList: { kind: FieldKind.Node, types: ['CssSelectorList'] },
        },
    },
    NetworkPattern: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: {
                kind: FieldKind.List,
                types: [
                    'NetworkPatternDomainAnchor',
                    'NetworkPatternStartAnchor',
                    'NetworkPatternEndAnchor',
                    'NetworkPatternWildcard',
                    'NetworkPatternSeparator',
                    'NetworkPatternVerbatim',
                ],
            },
        },
    },
    NetworkPatternDomainAnchor: {
        isRule: false,
        canBeEmpty: false,
        fields: {},
    },
    NetworkPatternStartAnchor: {
        isRule: false,
        canBeEmpty: false,
        fields: {},
    },
    NetworkPatternEndAnchor: {
        isRule: false,
        canBeEmpty: false,
        fields: {},
    },
    NetworkPatternWildcard: {
        isRule: false,
        canBeEmpty: false,
        fields: {},
    },
    NetworkPatternSeparator: {
        isRule: false,
        canBeEmpty: false,
        fields: {},
    },
    NetworkPatternVerbatim: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
        },
    },
    CssSelectorList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: { kind: FieldKind.List, types: ['CssComplexSelector'] },
            comments: { kind: FieldKind.List, types: ['CssComment'] },
        },
    },
    CssComplexSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: {
                kind: FieldKind.List,
                types: [
                    'CssTypeSelector',
                    'CssIdSelector',
                    'CssClassSelector',
                    'CssAttributeSelector',
                    'CssPseudoClassSelector',
                    'CssPseudoElementSelector',
                    'CssSelectorCombinator',
                ],
            },
        },
    },
    CssSelectorCombinator: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String, values: [' ', '>', '+', '~'] },
        },
    },
    CssTypeSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
        },
    },
    CssIdSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
        },
    },
    CssClassSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
        },
    },
    CssAttributeSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            operator: { kind: FieldKind.Node, types: ['Value'], nullable: true },
            value: { kind: FieldKind.Node, types: ['Value'], nullable: true },
            quoteType: { kind: FieldKind.String, values: ['none', 'single', 'double', 'backtick'] },
            flag: { kind: FieldKind.Node, types: ['Value'], nullable: true },
        },
    },
    CssPseudoClassSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            argument: { kind: FieldKind.Node, types: ['Value'], nullable: true },
        },
    },
    CssPseudoElementSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            argument: { kind: FieldKind.Node, types: ['Value'], nullable: true },
        },
    },
    CssDeclarationList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: FieldKind.List, types: ['CssDeclaration'] },
            comments: { kind: FieldKind.List, types: ['CssComment'] },
            trailingSemicolon: { kind: FieldKind.Boolean },
        },
    },
    CssDeclaration: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            property: { kind: FieldKind.Node, types: ['Value'] },
            value: { kind: FieldKind.Node, types: ['Value'] },
            important: { kind: FieldKind.Boolean },
        },
    },
    CssStylesheet: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: FieldKind.List, types: ['CssRule', 'CssAtRule', 'CssDeclaration', 'CssInvalid'] },
            comments: { kind: FieldKind.List, types: ['CssComment'] },
            error: { kind: FieldKind.Error, nullable: true },
        },
    },
    CssBlock: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: FieldKind.List, types: ['CssRule', 'CssAtRule', 'CssDeclaration', 'CssInvalid'] },
            comments: { kind: FieldKind.List, types: ['CssComment'] },
            error: { kind: FieldKind.Error, nullable: true },
        },
    },
    CssRule: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            prelude: { kind: FieldKind.Node, types: ['Value'] },
            block: { kind: FieldKind.Node, types: ['CssBlock'] },
        },
    },
    CssAtRule: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: FieldKind.Node, types: ['Value'] },
            prelude: { kind: FieldKind.Node, types: ['Value'], nullable: true },
            block: { kind: FieldKind.Node, types: ['CssBlock'], nullable: true },
            error: { kind: FieldKind.Error, nullable: true },
        },
    },
    CssComment: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: FieldKind.String },
            gap: { kind: FieldKind.Number },
        },
    },
    CssInvalid: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: FieldKind.String },
            error: { kind: FieldKind.Error },
        },
    },
} as const;
