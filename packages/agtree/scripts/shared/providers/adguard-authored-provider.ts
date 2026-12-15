import { type PlatformEntry, platformsConfig } from '@adguard/filters-compiler';

import { type LineRecord, LineSplitter, type ResolvedLineRecord } from '../lines';

import { AdGuardPlatformResolver } from './adguard-platform-resolver';

/**
 * Input for one authored source file.
 */
export interface AdGuardAuthoredInput {
    /**
     * Stable repository-relative file identifier.
     */
    file: string;

    /**
     * Authored source text.
     */
    text: string;

    /**
     * Exact platform configuration. Defaults to windows.
     */
    configuration?: PlatformEntry;
}

/**
 * AdGuard authored source and parser-only provider.
 */
export class AdGuardAuthoredProvider {
    /**
     * Resolves platform conditions and hints without rewriting source text.
     *
     * @param input Authored source and platform configuration.
     *
     * @returns Active non-empty records with unresolved include directives.
     */
    public static resolve(input: AdGuardAuthoredInput): ResolvedLineRecord[] {
        return AdGuardPlatformResolver.resolveAuthored(
            LineSplitter.withProvenance(input.file, input.text),
            input.configuration ?? platformsConfig.WINDOWS,
        );
    }

    /**
     * Returns every source line, including directives and inactive branches.
     *
     * @param file Stable repository-relative file identifier.
     * @param text Authored source text.
     *
     * @returns Parser-only source records.
     */
    public static parserOnly(file: string, text: string): LineRecord[] {
        return LineSplitter.withProvenance(file, text);
    }
}
