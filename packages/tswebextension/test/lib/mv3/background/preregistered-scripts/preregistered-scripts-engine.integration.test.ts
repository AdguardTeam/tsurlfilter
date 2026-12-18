import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { Filter } from '@adguard/dnr-converter';
import { CosmeticOption, FilterList } from '@adguard/tsurlfilter';

import { USER_FILTER_ID } from '../../../../../src/lib/common/constants';
import { appContext } from '../../../../../src/lib/mv3/background/app-context';
import {
    type ContentScriptDescriptor,
    ContentScriptManager,
} from '../../../../../src/lib/mv3/background/content-script-manager';
import { engineApi } from '../../../../../src/lib/mv3/background/engine-api';
import FiltersApi from '../../../../../src/lib/mv3/background/filters-api';
import { getRuleFilename } from '../../../../../src/lib/mv3/background/preregistered-scripts/hasher';
import {
    getHostnameScriptRules,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/hostname-rule-resolver';
import { clearManifestCache } from '../../../../../src/lib/mv3/background/preregistered-scripts/manifest-reader';
import {
    PreregisteredScriptsService,
} from '../../../../../src/lib/mv3/background/preregistered-scripts/preregistered-scripts-service';

const FILTER_ID = 1;
const HOST = 'example.org';
const SCRIPTS_PATH = 'filters/preregistered-scripts';

describe('PreregisteredScriptsService with the real engine', () => {
    afterEach(() => {
        engineApi.stopEngine();
        clearManifestCache();
        appContext.preregisteredScriptRules = undefined;
        appContext.preregisteredScriptRulesAtBoot = undefined;
        appContext.preregisteredScriptRulesAtBootFailed = undefined;
        appContext.preregisteredScripts = undefined;
        appContext.preregisteredScriptsKey = undefined;
        appContext.preregisteredScriptsRegistered = undefined;
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it.each([
        {
            name: '$path scriptlet',
            rule: "example.org#%#//scriptlet('set-cookie', 'name', 'value')",
            exception: "[$domain=example.org,path=/embed]#@%#//scriptlet('set-cookie', 'name', 'value')",
            checkScopedMatching: true,
        },
        {
            name: '$path JS',
            rule: 'example.org#%#window.testFlag=1',
            exception: '[$domain=example.org,path=/embed]#@%#window.testFlag=1',
            checkScopedMatching: true,
        },
        {
            name: '$url scriptlet',
            rule: "example.org#%#//scriptlet('set-cookie', 'name', 'value')",
            exception: "[$url=/embed/]#@%#//scriptlet('set-cookie')",
            checkScopedMatching: false,
        },
        {
            name: '$url JS',
            rule: 'example.org#%#window.testFlag=1',
            exception: '[$url=/embed/]#@%#window.testFlag=1',
            checkScopedMatching: true,
        },
    ])('clears stale registrations when a $name exception cancels the only local rule', async ({
        rule,
        exception,
        checkScopedMatching,
    }) => {
        vi.spyOn(FiltersApi, 'loadFilterContent').mockResolvedValue(
            new FilterList(rule, FILTER_ID, FilterList.createEmptyConversionData()),
        );

        /**
         * Starts the engine with the local rule and supplied user rules.
         *
         * @param userRules User filter content.
         */
        const startEngine = async (userRules: string): Promise<void> => {
            await engineApi.startEngine({
                localFilters: [new Filter(FILTER_ID, async () => rule)],
                remoteFilters: [],
                userRulesFilter: new Filter(USER_FILTER_ID, async () => userRules),
                allowlistRulesList: null,
                verbose: false,
            });
        };

        const staleHash = '0123456789abcdef';
        const staleCoverage = new Map([[HOST, new Set([staleHash])]]);
        let registrations: ContentScriptDescriptor[] = [{
            id: HOST,
            js: [`${SCRIPTS_PATH}/${getRuleFilename(staleHash)}`],
        }];
        appContext.preregisteredScriptRules = staleCoverage;
        const sync = vi.spyOn(ContentScriptManager, 'sync').mockImplementation(async (_namespace, scripts) => {
            registrations = scripts;
            return { errors: [], failedScriptIds: [] };
        });
        vi.stubGlobal('chrome', {
            ...chrome,
            runtime: { ...chrome.runtime, getURL: (path: string): string => `chrome-extension://test/${path}` },
        });
        const fetchManifest = vi.fn(async () => ({ ok: false, status: 404 }));
        vi.stubGlobal('fetch', fetchManifest);

        await startEngine('');
        expect(getHostnameScriptRules(HOST)).toHaveLength(1);
        const failed = await PreregisteredScriptsService.sync(true, [HOST], SCRIPTS_PATH);
        expect(fetchManifest).toHaveBeenCalledOnce();
        expect(sync).not.toHaveBeenCalled();
        expect(failed).toEqual(staleCoverage);
        expect(registrations).toHaveLength(1);

        // A fresh read would still get 404; the empty plan must not request it.
        clearManifestCache();
        await startEngine(exception);
        if (checkScopedMatching) {
            // Exercise normal dynamic matching without ignoring exception URL conditions.
            expect(engineApi.getCosmeticResult(`https://${HOST}/embed`, CosmeticOption.CosmeticOptionJS)
                .getScriptRules()).toHaveLength(0);
            expect(engineApi.getCosmeticResult(`https://${HOST}/watch`, CosmeticOption.CosmeticOptionJS)
                .getScriptRules()).toHaveLength(1);

            const candidates = getHostnameScriptRules(HOST);
            expect(candidates).toHaveLength(1);
            expect(engineApi.isCosmeticRuleAllowlisted(HOST, candidates[0])).toBe(false);
            expect(engineApi.isCosmeticRuleAllowlisted(HOST, candidates[0], {
                ignoreExceptionUrlConditions: true,
            })).toBe(true);
        } else {
            // The engine handles a generic name-only $url scriptlet exception
            // before the service receives the root request's candidate rules.
            expect(getHostnameScriptRules(HOST)).toHaveLength(0);
        }

        const result = await PreregisteredScriptsService.sync(true, [HOST], SCRIPTS_PATH);

        expect(fetchManifest).toHaveBeenCalledOnce();
        expect(sync).toHaveBeenCalledExactlyOnceWith('preregistered', []);
        expect(registrations).toEqual([]);
        expect(result).toEqual(new Map());
        expect(appContext.preregisteredScriptRules).toEqual(new Map());
        expect(appContext.preregisteredScriptsRegistered).toBe(false);
    });
});
