import { readFile, writeFile } from 'node:fs/promises';

import { ALL_CORPUS_OPTIONS } from '../test/corpus/options';
import { runCorpus } from '../test/corpus/run-corpus';
import { runFuzz } from '../test/fuzz/run-fuzz';
import { runZeroWidthChecks } from '../test/fuzz/zero-width';
import { runGrammar } from '../test/grammar/run-grammar';
import { GrammarFamily } from '../test/grammar/types';
import type { SafetyCaseObserver } from '../test/release/outcomes';

import { type SafetyOutcomeHash, type SafetyReport, SafetyReports } from './safety-report';

/**
 * Runs full public per-input oracles for source or built-package comparison.
 */
class SafetyWorker {
    /**
     * Runs all six committed corpus option sets.
     *
     * @param observe Per-input outcome observer.
     *
     * @returns Corpus report.
     */
    private static async corpus(observe: SafetyCaseObserver): Promise<SafetyReport> {
        const differences: string[] = [];
        const signatures: string[] = [];
        let cases = 0;
        let accepted = 0;
        let rejected = 0;
        for (const option of ALL_CORPUS_OPTIONS) {
            // Option sets run sequentially to keep outcome identifiers ordered.
            // eslint-disable-next-line no-await-in-loop
            const result = await runCorpus(option, Number.POSITIVE_INFINITY, observe);
            differences.push(...result.rejectionDifferences, ...result.counts.differences(`:${option}/`));
            signatures.push(JSON.stringify({ option, expectedErrors: result.expectedErrors }));
            cases += result.cases;
            accepted += result.accepted;
            rejected += result.rejected;
        }
        return {
            target: 'corpus', cases, accepted, rejected, differences, signatures, outcomes: [],
        };
    }

    /**
     * Runs 20,000 fixed-seed mutation cases and all mutation oracles.
     *
     * @param observe Per-input outcome observer.
     *
     * @returns Mutation report.
     */
    private static async fuzz(observe: SafetyCaseObserver): Promise<SafetyReport> {
        const result = await runFuzz({ observe });
        const knownPath = new URL('../test/fuzz/known-signatures.json', import.meta.url);
        const known = JSON.parse(await readFile(knownPath, 'utf8')) as string[];
        const signatures = result.signatures.map((record) => record.signature);
        let zeroCases = 0;
        let zeroAccepted = 0;
        const zeroObserve: SafetyCaseObserver = (outcome) => {
            zeroCases += 1;
            if (outcome.accepted) {
                zeroAccepted += 1;
            }
            observe(outcome);
        };
        const zeroWidth = runZeroWidthChecks({ observe: zeroObserve });
        const differences = [
            ...result.counts.differences('fuzz:random:'),
            ...zeroWidth.differences('fuzz:zero-width:'),
        ];
        if (JSON.stringify(signatures) !== JSON.stringify(known)) {
            differences.push('Fixed-seed signature list differs');
        }
        return {
            target: 'fuzz',
            cases: result.cases + zeroCases,
            accepted: result.accepted + zeroAccepted,
            rejected: result.rejected + zeroCases - zeroAccepted,
            differences,
            signatures,
            outcomes: [],
        };
    }

    /**
     * Runs public grammar checks without the source-only forced-family adapter.
     *
     * @param observe Per-input outcome observer.
     *
     * @returns Grammar report.
     */
    private static grammar(observe: SafetyCaseObserver): SafetyReport {
        const families = Object.values(GrammarFamily).filter((family) => family !== GrammarFamily.CrossFamily);
        const result = runGrammar({ families, observe });
        const differences = families.flatMap((family) => result.counts.differences(`grammar:${family}`));
        return {
            target: 'grammar',
            cases: result.cases,
            accepted: result.accepted,
            rejected: result.rejected,
            differences,
            signatures: result.signatures.map((record) => record.signature),
            outcomes: [],
        };
    }

    /**
     * Runs the selected target and writes its complete report.
     */
    public static async main(): Promise<void> {
        const target = process.argv[2] === '--target' ? process.argv[3] : undefined;
        const reportPath = process.argv[4] === '--report' ? process.argv[5] : undefined;
        if (!target || !reportPath) {
            throw new Error('Use --target corpus|fuzz|grammar --report <path>');
        }
        const outcomes: SafetyOutcomeHash[] = [];
        const observe: SafetyCaseObserver = (outcome) => {
            outcomes.push(SafetyReports.hashOutcome(outcome));
        };
        let report: SafetyReport;
        if (target === 'corpus') {
            report = await SafetyWorker.corpus(observe);
        } else if (target === 'fuzz') {
            report = await SafetyWorker.fuzz(observe);
        } else if (target === 'grammar') {
            report = SafetyWorker.grammar(observe);
        } else {
            throw new Error(`Unknown safety target ${target}`);
        }
        if (outcomes.length !== report.cases) {
            throw new Error(`Outcome count ${outcomes.length} does not match case count ${report.cases}`);
        }
        report.outcomes = outcomes;
        await writeFile(reportPath, JSON.stringify(report));
    }
}

await SafetyWorker.main();
