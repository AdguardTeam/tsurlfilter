import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type * as Agtree from '../../src/index';
import { ReportMetadata } from '../shared/report-metadata';

import {
    ALLOCATION_PROBE_TOLERANCE_BYTES,
    ALLOCATION_WARMUP_PASSES,
    type AllocationEnvironment,
    AllocationMeasurement,
    type AllocationMeasurementResult,
} from './allocation';
import { AllocationLoopFactory } from './allocation-loop';
import { PerformanceArtifacts } from './artifacts';
import { BenchmarkFamily, BenchmarkList, PerformanceDatasets } from './datasets';
import { NodeGcMonitor } from './node-runtime';
import { PipelineCells } from './pipeline';
import {
    InputPreparation,
    type PerformanceCell,
    PerformanceCellStatus,
    type PerformanceMethod,
    PerformanceReport,
    PerformanceStatistic,
    ProcessModel,
} from './report';
import { PerformanceResultWriter } from './result-io';
import { RuntimeKind } from './statistics';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_MAX_LINES = 10_000;
const DEFAULT_PASSES = 5;
const DEFAULT_PROBE_BYTES = 4096;
const PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

type AgtreeModule = typeof Agtree;

/**
 * Parsed allocation command options.
 */
export interface AllocCommandOptions {
    /**
     * Dist path or Git revision with a verified build.
     */
    head: string;

    /**
     * Requested available families.
     */
    families: BenchmarkFamily[];

    /**
     * Requested fixture lists.
     */
    lists: BenchmarkList[];

    /**
     * Maximum selected lines per family.
     */
    maxLines: number;

    /**
     * Required GC-free and retained-memory samples.
     */
    passes: number;

    /**
     * Known payload size for the allocation probe.
     */
    probeBytes: number;
}

/**
 * Built-artifact allocation measurement command.
 */
