import browser from 'webextension-polyfill';

import {
    extractRulesetId,
    Filter,
    getRulesetId,
    type IFilter,
    type IRulesetWithSourceMap,
    type LimitationError,
    METADATA_RULESET_ID,
    RULESET_NAME_PREFIX,
} from '@adguard/dnr-converter';
import { LogLevel } from '@adguard/logger';
import { FilterList } from '@adguard/tsurlfilter';

import { type AppInterface, type MessageHandler } from '../../common/app';
import { type RegistrationResult } from '../../common/canvas-protection/contracts';
import { CanvasProtectionController } from '../../common/canvas-protection/controller';
import { CanvasProtectionRegistration } from '../../common/canvas-protection/registration';
import { CollectHitStatsNotifier, isCollectStatsEnabledForDocument } from '../../common/collect-hit-stats';
import { ALLOWLIST_FILTER_ID, BLOCKING_TRUSTED_FILTER_ID } from '../../common/constants';
import { defaultFilteringLog } from '../../common/filtering-log';
import { logger, stringifyObjectWithoutKeys } from '../../common/utils/logger';
import { type FailedEnableRulesetsError } from '../errors/failed-enable-rulesets-error';
import { tabsApi } from '../tabs/tabs-api';
import { TabsCosmeticInjector } from '../tabs/tabs-cosmetic-injector';

import { AllowlistApi, allowlistApi } from './allowlist-api';
import { appContext } from './app-context';
import { assistant, Assistant } from './assistant';
import { ChromiumCanvasRegistration } from './canvas-registration';
import { type ConfigurationMV3, type ConfigurationMV3Context, configurationMV3Validator } from './configuration';
import { type ContentScriptDescriptor, ContentScriptManager, type SyncScriptsResult } from './content-script-manager';
import { CspRulesManager, type CspRulesResult } from './csp-rules-manager';
import { declarativeFilteringLog } from './declarative-filtering-log';
import DynamicRulesApi, { type ConversionResult, type DynamicRulesCounts } from './dynamic-rules-api';
import { withDynamicRulesRollback } from './dynamic-rules-rollback';
import { engineApi } from './engine-api';
import { extSessionStorage } from './ext-session-storage';
import FiltersApi, { type UpdateStaticFiltersResult } from './filters-api';
import { mergeLimitations } from './limitations';
import { MessagesApi } from './messages-api';
import { PreregisteredScriptsService } from './preregistered-scripts/preregistered-scripts-service';
import { RequestEvents } from './request/events/request-events';
import { RulesetsLoaderApi } from './rulesets-loader-api';
import { CspService } from './services/csp-service';
import { documentBlockingService } from './services/document-blocking-service';
import { type LocalScriptFunctionData, localScriptRulesService } from './services/local-script-rules-service';
import { removeParamInjectionService } from './services/remove-param-injection-service';
import { type StealthConfigurationResult, StealthService } from './services/stealth-service';
import { SessionRulesApi } from './session-rules-api';
import { type ITrustedFilter } from './trusted-filter';
import { WebRequestApi } from './web-request-api';

type ConfigurationResult = {
    staticFiltersStatus: UpdateStaticFiltersResult;

    /**
     * Static rule sets of the filters enabled in the browser.
     */
    staticFilters: IRulesetWithSourceMap[];

    /**
     * Creates the static rule set of the filter that is not enabled in the
     * browser, e.g. to read its rule counter for the rules limits checks.
     *
     * The rule set is created on demand, because creating a rule set for the
     * first time requires runtime filter list preparation, which is too
     * expensive for the startup path. Call it after the configuration is
     * applied. Repeated calls for the same filter share the pending creation.
     * A failed creation is not cached, so a later call retries it.
     *
     * @param filterId Filter id.
     *
     * @returns Promise resolved with the rule set, or `undefined` if the
     * filter is enabled in the browser or its rule set failed to be created.
     */
    loadDisabledStaticFilter: (filterId: number) => Promise<IRulesetWithSourceMap | undefined>;

    /**
     * Creates the static rule sets of the filters that are not enabled in the
     * browser, e.g. to read their rule counters for the rules limits checks.
     *
     * The rule sets are created on demand and one at a time, because creating
     * a rule set for the first time requires runtime filter list preparation,
     * which is too expensive for the startup path. Call it after the
     * configuration is applied. Repeated calls return the same promise, and
     * rule sets that fail to be created are logged and skipped.
     */
    loadDisabledStaticFilters: () => Promise<IRulesetWithSourceMap[]>;

    /**
     * Session rules result.
     */
    sessionRules?: {
        /**
         * Limitations of session rules omitted due to the browser quotas.
         */
        limitations: LimitationError[];
    };

    /**
     * Rebuilt CSP rules result.
     *
     * `errors` collects conversion errors of CSP rules from built-in filters.
     * Errors of user rules are reported in `dynamicRules.errors`, so the two
     * channels stay disjoint.
     */
    cspRules?: Pick<CspRulesResult, 'errors'>;

    /**
     * Dynamic rules conversion result.
     *
     * `counts` are the final counts of dynamic rules that fit the quotas:
     * rebuilt CSP rules are already included. `limitations` are the
     * limitations of the dynamic scope only, session rules report theirs in
     * `sessionRules.limitations`.
     */
    dynamicRules?: ConversionResult & {
        counts: DynamicRulesCounts;
    };
    stealthResult?: StealthConfigurationResult;
    canvasProtection?: RegistrationResult;
};

/**
 * Static rule sets split by their state in the browser.
 */
