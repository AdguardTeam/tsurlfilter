/**
 * Public package entries read by consumer scenarios.
 */
export enum ConsumerEntry {
    Root = '.',
    Cursor = './cursor',
    Vocabulary = './vocabulary',
    Values = './values',
    Converter = './converter',
}

/**
 * Rule cursors whose members are probed on a scanned rule.
 */
export enum ConsumerCursor {
    Network = 'Network',
    Cosmetic = 'Cosmetic',
}

/**
 * One public API needed by a scenario row.
 */
export interface ConsumerRequirement {
    /**
     * Public package entry that must export the API.
     */
    entry: ConsumerEntry;

    /**
     * Dotted member path below the entry namespace. With a cursor, one cursor member name.
     */
    member: string;

    /**
     * Cursor that must have the member. Only scanning one rule can show this.
     */
    cursor?: ConsumerCursor;
}

/**
 * Loaded public entry namespaces. A missing entry has no key.
 */
export type ConsumerApi = Partial<Record<ConsumerEntry, Record<string, unknown>>>;

/**
 * Minimal pull scanner used only by the cursor member probe.
 */
interface ProbeScanner {
    open(source: string): void;
    next(): { kind: string } | null;
    release?(): void;
}

const PROBE_SOURCE = '||example.org^$script\nexample.org##.ad\n';
const SCANNER_REQUIREMENTS: readonly ConsumerRequirement[] = [
    { entry: ConsumerEntry.Cursor, member: 'FilterListScanner.prototype.open' },
    { entry: ConsumerEntry.Cursor, member: 'FilterListScanner.prototype.next' },
];

/**
 * Detects public APIs in loaded entries. It has no Node dependency, so browser rows use it too.
 */
export class ConsumerApis {
    /**
     * Lists the public APIs that a row needs and the artifact does not have.
     *
     * @param api Loaded public namespaces.
     * @param requirements APIs needed by the row.
     *
     * @returns Unique names of missing APIs in requirement order.
     */
    public static missing(api: ConsumerApi, requirements: readonly ConsumerRequirement[]): string[] {
        const absent = requirements.filter((item) => !item.cursor && !ConsumerApis.has(api, item));
        const members = requirements.filter((item) => item.cursor);
        // Without a scanner no cursor exists, and the missing scanner is the reason to report.
        if (members.length > 0 && SCANNER_REQUIREMENTS.every((item) => ConsumerApis.has(api, item))) {
            absent.push(...ConsumerApis.missingCursorMembers(api, members));
        }
        return [...new Set(absent.map(ConsumerApis.describe))];
    }

    /**
     * Formats one requirement for a report note.
     *
     * @param requirement Public API requirement.
     *
     * @returns Entry and API name.
     */
    private static describe(requirement: ConsumerRequirement): string {
        const owner = requirement.cursor ? `${requirement.cursor}Cursor.` : '';
        return `${requirement.entry} ${owner}${requirement.member.replace('.prototype.', '.')}`;
    }

    /**
     * Checks a member path without calling accessors on its last segment.
     *
     * @param api Loaded public namespaces.
     * @param requirement Public API requirement.
     *
     * @returns Whether the public API exists.
     */
    private static has(api: ConsumerApi, requirement: ConsumerRequirement): boolean {
        let value: unknown = api[requirement.entry];
        for (const segment of requirement.member.split('.')) {
            if (value === null || (typeof value !== 'object' && typeof value !== 'function')
                || !(segment in value)) {
                return false;
            }
            const owner = value as Record<string, unknown>;
            // An accessor on a prototype has no instance to read, so its presence is enough.
            if (Object.getOwnPropertyDescriptor(owner, segment)?.get) {
                return true;
            }
            value = owner[segment];
        }
        return value !== undefined;
    }

    /**
     * Scans one network and one cosmetic rule and checks cursor members.
     *
     * @param api Loaded public namespaces with a pull scanner.
     * @param requirements Cursor member requirements.
     *
     * @returns Requirements whose member is absent.
     */
    private static missingCursorMembers(
        api: ConsumerApi,
        requirements: readonly ConsumerRequirement[],
    ): ConsumerRequirement[] {
        const Scanner = api[ConsumerEntry.Cursor]!.FilterListScanner as new () => ProbeScanner;
        const scanner = new Scanner();
        const absent = new Set(requirements);
        scanner.open(PROBE_SOURCE);
        for (let cursor = scanner.next(); cursor !== null; cursor = scanner.next()) {
            for (const requirement of requirements) {
                if (cursor.kind === requirement.cursor && requirement.member in cursor) {
                    absent.delete(requirement);
                }
            }
        }
        scanner.release?.();
        return [...absent];
    }
}
