import { type JsonNode, JsonNodeKind, RegistryJsonParser } from './known-difference-json-parser';
import { LISTS_REVISION } from './known-difference-types';

/**
 * One source replacement.
 */
interface SourceReplacement {
    /**
     * Inclusive replacement offset.
     */
    start: number;

    /**
     * Exclusive replacement offset.
     */
    end: number;

    /**
     * Replacement text.
     */
    text: string;
}

/**
 * Byte-preserving known-difference count updates.
 */
export class KnownDifferenceRegistryCounts {
    /**
     * Rewrites count values or count objects without adding or removing entries.
     *
     * An existing count of the public lists is kept, because the other commands never observe it.
     *
     * @param source Original registry JSON.
     * @param updates Complete observed counts keyed by registry entry identifier.
     *
     * @returns Registry JSON with no changes outside entry count objects.
     */
    public static rewrite(source: string, updates: Record<string, Record<string, number>>): string {
        const root = new RegistryJsonParser(source).parse();
        const entries = KnownDifferenceRegistryCounts.member(root, 'entries');
        if (!entries || entries.kind !== JsonNodeKind.Array) {
            throw new Error('Known-difference registry has no entries array');
        }
        const entryIds = new Set<string>();
        const replacements: SourceReplacement[] = [];
        for (const entry of entries.elements ?? []) {
            const id = KnownDifferenceRegistryCounts.member(entry, 'id')?.value;
            if (!id) {
                throw new Error('Known-difference registry entry has no id');
            }
            entryIds.add(id);
            if (!Object.prototype.hasOwnProperty.call(updates, id)) {
                continue;
            }
            const count = KnownDifferenceRegistryCounts.member(entry, 'count');
            if (!count || count.kind !== JsonNodeKind.Object) {
                throw new Error(`Known-difference entry has no count object: ${id}`);
            }
            const listCount = KnownDifferenceRegistryCounts.member(count, LISTS_REVISION);
            KnownDifferenceRegistryCounts.updateCount(source, count, {
                ...(listCount ? { [LISTS_REVISION]: Number(source.slice(listCount.start, listCount.end)) } : {}),
                ...updates[id],
            }, replacements);
        }
        for (const id of Object.keys(updates)) {
            if (!entryIds.has(id)) {
                throw new Error(`Cannot update counts for unknown registry entry: ${id}`);
            }
            const counts = Object.entries(updates[id]);
            if (counts.length === 0) {
                throw new Error(`At least one corpus revision count is required for ${id}`);
            }
            for (const [revision, count] of counts) {
                if (!revision || !Number.isSafeInteger(count) || count <= 0) {
                    throw new Error(`Invalid observed count for ${id}: ${revision}`);
                }
            }
        }
        let updated = source;
        for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
            updated = `${updated.slice(0, replacement.start)}${replacement.text}${updated.slice(replacement.end)}`;
        }
        return updated;
    }

    /**
     * Finds one object member.
     *
     * @param node Potential object node.
     * @param key Member key.
     *
     * @returns Member value or undefined.
     */
    private static member(node: JsonNode, key: string): JsonNode | undefined {
        return node.members?.find((member) => member.key === key)?.value;
    }

    /**
     * Adds number-only replacements when revision keys are unchanged.
     *
     * @param source Original registry source.
     * @param count Count object node.
     * @param counts Complete replacement counts.
     * @param replacements Destination replacements.
     */
    private static updateCount(
        source: string,
        count: JsonNode,
        counts: Record<string, number>,
        replacements: SourceReplacement[],
    ): void {
        const members = count.members ?? [];
        const existingKeys = members.map((member) => member.key);
        const updatedKeys = Object.keys(counts);
        const sameKeys = existingKeys.length === updatedKeys.length
            && existingKeys.every((key) => Object.prototype.hasOwnProperty.call(counts, key));
        if (sameKeys) {
            for (const member of members) {
                if (member.value.kind !== JsonNodeKind.Number) {
                    throw new Error(`Count for revision ${member.key} is not a number`);
                }
                replacements.push({
                    start: member.value.start,
                    end: member.value.end,
                    text: String(counts[member.key]),
                });
            }
            return;
        }
        const orderedKeys = [
            ...existingKeys.filter((key) => Object.prototype.hasOwnProperty.call(counts, key)),
            ...updatedKeys.filter((key) => !existingKeys.includes(key)).sort(),
        ];
        const orderedCounts = Object.fromEntries(orderedKeys.map((key) => [key, counts[key]]));
        replacements.push({
            start: count.start,
            end: count.end,
            text: KnownDifferenceRegistryCounts.renderCount(source, count, orderedCounts),
        });
    }

    /**
     * Renders changed revision keys inside the original count object's indentation.
     *
     * @param source Original registry source.
     * @param count Original count node.
     * @param counts Ordered replacement counts.
     *
     * @returns Replacement count object.
     */
    private static renderCount(
        source: string,
        count: JsonNode,
        counts: Record<string, number>,
    ): string {
        const original = source.slice(count.start, count.end);
        const properties = Object.entries(counts).map(([revision, value]) => (
            `${JSON.stringify(revision)}: ${value}`
        ));
        if (!original.includes('\n')) {
            return `{ ${properties.join(', ')} }`;
        }
        const lineStart = source.lastIndexOf('\n', count.start) + 1;
        const baseIndent = /^[\t ]*/.exec(source.slice(lineStart, count.start))?.[0] ?? '';
        const innerIndent = `${baseIndent}    `;
        return [
            '{',
            ...properties.map((property, index) => (
                `${innerIndent}${property}${index + 1 < properties.length ? ',' : ''}`
            )),
            `${baseIndent}}`,
        ].join('\n');
    }
}
