import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import {
    arch,
    cpus,
    platform,
    release,
    totalmem,
} from 'node:os';
import path from 'node:path';

import { RuntimeKind } from './runtime-kind';

export { RuntimeKind } from './runtime-kind';

/**
 * Warning of a report whose artifact is older than the caller source.
 */
export const STALE_SOURCE_WARNING = 'Built entry point is stale because a source file is newer';

/**
 * Hash and line count for one corpus input.
 */
export interface CorpusMetadata {
    /**
     * Stable corpus name.
     */
    name: string;

    /**
     * SHA-256 of the source text.
     */
    sha256: string;

    /**
     * Number of split source lines.
     */
    lines: number;
}

/**
 * Runtime and browser versions.
 */
export interface RuntimeMetadata {
    /**
     * Runtime family.
     */
    type: RuntimeKind;

    /**
     * Node or browser runtime version.
     */
    version: string;

    /**
     * V8 version for Node runtimes.
     */
    v8?: string;

    /**
     * Browser user agent, when measured in a browser.
     */
    browser: string | null;

    /**
     * Playwright browser revision, when applicable.
     */
    playwrightRevision: string | null;
}

/**
 * Operating system identity.
 */
export interface OperatingSystemMetadata {
    /**
     * Operating system platform.
     */
    platform: string;

    /**
     * Operating system release.
     */
    release: string;

    /**
     * Processor architecture.
     */
    arch: string;
}

/**
 * Processor identity and logical core count.
 */
export interface CpuMetadata {
    /**
     * Processor model.
     */
    model: string;

    /**
     * Number of logical cores.
     */
    cores: number;
}

/**
 * System load sampled around a command.
 */
export interface LoadMetadata {
    /**
     * Load averages before the command.
     */
    before: number[];

    /**
     * Load averages after the command.
     */
    after: number[];
}

/**
 * Metadata recorded in generated reports.
 */
export interface ReportMetadata {
    /**
     * Identity shared only by reports from the same measured run.
     */
    measurementId?: string;

    /**
     * Current AGTree Git revision.
     */
    agtreeRev: string;

    /**
     * Whether the package has uncommitted changes.
     */
    dirty: boolean;

    /**
     * SHA-256 of the current built entry point.
     */
    distSha256: string;

    /**
     * Whether a source file is newer than the built entry point.
     */
    staleSrc: boolean;

    /**
     * SHA-256 of the reference built entry point, when present.
     */
    referenceDistSha256?: string;

    /**
     * Reference revisions keyed by implementation.
     */
    refs: Record<string, string>;

    /**
     * Corpus inputs and their line counts.
     */
    corpus: CorpusMetadata[];

    /**
     * Runtime and browser versions.
     */
    runtime: RuntimeMetadata;

    /**
     * Operating system identity.
     */
    os: OperatingSystemMetadata;

    /**
     * Processor identity and core count.
     */
    cpu: CpuMetadata;

    /**
     * Total memory in gibibytes.
     */
    memGb: number;

    /**
     * Load averages before and after the command.
     */
    load: LoadMetadata;

    /**
     * Comparable measurement or comparison method.
     */
    method: Record<string, unknown>;

    /**
     * Exact command arguments.
     */
    commandLine: string[];

    /**
     * Report creation time in ISO format.
     */
    recordedAt: string;

    /**
     * Non-fatal metadata warnings.
     */
    warnings: string[];
}

/**
 * Node metadata inputs that vary by report.
 */
export interface NodeReportMetadataOptions {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Current built JavaScript entry point.
     */
    distPath: string;

    /**
     * Reference revisions keyed by implementation.
     */
    refs: Record<string, string>;

    /**
     * Corpus inputs and their line counts.
     */
    corpus: CorpusMetadata[];

    /**
     * Comparable measurement or comparison method.
     */
    method: Record<string, unknown>;

    /**
     * Exact command arguments.
     */
    commandLine: string[];

    /**
     * Load averages before and after the command.
     */
    load: LoadMetadata;

    /**
     * SHA-256 of the reference built entry point.
     */
    referenceDistSha256?: string;
}

