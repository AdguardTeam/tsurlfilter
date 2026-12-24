/**
 * @file Modifiers of resource types. The compatibility table of modifiers uses them too, so they do not depend on it.
 */

import { ResourceType } from '../schemas/resource-type';

/**
 * Map of resource types to their corresponding adblock modifier names.
 *
 * @note Record type is used to ensure that all resource types are present in the map.
 */
export const RESOURCE_TYPE_MODIFIER_MAP: Readonly<Record<ResourceType, string>> = Object.freeze({
    [ResourceType.MainFrame]: 'document',
    [ResourceType.SubFrame]: 'subdocument',
    [ResourceType.Stylesheet]: 'stylesheet',
    [ResourceType.Script]: 'script',
    [ResourceType.Image]: 'image',
    [ResourceType.Font]: 'font',
    [ResourceType.Object]: 'object',
    [ResourceType.XmlHttpRequest]: 'xmlhttprequest',
    [ResourceType.Ping]: 'ping',
    [ResourceType.Media]: 'media',
    [ResourceType.WebSocket]: 'websocket',
    [ResourceType.Other]: 'other',
});

/**
 * Main names of the modifiers in {@link RESOURCE_TYPE_MODIFIER_MAP}.
 */
export const RESOURCE_TYPE_MODIFIERS: ReadonlySet<string> = new Set(Object.values(RESOURCE_TYPE_MODIFIER_MAP));
