import { describe, expect, it } from 'vitest';

import jiraKeys from '../../known-issue-keys.json';
import { KnownIssue, KnownIssues } from '../../known-issues';

describe('known issues', () => {
    it('maps every name to one Jira key and has no unused key', () => {
        expect(Object.keys(jiraKeys).sort()).toEqual(Object.values(KnownIssue).sort());
        expect(new Set(Object.values(jiraKeys)).size).toBe(Object.keys(jiraKeys).length);
        for (const key of Object.values(jiraKeys)) {
            expect(key).toMatch(/^AG-\d+$/);
        }
    });

    it('accepts recorded data with known issue names', () => {
        const data = { nested: [{ count: 1, issue: 'library-defect' }] };
        expect(KnownIssues.checkRecords(data)).toBe(data);
    });

    it.each(['AG-1', 'toString', null])('rejects %s as an issue name in recorded data', (issue) => {
        expect(() => KnownIssues.checkRecords({ nested: [{ issue }] })).toThrow(/Unknown issue/);
    });
});
