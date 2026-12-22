import {
    copyFile,
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    symlink,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createVitest } from 'vitest/node';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Configuration file and project filter of one benchmark command.
 */
export interface BenchmarkCommand {
    /**
     * Package-relative Vitest configuration file.
     */
    config: string;

    /**
     * Value of the `--project` option.
     */
    project: string;
}

/**
 * Benchmark files that one Vitest project collects.
 */
export interface CollectedBenchmarks {
    /**
     * Resolved project name.
     */
    project: string;

    /**
     * Sorted package-relative benchmark files.
     */
    files: string[];
}

/**
 * Temporary package with the real benchmark configuration files.
 *
 * The configurations need a built package, but tests must work before `dist` exists and must not write to it. The
 * temporary package therefore has an own `dist`, and links to the real tests, scripts, and dependencies.
 */
export class BenchmarkPackage {
    /**
     * Creates the temporary package.
     *
     * @param built Whether the package has a built entry.
     *
     * @returns Root directory of the temporary package.
     */
    public static async create(built: boolean): Promise<string> {
        const root = await mkdtemp(path.join(tmpdir(), 'agtree-benchmark-config-'));
        const modules = path.join(root, 'node_modules');
        await mkdir(modules);
        // Vite writes its caches to `node_modules`, so only the entries are links.
        const dependencies = (await readdir(path.join(PACKAGE_ROOT, 'node_modules')))
            .filter((name) => !name.startsWith('.'))
            .map((name) => path.join('node_modules', name));
        const configurations = (await readdir(PACKAGE_ROOT))
            .filter((name) => name === 'package.json' || /^vitest\..*config\.ts$/.test(name));
        await Promise.all([
            ...configurations.map((name) => copyFile(path.join(PACKAGE_ROOT, name), path.join(root, name))),
            ...['scripts', 'test', ...dependencies].map((name) => (
                symlink(path.join(PACKAGE_ROOT, name), path.join(root, name))
            )),
        ]);
        if (built) {
            await mkdir(path.join(root, 'dist'));
            await writeFile(path.join(root, 'dist', 'index.js'), 'export {};\n');
        }
        return root;
    }

    /**
     * Removes a temporary package. The links are removed without their targets.
     *
     * @param root Root directory of the temporary package.
     */
    public static async remove(root: string): Promise<void> {
        await rm(root, { recursive: true, force: true, maxRetries: 5 });
    }

    /**
     * Reads the configuration and the project filter from a package script.
     *
     * @param script Name of a script that starts `vitest bench`.
     *
     * @returns Options of the command.
     *
     * @throws Error when the script does not set both options.
     */
    public static async command(script: string): Promise<BenchmarkCommand> {
        const { scripts } = JSON.parse(await readFile(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as {
            scripts: Record<string, string>;
        };
        const config = /--config (\S+)/.exec(scripts[script])?.[1];
        const project = /--project "([^"]+)"/.exec(scripts[script])?.[1];
        if (!config || !project) {
            throw new Error(`The script ${script} does not set a configuration and a project`);
        }
        return { config, project };
    }

    /**
     * Starts Vitest like `vitest bench` does and collects the benchmark files without running them.
     *
     * @param root Root directory of the temporary package.
     * @param command Configuration file and project filter.
     *
     * @returns Files of every selected project.
     */
    public static async collect(root: string, command: BenchmarkCommand): Promise<CollectedBenchmarks[]> {
        const options = {
            root,
            config: path.join(root, command.config),
            project: [command.project],
            run: true,
            watch: false,
            // The `bench` command sets this option, which the public type does not declare.
            benchmarkOnly: true,
        };
        const runner = await createVitest(options);
        try {
            const specifications = await runner.globTestSpecifications();
            return runner.projects.map((project) => ({
                project: project.name,
                files: specifications
                    .filter((specification) => specification.project === project)
                    .map(({ moduleId }) => path.relative(root, moduleId))
                    .sort(),
            }));
        } finally {
            await runner.close();
        }
    }
}
