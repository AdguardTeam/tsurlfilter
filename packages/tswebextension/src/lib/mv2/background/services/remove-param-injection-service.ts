import browser, { type WebNavigation } from 'webextension-polyfill';

import {
    AbstractRemoveParamInjectionService,
    type RemoveParamInjectionOutcome,
} from '../../../common/abstract-remove-param-injection-service';
import { patchHistoryForRemoveParam } from '../../../common/content-script/remove-param-main-world';
import { type FilteringLogInterface } from '../../../common/filtering-log';
import { REMOVE_PARAM_READY_MESSAGE_TYPE } from '../../../common/message-constants';
import { logger } from '../../../common/utils/logger';
import { type RemoveParamDescriptor } from '../../../common/utils/remove-param-rules';
import { type EngineApi } from '../engine-api';
import { type TabsApi } from '../tabs';

/**
 * MV2 implementation of the $removeparam injection service.
 *
 * Uses `browser.tabs.executeScript` with a `<script>` element bridge to
 * execute code in the main world (since MV2 has no `world: 'MAIN'` option).
 */
export class RemoveParamInjectionService extends AbstractRemoveParamInjectionService {
    /**
     * Bound reference to {@link onTabRemoved} for listener registration.
     */
    private readonly onTabRemovedHandler: (tabId: number) => void;

    /**
     * Bound reference to {@link onUrlUpdated} for listener registration. It
     * serves both same-document navigation events, so the listener types are
     * united.
     */
    private readonly onUrlUpdatedHandler: (
        details:
        | WebNavigation.OnHistoryStateUpdatedDetailsType
        | WebNavigation.OnReferenceFragmentUpdatedDetailsType,
    ) => void;

    /**
     * Handles readiness messages forwarded by the isolated-world bridge.
     *
     * @param message Runtime message payload.
     */
    private readonly onRuntimeMessageHandler = (message: unknown): void => {
        if (typeof message !== 'object' || message === null) {
            return;
        }

        const { type, nonce, appliedInitial } = message as {
            type?: unknown;
            nonce?: unknown;
            appliedInitial?: unknown;
        };

        if (type !== REMOVE_PARAM_READY_MESSAGE_TYPE || typeof nonce !== 'string') {
            return;
        }

        this.confirmInjection(nonce, appliedInitial === true);
    };

    /**
     * Creates a new RemoveParamInjectionService.
     *
     * @param tabsApi Tabs API for accessing tab context and injecting scripts.
     * @param engineApi Engine API for matching requests.
     * @param filteringLog Filtering log for publishing $removeparam events.
     */
    constructor(tabsApi: TabsApi, engineApi: EngineApi, filteringLog: FilteringLogInterface) {
        super(tabsApi, engineApi, filteringLog);
        this.onTabRemovedHandler = this.onTabRemoved.bind(this);
        this.onUrlUpdatedHandler = (
            details:
            | WebNavigation.OnHistoryStateUpdatedDetailsType
            | WebNavigation.OnReferenceFragmentUpdatedDetailsType,
        ): void => {
            this.onUrlUpdated(details.tabId, details.frameId, details.url);
        };
    }

    /**
     * {@inheritDoc AbstractRemoveParamInjectionService.registerListeners}.
     */
    protected registerListeners(): void {
        browser.webNavigation.onHistoryStateUpdated.addListener(this.onUrlUpdatedHandler);
        browser.webNavigation.onReferenceFragmentUpdated.addListener(this.onUrlUpdatedHandler);
        browser.tabs.onRemoved.addListener(this.onTabRemovedHandler);
        browser.runtime.onMessage.addListener(this.onRuntimeMessageHandler);
    }

    /**
     * {@inheritDoc AbstractRemoveParamInjectionService.unregisterListeners}.
     */
    protected unregisterListeners(): void {
        browser.webNavigation.onHistoryStateUpdated.removeListener(this.onUrlUpdatedHandler);
        browser.webNavigation.onReferenceFragmentUpdated.removeListener(this.onUrlUpdatedHandler);
        browser.tabs.onRemoved.removeListener(this.onTabRemovedHandler);
        browser.runtime.onMessage.removeListener(this.onRuntimeMessageHandler);
    }

