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

describe('MV3 CookieController', () => {
    afterEach(() => {
        delete (document as unknown as { prerendering?: boolean }).prerendering;
    });

    it('requests cookie rules immediately, while the document is prerendering too', async () => {
        // Cookie rules must be applied during prerendering as before: a rule
        // removing a cookie set by the prerendered page has to run even if
        // the prerender is later discarded. The background classifies the
        // document itself.
        (document as unknown as { prerendering?: boolean }).prerendering = true;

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

        expect(sendAppMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
            type: MessageType.GetCookieRules,
            payload: { documentUrl: document.location.href },
        }));
    });
});
