import { type ListItem, type ListItemNodeType } from '../../nodes';
import { EMPTY, NEGATION_MARKER } from '../../shared/constants';

/**
 * Utility class for generating string representations of list items.
 */
export class ListItemsGenerator {
    /**
     * Generates a string representation of a list of items.
     *
     * @template T Type of the list items.
     *
     * @param items List of items to generate.
     * @param separator Separator character.
     *
     * @returns String representation of the list of items.
     */
    public static generate = <T extends ListItemNodeType>(items: ListItem<T>[], separator: string): string => {
        let result = EMPTY;

        // Appending to one string is faster than `map()` and `join()`
        for (let i = 0; i < items.length; i += 1) {
            const item = items[i];
            if (i > 0) {
                result += separator;
            }
            if (item.exception) {
                result += NEGATION_MARKER;
            }
            result += item.value;
        }

        return result;
    };
}
