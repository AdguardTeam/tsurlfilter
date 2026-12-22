import { readFileSync } from 'node:fs';

const JIRA_KEYS = JSON.parse(readFileSync(new URL('../../test/known-issue-keys.json', import.meta.url), 'utf8'));

/**
 * Checks known-issue names in scripts that plain Node.js runs and that cannot import the `KnownIssue` enum.
 */
export class KnownIssueNames {
    /**
     * Tells whether a value is the name of a known issue.
     *
     * @param value Value to test.
     *
     * @returns Whether `test/known-issue-keys.json` contains the name.
     */
    static has(value) {
        return typeof value === 'string' && Object.hasOwn(JIRA_KEYS, value);
    }

    /**
     * Returns a known-issue name after checking it.
     *
     * @param name Name to check.
     *
     * @returns The same name.
     *
     * @throws If the name is unknown.
     */
    static check(name) {
        if (!KnownIssueNames.has(name)) {
            throw new Error(`Unknown issue ${JSON.stringify(name)}. Use a name from test/known-issue-keys.json`);
        }
        return name;
    }
}