export class AllocCli {
    /**
     * Parses command arguments without starting measurement.
     *
     * @param argv Arguments after perf:alloc.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): AllocCommandOptions {
        const options: AllocCommandOptions = {
            head: 'dist',
            families: [BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain],
            lists: [BenchmarkList.AdGuardBase],
            maxLines: DEFAULT_MAX_LINES,
            passes: DEFAULT_PASSES,
            probeBytes: DEFAULT_PROBE_BYTES,
        };
        for (let index = 0; index < argv.length; index += 1) {
            const flag = argv[index];
            if (!flag.startsWith('--')) {
                throw new Error(`Unexpected argument: ${flag}`);
            }
            const name = flag.slice(2);
            if (!['head', 'families', 'lists', 'max-lines', 'passes', 'probe-bytes'].includes(name)) {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = argv[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            index += 1;
            if (name === 'head') {
                options.head = value;
            } else if (name === 'families') {
                options.families = AllocCli.parseFamilies(value);
            } else if (name === 'lists') {
                options.lists = AllocCli.parseLists(value);
            } else if (name === 'max-lines') {
                options.maxLines = AllocCli.parsePositiveInteger(value, 'max-lines');
            } else if (name === 'passes') {
                options.passes = AllocCli.parsePositiveInteger(value, 'passes');
            } else {
                options.probeBytes = AllocCli.parsePositiveInteger(value, 'probe-bytes');
            }
        }
        if (options.probeBytes % 8 !== 0) {
            throw new Error('probe-bytes must be a multiple of 8');
        }
        return options;
    }

    /**
     * Runs allocation, retained-memory, and known-allocation measurements.
     *
     * @param argv Arguments after perf:alloc.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        const monitor = new NodeGcMonitor();
        try {
            NodeGcMonitor.assertAllocationFlags();
            const options = AllocCli.parseArgs(argv);
            const before = loadavg();
            const artifact = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const module = await import(pathToFileURL(artifact.entryPath).href) as AgtreeModule;
            const selection = PerformanceDatasets.createSelection(options.lists, options.families, PACKAGE_ROOT);
            const environment = monitor.allocationEnvironment();
            const cells: PerformanceCell[] = [];
            for (const workload of selection.workloads) {
                const selected = workload.lines.slice(0, options.maxLines);
                // Each family and path has a separately compiled allocation loop.
                // eslint-disable-next-line no-await-in-loop
                cells.push(...await AllocCli.measureFamily(
                    module,
                    workload.family,
                    workload.list,
                    selected,
                    options.passes,
                    environment,
                ));
            }
            const probe = await AllocCli.measureProbe(options.probeBytes, options.passes, environment);
            cells.push(probe.cell);
            const after = loadavg();
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.GcFreeHeapDelta,
                runtime: RuntimeKind.Node,
                processes: 1,
                rounds: options.passes,
                warmupPasses: ALLOCATION_WARMUP_PASSES,
                warmupMs: 0,
                chunkTargetMs: null,
                mode: `allocation; max-lines=${options.maxLines}; semi-space=1024MiB`,
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: artifact.entryPath,
                refs: { current: artifact.revision },
                corpus: selection.corpus,
                method,
                commandLine: [process.execPath, ...process.execArgv, ...process.argv.slice(1)],
                load: { before, after },
            });
            const result = PerformanceReport.create(metadata, cells);
            const output = await PerformanceResultWriter.write(PACKAGE_ROOT, 'alloc', result);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({
                status: probe.withinTolerance ? PerformanceCommandStatus.Ok : PerformanceCommandStatus.Failed,
                ...output,
            })}\n`);
            return probe.withinTolerance ? 0 : 1;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        } finally {
            monitor.disconnect();
        }
    }

    /**
     * Measures cursor and AST paths for one family.
     *
     * @param module Built AGTree module.
     * @param family Dataset family.
     * @param list Corpus list.
     * @param lines Selected source lines.
     * @param passes Required sample count.
     * @param environment Node allocation environment.
     *
     * @returns Cursor, AST, and unavailable cursor-retention cells.
     */
    private static async measureFamily(
        module: AgtreeModule,
        family: BenchmarkFamily,
        list: BenchmarkList,
        lines: string[],
        passes: number,
        environment: AllocationEnvironment,
    ): Promise<PerformanceCell[]> {
        const cells: PerformanceCell[] = [];
        for (const ast of [false, true]) {
            const parser = new module.RuleParserPipeline();
            const accepted = lines.filter((line) => {
                try {
                    return ast
                        ? Boolean(parser.parse(line, PARSE_OPTIONS))
                        : Boolean(parser.parseStructural(line, PARSE_OPTIONS));
                } catch {
                    return false;
                }
            });
            if (accepted.length === 0) {
                cells.push(PipelineCells.unavailable({
                    family,
                    list,
                    layer: ast ? 'alloc-ast' : 'alloc-cursor',
                    linesTotal: lines.length,
                    linesUsed: 1,
                    note: 'No input lines were accepted',
                }));
                continue;
            }
            const loop = AllocationLoopFactory.create(parser, accepted, ast, PARSE_OPTIONS);
            // Samples from one path finish before the next path starts.
            // eslint-disable-next-line no-await-in-loop
            const allocation = await AllocationMeasurement.measure({
                run: loop.run,
                lines: accepted.length,
                passes,
                ...environment,
            });
            let retainedBytesPerLine;
            if (ast && loop.retain) {
                // Retention is measured separately because GC is valid while results accumulate.
                // eslint-disable-next-line no-await-in-loop
                const retained = await AllocationMeasurement.measureRetained({
                    prepareRetention: loop.prepareRetention,
                    retain: loop.retain,
                    drop: loop.drop,
                    lines: accepted.length,
                    passes,
                    ...environment,
                });
                retainedBytesPerLine = retained.retainedBytesPerLine;
            }
            loop.drop();
            cells.push(AllocCli.cell(family, list, ast ? 'alloc-ast' : 'alloc-cursor', lines.length, accepted.length, {
                ...allocation,
                retainedBytesPerLine,
            }));
            if (!ast) {
                cells.push(PipelineCells.unavailable({
                    family,
                    list,
                    layer: 'retained-cursor',
                    linesTotal: lines.length,
                    linesUsed: accepted.length,
                    note: 'Cursor results borrow reused parser buffers and have no retainable per-rule result',
                }));
            }
        }
        return cells;
    }

