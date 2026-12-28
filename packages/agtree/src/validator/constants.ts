/**
 * Prefixes for error messages used in modifier validation.
 */
export const VALIDATION_ERROR_PREFIX = {
    BLOCK_ONLY: 'Only blocking rules may contain the modifier',
    CONFLICTS_WITH: 'Modifier conflicts with',
    DNS_LIST_CHARACTERS: 'DNS products read these characters in the value as a part of the modifier list',
    DOLLAR_SIGN: 'AdGuard apps read `$` as the start of the modifiers in the value of the modifier',
    EXCEPTION_ONLY: 'Only exception rules may contain the modifier',
    FORBIDDEN_CSP_DIRECTIVE: 'CSP directive that sends reports is forbidden for the modifier',
    INVALID_CSP_DIRECTIVES: 'Invalid CSP directives for the modifier',
    INVALID_DNS_RECORD: 'Invalid value of the DNS record for the modifier',
    INVALID_DNS_RECORD_TYPE: 'Invalid type of the DNS record for the modifier',
    INVALID_DNS_RESPONSE_CODE: 'Invalid DNS response code for the modifier',
    INVALID_DNS_REWRITE_PARTS: 'The value must have one part, or three parts separated by `;` for the modifier',
    INVALID_LIST_VALUES: 'Invalid values for the modifier',
    INVALID_NOOP: 'Invalid noop modifier',
    INVALID_PERMISSION_DIRECTIVE: 'Invalid Permissions-Policy directive for the modifier',
    INVALID_PERMISSION_ORIGINS: 'Origins in the value are invalid for the modifier and the directive',
    INVALID_PERMISSION_ORIGIN_QUOTES: 'Double quotes should be used for origins in the value of the modifier',
    INVALID_REFERRER_POLICY_DIRECTIVE: 'Invalid Referrer-Policy directive for the modifier',
    MANIFEST_V3_VALUES: 'With Manifest V3, the browser does not support these values for the modifier',
    MIXED_NEGATIONS: 'Simultaneous usage of negated and not negated values is forbidden for the modifier',
    NO_CSP_VALUE: 'No CSP value for the modifier and the directive',
    NO_CSP_DIRECTIVE_QUOTE: 'CSP directives should not be quoted for the modifier',
    NO_UNESCAPED_PERMISSION_COMMA: 'Unescaped comma in the value is not allowed for the modifier',
    // TODO: implement later for $scp and $permissions
    // NO_VALUE_ONLY_FOR_EXCEPTION: 'Modifier without value can be used only in exception rules',
    NAME_CASE_SENSITIVE: 'Modifier names are case-sensitive',
    NAME_NOT_LOWER_CASE: 'Modifier names are written in lower case',
    NOT_EXISTENT: 'Non-existent modifier',
    NOT_NEGATABLE_MODIFIER: 'Non-negatable modifier',
    NOT_NEGATABLE_VALUE: 'Values cannot be negated for the modifier',
    NOT_SUPPORTED: '%s does not support the modifier',
    REMOVED: 'Removed and no longer supported modifier',
    REPEATED_VALUES: 'Values must not be repeated for the modifier',
    SAFARI_DOMAIN_REGEXP: 'Only Safari 26 and later versions support regular expressions in the value of the modifier',
    UNESCAPED_COMMA: 'AdGuard apps drop this rule: escape `,` as `\\,` in the value of the modifier',
    VALUE_FORBIDDEN: 'Value is not allowed for the modifier',
    VALUE_INVALID: 'Value is invalid for the modifier',
    VALUE_REQUIRED: 'Value is required for the modifier',
};

/**
 * Prefixes for error messages related to issues in the source YAML files' data.
 */
export const SOURCE_DATA_ERROR_PREFIX = {
    INVALID_VALUE_FORMAT_REGEXP: "Invalid regular expression in 'value_format' for the modifier",
    NO_DEPRECATION_MESSAGE: "Property 'deprecation_message' is required for the 'deprecated' modifier",
    NO_VALUE_FORMAT_FOR_ASSIGNABLE: "Property 'value_format' should be specified for the assignable modifier",
};

/**
 * Messages of the checks that need the whole rule.
 */
export const RULE_VALIDATION_MESSAGE = {
    CONTENT_BEFORE_CHILD: 'Text and length conditions are not supported before the `>` combinator',
    COSMETIC_RULE_FOR_DNS: 'DNS products do not support cosmetic rules',
    DENYALLOW_PATTERN: 'The pattern of a `$denyallow` rule must not target a domain',
    DENYALLOW_WITHOUT_DOMAIN: 'A `$denyallow` rule must have a `$domain` modifier',
    DOLLAR_SIGN_IN_DNS_PATTERN: 'DNS filtering of AdGuard apps does not support `$` in the pattern',
    DOLLAR_SIGN_IN_PATTERN: 'AdGuard apps read `$` as the start of the modifiers in the pattern',
    HEADER_WITH_REQUEST_HEADER: 'A `$header` rule can remove only response headers',
    INVALID_DOMAIN: 'Invalid domain',
    INVALID_NETWORK_PATTERN: 'The pattern of a `$network` rule must be an IP address or a regular expression',
    INVALID_REMOVEPARAM_REGEXP: 'Invalid regular expression in the value of `$removeparam`',
    MATCH_CASE_WITHOUT_REGEXP: 'A `$match-case` rule must have a regular expression pattern',
    MODIFIER_IN_PATTERN: 'The pattern contains a modifier name after `$`',
    PATH_NOT_SEPARATED: 'The path cannot be separated, so the whole regular expression is compared with the domain',
    PATTERN_WHITESPACE: 'The pattern contains whitespace',
    PTR_PATTERN: 'In AdGuard apps, a `PTR` record needs a pattern like `||1.0.0.127.in-addr.arpa.^`',
    READ_AS_REGEXP: 'AdGuard apps read the whole rule as a regular expression, because it starts and ends with `/`',
    REPEATED_MODIFIER: 'The modifier must not be repeated',
    SCRIPTLET_SUFFIX_NOT_APPLIED: 'uBlock Origin does not apply operators after a scriptlet',
    UNKNOWN_SCRIPTLET: 'Unknown scriptlet',
};
