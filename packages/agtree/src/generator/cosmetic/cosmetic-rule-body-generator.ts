import { type AnyCosmeticRule, CosmeticRuleType, NodeType } from '../../nodes';
import {
    CLOSE_PARENTHESIS,
    COLON,
    CSS_NOT_PSEUDO,
    EMPTY,
    OPEN_PARENTHESIS,
    SPACE,
    UBO_HTML_MASK,
} from '../../shared/constants';
import { escapeLastSpace } from '../../shared/css-text';
import { SYNTAX_ABP, SYNTAX_ADG, SYNTAX_UBO } from '../../vocabulary/syntax-flags';
import { UboPseudoName } from '../../vocabulary/ubo-selector-common';
import { BaseGenerator } from '../base-generator';
import { AdgCssInjectionGenerator } from '../css/adg-css-injection-generator';
import { DeclarationListGenerator } from '../css/declaration-list-generator';

import { AdgHtmlFilteringBodyGenerator } from './html-filtering-body/adg-html-filtering-body-generator';
import { UboHtmlFilteringBodyGenerator } from './html-filtering-body/ubo-html-filtering-body-generator';
import { AbpSnippetInjectionBodyGenerator } from './scriptlet-body/abp-snippet-injection-body-generator';
import { AdgScriptletInjectionBodyGenerator } from './scriptlet-body/adg-scriptlet-injection-body-generator';
import { UboScriptletInjectionBodyGenerator } from './scriptlet-body/ubo-scriptlet-injection-body-generator';
import { SelectorListGenerator } from './selector/selector-list-generator';

/**
 * Cosmetic rule body generator.
 */
export class CosmeticRuleBodyGenerator extends BaseGenerator {
    /**
     * Generates the rule body from the node.
     *
     * @param node Cosmetic rule node.
     *
     * @returns Raw rule body.
     *
     * @throws Error if the rule type is unknown.
     *
     * @example
     * - '##.foo' → '.foo'
     * - 'example.com,example.org##.foo' → '.foo'
     * - 'example.com#%#//scriptlet('foo')' → '//scriptlet('foo')'
     */
    public static generate(node: AnyCosmeticRule): string {
        let result = EMPTY;

        switch (node.type) {
            case CosmeticRuleType.ElementHidingRule:
                result = escapeLastSpace(node.body.selectorList.value);
                break;

            case CosmeticRuleType.CssInjectionRule:
                if (node.syntax === SYNTAX_ADG || node.syntax === SYNTAX_ABP) {
                    result = AdgCssInjectionGenerator.generate(node.body);
                } else if (node.syntax === SYNTAX_UBO) {
                    if (node.body.mediaQueryList) {
                        if (node.body.mediaQueryNegated) {
                            result += COLON;
                            result += CSS_NOT_PSEUDO;
                            result += OPEN_PARENTHESIS;
                            result += COLON;
                            result += UboPseudoName.MatchesMedia;
                            result += OPEN_PARENTHESIS;
                            result += node.body.mediaQueryList.value;
                            result += CLOSE_PARENTHESIS;
                            result += CLOSE_PARENTHESIS;
                        } else {
                            result += COLON;
                            result += UboPseudoName.MatchesMedia;
                            result += OPEN_PARENTHESIS;
                            result += node.body.mediaQueryList.value;
                            result += CLOSE_PARENTHESIS;
                        }
                        result += SPACE;
                    }

                    if (node.body.selectorList.type === 'Raw') {
                        result += node.body.selectorList.value;
                    } else {
                        result += SelectorListGenerator.generate(node.body.selectorList);
                    }

                    if (node.body.remove) {
                        result += COLON;
                        result += UboPseudoName.Remove;
                        result += OPEN_PARENTHESIS;
                        result += CLOSE_PARENTHESIS;
                    } else if (node.body.declarationList) {
                        result += COLON;
                        result += UboPseudoName.Style;
                        result += OPEN_PARENTHESIS;
                        if (node.body.declarationList.type === 'Raw') {
                            result += node.body.declarationList.value;
                        } else {
                            result += DeclarationListGenerator.generate(node.body.declarationList);
                        }
                        result += CLOSE_PARENTHESIS;
                    }
                }
                break;

            case CosmeticRuleType.HtmlFilteringRule:
                switch (node.syntax) {
                    case SYNTAX_ADG:
                        if (node.body.type === NodeType.Raw) {
                            result = node.body.value;
                        } else {
                            result = AdgHtmlFilteringBodyGenerator.generate(node.body);
                        }
                        break;

                    case SYNTAX_UBO:
                        if (node.body.type === NodeType.Raw) {
                            result = UBO_HTML_MASK + node.body.value;
                        } else {
                            result = UBO_HTML_MASK + UboHtmlFilteringBodyGenerator.generate(node.body);
                        }
                        break;

                    case SYNTAX_ABP:
                        throw new Error('ABP does not support HTML filtering rules');

                    default:
                        throw new Error('HTML filtering rule should have an explicit syntax');
                }
                break;

            case CosmeticRuleType.JsInjectionRule:
                result = node.body.value;
                break;

            case CosmeticRuleType.ScriptletInjectionRule:
                switch (node.syntax) {
                    case SYNTAX_ADG:
                        result = AdgScriptletInjectionBodyGenerator.generate(node.body);
                        break;

                    case SYNTAX_ABP:
                        result = AbpSnippetInjectionBodyGenerator.generate(node.body);
                        break;

                    case SYNTAX_UBO:
                        result = UboScriptletInjectionBodyGenerator.generate(node.body);
                        break;

                    default:
                        throw new Error('Scriptlet rule should have an explicit syntax');
                }
                break;

            default:
                throw new Error('Unknown cosmetic rule type');
        }

        return result;
    }
}
