/**
 * @file Issue ids and texts of the value validators, shared with the modifier validator.
 */

/**
 * Message ids of the issues.
 */
export enum ValueIssueId {
    AppListParseError = 'APP_LIST_PARSE_ERROR',
    CspDirectiveNoValue = 'CSP_DIRECTIVE_NO_VALUE',
    CspDirectiveQuoted = 'CSP_DIRECTIVE_QUOTED',
    DomainListParseError = 'DOMAIN_LIST_PARSE_ERROR',
    DomainRegexpInSafari = 'DOMAIN_REGEXP_IN_SAFARI',
    EmptyAppList = 'EMPTY_APP_LIST',
    EmptyCspDirective = 'EMPTY_CSP_DIRECTIVE',
    EmptyCspValue = 'EMPTY_CSP_VALUE',
    EmptyDnsList = 'EMPTY_DNS_LIST',
    EmptyDomainList = 'EMPTY_DOMAIN_LIST',
    EmptyMethodList = 'EMPTY_METHOD_LIST',
    EmptyPermissionsValue = 'EMPTY_PERMISSIONS_VALUE',
    EmptyReferrerPolicyValue = 'EMPTY_REFERRER_POLICY_VALUE',
    EmptyRegexp = 'EMPTY_REGEXP',
    EmptyStealthOptionList = 'EMPTY_STEALTH_OPTION_LIST',
    EmptyUrl = 'EMPTY_URL',
    ForbiddenCspDirective = 'FORBIDDEN_CSP_DIRECTIVE',
    InvalidAppListValues = 'INVALID_APP_LIST_VALUES',
    InvalidCspDirectives = 'INVALID_CSP_DIRECTIVES',
    InvalidDnsListValues = 'INVALID_DNS_LIST_VALUES',
    InvalidDnsRewrite = 'INVALID_DNS_REWRITE',
    InvalidDomainListValues = 'INVALID_DOMAIN_LIST_VALUES',
    InvalidMethodListValues = 'INVALID_METHOD_LIST_VALUES',
    InvalidPermissionsValue = 'INVALID_PERMISSIONS_VALUE',
    InvalidReferrerPolicyDirective = 'INVALID_REFERRER_POLICY_DIRECTIVE',
    InvalidRegexp = 'INVALID_REGEXP',
    InvalidRemoveParam = 'INVALID_REMOVE_PARAM',
    InvalidRemoveParamEncoding = 'INVALID_REMOVE_PARAM_ENCODING',
    InvalidStealthOptionListValues = 'INVALID_STEALTH_OPTION_LIST_VALUES',
    InvalidUrl = 'INVALID_URL',
    InvalidUrlTransformFlags = 'INVALID_URL_TRANSFORM_FLAGS',
    InvalidUrlTransformStage = 'INVALID_URL_TRANSFORM_STAGE',
    MethodListParseError = 'METHOD_LIST_PARSE_ERROR',
    MixedMethodNegations = 'MIXED_METHOD_NEGATIONS',
    NegatedDomainValues = 'NEGATED_DOMAIN_VALUES',
    NegatedStealthOptionValues = 'NEGATED_STEALTH_OPTION_VALUES',
    NoCspDirectives = 'NO_CSP_DIRECTIVES',
    RepeatedDnsTypes = 'REPEATED_DNS_TYPES',
    StealthOptionListParseError = 'STEALTH_OPTION_LIST_PARSE_ERROR',
}

/**
 * Problems of the value of `$dnsrewrite`, in the `message` data of {@link ValueIssueId.InvalidDnsRewrite}.
 */
export enum DnsRewriteProblem {
    InvalidRecord = 'Invalid record',
    InvalidRecordType = 'Invalid record type',
    InvalidResponseCode = 'Invalid response code',
    WrongNumberOfParts = 'Wrong number of parts',
}

/**
 * Problems of a policy in `$permissions`, in the `message` data of {@link ValueIssueId.InvalidPermissionsValue}.
 */
export enum PermissionsProblem {
    EmptyPermission = 'Empty permission',
    InvalidAllowlist = 'Invalid allowlist format',
    InvalidDirective = 'Invalid permission directive',
    InvalidOrigin = 'Invalid origin URL',
    OriginQuotes = 'Double quotes should be used for origins',
    UnescapedComma = 'Unescaped comma in permission',
}
