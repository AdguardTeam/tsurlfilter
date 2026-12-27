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
 * Kinds of fields:
 *
 * - `string`: exact text of the source, or one of `values`.
 * - `boolean`, `number`: a plain value.
 * - `node`: one node of `types`. `rawKinds` are the values of `kind` that a `Raw` can have there.
 * - `list`: an array with nodes of `types`, never with holes.
 * - `error`: the plain data of a syntax error.
 * - `ruleError`: the plain data of a syntax error or of an exceeded limit.
 * - `place`: the plain data of the place of an operator in a selector list.
 *
 * A field with `nullable` can be `null`. The contract says when. It is also narrower than the schema where it limits
 * the text of a `Value`, as for the marker of a comment, or the code of an error.
 */
export const AST_SCHEMA = {
    FilterList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: {
                kind: 'list',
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
            byteOrderMark: { kind: 'boolean' },
            trailingLineBreak: { kind: 'boolean' },
        },
    },
    EmptyRule: {
        isRule: true,
        canBeEmpty: true,
        fields: {
            category: { kind: 'string', values: ['Empty'] },
            syntax: { kind: 'string', values: ['Common'] },
        },
    },
    InvalidRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Invalid'] },
            syntax: { kind: 'string', values: ['Common'] },
            raw: { kind: 'string' },
            error: { kind: 'ruleError' },
        },
    },
    RawRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Skipped'] },
            syntax: { kind: 'string', values: ['Common'] },
            raw: { kind: 'string' },
            kind: { kind: 'string', values: ['Network', 'Cosmetic'] },
        },
    },
    CommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Comment'] },
            syntax: { kind: 'string', values: ['Common'] },
            marker: { kind: 'node', types: ['Value'] },
            markerSpacing: { kind: 'string' },
            text: { kind: 'node', types: ['Value'] },
        },
    },
    MetadataCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Comment'] },
            syntax: { kind: 'string', values: ['Common'] },
            marker: { kind: 'node', types: ['Value'] },
            header: { kind: 'node', types: ['Value'] },
            value: { kind: 'node', types: ['Value'] },
        },
    },
    PreProcessorCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Comment'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard'] },
            name: { kind: 'node', types: ['Value'] },
            params: {
                kind: 'node',
                types: ['Value', 'ParameterList', 'Variable', 'Operator', 'Parenthesis'],
                nullable: true,
            },
        },
    },
    AgentCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Comment'] },
            syntax: { kind: 'string', values: ['Common'] },
            children: { kind: 'list', types: ['Agent'] },
        },
    },
    HintCommentRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Comment'] },
            syntax: { kind: 'string', values: ['AdGuard'] },
            children: { kind: 'list', types: ['Hint'] },
        },
    },
    NetworkRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Network'] },
            syntax: { kind: 'string', values: ['Common'] },
            exception: { kind: 'boolean' },
            isRegexPattern: { kind: 'boolean' },
            pattern: { kind: 'node', types: ['Raw', 'NetworkPattern', 'Value'], rawKinds: ['NetworkPattern'] },
            modifiers: { kind: 'node', types: ['ModifierList'], nullable: true },
        },
    },
    HostRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Network'] },
            syntax: { kind: 'string', values: ['Common'] },
            ip: { kind: 'node', types: ['Value'], nullable: true },
            hostnames: { kind: 'node', types: ['HostnameList'] },
            comment: { kind: 'node', types: ['Value'], nullable: true },
        },
    },
    ElementHidingRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Cosmetic'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: 'boolean' },
            modifiers: { kind: 'node', types: ['ModifierList'] },
            domains: { kind: 'node', types: ['DomainList'] },
            separator: { kind: 'node', types: ['Value'] },
            body: { kind: 'node', types: ['ElementHidingRuleBody'] },
        },
    },
    CssInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Cosmetic'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: 'boolean' },
            modifiers: { kind: 'node', types: ['ModifierList'] },
            domains: { kind: 'node', types: ['DomainList'] },
            separator: { kind: 'node', types: ['Value'] },
            body: { kind: 'node', types: ['CssInjectionRuleBody'] },
        },
    },
    ScriptletInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Cosmetic'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: 'boolean' },
            modifiers: { kind: 'node', types: ['ModifierList'] },
            domains: { kind: 'node', types: ['DomainList'] },
            separator: { kind: 'node', types: ['Value'] },
            body: { kind: 'node', types: ['ScriptletInjectionRuleBody'] },
        },
    },
    HtmlFilteringRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Cosmetic'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: 'boolean' },
            modifiers: { kind: 'node', types: ['ModifierList'] },
            domains: { kind: 'node', types: ['DomainList'] },
            separator: { kind: 'node', types: ['Value'] },
            body: {
                kind: 'node',
                types: ['Raw', 'HtmlFilteringRuleBody', 'CssInvalid'],
                rawKinds: ['HtmlFilteringRuleBody'],
            },
        },
    },
    JsInjectionRule: {
        isRule: true,
        canBeEmpty: false,
        fields: {
            category: { kind: 'string', values: ['Cosmetic'] },
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            exception: { kind: 'boolean' },
            modifiers: { kind: 'node', types: ['ModifierList'] },
            domains: { kind: 'node', types: ['DomainList'] },
            separator: { kind: 'node', types: ['Value'] },
            body: { kind: 'node', types: ['Value'] },
        },
    },
    Value: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: 'string' },
        },
    },
    Raw: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            kind: {
                kind: 'string',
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
            value: { kind: 'string' },
        },
    },
    Agent: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            syntax: { kind: 'string', values: ['Common', 'AdGuard', 'UblockOrigin', 'AdblockPlus'] },
            adblock: { kind: 'node', types: ['Value'] },
            version: { kind: 'node', types: ['Value'], nullable: true },
        },
    },
    Hint: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            params: { kind: 'node', types: ['ParameterList'], nullable: true },
        },
    },
    Variable: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'string' },
        },
    },
    Operator: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            operator: { kind: 'string', values: ['!', '&&', '||'] },
            left: { kind: 'node', types: ['Variable', 'Operator', 'Parenthesis'] },
            right: { kind: 'node', types: ['Variable', 'Operator', 'Parenthesis'], nullable: true },
        },
    },
    Parenthesis: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            expression: { kind: 'node', types: ['Variable', 'Operator', 'Parenthesis'] },
        },
    },
    Parameter: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: 'string' },
            quoteType: { kind: 'string', values: ['none', 'single', 'double', 'backtick'] },
        },
    },
    ParameterList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: 'list', types: ['Parameter'] },
        },
    },
    HostnameList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: { kind: 'list', types: ['Value'] },
        },
    },
    ModifierList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: 'list', types: ['Modifier'] },
        },
    },
    Modifier: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            exception: { kind: 'boolean' },
            value: {
                kind: 'node',
                types: ['Value', 'Raw'],
                rawKinds: ['DomainList', 'AppList', 'MethodList', 'StealthOptionList'],
                nullable: true,
            },
            place: { kind: 'place', nullable: true },
        },
    },
    DomainList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            separator: { kind: 'string', values: [',', '|'] },
            children: { kind: 'list', types: ['Domain'] },
        },
    },
    Domain: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            kind: { kind: 'string', values: ['Plain', 'Entity', 'Regex', 'Ancestor', 'Path'] },
            value: { kind: 'string' },
            exception: { kind: 'boolean' },
        },
    },
    AppList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: 'string', values: ['|'] },
            children: { kind: 'list', types: ['App'] },
        },
    },
    App: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
            exception: { kind: 'boolean' },
        },
    },
    MethodList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: 'string', values: ['|'] },
            children: { kind: 'list', types: ['Method'] },
        },
    },
    Method: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
            exception: { kind: 'boolean' },
        },
    },
    StealthOptionList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            separator: { kind: 'string', values: ['|'] },
            children: { kind: 'list', types: ['StealthOption'] },
        },
    },
    StealthOption: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
            exception: { kind: 'boolean' },
        },
    },
    ElementHidingRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            selectorList: {
                kind: 'node',
                types: ['Raw', 'CssSelectorList', 'CssInvalid'],
                rawKinds: ['CssSelectorList'],
            },
        },
    },
    CssInjectionRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            mediaQueryList: { kind: 'node', types: ['Value'], nullable: true },
            mediaQueryPlace: { kind: 'place', nullable: true },
            selectorList: {
                kind: 'node',
                types: ['Raw', 'CssSelectorList', 'CssInvalid'],
                rawKinds: ['CssSelectorList'],
            },
            declarationList: {
                kind: 'node',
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
            children: { kind: 'list', types: ['ParameterList'] },
            legacyMarker: { kind: 'boolean' },
            trailingSemicolon: { kind: 'boolean' },
        },
    },
    HtmlFilteringRuleBody: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            selectorList: { kind: 'node', types: ['CssSelectorList'] },
        },
    },
    NetworkPattern: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: {
                kind: 'list',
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
            value: { kind: 'string' },
        },
    },
    CssSelectorList: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: { kind: 'list', types: ['CssComplexSelector'] },
            comments: { kind: 'list', types: ['CssComment'] },
        },
    },
    CssComplexSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            children: {
                kind: 'list',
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
            value: { kind: 'string', values: [' ', '>', '+', '~'] },
        },
    },
    CssTypeSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
        },
    },
    CssIdSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
        },
    },
    CssClassSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
        },
    },
    CssAttributeSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            operator: { kind: 'node', types: ['Value'], nullable: true },
            value: { kind: 'node', types: ['Value'], nullable: true },
            quoteType: { kind: 'string', values: ['none', 'single', 'double', 'backtick'] },
            flag: { kind: 'node', types: ['Value'], nullable: true },
        },
    },
    CssPseudoClassSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            argument: { kind: 'node', types: ['Value'], nullable: true },
        },
    },
    CssPseudoElementSelector: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            argument: { kind: 'node', types: ['Value'], nullable: true },
        },
    },
    CssDeclarationList: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: 'list', types: ['CssDeclaration'] },
            comments: { kind: 'list', types: ['CssComment'] },
            trailingSemicolon: { kind: 'boolean' },
        },
    },
    CssDeclaration: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            property: { kind: 'node', types: ['Value'] },
            value: { kind: 'node', types: ['Value'] },
            important: { kind: 'boolean' },
        },
    },
    CssStylesheet: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: 'list', types: ['CssRule', 'CssAtRule', 'CssDeclaration', 'CssInvalid'] },
            comments: { kind: 'list', types: ['CssComment'] },
            error: { kind: 'error', nullable: true },
        },
    },
    CssBlock: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            children: { kind: 'list', types: ['CssRule', 'CssAtRule', 'CssDeclaration', 'CssInvalid'] },
            comments: { kind: 'list', types: ['CssComment'] },
            error: { kind: 'error', nullable: true },
        },
    },
    CssRule: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            prelude: { kind: 'node', types: ['Value'] },
            block: { kind: 'node', types: ['CssBlock'] },
        },
    },
    CssAtRule: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            name: { kind: 'node', types: ['Value'] },
            prelude: { kind: 'node', types: ['Value'], nullable: true },
            block: { kind: 'node', types: ['CssBlock'], nullable: true },
            error: { kind: 'error', nullable: true },
        },
    },
    CssComment: {
        isRule: false,
        canBeEmpty: false,
        fields: {
            value: { kind: 'string' },
            gap: { kind: 'number' },
        },
    },
    CssInvalid: {
        isRule: false,
        canBeEmpty: true,
        fields: {
            value: { kind: 'string' },
            error: { kind: 'error' },
        },
    },
} as const;
