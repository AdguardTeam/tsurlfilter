import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { type PerformanceArtifact, PerformanceArtifactKind } from '../../scripts/perf/artifacts';
import { ImplementationRole } from '../../scripts/perf/method';
import { ArtifactModuleLoader } from '../../scripts/perf/module-loader';

const temporaryDirectories: string[] = [];

/**
 * Mutable state exported by the synthetic built module.
 */
interface MutableModuleState {
    /**
     * State observed through the exported object and closure.
     */
    count: number;
}

/**
 * Synthetic built module exports used for identity assertions.
 */
interface ModuleIdentityFixture {
    /**
     * Class exported through a relative module.
     */
    RuleParserPipeline: unknown;

    /**
     * Mutable state exported through a relative module.
     */
    moduleState: MutableModuleState;

    /**
     * Reads state through a relative-module closure.
     */
    readCount: () => number;
}

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('built artifact module isolation', () => {
    it('separates same-dist classes and relative-module state for base and head', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-module-isolation-'));
        temporaryDirectories.push(directory);
        const entryPath = path.join(directory, 'index.js');
        writeFileSync(path.join(directory, 'parser.js'), [
            'export class RuleParserPipeline {}',
            'export const moduleState = { count: 0 };',
            'export const readCount = () => moduleState.count;',
        ].join('\n'));
        writeFileSync(entryPath, "export { RuleParserPipeline, moduleState, readCount } from './parser.js';\n");
        const artifact: PerformanceArtifact = {
            spec: directory,
            entryPath,
            kind: PerformanceArtifactKind.Current,
            revision: 'unverified-dist/unknown',
            distSha256: 'a'.repeat(64),
        };

        const [baseModule, headModule] = await Promise.all([
            ArtifactModuleLoader.load(artifact, ImplementationRole.Base, 0),
            ArtifactModuleLoader.load(artifact, ImplementationRole.Head, 0),
        ]) as unknown as [ModuleIdentityFixture, ModuleIdentityFixture];

        expect(baseModule.RuleParserPipeline).not.toBe(headModule.RuleParserPipeline);
        expect(baseModule.moduleState).not.toBe(headModule.moduleState);
        baseModule.moduleState.count = 9;
        expect(baseModule.readCount()).toBe(9);
        expect(headModule.readCount()).toBe(0);
        expect(headModule.moduleState.count).toBe(0);
    });
});