/**
 * Runtime values used by the Node metadata collector.
 */
export interface NodeMetadataEnvironment {
    /**
     * Node version.
     */
    nodeVersion: string;

    /**
     * V8 version.
     */
    v8Version: string;

    /**
     * Operating system platform.
     */
    platform: string;

    /**
     * Operating system release.
     */
    release: string;

    /**
     * Processor architecture.
     */
    arch: string;

    /**
     * Processor model.
     */
    cpuModel: string;

    /**
     * Number of logical cores.
     */
    cores: number;

    /**
     * Total memory in bytes.
     */
    totalMemoryBytes: number;
}

/**
 * Injectable dependencies for deterministic metadata tests.
 */
export interface NodeReportMetadataDependencies {
    /**
     * Clock used for the report timestamp.
     */
    now?: () => Date;

    /**
     * Git command runner.
     */
    git?: (args: string[]) => string;

    /**
     * Runtime and machine values.
     */
    environment?: NodeMetadataEnvironment;
}

/**
 * Creates and redacts shared report metadata.
 */
export class ReportMetadata {
    /**
     * Removes CoreLibs values from data intended for tracked output.
     *
     * @param value Report data.
     *
     * @returns A redacted deep copy.
     */
    public static redact<T>(value: T): T {
        const root = value as unknown;
        const reportWrapper = root !== null
            && typeof root === 'object'
            && !Array.isArray(root)
            && (Object.hasOwn(root, 'report') || Object.hasOwn(root, 'discrepancies'));
        const secrets = new Set<string>();
        const collect = (item: unknown, key = '', inMetadata = false): void => {
            const metadataContext = inMetadata || key === 'meta';
            if (metadataContext && /corelibs/i.test(key)) {
                ReportMetadata.collectStrings(item, secrets);
                return;
            }
            if (Array.isArray(item)) {
                if (ReportMetadata.isCommandLineKey(key)) {
                    for (let index = 0; index < item.length; index += 1) {
                        const argument = item[index];
                        if (!metadataContext || typeof argument !== 'string') {
                            continue;
                        }
                        const assignment = /^([^=]+)=(.*)$/.exec(argument);
                        if (assignment && /corelibs/i.test(assignment[1])) {
                            const [, option, assignedValue] = assignment;
                            const booleanLiteral = ReportMetadata.isBooleanCoreLibsOption(option)
                                && /^(?:true|false)$/i.test(assignedValue);
                            if (!booleanLiteral) {
                                secrets.add(assignedValue);
                            }
                        } else if (argument.startsWith('-')
                            && /corelibs/i.test(argument)
                            && !ReportMetadata.isBooleanCoreLibsOption(argument)) {
                            const next = item[index + 1];
                            if (typeof next === 'string') {
                                secrets.add(next);
                            }
                        }
                    }
                }
                for (const argument of item) {
                    collect(argument, '', metadataContext);
                }
                return;
            }
            if (item && typeof item === 'object') {
                for (const [childKey, child] of Object.entries(item)) {
                    collect(child, childKey, metadataContext);
                }
            }
        };
        collect(value, '', !reportWrapper);

        const orderedSecrets = [...secrets].filter(Boolean).sort((a, b) => b.length - a.length);
        const redactValue = (item: unknown, key = '', inMetadata = false): unknown => {
            const metadataContext = inMetadata || key === 'meta';
            if (typeof item === 'boolean') {
                return item;
            }
            if (metadataContext && /corelibs/i.test(key)) {
                return '[redacted]';
            }
            if (typeof item === 'string') {
                return orderedSecrets.reduce((text, secret) => text.replaceAll(secret, '[redacted]'), item);
            }
            if (Array.isArray(item)) {
                return item.map((child) => redactValue(child, '', metadataContext));
            }
            if (item && typeof item === 'object') {
                return Object.fromEntries(
                    Object.entries(item).map(([childKey, child]) => [
                        childKey,
                        redactValue(child, childKey, metadataContext),
                    ]),
                );
            }
            return item;
        };
        return redactValue(value, '', !reportWrapper) as T;
    }

