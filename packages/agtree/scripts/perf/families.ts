/**
 * Complete benchmark family and overlay taxonomy.
 */
export enum BenchmarkFamily {
    All = 'all',
    Empty = 'empty',
    Comment = 'comment',
    Metadata = 'metadata',
    ConfigComment = 'config-comment',
    Hint = 'hint',
    Preprocessor = 'preprocessor',
    Agent = 'agent',
    Invalid = 'invalid',
    NetworkPlain = 'net.plain',
    NetworkModifier1 = 'net.mod1',
    NetworkModifier2To3 = 'net.mod2-3',
    NetworkModifier4Plus = 'net.mod4+',
    NetworkException = 'net.exception',
    NetworkRegex = 'net.regex',
    NetworkHost = 'net.host',
    CosmeticElementHidingGeneric = 'cos.ehide.generic',
    CosmeticElementHidingSpecific = 'cos.ehide.specific',
    CosmeticElementHidingExtended = 'cos.ehide.ext',
    CosmeticElementHidingException = 'cos.ehide.exception',
    CosmeticCss = 'cos.css',
    CosmeticHtml = 'cos.html',
    CosmeticJs = 'cos.js',
    ScriptletAdg = 'scr.adg',
    ScriptletUbo = 'scr.ubo',
    ScriptletAbp = 'scr.abp',
    ScriptletException = 'scr.exception',
    NetworkDomains10 = 'ov.net.domains>=10',
    NetworkRegexValue = 'ov.net.regex-value',
    NetworkRedirect = 'ov.net.redirect',
    NetworkCsp = 'ov.net.csp',
    NetworkRemoveparam = 'ov.net.removeparam',
    NetworkReplace = 'ov.net.replace',
    NetworkEscapedDelimiter = 'ov.net.escaped-delim',
    NetworkRegexDomain = 'ov.net.regex-domain',
    CosmeticDomains10 = 'ov.cos.domains>=10',
    CosmeticComplexSelector = 'ov.cos.complex-selector',
    CosmeticModifiers = 'ov.cos.modifiers',
    ScriptletArguments0 = 'ov.scr.args0',
    ScriptletArguments4 = 'ov.scr.args4+',
    ScriptletQuoted = 'ov.scr.quoted',
    ScriptletEscaped = 'ov.scr.escaped',
    ScriptletTrusted = 'ov.scr.trusted',
    Long512 = 'ov.long>=512',
    Long4096 = 'ov.long>=4096',
    NonAscii = 'ov.non-ascii',
    InCondition = 'ov.in-condition',
    Hinted = 'ov.hinted',
}

/**
 * Mutually exclusive rule families.
 */
export const BENCHMARK_PRIMARY_FAMILIES = [
    BenchmarkFamily.Empty,
    BenchmarkFamily.Comment,
    BenchmarkFamily.Metadata,
    BenchmarkFamily.ConfigComment,
    BenchmarkFamily.Hint,
    BenchmarkFamily.Preprocessor,
    BenchmarkFamily.Agent,
    BenchmarkFamily.Invalid,
    BenchmarkFamily.NetworkPlain,
    BenchmarkFamily.NetworkModifier1,
    BenchmarkFamily.NetworkModifier2To3,
    BenchmarkFamily.NetworkModifier4Plus,
    BenchmarkFamily.NetworkException,
    BenchmarkFamily.NetworkRegex,
    BenchmarkFamily.NetworkHost,
    BenchmarkFamily.CosmeticElementHidingGeneric,
    BenchmarkFamily.CosmeticElementHidingSpecific,
    BenchmarkFamily.CosmeticElementHidingExtended,
    BenchmarkFamily.CosmeticElementHidingException,
    BenchmarkFamily.CosmeticCss,
    BenchmarkFamily.CosmeticHtml,
    BenchmarkFamily.CosmeticJs,
    BenchmarkFamily.ScriptletAdg,
    BenchmarkFamily.ScriptletUbo,
    BenchmarkFamily.ScriptletAbp,
    BenchmarkFamily.ScriptletException,
] as const;

/**
 * Non-exclusive workload overlays.
 */
export const BENCHMARK_OVERLAY_FAMILIES = [
    BenchmarkFamily.NetworkDomains10,
    BenchmarkFamily.NetworkRegexValue,
    BenchmarkFamily.NetworkRedirect,
    BenchmarkFamily.NetworkCsp,
    BenchmarkFamily.NetworkRemoveparam,
    BenchmarkFamily.NetworkReplace,
    BenchmarkFamily.NetworkEscapedDelimiter,
    BenchmarkFamily.NetworkRegexDomain,
    BenchmarkFamily.CosmeticDomains10,
    BenchmarkFamily.CosmeticComplexSelector,
    BenchmarkFamily.CosmeticModifiers,
    BenchmarkFamily.ScriptletArguments0,
    BenchmarkFamily.ScriptletArguments4,
    BenchmarkFamily.ScriptletQuoted,
    BenchmarkFamily.ScriptletEscaped,
    BenchmarkFamily.ScriptletTrusted,
    BenchmarkFamily.Long512,
    BenchmarkFamily.Long4096,
    BenchmarkFamily.NonAscii,
    BenchmarkFamily.InCondition,
    BenchmarkFamily.Hinted,
] as const;

