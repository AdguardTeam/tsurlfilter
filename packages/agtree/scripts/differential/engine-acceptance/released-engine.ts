import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CompatibilityTypes, NetworkRule, setConfiguration } from 'tsurlfilter-v7';

import { EngineAcceptanceVersionError } from './errors';
import { AcceptanceStatus, type AcceptanceVerdict, type EngineAcceptanceAdapter } from './types';

/**
 * Exact released versions required by the register.
 */
export const EXACT_ENGINE_VERSION = '7.0.1';
export const EXACT_ENGINE_AGTREE_VERSION = '5.0.1';

/**
 * Exact released TSUrlFilter constructor adapter.
 */
export class ReleasedEngineAcceptanceAdapter implements EngineAcceptanceAdapter {
    /**
     * Configures the same extension compatibility mode used by TSWebExtension.
     */
    constructor() {
        setConfiguration({
            engine: 'extension',
            version: '1.0.0',
            verbose: false,
            compatibility: CompatibilityTypes.Extension,
        });
    }

    /**
     * Runs the released NetworkRule constructor.
     *
     * @param input Complete network-rule text.
     *
     * @returns Constructor acceptance verdict and rejection detail.
     */
    // eslint-disable-next-line class-methods-use-this
    public accept(input: string): AcceptanceVerdict {
        try {
            new NetworkRule(input, 1);
            return {
                status: AcceptanceStatus.Accepted,
                error: null,
            };
        } catch (error) {
            return {
                status: AcceptanceStatus.Rejected,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    /**
     * Reads modifier names from the released engine vocabulary.
     *
     * @returns Released modifier names without the noop sentinel.
     */
    public static modifierNames(): string[] {
        const options = (NetworkRule as unknown as {
            OPTIONS: Record<string, string | number>;
        }).OPTIONS;
        return Object.values(options).filter((value): value is string => typeof value === 'string' && value !== '_');
    }

    /**
     * Verifies the released engine and its resolved AGTree dependency.
     *
     * @returns Exact package versions after validation.
     *
     * @throws Error if either resolved version differs from the register pin.
     */
    public static async exactVersions(): Promise<{
        engineVersion: string;
        engineAgTreeVersion: string;
    }> {
        const engineEntry = fileURLToPath(import.meta.resolve('tsurlfilter-v7'));
        const engineRoot = path.resolve(path.dirname(engineEntry), '../..');
        const enginePackage = await ReleasedEngineAcceptanceAdapter.readPackage(engineRoot);
        const agTreeRoot = path.resolve(engineRoot, '..', 'agtree');
        const agTreePackage = await ReleasedEngineAcceptanceAdapter.readPackage(agTreeRoot);
        if (enginePackage.name !== '@adguard/tsurlfilter' || enginePackage.version !== EXACT_ENGINE_VERSION) {
            throw new EngineAcceptanceVersionError(
                `Expected @adguard/tsurlfilter ${EXACT_ENGINE_VERSION}, resolved ${enginePackage.version}`,
            );
        }
        if (agTreePackage.name !== '@adguard/agtree' || agTreePackage.version !== EXACT_ENGINE_AGTREE_VERSION) {
            throw new EngineAcceptanceVersionError(
                `Expected engine AGTree ${EXACT_ENGINE_AGTREE_VERSION}, resolved ${agTreePackage.version}`,
            );
        }
        return {
            engineVersion: enginePackage.version,
            engineAgTreeVersion: agTreePackage.version,
        };
    }

    /**
     * Reads one package manifest from a resolved package root.
     *
     * @param root Package root.
     *
     * @returns Package name and version.
     */
    private static async readPackage(root: string): Promise<{ name: string; version: string }> {
        const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {
            name?: string;
            version?: string;
        };
        if (!manifest.name || !manifest.version) {
            throw new Error(`Invalid package manifest: ${path.join(root, 'package.json')}`);
        }
        return {
            name: manifest.name,
            version: manifest.version,
        };
    }
}
