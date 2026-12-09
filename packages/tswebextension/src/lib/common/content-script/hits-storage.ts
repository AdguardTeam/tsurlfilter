/**
 * This storage is used to keep track of counted rules received from node elements.
 */
export class HitsStorage {
    /**
     * Map storage.
     *
     * A `WeakMap` keeps the same `isCounted`/`setCounted` contract without
     * retaining an element after the page drops it.
     */
    private map = new WeakMap<object, Set<string>>();

    /**
     * Checks if element is counted.
     *
     * @param element Html element.
     * @param rule Rule text.
     *
     * @returns True if element is counted.
     */
    public isCounted(element: object, rule: string): boolean {
        return this.map.get(element)?.has(rule) ?? false;
    }

    /**
     * Stores rule-element info in storage.
     *
     * @param element Html element.
     * @param rule Rule text.
     */
    public setCounted(element: object, rule: string): void {
        let rules = this.map.get(element);
        if (!rules) {
            rules = new Set();
            this.map.set(element, rules);
        }

        rules.add(rule);
    }
}