type StaticRulesets = {
    /**
     * Rule sets enabled in the browser, created immediately.
     */
    enabled: IRulesetWithSourceMap[];

    /**
     * Lazily creates the rule set of a filter not enabled in the browser.
     */
    loadDisabledFilter: (filterId: number) => Promise<IRulesetWithSourceMap | undefined>;

    /**
     * Lazily creates the rule sets not enabled in the browser.
     */
    loadDisabled: () => Promise<IRulesetWithSourceMap[]>;
};

/**
 * Resolves with no rule set, used when filtering is disabled and no rule sets
 * are created.
 *
 * @returns Promise resolved with `undefined`.
 */
const loadNoRuleset = async (): Promise<IRulesetWithSourceMap | undefined> => undefined;

/**
 * Resolves with no rule sets, used when filtering is disabled and no rule
 * sets are created.
 *
 * @returns Promise resolved with an empty list.
 */
const loadNoRulesets = async (): Promise<IRulesetWithSourceMap[]> => [];

type FiltersUpdateInfo = {
    staticFilters: IFilter[];
    customFilters: ITrustedFilter[];
    filtersIdsToEnable: number[];
    filtersIdsToDisable: number[];
};

// Reexport types
export type {
    ConfigurationResult,
    ContentScriptDescriptor,
    ConversionResult,
    FailedEnableRulesetsError,
    SyncScriptsResult,
};

/**
 * The TsWebExtension class is a facade for working with the Chrome
 * declarativeNetRequest module: enabling/disabling static filters,
 * adding/editing/deleting custom filters or custom rules,
 * starting/stopping declarative filtering log.
 */
export class TsWebExtension implements AppInterface<
    ConfigurationMV3,
    ConfigurationMV3Context,
    ConfigurationResult
