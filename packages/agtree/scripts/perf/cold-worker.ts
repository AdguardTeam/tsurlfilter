import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type * as Agtree from '../../src/index';

import { type ColdSampleResult, ColdWorkload } from './cold';
import { BenchmarkList, PerformanceDatasets } from './datasets';
import { PerformanceCommandStatus } from './status';

const PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

type AgtreeModule = typeof Agtree;

/**
 * Serializable cold worker configuration.
 */
export interface ColdWorkerConfiguration {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Built AGTree entry point.
     */
    distPath: string;

    /**
     * Zero-based sample index.
     */
    sampleIndex: number;

    /**
     * Workload measured by this fresh process.
     */
    workload: ColdWorkload;
}

/**
 * One-shot cold worker. Each invocation measures one workload.
 */
export class ColdWorker {
    /**
     * Measures import or first-parse cost in the current fresh process.
     *
     * @param configuration Worker configuration.
     *
     * @returns Absolute cold result.
     */
    public static async run(configuration: ColdWorkerConfiguration): Promise<ColdSampleResult> {
        const loaded = PerformanceDatasets.load(BenchmarkList.AdGuardBase, configuration.packageRoot);
        const importStarted = process.hrtime.bigint();
        const module = await import(pathToFileURL(configuration.distPath).href) as AgtreeModule;
        const importElapsedNs = Number(process.hrtime.bigint() - importStarted);
        if (configuration.workload === ColdWorkload.Import) {
            const sink = Object.keys(module).length;
            if (sink === 0) {
                throw new Error('Built AGTree module has no exports');
            }
            return ColdWorker.result(configuration, importElapsedNs, 1, sink);
        }
        const limit = configuration.workload === ColdWorkload.First1k ? 1000 : 10_000;
        const lines = loaded.lines.slice(0, limit);
        const started = process.hrtime.bigint();
        const parser = new module.RuleParserPipeline();
        let sink = 1;
        for (const line of lines) {
            try {
                sink += parser.parse(line, PARSE_OPTIONS).type.toString().length;
            } catch {
                sink += 1;
            }
        }
        const elapsedNs = Number(process.hrtime.bigint() - started);
        return ColdWorker.result(configuration, elapsedNs, lines.length, sink);
    }

    /**
     * Runs the worker entry point.
     *
     * @param argv Serialized worker configuration.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as ColdWorkerConfiguration;
            const result = await ColdWorker.run(configuration);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Creates one cold result with the current process identity.
     *
     * @param configuration Worker identity.
     * @param elapsedNs Whole-operation elapsed nanoseconds.
     * @param lines Number of input units.
     * @param sink Observable checksum.
     *
     * @returns Cold process result.
     */
    private static result(
        configuration: ColdWorkerConfiguration,
        elapsedNs: number,
        lines: number,
        sink: number,
    ): ColdSampleResult {
        return {
            sampleIndex: configuration.sampleIndex,
            processId: process.pid,
            family: 'cold',
            list: BenchmarkList.AdGuardBase,
            workload: configuration.workload,
            elapsedNs,
            linesTotal: lines,
            linesUsed: lines,
            sink,
        };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ColdWorker.main(process.argv.slice(2));
}
