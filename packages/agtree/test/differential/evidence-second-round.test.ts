import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { CanonicalField } from '../../scripts/differential/canon';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    KnownDifferenceRegistryAssertions,
    type KnownDifferenceRegistryData,
    RegistryBaseline,
} from '../../scripts/differential/known-differences';

const directories: string[] = [];
const makePackageRoot = (testSource: string, changelog = '- Keep raw behavior.\n'): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-evidence-ast-'));
    directories.push(root);
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'differential', 'fixture.test.ts'),
        `import { describe, it, test } from 'vitest';\n${testSource}`,
    );
    writeFileSync(path.join(root, 'CHANGELOG.md'), changelog);
    return root;
};

const makeRegistry = (reference = ReferenceKind.Ubo): KnownDifferenceRegistryData => ({
    reference,
    baseline: reference === ReferenceKind.Released ? RegistryBaseline.V5 : undefined,
    lock: 'test.lock.json',
    entries: [{
        id: 'UBO-D001',
        match: {
            field: CanonicalField.NetPattern,
            family: 'network/network',
            signature: '-a+a',
            inputPattern: '^\\|\\|example\\.',
            ...(reference === ReferenceKind.Released ? { aspect: AdapterAspect.Text } : {}),
        },
        class: DifferenceClass.NormalizationDifference,
        explanation: 'The implementations expose different raw values.',
        references: ['https://example.com/reference'],
        justification: 'The intentional representation retains all information.',
        regressionTest: 'test/differential/fixture.test.ts#keeps behavior',
        count: { 'test@1': 1 },
        owner: 'test-owner',
        review: { before: '7.0.0' },
        ...(reference === ReferenceKind.Released ? {
            example: { input: '! example', old: 'old', new: 'new' },
            changelog: 'CHANGELOG.md#Keep raw behavior.',
        } : {}),
    }],
});

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('TypeScript evidence declarations', () => {
    it('rejects a test declaration that exists only in a comment', () => {
        const packageRoot = makePackageRoot("// it('keeps behavior', () => {});\n");

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot))
            .toThrow(/declared test/i);
    });

    it('rejects a test declaration that exists only in a string', () => {
        const packageRoot = makePackageRoot('const text = "it(\'keeps behavior\', () => {});";\n');

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot))
            .toThrow(/declared test/i);
    });

    it.each([
        "it.skip('keeps behavior', () => {});\n",
        "it.todo('keeps behavior');\n",
        "test.skip('keeps behavior', () => {});\n",
        "test.todo('keeps behavior');\n",
        "describe.skip('suite', () => { it('keeps behavior', () => {}); });\n",
    ])('rejects inactive evidence %s', (source) => {
        const packageRoot = makePackageRoot(source);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot))
            .toThrow(/inactive|declared test/i);
    });

    it('accepts active each evidence and separate known-failing evidence', () => {
        const activeRoot = makePackageRoot("it.each([1, 2])('keeps behavior', () => {});\n");
        const knownFailingRoot = makePackageRoot("it.fails('keeps behavior', () => {});\n");

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), activeRoot)).not.toThrow();
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), knownFailingRoot))
            .not.toThrow();
    });
});

describe('changelog fence handling', () => {
    it('rejects a bullet that exists only inside a fenced code block', () => {
        const packageRoot = makePackageRoot("it('keeps behavior', () => {});\n", [
            '```md',
            '- Keep raw behavior.',
            '```',
            '',
        ].join('\n'));
        const registry = makeRegistry(ReferenceKind.Released);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/bullet|changelog/i);
    });

    it('accepts the same complete bullet outside a fence', () => {
        const packageRoot = makePackageRoot("it('keeps behavior', () => {});\n", [
            '```md',
            '- Keep raw behavior.',
            '```',
            '',
            '- Keep raw behavior.',
            '',
        ].join('\n'));
        const registry = makeRegistry(ReferenceKind.Released);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();
    });
});