    /**
     * Collects metadata for a Node report.
     *
     * @param options Report-specific values.
     * @param dependencies Injectable clock, Git, and machine values.
     *
     * @returns Complete redacted report metadata.
     */
    public static collectNode(
        options: NodeReportMetadataOptions,
        dependencies: NodeReportMetadataDependencies = {},
    ): ReportMetadata {
        const processors = cpus();
        const environment = dependencies.environment ?? {
            nodeVersion: process.version,
            v8Version: process.versions.v8,
            platform: platform(),
            release: release(),
            arch: arch(),
            cpuModel: processors[0]?.model ?? 'unknown',
            cores: processors.length || 1,
            totalMemoryBytes: totalmem(),
        };
        const git = dependencies.git ?? ((args: string[]): string => execFileSync('git', args, {
            cwd: options.packageRoot,
            encoding: 'utf8',
        }));
        const sourceDirectory = path.join(options.packageRoot, 'src');
        const distMtime = statSync(options.distPath).mtimeMs;
        const staleSrc = ReportMetadata.newestMtime(sourceDirectory) > distMtime;
        const warnings: string[] = [];
        if (staleSrc) {
            warnings.push(STALE_SOURCE_WARNING);
        }
        const metadata: ReportMetadata = {
            agtreeRev: git(['rev-parse', 'HEAD']).trim(),
            dirty: git(['status', '--porcelain', '--', '.']).trim().length > 0,
            distSha256: createHash('sha256').update(readFileSync(options.distPath)).digest('hex'),
            staleSrc,
            referenceDistSha256: options.referenceDistSha256,
            refs: options.refs,
            corpus: options.corpus,
            runtime: {
                type: RuntimeKind.Node,
                version: environment.nodeVersion,
                v8: environment.v8Version,
                browser: null,
                playwrightRevision: null,
            },
            os: {
                platform: environment.platform,
                release: environment.release,
                arch: environment.arch,
            },
            cpu: { model: environment.cpuModel, cores: environment.cores },
            memGb: environment.totalMemoryBytes / 1024 ** 3,
            load: options.load,
            method: options.method,
            commandLine: options.commandLine,
            recordedAt: (dependencies.now?.() ?? new Date()).toISOString(),
            warnings,
        };
        return ReportMetadata.redact(metadata);
    }

    /**
     * Tests whether a CoreLibs command option is boolean.
     *
     * @param option Command argument without an inline assignment.
     *
     * @returns True for flags that do not consume the next argument.
     */
    private static isBooleanCoreLibsOption(option: string): boolean {
        return /(?:enabled|disabled)$/i.test(option) || /^--no[-_]/i.test(option);
    }

    /**
     * Tests whether a field contains command-line arguments.
     *
     * @param key Field name.
     *
     * @returns True for commandLine and argv-like arrays.
     */
    private static isCommandLineKey(key: string): boolean {
        return /(?:commandline|argv)$/i.test(key);
    }

    /**
     * Collects every string below a redacted key.
     *
     * @param value Value to inspect.
     * @param strings Destination set.
     */
    private static collectStrings(value: unknown, strings: Set<string>): void {
        if (typeof value === 'string') {
            strings.add(value);
            return;
        }
        if (Array.isArray(value)) {
            for (const child of value) {
                ReportMetadata.collectStrings(child, strings);
            }
            return;
        }
        if (value && typeof value === 'object') {
            for (const child of Object.values(value)) {
                ReportMetadata.collectStrings(child, strings);
            }
        }
    }

    /**
     * Finds the newest modification time below a source directory.
     *
     * @param directory Source directory.
     *
     * @returns Newest modification time in milliseconds.
     */
    private static newestMtime(directory: string): number {
        let newest = 0;
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const entryPath = path.join(directory, entry.name);
            const mtime = entry.isDirectory()
                ? ReportMetadata.newestMtime(entryPath)
                : statSync(entryPath).mtimeMs;
            newest = Math.max(newest, mtime);
        }
        return newest;
    }
}