/**
 * Every frozen dataset in stable manifest order.
 */
export const BENCHMARK_DATASET_FAMILIES = [
    ...BENCHMARK_PRIMARY_FAMILIES,
    ...BENCHMARK_OVERLAY_FAMILIES,
] as const;

/**
 * Coarse classes shared by independent classifiers.
 */
export enum CoarseFamily {
    Empty = 'empty',
    Comment = 'comment',
    Network = 'network',
    Hide = 'hide',
    Css = 'css',
    Html = 'html',
    Js = 'js',
    Scriptlet = 'scriptlet',
    Invalid = 'invalid',
}

/**
 * Family and overlays returned by one classifier.
 */
export interface FamilyClassification {
    /**
     * Coarse class used for tie validation.
     */
    coarse: CoarseFamily;

    /**
     * Candidate primary family.
     */
    family: BenchmarkFamily;

    /**
     * Candidate overlays.
     */
    overlays: BenchmarkFamily[];
}

/**
 * UBO evidence used only for network regex ties.
 */
export interface UboFamilyClassification {
    /**
     * Coarse uBO rule class.
     */
    coarse: CoarseFamily;

    /**
     * Whether uBO recognized a regular-expression network pattern.
     */
    regex: boolean;
}

/**
 * Consensus membership for one source line.
 */
export interface ConsensusClassification {
    /**
     * Accepted primary family, or null for a disputed line.
     */
    family: BenchmarkFamily | null;

    /**
     * Classifier disagreement detail, or null after consensus.
     */
    disputed: string | null;

    /**
     * Overlays accepted by both classifiers.
     */
    overlays: BenchmarkFamily[];

    /**
     * Overlays rejected because the classifiers disagree.
     */
    overlayDisputed: BenchmarkFamily[];
}

/**
 * Returns the coarse class for a primary family.
 *
 * @param family Primary family.
 *
 * @returns Shared coarse class.
 */
function coarseOf(family: BenchmarkFamily): CoarseFamily {
    if (family === BenchmarkFamily.Empty) {
        return CoarseFamily.Empty;
    }
    if ([
        BenchmarkFamily.Comment,
        BenchmarkFamily.Metadata,
        BenchmarkFamily.ConfigComment,
        BenchmarkFamily.Hint,
        BenchmarkFamily.Preprocessor,
        BenchmarkFamily.Agent,
    ].includes(family)) {
        return CoarseFamily.Comment;
    }
    if (family.startsWith('net.')) {
        return CoarseFamily.Network;
    }
    if (family.startsWith('cos.ehide')) {
        return CoarseFamily.Hide;
    }
    if (family.startsWith('scr.')) {
        return CoarseFamily.Scriptlet;
    }
    if (family === BenchmarkFamily.CosmeticCss) {
        return CoarseFamily.Css;
    }
    if (family === BenchmarkFamily.CosmeticHtml) {
        return CoarseFamily.Html;
    }
    if (family === BenchmarkFamily.CosmeticJs) {
        return CoarseFamily.Js;
    }
    return CoarseFamily.Invalid;
}

/**
 * Consensus family and overlay membership.
 */
export class ConsensusClassifier {
    /**
     * Resolves one line without forcing a disputed classification.
     *
     * @param agtree AGTree classification.
     * @param heuristic Independent regex classification.
     * @param ubo Optional uBO classification for a network regex tie.
     *
     * @returns Accepted family and overlays, or disputed detail.
     */
    public static resolve(
        agtree: FamilyClassification,
        heuristic: FamilyClassification,
        ubo?: UboFamilyClassification,
    ): ConsensusClassification {
        let family: BenchmarkFamily | null = null;
        let disputed: string | null = null;
        if (agtree.family === heuristic.family) {
            family = agtree.family;
        } else if (agtree.coarse === CoarseFamily.Network
            && heuristic.coarse === CoarseFamily.Network
            && (agtree.family === BenchmarkFamily.NetworkRegex
                || heuristic.family === BenchmarkFamily.NetworkRegex)
            && ubo?.coarse === CoarseFamily.Network) {
            if (ubo.regex) {
                family = BenchmarkFamily.NetworkRegex;
            } else {
                family = agtree.family === BenchmarkFamily.NetworkRegex ? heuristic.family : agtree.family;
            }
        } else {
            disputed = `${agtree.family}|${heuristic.family}`;
        }
        if (family === null) {
            return {
                family,
                disputed,
                overlays: [],
                overlayDisputed: [],
            };
        }
        const agtreeOverlays = new Set(agtree.overlays);
        const heuristicOverlays = new Set(heuristic.overlays);
        const candidates = [...new Set([...agtree.overlays, ...heuristic.overlays])];
        return {
            family,
            disputed,
            overlays: BENCHMARK_OVERLAY_FAMILIES.filter((overlay) => (
                agtreeOverlays.has(overlay) && heuristicOverlays.has(overlay)
            )),
            overlayDisputed: candidates.filter((overlay) => (
                agtreeOverlays.has(overlay) !== heuristicOverlays.has(overlay)
            )),
        };
    }

    /**
     * Maps a family to its coarse comparison class.
     *
     * @param family Primary family.
     *
     * @returns Shared coarse class.
     */
    public static coarseOf(family: BenchmarkFamily): CoarseFamily {
        return coarseOf(family);
    }
}