    /**
     * Measures a known Smi-array payload against a double-size control.
     *
     * @param bytes Expected payload bytes.
     * @param passes Required sample count.
     * @param environment Node allocation environment.
     *
     * @returns Probe cell and tolerance verdict.
     */
    private static async measureProbe(
        bytes: number,
        passes: number,
        environment: AllocationEnvironment,
    ): Promise<{ cell: PerformanceCell; withinTolerance: boolean }> {
        const holder: { value: unknown } = { value: null };
        const makeRun = (elements: number): (() => number) => {
            // The holder forces each array to escape scalar replacement.
            // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
            return new Function('holder', 'elements', `return () => {
                holder.value = new Array(elements).fill(1);
                return elements + 1;
            };`)(holder, elements) as () => number;
        };
        const payload = await AllocationMeasurement.measure({
            run: makeRun(bytes / 8),
            lines: 1,
            passes,
            ...environment,
        });
        const doublePayload = await AllocationMeasurement.measure({
            run: makeRun(bytes / 4),
            lines: 1,
            passes,
            ...environment,
        });
        holder.value = null;
        const combined = AllocationMeasurement.combineProbeControls(payload, doublePayload);
        const measured = combined.bytesPerLine.median;
        const withinTolerance = AllocationMeasurement.withinTolerance(measured, bytes);
        const allocation: AllocationMeasurementResult & {
            expectedBytesPerLine: number;
            toleranceBytes: number;
        } = {
            ...combined,
            expectedBytesPerLine: bytes,
            toleranceBytes: ALLOCATION_PROBE_TOLERANCE_BYTES,
        };
        return {
            cell: {
                family: 'probe',
                list: 'synthetic',
                workload: 'known-allocation',
                impl: 'current',
                linesTotal: 1,
                linesUsed: 1,
                nsPerLine: {
                    min: 0, median: 0, max: 0, procMin: [0],
                },
                allocation,
                status: withinTolerance ? PerformanceCellStatus.Ok : PerformanceCellStatus.Invalid,
                note: `double-size minus single-size array control; expected ${bytes} B; measured ${measured} B`,
            },
            withinTolerance,
        };
    }

    /**
     * Creates an allocation-only shared cell.
     *
     * @param family Dataset family.
     * @param list Corpus list.
     * @param workload Allocation path.
     * @param linesTotal Selected lines before acceptance filtering.
     * @param linesUsed Accepted lines.
     * @param allocation Allocation and optional retention result.
     *
     * @returns Shared allocation cell without a timing claim.
     */
    private static cell(
        family: BenchmarkFamily,
        list: BenchmarkList,
        workload: string,
        linesTotal: number,
        linesUsed: number,
        allocation: PerformanceCell['allocation'],
    ): PerformanceCell {
        return {
            family,
            list,
            workload,
            impl: 'current',
            linesTotal,
            linesUsed,
            nsPerLine: {
                min: 0, median: 0, max: 0, procMin: [0],
            },
            allocation,
            status: PerformanceCellStatus.Ok,
            note: 'allocation only; no wall-clock measurement or comparison ratio',
        };
    }

    /**
     * Parses available family identifiers.
     *
     * @param value Comma-separated identifiers.
     *
     * @returns Supported unique families.
     */
    private static parseFamilies(value: string): BenchmarkFamily[] {
        const families = value.split(',') as BenchmarkFamily[];
        const supported = [BenchmarkFamily.All, BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain];
        if (families.length === 0 || families.some((family) => !supported.includes(family))) {
            throw new Error(`Unsupported families: ${value}`);
        }
        if (new Set(families).size !== families.length) {
            throw new Error(`Duplicate families: ${value}`);
        }
        return families;
    }

    /**
     * Parses available fixture identifiers.
     *
     * @param value Comma-separated identifiers.
     *
     * @returns Supported unique lists.
     */
    private static parseLists(value: string): BenchmarkList[] {
        const lists = value.split(',') as BenchmarkList[];
        if (lists.length === 0 || lists.some((list) => list !== BenchmarkList.AdGuardBase)) {
            throw new Error(`Unsupported lists: ${value}`);
        }
        if (new Set(lists).size !== lists.length) {
            throw new Error(`Duplicate lists: ${value}`);
        }
        return lists;
    }

    /**
     * Parses a positive integer option.
     *
     * @param value Raw value.
     * @param name Option name.
     *
     * @returns Positive integer.
     */
    private static parsePositiveInteger(value: string, name: string): number {
        const parsed = Number(value);
        if (!Number.isInteger(parsed) || parsed < 1) {
            throw new Error(`${name} must be a positive integer`);
        }
        return parsed;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await AllocCli.main(process.argv.slice(2));
}
