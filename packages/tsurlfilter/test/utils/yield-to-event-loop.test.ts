import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { yieldToEventLoop } from '../../src/utils/yield-to-event-loop';

describe('yieldToEventLoop', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('should resolve asynchronously via MessageChannel and close its ports', async () => {
        const closeSpy = vi.spyOn(MessagePort.prototype, 'close');
        let resolved = false;
        const promise = yieldToEventLoop().then(() => {
            resolved = true;
        });

        expect(resolved).toBe(false);

        await promise;

        expect(resolved).toBe(true);
        expect(closeSpy).toHaveBeenCalledTimes(2);
    });

    it('should fall back to setTimeout when MessageChannel is unavailable', async () => {
        vi.stubGlobal('MessageChannel', undefined);
        const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

        await yieldToEventLoop();

        expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
    });
});
