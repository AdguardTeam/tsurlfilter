/**
 * Parser options for every performance measurement of the current parser.
 *
 * Input selection and timed loops must parse with the same options. Otherwise a
 * report describes lines that were selected for a different parser setup.
 */
export const MEASUREMENT_PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};
