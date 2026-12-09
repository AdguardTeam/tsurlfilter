/**
 * @file
 * This file contains constants for communication between background and content scripts.
 * This constants are separated from message.ts to reduce bundle size,
 * because rollup cannot tree-shake tswebextension library code.
 */

/**
 * Name of the message handler.
 * It is needed for determining specific tswebextension message from other messages.
 */
export const MESSAGE_HANDLER_NAME = 'tsWebExtension' as const;

/**
 * Type of the readiness signal the main-world `$removeparam` History API patch
 * sends after installation, so the isolated-world bridge can forward it to the
 * background.
 *
 * The patch function is serialized with `Function.prototype.toString()` for
 * MV2 and runs in the page context, so it cannot import this constant: its
 * callers pass the value in.
 */
export const REMOVE_PARAM_READY_MESSAGE_TYPE = 'adguard:removeparam:ready' as const;

/**
 * Message types for communication between background and content scripts.
 */
export enum MessageType {
    ProcessShouldCollapse = 'processShouldCollapse',
    GetCosmeticData = 'getCosmeticData',
    GetCookieRules = 'getCookieRules',
    SaveCookieLogEvent = 'saveCookieLogEvent',
    InitAssistant = 'initAssistant',
    CloseAssistant = 'closeAssistant',
    AssistantCreateRule = 'assistantCreateRule',
    SaveCssHitsStats = 'saveCssHitsStats',
    GetCollectHitStats = 'getCollectHitStats',
    SetCollectHitStats = 'setCollectHitStats',
}
