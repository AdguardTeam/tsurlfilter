import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ReportMetadata } from '../shared/report-metadata';

import { PerformanceArtifacts } from './artifacts';
import { ColdProcesses } from './cold';
import { NodeColdProcessTransport } from './cold-process-transport';
import { BenchmarkList, PerformanceDatasets } from './datasets';
import {
    InputPreparation,
    type PerformanceMethod,
    PerformanceReport,
    PerformanceStatistic,
    ProcessModel,
} from './report';
import { PerformanceResultWriter } from './result-io';
import { RuntimeKind } from './statistics';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_SAMPLES = 5;

/**
 * Parsed cold command options.
 */
export interface ColdCommandOptions {
    /**
     * Dist path or Git revision with a verified build.
     */
    head: string;

    /**
     * Number of fresh processes per workload.
     */
    samples: number;
}

/**
 * Fresh-process import and first-parse command.
 */
export class ColdCli {
    /**
     * Parses cold command arguments without spawning a process.
     *
     * @param argv Arguments after perf:cold.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): ColdCommandOptions {
        let head = 'dist';
        let samples = DEFAULT_SAMPLES;
        for (let index = 0; index < argv.length; index += 1) {
            const flag = argv[index];
            if (flag !== '--samples' && flag !== '--head') {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = argv[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            index += 1;
            if (flag === '--head') {
                head = value;
                continue;
            }
            samples = Number(value);
            if (!Number.isInteger(samples) || samples < 1) {
                throw new Error('samples must be a positive integer');
            }
        }
        return { head, samples };
    }

    /**
     * Measures import and first-parse costs in fresh child processes.
     *
     * @param argv Arguments after perf:cold.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = ColdCli.parseArgs(argv);
            const artifact = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const loaded = PerformanceDatasets.load(BenchmarkList.AdGuardBase, PACKAGE_ROOT);
            const before = loadavg();
            const cells = await ColdProcesses.aggregate({
                samples: options.samples,
                transport: new NodeColdProcessTransport({
                    packageRoot: PACKAGE_ROOT,
                    distPath: artifact.entryPath,
                }),
            });
            const after = loadavg();
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.ColdFreshProcess,
                runtime: RuntimeKind.Node,
                processes: options.samples,
                rounds: 1,
                warmupPasses: 0,
                warmupMs: 0,
                chunkTargetMs: null,
                mode: 'cold import and first parse; one fresh process per sample',
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: artifact.entryPath,
                refs: { current: artifact.revision },
                corpus: [loaded.metadata],
                method,
                commandLine: [process.execPath, ...process.execArgv, ...process.argv.slice(1)],
                load: { before, after },
            });
            const result = PerformanceReport.create(metadata, cells);
            const output = await PerformanceResultWriter.write(PACKAGE_ROOT, 'cold', result);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({ status: PerformanceCommandStatus.Ok, ...output })}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ColdCli.main(process.argv.slice(2));
}
