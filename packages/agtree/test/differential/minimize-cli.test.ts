import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { CanonicalField } from '../../scripts/differential/canon';
import { DifferentialCliError } from '../../scripts/differential/cli-status';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    type KnownDifferenceEntry,
    type KnownDifferenceRegistryData,
    RegistryBaseline,
} from '../../scripts/differential/known-differences';
import type { MinimizerDifference } from '../../scripts/differential/minimize';
import { MinimizeCli } from '../../scripts/differential/minimize-cli';
import { OperationStatus } from '../../scripts/shared/status';

const TARGET: MinimizerDifference = {
    field: CanonicalField.NetPattern,
    family: 'network/network',
    signature: '-a+a',
};

const registry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Released,
    baseline: RegistryBaseline.V5,
    lock: 'corpus.lock.json',
    entries: [],
});

const evaluate = (_reference: string, input: string): MinimizerDifference | null => (
    input.includes('ab') && input.endsWith('z') ? TARGET : null
);

const registeredEntry = (id: string): KnownDifferenceEntry => ({
    id,
    match: {
        ...TARGET,
        aspect: AdapterAspect.Canonical,
        inputPattern: 'ab',
    },
    class: DifferenceClass.NormalizationDifference,
    explanation: 'The released parser intentionally retains a different raw value.',
    references: ['CHANGELOG.md#An intentional change'],
    justification: 'The change is covered by an existing regression test.',
    regressionTest: 'test/differential/minimize-cli.test.ts#registered difference',
    count: { 'cli@unpinned': 1 },
    owner: 'test-owner',
    review: { before: '7.0.0' },
    example: { input: 'xxabqyyz', old: 'a', new: 'b' },
    changelog: 'CHANGELOG.md#An intentional change',
});

