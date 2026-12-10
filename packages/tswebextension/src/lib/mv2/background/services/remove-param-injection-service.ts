import browser, { type WebNavigation } from 'webextension-polyfill';

import { AbstractRemoveParamInjectionService } from '../../../common/abstract-remove-param-injection-service';
import { patchHistoryForRemoveParam } from '../../../common/content-script/remove-param-main-world';
import { type FilteringLogInterface } from '../../../common/filtering-log';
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
     * {@inheritDoc AbstractRemoveParamInjectionService.tracksDescriptorsSignature}.
     *
     * MV2 enables the signature: a re-application writes a changed list into
     * the shared page state even after the page left the matched URL, so a
     * skipped update cannot leave the page with an older list.
     */
    protected override readonly tracksDescriptorsSignature: boolean = true;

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
    }

    /**
     * {@inheritDoc AbstractRemoveParamInjectionService.unregisterListeners}.
     */
    protected unregisterListeners(): void {
        browser.webNavigation.onHistoryStateUpdated.removeListener(this.onUrlUpdatedHandler);
        browser.webNavigation.onReferenceFragmentUpdated.removeListener(this.onUrlUpdatedHandler);
        browser.tabs.onRemoved.removeListener(this.onTabRemovedHandler);
    }

    /**
     * @inheritdoc
     * @note Pages with a strict Content-Security-Policy (e.g. `script-src 'none'` or
     * `script-src 'self'` without `'unsafe-inline'`) will silently block the `<script>`
     * element bridge. The `browser.tabs.executeScript` call itself succeeds — the
     * isolated-world code that creates the tag runs fine — so the `.catch()` handler
     * never fires and no error is surfaced to the extension. A missing injection may
     * therefore produce no output and go undetected.
     * @note MV2 injects the complete self-contained patch with only the descriptor
     * list and the matched URL. The `nonce` and `secret` parameters inherited from
     * {@link AbstractRemoveParamInjectionService.executeInjection} are unused, so
     * no token or callable updater reaches the page DOM. A page script cannot
     * disable `$removeparam` by calling a token. A page script can still call the
     * native method through the readable MV2 re-application marker or tamper with
     * the shared descriptor state; these residual bypasses are documented in
     * `patchHistoryForRemoveParam`.
     */
    protected executeInjection(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        _nonce: string,
        _secret: string,
        url: string,
    ): void {
        this.executeMainWorldPatch(tabId, frameId, descriptors, url, 'document_start')
            .catch((e) => {
                logger.error('[tsweb.RemoveParamInjectionService.executeInjection]: failed to inject removeparam script:', e);
            });
    }

    /**
     * @inheritdoc
     * @note MV2 re-injects the complete self-contained patch with the new
     * descriptor list. Each application updates the descriptor state shared
     * with earlier wrappers and applies it to the current URL, so no
     * token-protected updater is needed. The abstract service skips an update
     * when the resolved descriptor list did not change and the URL has no
     * effective cleanup rule; a navigation that bypassed the wrapper still
     * re-injects to restore it. Every re-injection uses the `<script>` bridge,
     * so a strict page CSP blocks an update in the same way as the initial
     * injection. The `secret` and `nonce` parameters inherited from
     * {@link AbstractRemoveParamInjectionService.executeUpdate} are unused; they
     * stay declared to keep the inherited parameter positions, including the
     * matched URL that comes after them.
     */
    protected executeUpdate(
        tabId: number,
        frameId: number,
        _secret: string,
        descriptors: RemoveParamDescriptor[],
        _nonce: string,
        url: string,
    ): void {
        this.executeMainWorldPatch(tabId, frameId, descriptors, url)
            .catch((e: unknown) => {
                logger.error('[tsweb.RemoveParamInjectionService.executeUpdate]: failed to re-inject removeparam script:', e);
            });
    }

    /**
     * Injects the token-free patch into the page main world.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param descriptors Descriptors to apply.
     * @param url URL the descriptors were matched for.
     * @param runAt Optional injection time; the initial injection uses
     * `document_start`.
     *
     * @returns The `executeScript` promise.
     */
    // eslint-disable-next-line class-methods-use-this
    private executeMainWorldPatch(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        url: string,
        runAt?: 'document_start',
    ): Promise<unknown> {
        // The token-free page function keeps the inherited parameter order:
        // descriptors, nonce, secret, matched URL. MV2 passes no tokens.
        const args = `${JSON.stringify(descriptors)}, undefined, undefined, ${JSON.stringify(url)}`;
        const mainWorldScript = `;(${patchHistoryForRemoveParam.toString()})(${args});`;

        // Inject via <script> element so the code runs in the main world.
        // browser.tabs.executeScript runs in the isolated world — we need
        // the page's History.prototype, not the content script's copy.
        // eslint-disable-next-line max-len
        const code = `(function(){var s=document.createElement('script');s.textContent=${JSON.stringify(mainWorldScript)};(document.head||document.documentElement).appendChild(s);s.remove()})()`;

        return browser.tabs.executeScript(tabId, {
            code,
            frameId,
            ...(runAt ? { runAt } : {}),
            matchAboutBlank: true,
        });
    }
}
