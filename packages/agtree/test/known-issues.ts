/**
 * @file Names of the issues that own known wrong results. The Jira key of every name is in `known-issue-keys.json`,
 * which is the only place for these keys.
 */

import jiraKeysJson from './known-issue-keys.json';

/**
 * Reason why a result is wrong today or why a piece of work is still open.
 */
export enum KnownIssue {
    /**
     * Defect of the current parser, generator, validator, converter or compatibility data.
     */
    LibraryDefect = 'library-defect',

    /**
     * Behavior or source file that changes with the v6 parsing architecture, AST, dialects and API contracts.
     */
    V6Architecture = 'v6-architecture',

    /**
     * Source file or structure violation that changes with the v6 public API and package entry points.
     */
    PublicApi = 'public-api',

    /**
     * Shared parser or cursor instance that goes away with the converter redesign.
     */
    ConverterRedesign = 'converter-redesign',

    /**
     * Memory allocation while a cursor reads a rule.
     */
    CursorAllocations = 'cursor-allocations',

    /**
     * Work that waits for the comparison and benchmark tools.
     */
    ComparisonTools = 'comparison-tools',

    /**
     * Source file that belongs to the test architecture.
     */
    TestArchitecture = 'test-architecture',
}

/**
 * Jira key that belongs to an ordinary issue reference.
 */
export type JiraKey = `${string}-${number}`;

/**
 * Jira key by issue name. The annotation makes a missing name a compile error.
 */
const JIRA_KEYS: Readonly<Record<KnownIssue, string>> = jiraKeysJson;

/**
 * Checks issue names that TypeScript cannot check, such as names read from JSON files.
 */
export class KnownIssues {
    /**
     * Tells whether a value is the name of a known issue.
     *
     * @param value Value to test.
     *
     * @returns Whether the value is a member value of {@link KnownIssue}.
     */
    public static isKnownIssue(value: unknown): value is KnownIssue {
        return typeof value === 'string' && Object.hasOwn(JIRA_KEYS, value);
    }

    /**
     * Checks every `issue` field of recorded JSON data, at any depth.
     *
     * @param data Parsed JSON data.
     *
     * @returns The same data.
     *
     * @throws If an `issue` field does not name a known issue.
     */
    public static checkRecords<T>(data: T): T {
        if (data && typeof data === 'object') {
            for (const [key, value] of Object.entries(data)) {
                if (key === 'issue' && !KnownIssues.isKnownIssue(value)) {
                    throw new Error(`Unknown issue ${JSON.stringify(value)}. Use a name from test/known-issues.ts`);
                }
                KnownIssues.checkRecords(value);
            }
        }
        return data;
    }
}
