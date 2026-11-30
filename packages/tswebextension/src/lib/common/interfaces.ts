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
 * Frame type of the frame that sent a message, as reported by Chrome's
 * `Runtime.MessageSender.frameType`.
 *
 * @see {@link https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender}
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
 * Extends the webextension-polyfill typing with Chrome-specific
 * `Runtime.MessageSender` fields missing from
 * `@types/webextension-polyfill`: `documentLifecycle` (Chrome 106+) and
 * `frameType` (Chrome 109+). Both are absent in browsers that do not
 * support them, so every use must treat them as optional.
 *
 * @see {@link https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender}
 */
export type ContentScriptMessageSender = browser.Runtime.MessageSender & {
    /**
     * The lifecycle state of the document that sent the message.
     */
    documentLifecycle?: DocumentLifecycle;

    /**
     * The type of the frame that sent the message.
     */
    frameType?: MessageSenderFrameType;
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
