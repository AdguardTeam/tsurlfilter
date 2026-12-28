import { describe, expect, it } from 'vitest';

import { countVersionWords, isAgentVersion } from '../../../src/structural/comment/agent-version';

describe('agent versions', () => {
    it.each([
        '1.0', '1.2.3', '1.0.15.0', '0.0', '1.2-beta', '1.2-beta.1', '1.2.3-0a.-', '1.2+01.b', '1.2-a+b',
        '1.2-0', '1.2-9', '1.2-10', '1.2-A', '1.2-Z', '1.2-a', '1.2-z',
    ])('accepts %s', (version) => {
        expect(isAgentVersion(version, 0, version.length)).toBe(true);
    });

    it.each([
        '', '1', '1.', '.1', '01.2', '1.02', '1.2.3.4.5', '1.2-', '1.2-01', '1.2-a..b', '1.2+', '1.2+a+b', '1.2a',
        '1.2_', '1.2,', 'v1.2', '1.2-@', '1.2-[', '1.2-`', '1.2-{', '1.2-/', '1.2-:',
    ])('rejects %s', (version) => {
        expect(isAgentVersion(version, 0, version.length)).toBe(false);
    });

    it('reads only the given range', () => {
        expect(isAgentVersion('x1.2.3y', 1, 6)).toBe(true);
        expect(isAgentVersion('1.2.3', 0, 2)).toBe(false);
    });

    it.each(['9', '.', '.5', 'a', '-b', '-', '+c', '+', ' 1.2'])('does not read a %s after the range', (next) => {
        for (const version of ['1.2', '1.2.3.4', '1.2-a', '1.2-1', '1.2+a']) {
            expect(isAgentVersion(`${version}${next}`, 0, version.length)).toBe(true);
            expect(countVersionWords(`A ${version}${next}`, 2, 2 + version.length)).toBe(1);
        }
        expect(isAgentVersion(`1${next}`, 0, 1)).toBe(false);
        expect(countVersionWords(`1${next}`, 0, 1)).toBe(0);
        expect(countVersionWords(`1.${next}`, 0, 2)).toBe(0);
    });

    it.each([
        ['AdGuard', 0],
        ['AdGuard 1', 0],
        ['AdGuard 1.0', 1],
        ['AdGuard 1.0, 2.0', 2],
        ['AdGuard 1.0\t(2.0)', 2],
        ['AdGuard 1.2.3a', 1],
        ['AdGuard 1.2a', 0],
        ['AdGuard v1.2', 0],
        ['AdGuard 1.0/2.0', 1],
        ['AdGuard 1..2 a_1.2', 0],
        ['AdGuard 10 0.1', 1],
        ['AdGuard 10.25', 1],
    ])('counts the words with a version in %s', (agent, expected) => {
        expect(countVersionWords(agent, 0, agent.length)).toBe(expected);
    });
});
