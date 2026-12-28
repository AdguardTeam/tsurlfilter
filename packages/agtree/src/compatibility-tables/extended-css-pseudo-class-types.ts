/**
 * @file Enums of the Extended CSS pseudo-class data.
 *
 * They are not in the schema file, because the table needs them at runtime, but not the schemas.
 */

/**
 * Kind of the argument of an Extended CSS pseudo-class.
 */
export enum ExtendedCssPseudoClassArgumentType {
    /**
     * CSS property and a pattern for its value, e.g. `display: block`.
     */
    CssProperty = 'css_property',

    /**
     * CSS declarations, e.g. `color: red; margin: 0`.
     */
    DeclarationList = 'declaration_list',

    /**
     * Media query, e.g. `(min-width: 800px)`.
     */
    MediaQuery = 'media_query',

    /**
     * Comma-separated list of names, e.g. `id, class`.
     */
    NameList = 'name_list',

    /**
     * Name and an optional value, e.g. `"data-ad"="true"`.
     */
    NameValue = 'name_value',

    /**
     * Number, e.g. `2`.
     */
    Number = 'number',

    /**
     * Number or selector list, e.g. `2` or `.ad`.
     */
    NumberOrSelectorList = 'number_or_selector_list',

    /**
     * Selector list, e.g. `.ad, .banner`.
     */
    SelectorList = 'selector_list',

    /**
     * Text or regular expression, e.g. `Sponsored` or `/^ads?$/i`.
     */
    Text = 'text',

    /**
     * XPath expression, e.g. `//div[@id="ad"]`.
     */
    Xpath = 'xpath',
}

/**
 * Tells whether an Extended CSS pseudo-class is written with parentheses.
 */
export enum ExtendedCssPseudoClassParentheses {
    /**
     * Must not be used, e.g. `:empty-trimmed`.
     */
    Forbidden = 'forbidden',

    /**
     * Can be left out or be empty, e.g. `:others` or `:others()`.
     */
    Optional = 'optional',

    /**
     * Must be used, also if there is no argument, e.g. `:contains(ad)` or `:remove()`.
     */
    Required = 'required',
}
