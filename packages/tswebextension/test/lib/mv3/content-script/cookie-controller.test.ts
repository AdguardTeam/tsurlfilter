/**
 * @vitest-environment jsdom
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import * as SendMessageModule from '../../../../src/lib/common/content-script/send-app-message';
import { MessageType } from '../../../../src/lib/common/message-constants';
import { CookieController } from '../../../../src/lib/mv3/content-script/cookie-controller';

describe('MV3 CookieController prerendering', () => {
    afterEach(() => {
        delete (document as unknown as { prerendering?: boolean }).prerendering;
    });

    it('defers the cookie rules request until the document is activated', async () => {
        const prerenderingDocument = document as unknown as { prerendering?: boolean };
        prerenderingDocument.prerendering = true;

        const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
            .mockResolvedValue({
                isAppStarted: true,
                cookieRules: [],
            });

        const cookieController = new CookieController();
        cookieController.init();

        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });

        // The background tab context still describes the previous page while
        // the document is prerendering, so no rules must be requested yet.
        expect(sendAppMessageSpy).not.toHaveBeenCalled();

        // The document becomes the active page.
        prerenderingDocument.prerendering = false;
        document.dispatchEvent(new Event('prerenderingchange'));

        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });

        expect(sendAppMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
            type: MessageType.GetCookieRules,
            payload: { documentUrl: document.location.href },
        }));
    });
});
