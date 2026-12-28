/**
 * @file List that keeps every text once.
 */

/**
 * List of different texts, in the order in which they were added.
 */
export class TextList {
    /**
     * Texts.
     */
    public readonly texts: string[] = [];

    /**
     * Gets the index of a text, and adds it if it is new.
     *
     * @param text Text.
     *
     * @returns Index.
     */
    public add(text: string): number {
        const index = this.texts.indexOf(text);
        return index < 0 ? this.texts.push(text) - 1 : index;
    }
}
