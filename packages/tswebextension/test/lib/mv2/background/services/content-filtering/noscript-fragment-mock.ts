import { type MockInstance, vi } from 'vitest';

/**
 * Give the simple, paired noscript tags in the jsdom fixtures a raw text context.
 * The Firefox suite exercises the browser's own handling of arbitrary markup.
 *
 * @returns A spy on the native fragment setter.
 */
export const mockNoscriptText = (): MockInstance<(value: string) => void> => {
    const setHtml = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!.set!;
    return vi.spyOn(Element.prototype, 'innerHTML', 'set').mockImplementation(function setFragment(
        this: Element,
        html: string,
    ) {
        setHtml.call(this, html.replace(/<(\/?)noscript\b/gi, '<$1xmp'));
        this.querySelectorAll('xmp').forEach((raw) => {
            const element = this.ownerDocument.createElement('noscript');
            element.textContent = raw.textContent;
            raw.replaceWith(element);
        });
    });
};
