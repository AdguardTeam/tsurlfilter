import { type Runtime } from 'webextension-polyfill';

import { type RegistrationResult } from './canvas-protection/contracts';
import { type FilteringLogEvent } from './filtering-log';
import { type Message } from './message';
import { type EventChannelInterface } from './utils/channels';
import { type RuleTextProvider } from './utils/rule-text-provider';

export type MessageHandler = (
    message: Message,
    sender: Runtime.MessageSender,
) => Promise<unknown>;

export interface AppInterface<
    TConfiguration,
    TConfigurationContext,
    TConfigurationResult,
> extends RuleTextProvider {
    /**
     * Configuration context.
     */
    // TODO: make property required
    configuration?: TConfigurationContext;

    /**
     * Is app started.
     */
    isStarted: boolean;

    /**
     * Fires on filtering log event.
     */
    onFilteringLogEvent: EventChannelInterface<FilteringLogEvent>;

    /**
     * Fires when a rule has been created from the helper.
     */
    onAssistantCreateRule: EventChannelInterface<string>;

    /**
     * Starts api.
     *
     * @param configuration App configuration.
     */
    start: (configuration: TConfiguration) => Promise<TConfigurationResult>;

    /**
     * Updates configuration.
     *
     * @param configuration App configuration.
     */
    configure: (configuration: TConfiguration) => Promise<TConfigurationResult>;

    /**
     * Stops api.
     */
    stop: () => Promise<void>;

    /**
     * Launches assistant in the current tab.
     *
     * @param tabId Id of the tab to launch assistant in.
     */
    openAssistant: (tabId: number) => void;

    /**
     * Closes assistant.
     */
    closeAssistant: (tabId: number) => void;

    /**
     * Returns number of active rules.
     */
    getRulesCount: () => number;

    /**
     * Returns a message handler that will listen to internal messages,
     * for example: message for get computed css for content-script.
     *
     * @returns Messages handler.
     */
    getMessageHandler: () => MessageHandler;

    /**
     * Updates canvas opt-in and waits for the browser registration result.
     *
     * @param enabled Whether canvas protection is requested.
     */
    setCanvasProtectionEnabled(enabled: boolean): Promise<RegistrationResult>;

    /**
     * Returns the most recent canvas protection registration result.
     */
    getCanvasProtectionState(): RegistrationResult;
}
