import { describe, expect, it } from 'vitest';

import { UboSandboxRunner } from '../../scripts/shared/ubo-sandbox';

describe('uBO sandbox command construction', () => {
    it('uses a user namespace and network namespace on Linux', () => {
        const command = UboSandboxRunner.createCommand('linux', '/usr/bin/node', ['--permission']);

        expect(command).toEqual({
            executable: 'unshare',
            args: ['--user', '--map-root-user', '--net', '--', '/usr/bin/node', '--permission'],
        });
    });

    it('keeps the macOS network profile and rejects unsupported platforms', () => {
        const command = UboSandboxRunner.createCommand('darwin', '/usr/bin/node', ['--permission']);

        expect(command.executable).toBe('/usr/bin/sandbox-exec');
        expect(command.args).toContain('/usr/bin/node');
        expect(() => UboSandboxRunner.createCommand('freebsd', '/usr/bin/node', [])).toThrow(/macOS and Linux/);
    });

    it.each([
        [1, 'unshare: unshare failed: Operation not permitted', undefined],
        [1, 'unshare: unshare failed: Permission denied', undefined],
        [1, 'unshare: unshare(0x50000000): Operation not permitted', undefined],
        [1, 'unshare: write failed /proc/self/uid_map: Operation not permitted', undefined],
        [null, '', 'ENOENT'],
    ])('recognizes unavailable Linux user namespaces without weakening isolation', (code, stderr, error) => {
        expect(UboSandboxRunner.isUserNamespaceUnavailable('linux', code, stderr, error)).toBe(true);
        expect(UboSandboxRunner.isUserNamespaceUnavailable('darwin', code, stderr, error)).toBe(false);
    });

    it.each([
        'Error: operation not permitted\n    at AstFilterParser.parse (/sandbox/parser.mjs:1:7)',
        'node:internal/fs/utils:351\nError: EACCES: permission denied, open \'/sandbox/parser.mjs\'',
        'unshare: failed to execute /usr/bin/node: Permission denied',
    ])('does not mask parser or Node.js failures as namespace outages', (stderr) => {
        expect(UboSandboxRunner.isUserNamespaceUnavailable('linux', 1, stderr)).toBe(false);
    });

    it('does not report infrastructure failure for a successful Linux command or EACCES start error', () => {
        expect(UboSandboxRunner.isUserNamespaceUnavailable('linux', 0, '')).toBe(false);
        expect(UboSandboxRunner.isUserNamespaceUnavailable('linux', null, '', 'EACCES')).toBe(false);
    });
});
