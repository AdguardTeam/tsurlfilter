import {
    AbstractRemoveParamInjectionService,
    type RemoveParamInjectionOutcome,
} from '../../../common/abstract-remove-param-injection-service';
import {
    patchHistoryForRemoveParam,
    type RemoveParamPatchResult,
} from '../../../common/content-script/remove-param-main-world';
import { defaultFilteringLog } from '../../../common/filtering-log';
import { logger } from '../../../common/utils/logger';
import { type RemoveParamDescriptor } from '../../../common/utils/remove-param-rules';
import { tabsApi } from '../../tabs/tabs-api';
import { engineApi } from '../engine-api';
import { ScriptingApi } from '../scripting-api';

import type { LocalScriptFunction } from './local-script-rules-service';

/**
 * MV3 implementation of the $removeparam injection service.
 *
 * Uses `ScriptingApi.executeScriptFunc` (which wraps `chrome.scripting.executeScript`
 * with `world: 'MAIN'`) for both initial injection and descriptor updates.
 */
export class RemoveParamInjectionService extends AbstractRemoveParamInjectionService {
    /**
     * Bound handler for `chrome.webNavigation.onHistoryStateUpdated` and
     * `chrome.webNavigation.onReferenceFragmentUpdated`. Both are
     * same-document navigations that can change which `$removeparam` rules
     * match, so both re-match the new URL.
     *
     * @param details Web navigation event details.
     */
    private readonly handleUrlUpdated = (
        details: chrome.webNavigation.WebNavigationFramedCallbackDetails,
    ): void => {
        this.onUrlUpdated(details.tabId, details.frameId, details.url);
    };

    /**
     * Bound handler for `chrome.tabs.onRemoved`.
     *
     * @param tabId Removed tab identifier.
     */
    private readonly handleTabRemoved = (tabId: number): void => {
        this.onTabRemoved(tabId);
    };

    /**
     * @inheritdoc
     */
    protected registerListeners(): void {
        chrome.webNavigation.onHistoryStateUpdated.addListener(this.handleUrlUpdated);
        chrome.webNavigation.onReferenceFragmentUpdated.addListener(this.handleUrlUpdated);
        chrome.tabs.onRemoved.addListener(this.handleTabRemoved);
    }

    /**
     * @inheritdoc
     */
    protected unregisterListeners(): void {
        chrome.webNavigation.onHistoryStateUpdated.removeListener(this.handleUrlUpdated);
        chrome.webNavigation.onReferenceFragmentUpdated.removeListener(this.handleUrlUpdated);
        chrome.tabs.onRemoved.removeListener(this.handleTabRemoved);
    }

    /**
     * @inheritdoc
     * @note `chrome.scripting.executeScript` with `world: 'MAIN'` returns the
     * result of the injected function, so the patch confirms installation
     * with its returned result object.
     */
    protected executeInjection(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        secret: string,
        url: string,
    ): Promise<RemoveParamInjectionOutcome> {
        const confirmation = this.createInjectionConfirmation(tabId, nonce);

        ScriptingApi.executeScriptFunc({
            tabId,
            frameId,
            scriptFunction: patchHistoryForRemoveParam as LocalScriptFunction,
            // MV3 confirms with the result below, so it passes no readiness
            // type and the patch posts no signal into the page main world.
            args: [descriptors, nonce, secret, url],
        }).then((results) => {
            const result = results.find(
                (injectionResult) => injectionResult.result !== undefined,
            )?.result;

            if (typeof result === 'object' && result !== null) {
                const patchResult = result as RemoveParamPatchResult;
                if (patchResult.installed) {
                    this.confirmInjection(nonce, patchResult.appliedInitial);
                    return;
                }
            }

            this.failInjection(
                nonce,
                new Error('main-world patch did not confirm installation'),
            );
        }).catch((e: unknown) => {
            this.failInjection(nonce, e);
        });

        return confirmation;
    }

    /**
     * @inheritdoc
     */
    // eslint-disable-next-line class-methods-use-this
    protected executeUpdate(
        tabId: number,
        frameId: number,
        secret: string,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        url: string,
    ): void {
        const scriptFunction = (
            token: string,
            descs: RemoveParamDescriptor[],
            nonceProp: string,
            matchedUrl: string,
        ): void => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const updater = (window as any)[nonceProp];
            if (typeof updater === 'function') {
                updater(token, descs, matchedUrl);
            }
        };

        ScriptingApi.executeScriptFunc({
            tabId,
            frameId,
            scriptFunction: scriptFunction as LocalScriptFunction,
            args: [secret, descriptors, nonce, url],
        }).catch((e) => {
            logger.error('[tsweb.RemoveParamInjectionService.executeUpdate]: failed to send descriptor update:', e);
        });
    }
}

/**
 * Singleton instance of the MV3 remove-param injection service.
 */
export const removeParamInjectionService = new RemoveParamInjectionService(tabsApi, engineApi, defaultFilteringLog);
