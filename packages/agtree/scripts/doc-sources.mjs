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

/**
 * Returns source descriptors for the eleven pinned documents.
 *
 * @returns {object[]} Source descriptors.
 */
export function documentationSources() {
    return [
        {
            id: 'KB',
            url: 'https://adguard.com/kb/general/ad-filtering/create-own-filters/',
            revision: `KnowledgeBase@${KB_REVISION}`,
            dialect: 'adg',
            licence: ADGUARD_LICENCE,
            anchorStyle: 'explicit-or-docusaurus',
            pinnedRawUrl: `https://raw.githubusercontent.com/AdguardTeam/KnowledgeBase/${KB_REVISION}/${KB_PATH}`,
            latestRawUrl: `https://raw.githubusercontent.com/AdguardTeam/KnowledgeBase/master/${KB_PATH}`,
        },
        {
            id: 'UBO',
            ...UBO_GIT,
            gitPath: 'Static-filter-syntax.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Static-filter-syntax',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: 'ubo',
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: 'github',
            pinnedRawUrl: `${UBO_RAW}/${UBO_REVISION}/Static-filter-syntax.md`,
            latestRawUrl: `${UBO_RAW}/master/Static-filter-syntax.md`,
        },
        {
            id: 'PCF',
            ...UBO_GIT,
            gitPath: 'Procedural-cosmetic-filters.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: 'ubo',
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: 'github',
            pinnedRawUrl: `${UBO_RAW}/${UBO_REVISION}/Procedural-cosmetic-filters.md`,
            latestRawUrl: `${UBO_RAW}/master/Procedural-cosmetic-filters.md`,
        },
        {
            id: 'RES',
            ...UBO_GIT,
            gitPath: 'Resources-Library.md',
            url: 'https://github.com/gorhill/uBlock/wiki/Resources-Library',
            revision: `uBlock.wiki@${UBO_REVISION}`,
            dialect: 'ubo',
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: 'github',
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
            dialect: 'adg',
            licence: ADGUARD_LICENCE,
            anchorStyle: 'github',
            pinnedRawUrl: `${SCRIPTLETS_RAW}/${SCRIPTLETS_REVISION}/wiki/${file}`,
            latestRawUrl: `${SCRIPTLETS_RAW}/master/wiki/${file}`,
            ...(id === 'TSCR' ? { acceptedDesyncs: [2091] } : {}),
            ...(id === 'SCT' ? {
                manualExamples: ['json-edit', 'json-edit-fetch-response', 'json-edit-xhr-response'].map((text) => ({
                    text,
                    anchor: 'scriptlets',
                    role: 'doc-error',
                    expect: { parse: 'ok', type: 'NetworkRule' },
                    reason: `The compatibility table links ${text} to an anchor that about-scriptlets does not contain.`,
                })),
            } : {}),
        })),
        ...[
            {
                id: 'ABP',
                page: 'how-to-write-filters',
                url: 'https://help.adblockplus.org/adblock-plus-help-center/how-to-write-filters',
                sha: '85c623c52fda240080fe94c226e77ab86b64136d34166eeb411c17944fdd6a05',
            },
            {
                id: 'ABPS',
                page: 'snippet-filters-tutorial',
                url: 'https://help.adblockplus.org/adblock-plus-help-center/snippet-filters-tutorial',
                sha: '46ce560b5b08e7bfa728fada3ea5c9270fc4452f01021de4038d60ed7a403004',
            },
            {
                id: 'ABPO',
                page: 'snippets-overview',
                url: 'https://developers.eyeo.com/snippets-overview',
                sha: '89a8d727a5091852dc9f96dba3531781017786a315e25bc842c4b0428941e612',
            },
        ].map((source) => ({
            id: source.id,
            url: source.url,
            revision: `fetched 2026-12-15 (sha256:${source.sha})`,
            dialect: 'abp',
            licence: THIRD_PARTY_LICENCE,
            anchorStyle: 'explicit',
            pinnedRawUrl: source.url,
            latestRawUrl: source.url,
            format: 'html',
        })),
    ];
}
