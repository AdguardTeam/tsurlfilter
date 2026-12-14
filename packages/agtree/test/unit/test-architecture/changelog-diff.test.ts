import { describe, expect, it } from 'vitest';

import { compareCaseSources, formatChangelogFailure, resolveBase } from '../../../scripts/check-changelog-diff';

const baseSource = `
    const cases = [{
        id: 'net-basic-001',
        input: '||example.com^',
        spec: ['NET-1'],
        facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: '||example.com^' },
    }] satisfies Case[];
    export default defineCases('network/basic', cases);
`;

describe('changelog diff guard', () => {
    it('exempts added cases', () => {
        const currentSource = baseSource.replace('    }] satisfies Case[];', `    }, {
        id: 'net-basic-002',
        input: '@@||example.org^',
        spec: ['NET-2'],
        facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common', pattern: '||example.org^' },
    }] satisfies Case[];`);

        expect(compareCaseSources(baseSource, currentSource)).toEqual([]);
    });

    it('detects changed expectations in an existing case', () => {
        const currentSource = baseSource.replace("pattern: '||example.com^'", "pattern: 'example.com'");

        expect(compareCaseSources(baseSource, currentSource)).toEqual(['net-basic-001']);
    });

    it('detects removed cases', () => {
        expect(compareCaseSources(baseSource, 'const cases = [] satisfies Case[];')).toEqual(['net-basic-001']);
    });

    it('does not require a changelog for metadata-only changes', () => {
        const withMetadata = baseSource.replace(
            "spec: ['NET-1'],",
            "spec: ['NET-1'], refs: ['AG-63802'], known: 'AG-63806',",
        );
        const changedMetadata = withMetadata.replace('AG-63802', 'AG-63810');

        expect(compareCaseSources(withMetadata, changedMetadata)).toEqual([]);
    });

    it('resolves the default, explicit and GitHub base refs', () => {
        expect(resolveBase(undefined, {})).toBe('origin/release-wip/agtree-v6');
        expect(resolveBase('HEAD~2', { GITHUB_BASE_REF: 'ignored' })).toBe('HEAD~2');
        expect(resolveBase(undefined, { GITHUB_BASE_REF: 'release-wip/agtree-v6' }))
            .toBe('origin/release-wip/agtree-v6');
        expect(resolveBase(undefined, { GITHUB_BASE_REF: 'origin/custom' })).toBe('origin/custom');
    });

    it('prints each changed id and the required changelog path', () => {
        expect(formatChangelogFailure(['net-basic-001', 'cos-basic-002'])).toMatch(
            /net-basic-001[\s\S]*cos-basic-002[\s\S]*packages\/agtree\/CHANGELOG.md/,
        );
    });
});
