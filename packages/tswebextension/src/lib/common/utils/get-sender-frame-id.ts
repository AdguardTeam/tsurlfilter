import type browser from 'webextension-polyfill';

import { MAIN_FRAME_ID } from '../constants';

/**
 * Returns the frame ID of a content-script message sender.
 *
 * Some browsers do not report the frame ID for main-frame senders, so it
 * falls back to the main frame ID.
 *
 * @param sender Content-script message sender.
 *
 * @returns Frame ID of the sender.
 */
export function getSenderFrameId(sender: browser.Runtime.MessageSender): number {
    return sender.frameId || MAIN_FRAME_ID;
}
