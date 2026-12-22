import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { type SafetyReport, SafetyReports } from './safety-report';

/**
 * Compares full source and built-package per-input safety outcomes.
 */
class DistSafety {
    /**
     * Runs one worker and stops on a process failure.
     *
     * @param packageDirectory AGTree package directory.
     * @param target Corpus, fuzz, or grammar target.
     * @param reportPath Output report path.
     * @param built Whether to redirect source imports to built modules.
     */
    private static runWorker(
        packageDirectory: string,
        target: string,
        reportPath: string,
        built: boolean,
    ): void {
        const args = ['--import', 'tsx'];
        if (built) {
            args.push('--loader', path.join(packageDirectory, 'scripts/dist-loader.mjs'));
        }
        args.push(
            path.join(packageDirectory, 'scripts/run-safety-worker.ts'),
            '--target',
            target,
            '--report',
            reportPath,
        );
        const env = { ...process.env };
        if (!built) {
            delete env.AGTREE_SAFETY_DIST_ROOT;
        }
        const result = spawnSync(process.execPath, args, {
            cwd: packageDirectory,
            env,
            stdio: 'inherit',
            timeout: 300_000,
        });
        if (result.error || result.status !== 0) {
            throw new Error(`${built ? 'Built' : 'Source'} ${target} worker failed`, { cause: result.error });
        }
    }

    /**
     * Reads one serialized worker report.
     *
     * @param reportPath Report path.
     *
     * @returns Parsed safety report.
     */
    private static readReport(reportPath: string): SafetyReport {
        return JSON.parse(readFileSync(reportPath, 'utf8')) as SafetyReport;
    }

    /**
     * Compares source and built outcomes for one target.
     */
    public static main(): void {
        const target = process.argv[2] === '--target' ? process.argv[3] : undefined;
        if (!target || !['corpus', 'fuzz', 'grammar'].includes(target)) {
            throw new Error('Use --target corpus, --target fuzz, or --target grammar');
        }
        const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
        const cacheRoot = path.resolve(packageDirectory, 'node_modules/.cache');
        mkdirSync(cacheRoot, { recursive: true });
        const temporaryDirectory = mkdtempSync(path.join(cacheRoot, 'agtree-dist-'));
        try {
            const sourcePath = path.join(temporaryDirectory, 'source.json');
            const builtPath = path.join(temporaryDirectory, 'built.json');
            DistSafety.runWorker(packageDirectory, target, sourcePath, false);
            DistSafety.runWorker(packageDirectory, target, builtPath, true);
            const source = DistSafety.readReport(sourcePath);
            const built = DistSafety.readReport(builtPath);
            const outcomeDifferences = SafetyReports.compare(source, built);
            const baselineDifferences = [...source.differences, ...built.differences];
            const differences = [...baselineDifferences, ...outcomeDifferences];
            if (differences.length > 0) {
                process.exitCode = 1;
            }
            console.log(JSON.stringify({
                target,
                cases: built.cases,
                accepted: built.accepted,
                rejected: built.rejected,
                perInputOutcomes: built.outcomes.length,
                baselineDifferences,
                outcomeDifferences: outcomeDifferences.slice(0, 50),
                totalOutcomeDifferences: outcomeDifferences.length,
            }));
        } finally {
            rmSync(temporaryDirectory, { recursive: true, force: true });
        }
    }
}

DistSafety.main();
