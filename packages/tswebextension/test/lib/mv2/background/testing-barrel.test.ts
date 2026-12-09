import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

const SEND_APP_MESSAGE_MODULE = '../../../../src/lib/common/content-script/send-app-message';

// The first import of the whole background barrel is slow on loaded CI runners.
const BARREL_IMPORT_TIMEOUT_MS = 30_000;

describe('testing barrel', () => {
    it('does not start the content script when importing background APIs', async () => {
        vi.useFakeTimers();

        const sendAppMessage = vi.fn().mockResolvedValue(undefined);
        vi.doMock(SEND_APP_MESSAGE_MODULE, () => ({ sendAppMessage }));

        try {
            await import('../../../../src/lib');
            await Promise.resolve();

            expect(sendAppMessage).not.toHaveBeenCalled();
        } finally {
            vi.clearAllTimers();
            vi.useRealTimers();
            vi.doUnmock(SEND_APP_MESSAGE_MODULE);
        }
    }, BARREL_IMPORT_TIMEOUT_MS);
});
