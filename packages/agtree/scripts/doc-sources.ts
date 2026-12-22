import {
    AnchorStyle,
    DocDialect,
    ExampleRole,
    ParseVerdict,
    type RemoteSource,
} from './doc-example-types';

const KB_REVISION = '832f402813c0390fee2cfe31fe04c48893061897';
const UBO_REVISION = 'ddb461b39f3ee5eb31d6e502790fd9a5a35e9ee2';
const SCRIPTLETS_REVISION = 'c2a53d45332b2cd470e14ff97a28a41a4a3d5230';
const ADGUARD_LICENCE = 'AdGuard-owned documentation; internal excerpt approval.';
const THIRD_PARTY_LICENCE = 'No documentation licence granted; owner-approved short rule excerpts only.';

const KB_PATH = 'docs/general/ad-filtering/create-own-filters.md';
const UBO_RAW = 'https://raw.githubusercontent.com/wiki/gorhill/uBlock';
const UBO_GIT = {
    gitRepository: 'https://github.com/gorhill/uBlock.wiki.git',
    gitRevision: UBO_REVISION,
};
const SCRIPTLETS_RAW = 'https://raw.githubusercontent.com/AdguardTeam/Scriptlets';
const WEB_ARCHIVE = 'https://web.archive.org/web';

/**
 * Upstream does not close the code fence before this line. The extractor recovers here.
 */
const TSCR_UNCLOSED_FENCE = { anchor: 'trusted-set-cookie', text: '1. Set cookie with domain' };

/**
 * Returns source descriptors for the eleven pinned documents.
 *
 * @returns Source descriptors.
 */
export function documentationSources(): RemoteSource[] {
    return [
        {
            id: 'KB',
            url: 'https://adguard.com/kb/general/ad-filtering/create-own-filters/',
            revision: `KnowledgeBase@${KB_REVISION}`,
            dialect: DocDialect.AdGuard,
            licence: ADGUARD_LICENCE,
            anchorStyle: AnchorStyle.ExplicitOrDocusaurus,
            pinnedRawUrl: `https://raw.githubusercontent.com/AdguardTeam/KnowledgeBase/${KB_REVISION}/${KB_PATH}`,
            latestRawUrl: `https://raw.githubusercontent.com/AdguardTeam/KnowledgeBase/master/${KB_PATH}`,
        },
        {
            id: 'UBO',
            ...UBO_GIT,
            gitPath: 'Static-filter-syntax.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Static-filter-syntax',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: DocDialect.Ubo,
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: AnchorStyle.GitHub,
            pinnedRawUrl: `${UBO_RAW}/${UBO_REVISION}/Static-filter-syntax.md`,
            latestRawUrl: `${UBO_RAW}/master/Static-filter-syntax.md`,
        },
        {
            id: 'PCF',
            ...UBO_GIT,
            gitPath: 'Procedural-cosmetic-filters.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: DocDialect.Ubo,
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: AnchorStyle.GitHub,
            pinnedRawUrl: `${UBO_RAW}/${UBO_REVISION}/Procedural-cosmetic-filters.md`,
            latestRawUrl: `${UBO_RAW}/master/Procedural-cosmetic-filters.md`,
        },
        {
            id: 'RES',
            ...UBO_GIT,
            gitPath: 'Resources-Library.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Resources-Library',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: DocDialect.Ubo,
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: AnchorStyle.GitHub,
            pinnedRawUrl: `${UBO_RAW}/${UBO_REVISION}/Resources-Library.md`,
            latestRawUrl: `${UBO_RAW}/master/Resources-Library.md`,
        },
        ...[
            ['SCR', 'about-scriptlets', 'about-scriptlets.md'],
            ['TSCR', 'about-trusted-scriptlets', 'about-trusted-scriptlets.md'],
            ['RED', 'about-redirects', 'about-redirects.md'],
            ['SCT', 'compatibility-table', 'compatibility-table.md'],
        ].map(([id, page, file]) => ({
            id,
            url: `https://github.com/AdguardTeam/Scriptlets/blob/master/wiki/${page}.md`,
            revision: `Scriptlets@${SCRIPTLETS_REVISION}`,
            dialect: DocDialect.AdGuard,
            licence: ADGUARD_LICENCE,
            anchorStyle: AnchorStyle.GitHub,
            pinnedRawUrl: `${SCRIPTLETS_RAW}/${SCRIPTLETS_REVISION}/wiki/${file}`,
            latestRawUrl: `${SCRIPTLETS_RAW}/master/wiki/${file}`,
            ...(id === 'TSCR' ? { acceptedDesyncs: [TSCR_UNCLOSED_FENCE] } : {}),
            ...(id === 'SCT' ? {
                manualExamples: ['json-edit', 'json-edit-fetch-response', 'json-edit-xhr-response'].map((text) => ({
                    text,
                    anchor: 'scriptlets',
                    role: ExampleRole.DocError,
                    expect: { parse: ParseVerdict.Ok, type: 'NetworkRule' },
                    reason: `The compatibility table links ${text} to an anchor missing from about-scriptlets.`,
                })),
            } : {}),
        })),
        ...[
            {
                id: 'ABP',
                url: 'https://help.adblockplus.org/adblock-plus-help-center/how-to-write-filters',
                sha: '85c623c52fda240080fe94c226e77ab86b64136d34166eeb411c17944fdd6a05',
                archived: '20261208105958',
            },
            {
                id: 'ABPS',
                url: 'https://help.adblockplus.org/adblock-plus-help-center/snippet-filters-tutorial',
                sha: '46ce560b5b08e7bfa728fada3ea5c9270fc4452f01021de4038d60ed7a403004',
                archived: '20261207134357',
            },
            {
                id: 'ABPO',
                url: 'https://developers.eyeo.com/snippets-overview',
                sha: '89a8d727a5091852dc9f96dba3531781017786a315e25bc842c4b0428941e612',
                // The Web Archive has only older versions of this page, so its pin is the live page.
                archived: undefined,
            },
        ].map((source) => ({
            id: source.id,
            url: source.url,
            revision: `fetched 2026-12-15 (sha256:${source.sha})`,
            dialect: DocDialect.Abp,
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: AnchorStyle.Explicit,
            pinnedRawUrl: source.archived ? `${WEB_ARCHIVE}/${source.archived}id_/${source.url}` : source.url,
            latestRawUrl: source.url,
            format: 'html' as const,
        })),
    ];
}
