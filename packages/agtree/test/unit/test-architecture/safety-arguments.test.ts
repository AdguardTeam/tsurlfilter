import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const PACKAGE_DIRECTORY = fileURLToPath(new URL('../../..', import.meta.url));
const INVALID_INVOCATIONS = [
    ['run-fuzz', ['--seed'], 'non-negative integer'],
    ['run-fuzz', ['--seed', 'Infinity'], 'non-negative integer'],
    ['run-fuzz', ['--case', '-1'], 'non-negative integer'],
    ['run-fuzz', ['--cases', '-1'], 'positive integer'],
    ['run-fuzz', ['--minutes', 'nope'], 'positive number'],
    ['run-fuzz', ['--minutes', '0'], 'positive number'],
    ['run-fuzz', ['--minutes'], 'positive number'],
    ['run-grammar', ['--seed', 'Infinity'], 'non-negative integer'],
    ['run-grammar', ['--case', '-1'], 'non-negative integer'],
    ['run-grammar', ['--cases', '-1'], 'positive integer'],
    ['run-grammar', ['--cases'], 'positive integer'],
    ['run-corpus', ['--full', '--limit', 'nope'], 'positive safe integer'],
    ['run-corpus', ['--full', '--limit', 'Infinity'], 'positive safe integer'],
    ['run-corpus', ['--full', '--limit', '1.5'], 'positive safe integer'],
    ['run-corpus', ['--full', '--limit', '9007199254740992'], 'positive safe integer'],
    ['run-corpus', ['--full', '--limit'], 'positive safe integer'],
] as const;

describe('safety-net numeric CLI arguments', () => {
    it.each(INVALID_INVOCATIONS)('%s %s rejects invalid numeric input', (script, args, message) => {
        const result = spawnSync(process.execPath, [
            '--import',
            'tsx',
            `scripts/${script}.ts`,
            ...args,
        ], {
            cwd: PACKAGE_DIRECTORY,
            encoding: 'utf8',
            timeout: 120_000,
        });
        expect(result.signal).not.toBe('SIGTERM');
        expect(result.status).not.toBe(0);
        expect(`${result.stdout}${result.stderr}`).toContain(message);
    });
});