describe('diff:minimize command', () => {
    it('prints a deterministic minimized unexplained input without changing the registry', async () => {
        const knownDifferences = registry();
        const before = JSON.stringify(knownDifferences);
        const outputs: string[] = [];
        const dependencies = {
            evaluate,
            registry: knownDifferences,
            write: (text: string) => {
                outputs.push(text);
            },
        };

        const firstCode = await MinimizeCli.main(['agtree-v5', 'xxabqyyz'], dependencies);
        const secondCode = await MinimizeCli.main(['agtree-v5', 'xxabqyyz'], dependencies);

        expect(firstCode).toBe(0);
        expect(secondCode).toBe(0);
        expect(outputs[0]).toBe(outputs[1]);
        expect(JSON.parse(outputs[0])).toMatchObject({
            status: OperationStatus.Passed,
            reference: 'agtree-v5',
            minimizedInput: 'abz',
            unexplained: true,
            cluster: TARGET,
        });
        expect(JSON.stringify(knownDifferences)).toBe(before);
    });

    it('prints only cluster identity without raw evaluator output', async () => {
        let output = '';
        const richEvaluate = (_reference: string, input: string): MinimizerDifference | null => (
            input.includes('ab') && input.endsWith('z')
                ? { ...TARGET, leftOutput: 'private-reference-output' } as MinimizerDifference
                : null
        );

        expect(await MinimizeCli.main(['agtree-v5', 'xxabqyyz'], {
            evaluate: richEvaluate,
            registry: registry(),
            write: (text) => {
                output = text;
            },
        })).toBe(0);

        expect(output).not.toContain('private-reference-output');
        expect(Object.keys(JSON.parse(output).cluster).sort()).toEqual(['family', 'field', 'signature']);
    });

    it('skips an already registered difference instead of printing it as unexplained', async () => {
        const knownDifferences = registry();
        knownDifferences.entries.push(registeredEntry('AGTREE-D001'));
        let output = '';

        const code = await MinimizeCli.main(['agtree-v5', 'xxabqyyz'], {
            evaluate,
            registry: knownDifferences,
            write: (text) => {
                output = text;
            },
        });

        expect(code).toBe(3);
        expect(JSON.parse(output)).toMatchObject({ status: OperationStatus.Skipped, unexplained: false });
    });

    it('fails on a difference that matches more than one registry entry', () => {
        const knownDifferences = registry();
        for (const id of ['AGTREE-D001', 'AGTREE-D002']) {
            knownDifferences.entries.push(registeredEntry(id));
        }
        let output = '';

        const code = MinimizeCli.main(['agtree-v5', 'xxabqyyz'], {
            evaluate,
            registry: knownDifferences,
            write: (text) => {
                output = text;
            },
        });

        expect(code).toBe(1);
        expect(JSON.parse(output)).toMatchObject({
            status: OperationStatus.Failed,
            error: expect.stringMatching(/more than one registry entry/i),
        });
        expect(JSON.parse(output)).not.toHaveProperty('minimizedInput');
    });

    it('minimizes the first unregistered difference of an input', () => {
        const knownDifferences = registry();
        knownDifferences.entries.push(registeredEntry('AGTREE-D001'));
        const verdict: MinimizerDifference = { ...TARGET, field: 'released.verdict', aspect: AdapterAspect.Verdict };
        let output = '';

        const code = MinimizeCli.main(['agtree-v5', 'xxabqyyz'], {
            evaluate: (_reference, input) => [
                ...(input.includes('ab') ? [{ ...TARGET, aspect: AdapterAspect.Canonical }] : []),
                ...(input.includes('q') ? [verdict] : []),
            ],
            registry: knownDifferences,
            write: (text) => {
                output = text;
            },
        });

        expect(code).toBe(0);
        expect(JSON.parse(output)).toMatchObject({ minimizedInput: 'q', cluster: verdict });
    });

    it('finds released differences outside the canonical fields', () => {
        let output = '';

        const code = MinimizeCli.main(['agtree-v5', 'example.com##^script:has-text(ads)'], {
            registry: registry(),
            write: (text) => {
                output = text;
            },
        });

        expect(code, output).toBe(0);
        expect(JSON.parse(output).cluster.field).toMatch(/^released\./);
    });

    it('redacts an unexpected evaluator error of a sensitive reference', () => {
        let output = '';

        expect(MinimizeCli.main(['corelibs', '||example.com^'], {
            evaluate: () => {
                throw new Error('/Volumes/private/adapter failed');
            },
            registry: { ...registry(), reference: ReferenceKind.CoreLibs, baseline: undefined },
            write: (text) => {
                output = text;
            },
        })).toBe(1);

        expect(output).not.toContain('/Volumes/private');
        expect(JSON.parse(output).error).toContain('[redacted]');
    });

    it('distinguishes failed, skipped, and infra-unavailable statuses', async () => {
        let output = '';
        const write = (text: string): void => {
            output = text;
        };

        expect(await MinimizeCli.main(['agtree-v5', 'none'], {
            evaluate,
            registry: registry(),
            write,
        })).toBe(1);
        expect(JSON.parse(output).status).toBe(OperationStatus.Failed);

        expect(await MinimizeCli.main(['agtree-v5', 'xxabqyyz'], {
            evaluate: () => {
                throw new DifferentialCliError(OperationStatus.InfraUnavailable, 'The pinned cache is unavailable');
            },
            registry: registry(),
            write,
        })).toBe(2);
        expect(JSON.parse(output).status).toBe(OperationStatus.InfraUnavailable);
        expect(DifferentialCliError.exitCode(OperationStatus.Skipped)).toBe(3);
    });

    it('takes a rule that starts with dashes as the rule', () => {
        let output = '';

        expect(MinimizeCli.main(['agtree-v5', '--xab-z'], {
            evaluate,
            registry: registry(),
            write: (text) => {
                output = text;
            },
        })).toBe(0);
        expect(JSON.parse(output)).toMatchObject({ input: '--xab-z', minimizedInput: 'abz' });
    });

    it('accepts an option separator before the arguments', () => {
        let output = '';

        expect(MinimizeCli.main(['--', 'agtree-v5', '--xab-z'], {
            evaluate: (reference, input) => (reference === 'agtree-v5' ? evaluate(reference, input) : null),
            registry: registry(),
            write: (text) => {
                output = text;
            },
        })).toBe(0);
        expect(JSON.parse(output)).toMatchObject({
            reference: 'agtree-v5',
            input: '--xab-z',
            minimizedInput: 'abz',
        });
    });

    it.each([
        [[]],
        [['']],
        [['', 'xxabqyyz']],
        [['--unknown', 'xxabqyyz']],
        [['agtree-v5', 'xxabqyyz', 'extra']],
    ])('rejects the arguments %j', (argv) => {
        let output = '';

        expect(MinimizeCli.main(argv, {
            evaluate,
            registry: registry(),
            write: (text) => {
                output = text;
            },
        })).toBe(1);
        expect(JSON.parse(output)).toMatchObject({
            status: OperationStatus.Failed,
            error: expect.stringMatching(/^Use: /),
        });
    });

    it('requires exactly one reference and one rule', async () => {
        let output = '';

        expect(await MinimizeCli.main(['agtree-v5'], {
            evaluate,
            write: (text) => {
                output = text;
            },
        })).toBe(1);
        expect(JSON.parse(output).error).toMatch(/one reference.*one rule|Use:/i);
    });
});
