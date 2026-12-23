import { execFileSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AgTreeResolutionHooks } from '../../scripts/perf/downstream-hook';

const directories: string[] = [];

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('downstream AGTree resolution hooks', () => {
    it('redirects root and parser imports only for the selected engine graph', () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-downstream-hook-'));
        directories.push(directory);
        const headRoot = path.join(directory, 'head-index.mjs');
        const headParser = path.join(directory, 'head-parser.mjs');
        const headGenerator = path.join(directory, 'head-generator.mjs');
        const headUtils = path.join(directory, 'head-utils.mjs');
        writeFileSync(headRoot, "export const marker = 'head-root';\n");
        writeFileSync(headParser, "export const parserMarker = 'head-parser';\n");
        writeFileSync(headGenerator, "export const generatorMarker = 'head-generator';\n");
        writeFileSync(headUtils, "export const utilityMarker = 'head-utils';\n");
        const baseline = path.join(directory, 'baseline');
        mkdirSync(path.join(directory, 'node_modules', '@adguard', 'agtree'), { recursive: true });
        writeFileSync(path.join(directory, 'node_modules', '@adguard', 'agtree', 'package.json'), JSON.stringify({
            name: '@adguard/agtree',
            type: 'module',
            exports: {
                '.': './index.mjs',
                './parser': './parser.mjs',
                './generator': './generator.mjs',
                './utils': './utils.mjs',
            },
        }));
        const agtree = path.join(directory, 'node_modules', '@adguard', 'agtree');
        writeFileSync(path.join(agtree, 'index.mjs'), "export const marker = 'base-root';\n");
        writeFileSync(path.join(agtree, 'parser.mjs'), "export const parserMarker = 'base-parser';\n");
        writeFileSync(path.join(agtree, 'generator.mjs'), "export const generatorMarker = 'base-generator';\n");
        writeFileSync(path.join(agtree, 'utils.mjs'), "export const utilityMarker = 'base-utils';\n");
        const consumerSource = [
            "import { marker } from '@adguard/agtree';",
            "import { parserMarker } from '@adguard/agtree/parser';",
            "import { generatorMarker } from '@adguard/agtree/generator';",
            "import { utilityMarker } from '@adguard/agtree/utils';",
            'export { marker, parserMarker, generatorMarker, utilityMarker };',
        ].join('\n');
        const consumer = path.join(baseline, 'consumer.mjs');
        mkdirSync(baseline);
        writeFileSync(consumer, consumerSource);
        const headEngine = path.join(directory, 'head-engine');
        mkdirSync(headEngine);
        const headConsumer = path.join(headEngine, 'consumer.mjs');
        writeFileSync(headConsumer, consumerSource);

        const runner = path.join(directory, 'runner.mjs');
        const hookPath = path.resolve('scripts/perf/downstream-hook.ts');
        writeFileSync(runner, [
            `import { AgTreeResolutionHooks } from ${JSON.stringify(pathToFileURL(hookPath).href)};`,
            `const consumer = ${JSON.stringify(pathToFileURL(consumer).href)};`,
            `const headConsumer = ${JSON.stringify(pathToFileURL(headConsumer).href)};`,
            `const headRoot = ${JSON.stringify(headRoot)};`,
            `const headParser = ${JSON.stringify(headParser)};`,
            `const headGenerator = ${JSON.stringify(headGenerator)};`,
            `const headUtils = ${JSON.stringify(headUtils)};`,
            'const unregister = AgTreeResolutionHooks.register({',
            "    variant: 'head-test',",
            `    engineRootPath: ${JSON.stringify(headEngine)},`,
            '    entries: {',
            "    '@adguard/agtree': headRoot,",
            "    '@adguard/agtree/parser': headParser,",
            "    '@adguard/agtree/generator': headGenerator,",
            "    '@adguard/agtree/utils': headUtils,",
            '} });',
            'try {',
            '    const base = await import(new URL("?variant=base-test", consumer).href);',
            '    const head = await import(headConsumer);',
            "    const evidence = AgTreeResolutionHooks.assertComplete('head-test');",
            '    process.stdout.write(JSON.stringify({ base, head, evidence }));',
            '} finally { unregister(); }',
        ].join('\n'));

        const output = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', runner], {
            cwd: path.resolve('.'),
            encoding: 'utf8',
        })) as {
            base: Record<string, string>;
            head: Record<string, string>;
            evidence: { hits: Record<string, string>; importers: Record<string, string> };
        };

        expect(output.base).toMatchObject({
            marker: 'base-root',
            parserMarker: 'base-parser',
            generatorMarker: 'base-generator',
            utilityMarker: 'base-utils',
        });
        expect(output.head).toMatchObject({
            marker: 'head-root',
            parserMarker: 'head-parser',
            generatorMarker: 'head-generator',
            utilityMarker: 'head-utils',
        });
        expect(Object.keys(output.evidence.hits)).toHaveLength(4);
        expect(output.evidence.hits['@adguard/agtree/parser']).toContain('head-parser.mjs');
        expect(output.evidence.importers['@adguard/agtree']).toContain('consumer.mjs');
    });

    it('rejects facade-only hits when the actual engine imports no AGTree module', () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-downstream-hook-no-engine-'));
        directories.push(directory);
        const engineRoot = path.join(directory, 'engine');
        mkdirSync(engineRoot);
        const engine = path.join(engineRoot, 'index.mjs');
        writeFileSync(engine, 'export const engine = true;\n');
        const entries = {
            '@adguard/agtree': path.join(directory, 'root.mjs'),
            '@adguard/agtree/parser': path.join(directory, 'parser.mjs'),
            '@adguard/agtree/generator': path.join(directory, 'generator.mjs'),
            '@adguard/agtree/utils': path.join(directory, 'utils.mjs'),
        };
        for (const entry of Object.values(entries)) {
            writeFileSync(entry, 'export {};\n');
        }
        const facade = path.join(directory, 'facade.mjs');
        writeFileSync(facade, [
            ...Object.keys(entries).map((specifier) => `import ${JSON.stringify(specifier)};`),
            `export * from ${JSON.stringify(pathToFileURL(engine).href)};`,
        ].join('\n'));
        const runner = path.join(directory, 'runner.mjs');
        const hookPath = path.resolve('scripts/perf/downstream-hook.ts');
        writeFileSync(runner, [
            `import { AgTreeResolutionHooks } from ${JSON.stringify(pathToFileURL(hookPath).href)};`,
            `const entries = ${JSON.stringify(entries)};`,
            'const unregister = AgTreeResolutionHooks.register({',
            "    variant: 'no-agtree-engine',",
            `    engineRootPath: ${JSON.stringify(engineRoot)},`,
            `    facadePath: ${JSON.stringify(facade)},`,
            '    entries,',
            '});',
            'try {',
            `    await import(${JSON.stringify(`${pathToFileURL(facade).href}?variant=no-agtree-engine`)});`,
            "    AgTreeResolutionHooks.assertComplete('no-agtree-engine');",
            '} finally { unregister(); }',
        ].join('\n'));

        expect(() => execFileSync(process.execPath, ['--import', 'tsx', runner], {
            cwd: path.resolve('.'),
            encoding: 'utf8',
        })).toThrow(/engine graph|AGTree/i);
    });

    it('fails when any required redirect was not hit during engine import', () => {
        const unregister = AgTreeResolutionHooks.register({
            variant: 'missing-hit',
            entries: {
                '@adguard/agtree': '/tmp/head.mjs',
                '@adguard/agtree/parser': '/tmp/parser.mjs',
                '@adguard/agtree/generator': '/tmp/generator.mjs',
                '@adguard/agtree/utils': '/tmp/utils.mjs',
            },
        });
        try {
            expect(() => AgTreeResolutionHooks.assertComplete('missing-hit')).toThrow(/redirect|missing|parser/i);
        } finally {
            unregister();
        }
    });

    it('refuses a partial redirection map before registering global hooks', () => {
        expect(() => AgTreeResolutionHooks.register({
            variant: 'head-test',
            entries: {
                '@adguard/agtree': '/tmp/head.mjs',
                '@adguard/agtree/parser': '/tmp/parser.mjs',
            },
        })).toThrow(/generator|utils|all|entries/i);
    });
});
