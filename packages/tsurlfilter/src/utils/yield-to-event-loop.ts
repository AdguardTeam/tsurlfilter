/**
 * Yields execution to the next event loop task.
 *
 * `MessageChannel` avoids the minimum delay applied to nested timers while still
 * allowing pending tasks, including browser messages and UI updates, to run.
 * A promise microtask would not return control to the event loop. The timer
 * fallback supports environments where `MessageChannel` is unavailable.
 *
 * @returns Promise resolved in a subsequent event loop task.
 */
export const yieldToEventLoop = (): Promise<void> => {
    if (typeof MessageChannel === 'undefined') {
        return new Promise((resolve) => { setTimeout(resolve, 0); });
    }

    return new Promise((resolve) => {
        const channel = new MessageChannel();

        channel.port1.onmessage = () => {
            channel.port1.close();
            channel.port2.close();
            resolve();
        };

        channel.port2.postMessage(undefined);
    });
};