> {
    /**
     * Fires on filtering log event.
     */
    onFilteringLogEvent = defaultFilteringLog.onLogEvent;

    /**
     * Fires when a rule has been created from the helper.
     */
    onAssistantCreateRule = Assistant.onCreateRule;

    /**
     * This is where the configuration is stored, excluding "heavy" fields:
     * the contents of filters, custom rules and the allowlist.
     *
     * @returns Configuration context.
     */
    // eslint-disable-next-line class-methods-use-this
    public get configuration(): ConfigurationMV3Context | undefined {
        return appContext.configuration;
    }

    /**
     * Sets app configuration context.
     *
     * @param value Status value.
     */
    // eslint-disable-next-line class-methods-use-this
    public set configuration(value: ConfigurationMV3Context) {
        appContext.configuration = value;
    }

    /**
     * Whether filtering is enabled or not.
     */
    isStarted = false;

    /**
     * Owns browser registration acknowledgment and current-session code generation.
     */
    private readonly canvasProtection = new CanvasProtectionController(
        new CanvasProtectionRegistration(new ChromiumCanvasRegistration(), appContext),
        () => (appContext.isStorageInitialized ? this.configuration : undefined),
        () => ({ ruleTexts: engineApi.getDocumentOrStealthExceptionRuleTexts(), allowlist: allowlistApi }),
    );

    /**
     * Stores the initialize promise to prevent multiple initialize calls when
     * a large number of messages are received when the service worker
     * starts or wakes up.
     */
    private startPromise: Promise<ConfigurationResult> | undefined;

    /**
     * Web accessible resources path in the result bundle
     * relative to the root dir. Should start with leading slash '/'.
     */
    private readonly webAccessibleResourcesPath: string | undefined;

    /**
     * Creates new {@link TsWebExtension} class.
     *
     * @see {@link TsWebExtension.webAccessibleResourcesPath} for details.
     *
     * @param webAccessibleResourcesPath Path to resources.
     */
    constructor(webAccessibleResourcesPath?: string) {
        this.webAccessibleResourcesPath = webAccessibleResourcesPath;
    }

    /**
     * Starts the configuration process, keeping the promise to prevent multiple
     * initialize calls, and executes scripts after configuration.
     *
     * @param config {@link ConfigurationMV3} Configuration object which contains all
     * needed information to start.
     *
     * @returns Promise resolved with result of configuration
     * {@link ConfigurationResult}.
     */
    private async innerStart(config: ConfigurationMV3): Promise<ConfigurationResult> {
        logger.trace('[tsweb.TsWebExtension.innerStart]: start');

        if (!appContext.startTimeMs) {
            appContext.startTimeMs = Date.now();
        }

        try {
            this.canvasProtection.resume();
            const res = await this.configure(config);

            // Start listening for request events.
            RequestEvents.init();

            // Start handle request events.
            WebRequestApi.start();

            // Start $removeparam injection tracking.
            removeParamInjectionService.start();

            // Start handle onRuleMatchedDebug event.
            declarativeFilteringLog.start();

            // Add tabs listeners
            await tabsApi.start();

            // Compute and save matching result for tabs, opened before app initialization.
            await TabsCosmeticInjector.processOpenTabs();

            documentBlockingService.configure(config);

            // Do it only once on first start, because path to assistantUrl can
            // not be changed during runtime.
            Assistant.setAssistantUrl(config.settings.assistantUrl);

            appContext.isAppStarted = true;
            this.isStarted = true;
            this.startPromise = undefined;

            logger.trace('[tsweb.TsWebExtension.innerStart]: started');

            return res;
        } catch (e) {
            this.startPromise = undefined;

            logger.error('[tsweb.TsWebExtension.innerStart]: failed: ', e);

            // The app did not start, so later setters must not register the script.
            await this.canvasProtection.stop();

            throw new Error('Cannot be started: ', { cause: e as Error });
        }
    }

    /**
     * Synchronize rule set with IDB.
     *
     * @param staticFilterId Static filter id.
     * @param rulesetsPath Path to rule sets.
     *
     * TODO: Find a way to exclude public usage of this method, since we trying
     * to keep only one way to configure tswebextension and all its parts,
     * including rulesets: via passing single configuration file. And this
     * method creates a "dirty" flow, when tswebextension is not received log
     * level from extension and forces us to use static locks for IDB in
     * RulesetsLoaderApi to prevent concurrent access issues between multiple
     * instances.
     */
    public static async syncRulesetWithIdbByFilterId(
        staticFilterId: number,
        rulesetsPath: string,
    ): Promise<void> {
        const rulesetsLoaderApi = new RulesetsLoaderApi(rulesetsPath);

        const rulesetId = `${RULESET_NAME_PREFIX}${staticFilterId}`;

        await rulesetsLoaderApi.syncRulesetWithIdb(rulesetId);
    }

    /**
     * Synchronizes multiple rule sets with IDB.
     * This method is used to ensure all rule sets are properly cached for
     * future calls to configure method.
     *
     * @param rulesetsPath Path to rule sets.
     * @param staticFiltersIds Array of static filter IDs to sync.
     */
    private static async syncRulesetsWithIdb(
        rulesetsPath: string,
        staticFiltersIds: number[],
    ): Promise<void> {
        const rulesetsLoaderApi = new RulesetsLoaderApi(rulesetsPath);

        const syncTasks = staticFiltersIds.map((staticFilterId) => {
            const rulesetId = `${RULESET_NAME_PREFIX}${staticFilterId}`;

            return rulesetsLoaderApi.syncRulesetWithIdb(rulesetId);
        });

        await Promise.all(syncTasks);
    }

    /**
     * Starts filtering along with launching the tab listener, which will record
     * tab urls to work correctly with domain blocking/allowing rules, for
     * example: cosmetic rules in iframes.
     *
     * @param config {@link ConfigurationMV3} Configuration object to start with.
     *
     * @returns Promise resolved with result of configuration {@link ConfigurationResult}.
     */
    public async start(config: ConfigurationMV3): Promise<ConfigurationResult> {
        // Update log level before first log message.
        TsWebExtension.updateLogLevel(config.logLevel);

        logger.trace('[tsweb.TsWebExtension.start]: is started ', this.isStarted);

        if (this.isStarted) {
            throw new Error('Already started');
        }

        if (this.startPromise) {
            logger.trace('[tsweb.TsWebExtension.start]: already called start, waiting');
            const res = await this.startPromise;
            logger.trace('[tsweb.TsWebExtension.start]: awaited start');
            return res;
        }

        // Call and wait for promise for allow multiple calling start
        this.startPromise = this.innerStart(config);
        return this.startPromise;
    }

    /**
     * Removes all static, dynamic and session DNR rules and stops tsurlfilter engine.
     */
    private static async removeAllFilteringRules(): Promise<void> {
        await DynamicRulesApi.removeAllRules();

        const disableFiltersIds = await FiltersApi.getEnabledRulesets();
        await FiltersApi.updateFiltering(disableFiltersIds);

        await StealthService.clearAll();
        await CspService.clearAll();

        const removedRules = await SessionRulesApi.removeAllRules();

        if (removedRules.length > 0) {
            logger.warn(`[tsweb.TsWebExtension.removeAllFilteringRules]: Found ${removedRules.length} session rule(s) not cleared by services. Rule IDs: [${removedRules.map((rule) => rule.id).join(', ')}]`);
        }

        await declarativeFilteringLog.withUpdateLock(async () => {
            declarativeFilteringLog.finishUpdate([], false);
        });

        engineApi.stopEngine();
    }

    /**
     * Stops service, disables all user rules and filters.
     */
    public async stop(): Promise<void> {
        // Stop handle onRuleMatchedDebug event.
        // It should be stopped before removing rules,
        // otherwise, it may try to log applying of removed rules. AG-36068.
        declarativeFilteringLog.stop();

        // Tear down preregistration before the engine is stopped, so an
        // in-flight sync can finish against a live engine; otherwise
        // persistAcrossSessions registrations would keep firing after stop.
        await PreregisteredScriptsService.stop();

        await TsWebExtension.removeAllFilteringRules();

        // Stop handle request events.
        WebRequestApi.stop();

        // Stop $removeparam injection tracking.
        removeParamInjectionService.stop();

        // Remove tabs listeners and clear context storage
        tabsApi.stop();

        appContext.isAppStarted = false;
        this.isStarted = false;
        await this.canvasProtection.stop();
    }

    /**
     * Applies new configuration: enables/disables static filters, creates rule
     * sets from provided filters, updates dynamic filters (converts custom
     * filters and user rules on the fly to a single merged rule set), starts
     * declarative filtering log and restarts the engine to reload cosmetic
     * rules.
     * Canvas exclusions are compiled again from the updated rules and allowlist when protection is enabled.
     *
     * @param config A {@link ConfigurationMV3} to apply.
     *
     * @returns ConfigurationResult {@link ConfigurationResult} which contains:
     * - list of errors for static filters, if any of them has been thrown
     * - converted dynamic rule set with rule set, errors, limitations and the
     * final counts of dynamic rules, rebuilt CSP rules included.
     * Details: {@link ConversionResult}.
     * - limitations of dynamic rules omitted due to the browser quotas and
     * limitations of session rules in a separate field.
     * - canvas protection registration state.
     *
     * @throws Error if the filter content is not provided and not already set in the class instance.
     */
    public async configure(config: ConfigurationMV3): Promise<ConfigurationResult> {
        // IMPORTANT: This call should always be made before any other operations for
        // proper logging and error handling.
        TsWebExtension.updateLogLevel(config.logLevel);

        await TsWebExtension.syncRulesetsWithIdb(config.rulesetsPath, config.staticFiltersIds);

        // Exclude binary fields from logged config.
        const binaryFields = [
            'userrules',
            'sourceMap',
            'rawFilterList',
            'filterList',
            'conversionMap',
        ];
        logger.trace('[tsweb.TsWebExtension.configure]: start with ', stringifyObjectWithoutKeys(config, binaryFields));

        const configuration = configurationMV3Validator.parse(config); // error happens here

        const res: ConfigurationResult = {
            staticFiltersStatus: {
                errors: [],
            },
            staticFilters: [],
            loadDisabledStaticFilter: loadNoRuleset,
            loadDisabledStaticFilters: loadNoRulesets,
        };

        // Stop handle onRuleMatchedDebug event.
        // It should be stopped before declarative log update or removing filtering rules,
        // otherwise, it may try to log applying of removed rules. AG-44355.
        // Any failure of a step below restarts the listener, so the log does
        // not stay silent until the next successful configuration.
        await declarativeFilteringLog.withStoppedListener(async () => {
            if (configuration.settings.filteringEnabled) {
                await this.applyFilteringConfiguration(configuration, res);
            } else {
                await TsWebExtension.removeAllFilteringRules();

                // Queue preregistration cleanup after stopping the engine and
                // await it before updating tabs and the request cache.
                await PreregisteredScriptsService.stop();
            }

            // Take the value right before the assignment: a live
            // `setCollectHitStats()` call may have changed it during the awaits
            // above, and the comparison below must see that change.
            const previousCollectStats = this.configuration?.settings.collectStats;
            this.configuration = TsWebExtension.createConfigurationContext(configuration);
            res.canvasProtection = await this.canvasProtection.apply();

            // Update previously opened tabs with new rules - find for each tab
            // new main frame rule.
            await tabsApi.updateCurrentTabsMainFrameRules();

            // Reload request events listeners.
            await WebRequestApi.flushMemoryCache();

            documentBlockingService.configure(config);

            if (previousCollectStats !== undefined
                && previousCollectStats !== this.configuration.settings.collectStats) {
                CollectHitStatsNotifier.notify(
                    this.configuration.settings.collectStats,
                    (tabId, tabUrl) => TsWebExtension.isCollectStatsEnabledForTab(tabId, tabUrl),
                );
            }

            // Debug needs verbose scriptlets, which only dynamic injection
            // can build: the gate depends on the runtime debug flag. The
            // disabled branch above dropped the stored configuration and
            // attempted to clear the registrations.
            if (configuration.settings.filteringEnabled) {
                const { debugScriptlets } = configuration.settings;
                appContext.preregisteredScripts = configuration.preregisteredScripts;
                await PreregisteredScriptsService.init(
                    !debugScriptlets,
                    configuration.preregisteredScripts,
                );
            }
        });

        logger.trace('[tsweb.TsWebExtension.configure]: end');

        return res;
    }

    /**
     * Applies a filtering configuration under the filtering-log update lock.
     *
     * @param configuration Configuration to apply.
     * @param res Result object to fill with conversion details.
     */
    private async applyFilteringConfiguration(
        configuration: ConfigurationMV3,
        res: ConfigurationResult,
    ): Promise<void> {
        await declarativeFilteringLog.withUpdateLock(async () => {
            res.stealthResult = await StealthService.applySettings(configuration.settings);

            // Extract filters info from configuration and wrap them into IFilters.
            const {
                staticFilters,
                customFilters,
                filtersIdsToEnable,
                filtersIdsToDisable,
            } = await TsWebExtension.getFiltersUpdateInfo(configuration);

            // Update list of enabled static filters
            res.staticFiltersStatus = await FiltersApi.updateFiltering(
                filtersIdsToDisable,
                filtersIdsToEnable,
            );

            // Get static rule sets enabled in the browser. Requested after
            // the filtering update, because the browser may decline enabling
            // some of them.
            const enabledRulesetsIds = await browser.declarativeNetRequest.getEnabledRulesets();

            // Create static rule sets of enabled filters only, the rest are
            // created on demand, see `ConfigurationResult.loadDisabledStaticFilters`.
            const {
                enabled: enabledStaticRulesets,
                loadDisabledFilter: loadDisabledStaticFilter,
                loadDisabled: loadDisabledStaticRulesets,
            } = await TsWebExtension.loadStaticRulesets(
                configuration.rulesetsPath,
                staticFilters,
                enabledRulesetsIds,
                this.webAccessibleResourcesPath,
            );

            // Update allowlist settings.
            allowlistApi.configure(configuration);
            // Combine all allowlist rules into one network rule.
            const combinedAllowlistRules = allowlistApi.combineAllowListRulesForDNR();

            const userRulesFilter = FiltersApi.createUserRulesFilter(configuration.userrules);

            const allowlistFilter = new Filter(
                ALLOWLIST_FILTER_ID,
                // TODO: Generate AST directly for allowlist rules.
                async () => new FilterList(
                    combinedAllowlistRules,
                    ALLOWLIST_FILTER_ID,
                    // Note: this filter list is generated by our library,
                    // there is no need to provide any real conversion data.
                    FilterList.createEmptyConversionData(),
                ).getContent(),
            );

            const trustedDomainsExceptionRule = AllowlistApi.getAllowlistRule(configuration.trustedDomains);

            const blockingPageTrustedFilter = new Filter(
                BLOCKING_TRUSTED_FILTER_ID,
                async () => new FilterList(
                    trustedDomainsExceptionRule,
                    BLOCKING_TRUSTED_FILTER_ID,
                    // Note: this filter list is generated by our library,
                    // there is no need to provide any real conversion data.
                    FilterList.createEmptyConversionData(),
                ).getContent(),
            );

            // Convert quick fixes rules, allowlist, custom filters and user
            // rules without applying them. CSP rules are rebuilt globally below.
            const dynamicRules = await DynamicRulesApi.prepareDynamicFiltering(
                allowlistFilter,
                blockingPageTrustedFilter,
                userRulesFilter,
                customFilters,
                enabledStaticRulesets,
                this.webAccessibleResourcesPath,
            );

            const enabledStaticRulesetIds = new Set(enabledStaticRulesets.map((ruleset) => ruleset.getId()));
            const enabledStaticFilters = staticFilters.filter((filter) => (
                enabledStaticRulesetIds.has(getRulesetId(filter.getId()))
            ));
            const cspRules = await CspRulesManager.build(
                enabledStaticFilters,
                [
                    allowlistFilter,
                    blockingPageTrustedFilter,
                    userRulesFilter,
                    ...customFilters,
                ],
                this.webAccessibleResourcesPath,
            );
            res.cspRules = { errors: cspRules.staticErrors };

            if (res.cspRules.errors.length > 0) {
                // Built-in filters always hold a few `$csp` exceptions which
                // DNR cannot express, so this would warn on every configure()
                // for every user: keep the payload for diagnostics only.
                logger.debug('[tsweb.TsWebExtension.applyFilteringConfiguration]: cannot convert some CSP rules of built-in filters:', res.cspRules.errors);
            }

            const limitedDynamicCspRules = await DynamicRulesApi.limitRebuiltCspRules(
                dynamicRules,
                cspRules.dynamicRules,
                cspRules.ruleset,
            );

            res.dynamicRules = {
                ...dynamicRules,
                counts: limitedDynamicCspRules.counts,
                limitations: mergeLimitations([
                    ...dynamicRules.limitations,
                    ...limitedDynamicCspRules.limitations,
                ]),
                errors: dynamicRules.errors.concat(cspRules.dynamicErrors),
            };

            const dynamicRulesSnapshot = await DynamicRulesApi.applyDynamicFiltering(
                res.dynamicRules,
                enabledStaticRulesets,
                limitedDynamicCspRules.rules,
                cspRules.ruleset,
            );

            const { declarativeRulesToCancel } = res.dynamicRules;
            const sessionLimitations = await withDynamicRulesRollback(
                dynamicRulesSnapshot,
                () => SessionRulesApi.updateSessionRules(
                    enabledStaticRulesets,
                    declarativeRulesToCancel,
                    cspRules.staticRules,
                    cspRules.ruleset,
                    cspRules.unreadableStaticFilterIds,
                ),
                (snapshot) => DynamicRulesApi.rollbackDynamicFiltering(snapshot),
                (rollbackError) => logger.error(
                    '[tsweb.TsWebExtension.applyFilteringConfiguration]: Cannot roll back dynamic rules:',
                    rollbackError,
                ),
            );
            res.sessionRules = { limitations: sessionLimitations };

            if (sessionLimitations.length > 0) {
                logger.warn(
                    '[tsweb.TsWebExtension.applyFilteringConfiguration]: session rules were truncated:',
                    sessionLimitations,
                );
            }

            await CspService.addCspReportBlockingRule();

            // Reload engine for cosmetic rules: CSS, script and scriptlets.
            engineApi.waitingForEngine = engineApi.startEngine({
                // Built-in filters.
                localFilters: staticFilters,
                // Filters from remote sources.
                remoteFilters: customFilters,
                // Only rules from built-in filters are allowed to be executed
                // from user rules.
                userRulesFilter,
                allowlistRulesList: allowlistApi.getAllowlistRules(),
                verbose: configuration.verbose,
            });
            await engineApi.waitingForEngine;
            this.canvasProtection.invalidatePolicy();

            // TODO: Recreate only dynamic ruleset, because static cannot be changed
            const rulesets = [
                ...enabledStaticRulesets,
                res.dynamicRules.ruleset,
                cspRules.ruleset,
            ];

            // Update rulesets in declarative filtering log.
            declarativeFilteringLog.finishUpdate(rulesets, configuration.declarativeLogEnabled);

            // TODO (AG-53262): Measure memory impact of keeping metadata (badFilterRules,
            // rulesHashMap) in memory vs. lazy-loading it on demand. The metadata
            // is used only during the conversion phase above. The rules hash map of
            // a rule set written without the source tables is loaded on demand by
            // `computeRulesToDisable` and cached in IDB, so a start without dynamic
            // `$badfilter` rules does not build it at all.
            // See: https://bit.int.agrd.dev/projects/ADGUARD-FILTERS/repos/tsurlfilter/pull-requests/1648/overview

            // If declarative log is disabled, also unload content
            // (sourceMap, declarativeRules, filterList) from all rulesets
            // since it is only needed for the filtering log.
            if (!configuration.declarativeLogEnabled) {
                for (const ruleset of rulesets) {
                    ruleset.unloadContent();
                }
            }

            res.staticFilters = enabledStaticRulesets;
            res.loadDisabledStaticFilter = loadDisabledStaticFilter;
            res.loadDisabledStaticFilters = loadDisabledStaticRulesets;
        });
    }

    /**
     * Updates canvas opt-in and waits for the browser registration result.
     *
     * @param enabled Whether canvas protection is requested.
     *
     * @returns The acknowledged or unresolved registration state.
     *
     * @throws When the application has no configuration.
     */
    public async setCanvasProtectionEnabled(enabled: boolean): Promise<RegistrationResult> {
        const result = await this.canvasProtection.setEnabled(enabled);
        // The setting is changed in place, but the session storage saves only an assigned configuration.
        this.configuration = this.configuration!;
        return result;
    }

    /**
     * Reports requested state separately from browser acknowledgment history.
     *
     * @returns The most recent registration lifecycle result.
     */
    public getCanvasProtectionState(): RegistrationResult {
        return this.canvasProtection.getState();
    }

    /**
     * Sets prebuild local **script** rules.
     *
     * Should not be used if userScripts API is available.
     *
     * @param localScriptRules Object with pre-build JS rules. @see {@link LocalScriptRulesService}.
     */
    public static setLocalScriptRules(localScriptRules: LocalScriptFunctionData): void {
        localScriptRulesService.setLocalScriptRules(localScriptRules);
    }

    /**
     * Synchronizes the content scripts for a given namespace.
     *
     * **MV3 only** — there is no MV2 equivalent. Dynamic content script
     * registration is only available through the `chrome.scripting` API
     * (Manifest V3). Consumers that branch on manifest version should
     * guard calls to this method accordingly.
     *
     * Delegates to {@link ContentScriptManager.sync}. The operation
     * is **not atomic** — unregister, register, and update are executed as
     * independent steps via `Promise.allSettled`. Partial failures are
     * reported in the result (`errors` plus the IDs whose desired state is
     * not guaranteed) rather than thrown; callers should inspect the return
     * value to detect and handle incomplete synchronization.
     *
     * The namespace implies ownership of all scripts matching its prefix;
     * scripts registered outside this manager under the same prefix will
     * be removed. See {@link ContentScriptManager} for details.
     *
     * @param namespace Namespace string used to prefix script IDs.
     * @param descriptors The desired set of content scripts.
     *
     * @returns Promise that resolves with the per-script sync result:
     * batch errors and the IDs of scripts whose desired state is not
     * guaranteed after the call.
     */
    public static syncContentScripts(
        namespace: string,
        descriptors: ContentScriptDescriptor[],
    ): Promise<SyncScriptsResult> {
        return ContentScriptManager.sync(namespace, descriptors);
    }

    /**
     * Updates `hideReferrer` stealth config value without re-initialization of engine.
     *
     * @param isHideReferrer `isHideReferrer` stealth config value.
     *
     * @returns True if the value was successfully updated, false otherwise.
     *
     * @throws Error if {@link configuration} not set.
     */
    public async setHideReferrer(isHideReferrer: boolean): Promise<boolean> {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const currentValue = await StealthService.setHideReferrer(isHideReferrer);
        this.configuration.settings.stealth.hideReferrer = currentValue;

        return currentValue;
    }

    /**
     * Updates `blockWebRTC` stealth config value without re-initialization of engine.
     * Also updates webRTC privacy.network settings on demand.
     *
     * @param isBlockWebRTC `blockWebRTC` stealth config value.
     *
     * @returns True if the value was successfully updated, false otherwise.
     *
     * @throws Error if {@link configuration} not set.
     */
    public async setBlockWebRTC(isBlockWebRTC: boolean): Promise<boolean> {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const currentValue = await StealthService.setDisableWebRTC(isBlockWebRTC);
        this.configuration.settings.stealth.blockWebRTC = currentValue;

        return currentValue;
    }

    /**
     * Updates `blockChromeClientData` stealth config value without re-initialization of engine.
     *
     * @param isBlockChromeClientData `blockChromeClientData` stealth config value.
     *
     * @returns True if the value was successfully updated, false otherwise.
     *
     * @throws Error if {@link configuration} not set.
     */
    public async setBlockChromeClientData(isBlockChromeClientData: boolean): Promise<boolean> {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const currentValue = await StealthService.setBlockChromeClientData(isBlockChromeClientData);
        this.configuration.settings.stealth.blockChromeClientData = currentValue;

        return currentValue;
    }

    /**
     * Updates `sendDoNotTrack` stealth config value without re-initialization of engine.
     *
     * @param isSendDoNotTrack `sendDoNotTrack` stealth config value.
     *
     * @returns True if the value was successfully updated, false otherwise.
     *
     * @throws Error if {@link configuration} not set.
     */
    public async setSendDoNotTrack(isSendDoNotTrack: boolean): Promise<boolean> {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const currentValue = await StealthService.setSendDoNotTrack(
            isSendDoNotTrack,
            this.configuration.settings.gpcScriptUrl,
        );
        this.configuration.settings.stealth.sendDoNotTrack = currentValue;

        return currentValue;
    }

    /**
     * Updates `hideSearchQueries` stealth config value without re-initialization of engine.
     *
     * @param isHideSearchQueries `hideSearchQueries` stealth config value.
     *
     * @returns True if the value was successfully updated, false otherwise.
     *
     * @throws Error if {@link configuration} not set.
     */
    public async setHideSearchQueries(isHideSearchQueries: boolean): Promise<boolean> {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const currentValue = await StealthService.setHideSearchQueries(
            isHideSearchQueries,
            this.configuration.settings.hideDocumentReferrerScriptUrl,
        );

        this.configuration.settings.stealth.hideSearchQueries = currentValue;

        return currentValue;
    }

    /**
     * Opens the AdGuard assistant in the specified tab.
     *
     * @param tabId The ID of the tab where is needed to open
     * the AdGuard assistant.
     */
    // eslint-disable-next-line class-methods-use-this
    public async openAssistant(tabId: number): Promise<void> {
        tabsApi.setAssistantInitTimestamp(tabId);
        await assistant.openAssistant(tabId);
    }

    /**
     * Closes the AdGuard assistant in the specified tab.
     *
     * @param tabId The ID of the tab where is needed to close
     * the AdGuard assistant.
     */
    // eslint-disable-next-line class-methods-use-this
    public async closeAssistant(tabId: number): Promise<void> {
        tabsApi.resetAssistantInitTimestamp(tabId);
        await Assistant.closeAssistant(tabId);
    }

    /**
     * Gets current loaded rules in the filtering engine
     * (except declarative rules).
     *
     * @returns Number of loaded rules in the filtering engine.
     */
    // eslint-disable-next-line class-methods-use-this
    public getRulesCount(): number {
        return engineApi.getRulesCount();
    }

    /**
     * Returns a message handler that will listen to internal messages,
     * for example: get css for content-script, or start/stop declarative
     * filtering log.
     *
     * @returns Messages handler.
     */
    public getMessageHandler(): MessageHandler {
        // Keep app context when handle message.
        const messagesApi = new MessagesApi(this, tabsApi, defaultFilteringLog);
        return messagesApi.handleMessage;
    }

    /**
     * Extract partial configuration {@link ConfigurationMV3Context} from whole
     * {@link ConfigurationMV3}, excluding heavyweight fields which
     * contains rules.
     *
     * @param configuration Configuration.
     *
     * @returns ConfigurationContext.
     */
    private static createConfigurationContext(
        configuration: ConfigurationMV3,
    ): ConfigurationMV3Context {
        const {
            staticFiltersIds,
            customFilters,
            verbose,
            settings,
            filtersPath,
            rulesetsPath,
            declarativeLogEnabled,
        } = configuration;

        return {
            staticFiltersIds,
            customFilters: customFilters.map(({ filterId }) => filterId),
            filtersPath,
            rulesetsPath,
            declarativeLogEnabled,
            verbose,
            settings,
        };
    }

    /**
     * Extract configuration update info from already parsed configuration.
     *
     * @param parsedConfiguration Already parsed {@link ConfigurationMV3}.
     *
     * @returns Item of {@link FiltersUpdateInfo}.
     */
    private static async getFiltersUpdateInfo(
        parsedConfiguration: ConfigurationMV3,
    ): Promise<FiltersUpdateInfo> {
        // Wrap filters to tsurlfilter.IFilter
        const staticFilters = FiltersApi.createStaticFilters(
            parsedConfiguration.staticFiltersIds,
        );
        const customFilters = FiltersApi.createCustomFilters(
            parsedConfiguration.customFilters,
        );
        const filtersIdsToEnable = staticFilters
            .map((filter) => filter.getId());
        const enabledRulesetsIds = await FiltersApi.getEnabledRulesets();
        const filtersIdsToDisable = enabledRulesetsIds
            .filter((id) => !filtersIdsToEnable.includes(id));

        return {
            staticFilters,
            customFilters,
            filtersIdsToEnable,
            filtersIdsToDisable,
        };
    }

    /**
     * Wraps static filters into rule sets.
     *
     * Only the rule sets enabled in the browser are created immediately. Rule
     * sets of disabled filters are needed only for their rule counters, e.g.
     * for the rules limits checks on the client, but creating a rule set for
     * the first time requires runtime filter list preparation, so they are
     * created on demand via the returned `loadDisabled`, off the startup path.
     *
     * @param rulesetsPath Path to the rule set metadata.
     * @param staticFilters List of static {@link IFilter}.
     * @param enabledRulesetsIds Ids of rule sets enabled in the browser.
     * @param resourcesPath Path to web-accessible resources used at build time,
     * needed to rebuild the source tables of rule sets written without them.
     *
     * @returns Enabled static {@link IRulesetWithSourceMap|rule sets} that
     * were created successfully, a function to create the rule set of a
     * single disabled filter, and a function to create all disabled rule sets.
     */
    private static async loadStaticRulesets(
        rulesetsPath: ConfigurationMV3['rulesetsPath'],
        staticFilters: IFilter[],
        enabledRulesetsIds: string[],
        resourcesPath?: string,
    ): Promise<StaticRulesets> {
        // Wrap filters into rule sets
        const rulesetsLoaderApi = new RulesetsLoaderApi(rulesetsPath, resourcesPath);
        const manifest = browser.runtime.getManifest();
        if (!manifest.declarative_net_request) {
            throw new Error('Cannot find declarative_net_request in manifest');
        }

        // Note: we skip metadata ruleset, because it is not a real ruleset.
        const manifestRulesetsIds = manifest.declarative_net_request.rule_resources
            .map(({ id }) => id)
            .filter((id) => id !== getRulesetId(METADATA_RULESET_ID));

        const enabledIds = new Set(enabledRulesetsIds);
        const disabledFilterIds = new Set(
            manifestRulesetsIds
                .filter((id) => !enabledIds.has(id))
                .map((id) => extractRulesetId(id))
                .filter((id): id is number => id !== null),
        );

        /**
         * Cache of the on-demand disabled ruleset loading by filter id, so
         * the batch and the per-filter callers share one creation per
         * ruleset.
         */
        const disabledRulesetsPromises = new Map<number, Promise<IRulesetWithSourceMap | undefined>>();

        /**
         * Serializes rule set creation, so the batch and the per-filter
         * callers prepare one rule set at a time.
         */
        let creationQueue: Promise<unknown> = Promise.resolve();

        const loadDisabledFilter = (filterId: number): Promise<IRulesetWithSourceMap | undefined> => {
            if (!disabledFilterIds.has(filterId)) {
                return Promise.resolve(undefined);
            }

            let promise = disabledRulesetsPromises.get(filterId);
            if (!promise) {
                const rulesetId = getRulesetId(filterId);
                promise = creationQueue
                    .then(() => rulesetsLoaderApi.createRuleset(rulesetId, staticFilters))
                    .catch((e) => {
                        // Do not cache a failed creation, so a later call can
                        // retry it.
                        disabledRulesetsPromises.delete(filterId);
                        logger.error(`[tsweb.TsWebExtension.loadStaticRulesets]: cannot create rule set ${rulesetId} due to: `, e);
                        return undefined;
                    });
                disabledRulesetsPromises.set(filterId, promise);
                creationQueue = promise;
            }

            return promise;
        };

        let disabledRulesetsPromise: Promise<IRulesetWithSourceMap[]> | null = null;

        const loadDisabled = (): Promise<IRulesetWithSourceMap[]> => {
            disabledRulesetsPromise ??= TsWebExtension.createRulesetsOneByOne(
                [...disabledFilterIds],
                loadDisabledFilter,
            );

            return disabledRulesetsPromise;
        };

        const staticRulesetsTasks = manifestRulesetsIds
            .filter((id) => enabledIds.has(id))
            .map((id) => rulesetsLoaderApi.createRuleset(id, staticFilters));

        const enabledResults = await Promise.allSettled(staticRulesetsTasks);
        const enabled: IRulesetWithSourceMap[] = [];

        for (const result of enabledResults) {
            if (result.status === 'fulfilled') {
                enabled.push(result.value);
            } else {
                logger.error('[tsweb.TsWebExtension.loadStaticRulesets]: cannot create a rule set of an enabled filter due to: ', result.reason);
            }
        }

        return { enabled, loadDisabledFilter, loadDisabled };
    }

    /**
     * Creates rule sets one at a time and skips the ones that fail.
     *
     * Rule sets are created sequentially because this runs in the background:
     * it keeps the peak memory and the longest event loop block to those of a
     * single rule set, instead of parsing all rule set files at once.
     *
     * @param filterIds Ids of filters to create the rule sets for.
     * @param loadRuleset Loads the rule set of a filter, or resolves with
     * `undefined` if it cannot be created.
     *
     * @returns Created rule sets in the order of `filterIds`.
     */
    private static async createRulesetsOneByOne(
        filterIds: number[],
        loadRuleset: (filterId: number) => Promise<IRulesetWithSourceMap | undefined>,
    ): Promise<IRulesetWithSourceMap[]> {
        const rulesets: IRulesetWithSourceMap[] = [];

        for (const filterId of filterIds) {
            // eslint-disable-next-line no-await-in-loop
            const ruleset = await loadRuleset(filterId);

            if (ruleset) {
                rulesets.push(ruleset);
            }
        }

        return rulesets;
    }

    /**
     * Initialize app persistent data.
     * This method called as soon as possible and allows access
     * to the actual context before the app is started.
     */
    public async initStorage(): Promise<void> {
        await extSessionStorage.init();
        appContext.isStorageInitialized = true;
        // Chromium keeps the registered script across browser restarts, with the previous session's seed.
        // The session storage is empty then, so this removes it until start() registers a new one.
        // After a service worker restart the stored registration survives, so nothing is removed
        // here and start() reconciles it.
        if (!appContext.canvasProtectionRegistration) {
            await this.canvasProtection.apply();
        }
    }

    /**
     * Sets the debug scriptlets state.
     *
     * Queues an asynchronous re-evaluation when preregistration is configured:
     * verbose scriptlets exist only on the dynamic injection path.
     *
     * @param debug Debug filtering state.
     *
     * @throws Error if {@link configuration} not set.
     */
    public setDebugScriptlets(debug: boolean): void {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }
        this.configuration.settings.debugScriptlets = debug;

        const { filteringEnabled } = this.configuration.settings;
        PreregisteredScriptsService.reapply(filteringEnabled && !debug);
    }

    /**
     * Updates `collectStats` configuration value without re-initialization of engine.
     *
     * @param isCollectStats `collectStats` config value.
     *
     * @throws Error if {@link configuration} not set.
     */
    public setCollectHitStats(isCollectStats: boolean): void {
        if (!this.configuration) {
            throw new Error('Configuration not set');
        }

        const previousCollectStats = this.configuration.settings.collectStats;
        this.configuration.settings.collectStats = isCollectStats;
        // The setting is changed in place, but the session storage saves only
        // an assigned configuration.
        this.configuration = this.configuration!;

        if (previousCollectStats !== isCollectStats) {
            CollectHitStatsNotifier.notify(
                isCollectStats,
                (tabId, tabUrl) => TsWebExtension.isCollectStatsEnabledForTab(tabId, tabUrl),
            );
        }
    }

    /**
     * Returns the effective hit stats collection state for a tab.
     *
     * @param tabId Tab identifier.
     * @param tabUrl Tab URL, if known.
     *
     * @returns Whether hits must be collected for the tab, or `null` when the
     * tab context is unknown.
     */
    private static isCollectStatsEnabledForTab(tabId: number, tabUrl?: string): boolean | null {
        if (tabUrl) {
            tabsApi.createTabContextIfNotExists(tabId, tabUrl);
        }

        const tabContext = tabsApi.getTabContext(tabId);
        if (!tabContext) {
            return null;
        }

        return isCollectStatsEnabledForDocument(
            appContext.configuration?.settings.collectStats,
            tabContext.mainFrameRule,
        );
    }

    /**
     * Updates the log level.
     *
     * @param logLevel Log level.
     */
    private static updateLogLevel(logLevel: ConfigurationMV3['logLevel']): void {
        try {
            logger.currentLevel = logLevel as LogLevel || LogLevel.Info;
        } catch (e) {
            logger.currentLevel = LogLevel.Info;
        }
    }

    /**
     * Retrieves a rule text by its filter list identifier and rule index.
     *
     * If there's no rule by that index or the rule structure is invalid, it will return null.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index.
     *
     * @returns Rule text or `null`.
     */
    // eslint-disable-next-line class-methods-use-this
    public retrieveRuleText(filterId: number, ruleIndex: number): string | null {
        return engineApi.retrieveRuleText(filterId, ruleIndex);
    }

    /**
     * Retrieves the original rule text by its filter list identifier and rule index.
     *
     * If there's no rule by that index or the rule structure is invalid, it will return null.
     *
     * @param filterId Filter list identifier.
     * @param ruleIndex Rule index.
     *
     * @returns Rule text or `null`.
     */
    // eslint-disable-next-line class-methods-use-this
    public retrieveOriginalRuleText(filterId: number, ruleIndex: number): string | null {
        return engineApi.retrieveOriginalRuleText(filterId, ruleIndex);
    }
}
