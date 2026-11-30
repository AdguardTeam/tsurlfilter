import type browser from 'webextension-polyfill';

import { type HTTPMethod, type NetworkRule, type RequestType } from '@adguard/tsurlfilter';

/**
 * Request Match Query.
 */
export interface MatchQuery {
    requestUrl: string;
    frameUrl: string;
    requestType: RequestType;
    frameRule?: NetworkRule | null;
    method?: HTTPMethod;
}

/**
 * See {@link https://developer.chrome.com/docs/web-platform/prerender-pages#how_is_a_page_prerendered}.
 */
export enum DocumentLifecycle {
    Prerender = 'prerender',
    Active = 'active',
    Cached = 'cached',
    PendingDeletion = 'pending_deletion',
}

/**
 * Frame type of a frame, as reported by the `webNavigation` API
 * (`FrameType` in Chrome, see `extensionTypes.FrameType`).
 *
 * @see {@link https://developer.chrome.com/docs/extensions/reference/api/webNavigation}
 */
export enum MessageSenderFrameType {
    /**
     * The top-level frame of a document tree. A tab can host two document
     * trees while a page is prerendering: the active one and the prerendered
     * one, each with its own outermost frame.
     */
    OutermostFrame = 'outermost_frame',

    /**
     * A nested frame.
     */
    SubFrame = 'sub_frame',

    /**
     * A fenced frame.
     */
    FencedFrame = 'fenced_frame',
}

/**
 * Sender of a content-script message.
 *
 * Extends the webextension-polyfill typing with the Chrome-specific
 * `Runtime.MessageSender.documentLifecycle` field missing from
 * `@types/webextension-polyfill` (Chrome 106+). The field is absent in
 * browsers that do not support it, so every use must treat it as optional.
 *
 * Note that `Runtime.MessageSender` has no frame type field; the frame type
 * of a sender is resolved from `webNavigation.getFrame` when needed.
 *
 * @see {@link https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender}
 */
export type ContentScriptMessageSender = browser.Runtime.MessageSender & {
    /**
     * The lifecycle state of the document that sent the message.
     */
    documentLifecycle?: DocumentLifecycle;
};

/**
 * Firefox-specific frame ancestor info from webRequest.onBeforeRequest.
 *
 * @see https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRequest#frameancestors
 */
export type FrameAncestor = {
    /**
     * The URL that the document was loaded from.
     */
    url: string;

    /**
     * The frameId of the document.
     */
    frameId: number;
};