    /**
     * @inheritdoc
     * @note A page Content-Security-Policy without `'unsafe-inline'` blocks the
     * `<script>` element bridge, while `browser.tabs.executeScript` still
     * resolves because the isolated-world code that creates the tag runs fine.
     * The main-world patch therefore signals readiness with a `postMessage`
     * event, and the bridge forwards it to the background. Without that event
     * the injection stays unconfirmed and fails after the timeout.
     */
    protected executeInjection(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        secret: string,
        url: string,
    ): Promise<RemoveParamInjectionOutcome> {
        const descriptorsJson = JSON.stringify(descriptors);
        const nonceJson = JSON.stringify(nonce);
        const secretJson = JSON.stringify(secret);
        const urlJson = JSON.stringify(url);
        const readyTypeJson = JSON.stringify(REMOVE_PARAM_READY_MESSAGE_TYPE);
        const mainWorldScript = `;(${patchHistoryForRemoveParam.toString()})(
                ${descriptorsJson}, ${nonceJson}, ${secretJson}, ${urlJson}, ${readyTypeJson});`;

        const confirmation = this.createInjectionConfirmation(tabId, nonce);

        // Inject via <script> element so the code runs in the main world.
        // browser.tabs.executeScript runs in the isolated world — we need
        // the page's History.prototype, not the content script's copy.
        // The bridge listens for the readiness message from the main world
        // and forwards it to the background, then cleans up its listener.
        const code = `(function(){
            var readyType = ${readyTypeJson};
            var nonce = ${nonceJson};
            var timeoutId;
            function cleanup() {
                window.removeEventListener('message', onMessage);
                if (timeoutId !== undefined) {
                    clearTimeout(timeoutId);
                }
            }
            function onMessage(event) {
                if (!event || !event.data || event.data.type !== readyType || event.data.nonce !== nonce) {
                    return;
                }
                cleanup();
                try {
                    chrome.runtime.sendMessage({
                        type: readyType,
                        nonce: nonce,
                        appliedInitial: event.data.appliedInitial === true
                    });
                } catch (error) {
                    // The extension context may be invalidated; ignore it here.
                }
            }
            window.addEventListener('message', onMessage);
            timeoutId = setTimeout(cleanup, ${RemoveParamInjectionService.INJECTION_CONFIRMATION_TIMEOUT_MS});
            try {
                var script = document.createElement('script');
                script.textContent = ${JSON.stringify(mainWorldScript)};
                (document.head || document.documentElement).appendChild(script);
                script.remove();
            } catch (error) {
                cleanup();
            }
        })()`;

        browser.tabs.executeScript(tabId, {
            code,
            frameId,
            runAt: 'document_start',
            matchAboutBlank: true,
        }).then(() => {
            // The bridge now listens for the readiness signal and has started
            // its own grace timer, so start the background deadline here.
            this.armInjectionConfirmationTimeout(nonce);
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
        const descsJson = JSON.stringify(descriptors);
        const secretJson = JSON.stringify(secret);
        const urlJson = JSON.stringify(url);
        // eslint-disable-next-line max-len
        const mainWorldCode = `if(typeof window[${JSON.stringify(nonce)}]=="function"){window[${JSON.stringify(nonce)}](${secretJson},${descsJson},${urlJson})}`;

        // Inject a <script> element from the isolated world to execute
        // code in the main world, then remove it immediately.
        // eslint-disable-next-line max-len
        const code = `(function(){var s=document.createElement('script');s.textContent=${JSON.stringify(mainWorldCode)};(document.head||document.documentElement).appendChild(s);s.remove()})()`;

        browser.tabs.executeScript(tabId, {
            code,
            frameId,
            matchAboutBlank: true,
        }).catch((e: unknown) => {
            logger.error('[tsweb.RemoveParamInjectionService.executeUpdate]: failed to send descriptor update:', e);
        });
    }
}
