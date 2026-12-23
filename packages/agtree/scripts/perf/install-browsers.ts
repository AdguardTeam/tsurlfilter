import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';
import { z } from 'zod';

import { CliOptions } from '../shared/cli-options';

import { BenchmarkBrowser, PLAYWRIGHT_BROWSER_REVISIONS } from './browser';

const PLAYWRIGHT_PACKAGE_SCHEMA = z.object({
    version: z.string(),
}).passthrough();

const PLAYWRIGHT_BROWSER_SCHEMA = z.object({
    browsers: z.array(z.object({
        name: z.string(),
        revision: z.string(),
    }).passthrough()),
}).passthrough();

/**
 * Result required from an injected process runner.
 */
export interface BrowserInstallResult {
    /**
     * Exit status returned by the process.
     */
    status: number | null;

    /**
     * Error raised before the process could exit.
     */
    error?: Error;
}

/**
 * Process runner used by the explicit installation command.
 */
export type BrowserInstallSpawn = (
    command: string,
    args: string[],
    options: SpawnSyncOptions,
) => BrowserInstallResult;

/**
 * Installs only the browser revisions required by the benchmarks.
 */
export class BrowserInstaller {
    /**
     * Verifies metadata and runs the Playwright installation command.
     *
     * @param packageMetadata Playwright package metadata.
     * @param browserMetadata Playwright browser descriptors.
     * @param spawn Process runner, injectable for offline tests.
     * @param withDeps Whether Playwright should install system dependencies.
     */
    public static install(
        packageMetadata: unknown,
        browserMetadata: unknown,
        spawn: BrowserInstallSpawn = BrowserInstaller.spawnProcess,
        withDeps = false,
    ): void {
        BrowserInstaller.verifyMetadata(packageMetadata, browserMetadata);
        const result = spawn('pnpm', [
            'exec',
            'playwright',
            'install',
            ...(withDeps ? ['--with-deps'] : []),
            ...Object.values(BenchmarkBrowser),
        ], { stdio: 'inherit' });
        if (result.error) {
            throw result.error;
        }
        if (result.status !== 0) {
            throw new Error(`Playwright browser installation failed with exit status ${result.status}`);
        }
    }

    /**
     * Checks that installed Playwright metadata matches every pinned revision.
     *
     * @param packageMetadata Playwright package metadata.
     * @param browserMetadata Playwright browser descriptors.
     */
    public static verifyMetadata(packageMetadata: unknown, browserMetadata: unknown): void {
        const { version } = PLAYWRIGHT_PACKAGE_SCHEMA.parse(packageMetadata);
        const browserData = PLAYWRIGHT_BROWSER_SCHEMA.parse(browserMetadata);
        for (const browser of Object.values(BenchmarkBrowser)) {
            const expectedRevision = PLAYWRIGHT_BROWSER_REVISIONS[browser];
            const descriptor = browserData.browsers.find((candidate) => candidate.name === browser);
            if (descriptor?.revision !== expectedRevision) {
                const actualRevision = descriptor?.revision ?? 'missing';
                throw new Error(
                    `Playwright ${version}: ${browser} needs revision ${expectedRevision}, found ${actualRevision}`,
                );
            }
        }
    }

    /**
     * Parses installation command arguments.
     *
     * @param argv Arguments after the installation command.
     *
     * @returns Whether Playwright should install system dependencies.
     */
    public static parseArgs(argv: string[]): boolean {
        const command = new Command().option('--with-deps', 'Install system dependencies', false);
        CliOptions.parse(command, argv[0] === '--' ? argv.slice(1) : argv);
        return command.opts<{ withDeps: boolean }>().withDeps;
    }

    /**
     * Loads local metadata and installs browsers after explicit CLI invocation.
     *
     * @param argv Arguments after the installation command.
     * @param spawn Process runner, injectable for offline tests.
     */
    public static main(
        argv: string[] = process.argv.slice(2),
        spawn: BrowserInstallSpawn = BrowserInstaller.spawnProcess,
    ): void {
        const withDeps = BrowserInstaller.parseArgs(argv);
        const metadata = BrowserInstaller.loadMetadata();
        BrowserInstaller.install(
            metadata.packageMetadata,
            metadata.browserMetadata,
            spawn,
            withDeps,
        );
    }

    /**
     * Reads Playwright metadata without downloading browser data.
     *
     * @returns Local Playwright package and browser metadata.
     */
    private static loadMetadata(): { packageMetadata: unknown; browserMetadata: unknown } {
        const nodeRequire = createRequire(import.meta.url);
        const playwrightPackagePath = nodeRequire.resolve('playwright/package.json');
        const playwrightCorePackagePath = nodeRequire.resolve('playwright-core/package.json', {
            paths: [path.dirname(playwrightPackagePath)],
        });
        return {
            packageMetadata: BrowserInstaller.readJson(playwrightPackagePath),
            browserMetadata: BrowserInstaller.readJson(
                path.join(path.dirname(playwrightCorePackagePath), 'browsers.json'),
            ),
        };
    }

    /**
     * Parses one local JSON file.
     *
     * @param filePath JSON file path.
     *
     * @returns Parsed JSON data.
     */
    private static readJson(filePath: string): unknown {
        return JSON.parse(readFileSync(filePath, 'utf8'));
    }

    /**
     * Runs a child process with inherited output.
     *
     * @param command Executable name.
     * @param args Command arguments.
     * @param options Process options.
     *
     * @returns Process status and optional start error.
     */
    private static spawnProcess(
        command: string,
        args: string[],
        options: SpawnSyncOptions,
    ): BrowserInstallResult {
        const result = spawnSync(command, args, options);
        return {
            status: result.status,
            error: result.error,
        };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    BrowserInstaller.main();
}
