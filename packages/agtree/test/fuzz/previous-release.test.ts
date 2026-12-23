import type * as PreviousReleaseModule from 'agtree-v4';
import { describe, expect, it } from 'vitest';

import { CorpusOption } from '../corpus/options';
import { parseAst } from '../helpers/parse';

import { previousRelease } from './run-fuzz';

/**
 * Creates a previous-release adapter with a controlled generation failure.
 *
 * @param generationError Error message, or `null` for successful generation.
 *
 * @returns Previous-release adapter.
 */
function previousApi(generationError: string | null): typeof PreviousReleaseModule {
    return {
        defaultParserOptions: {},
        RuleParser: {
            parse: (input: string) => parseAst(input),
        },
        RuleGenerator: {
            generate: () => {
                if (generationError) {
                    throw new Error(generationError);
                }
                return '';
            },
        },
    } as unknown as typeof PreviousReleaseModule;
}

describe('previous-release long-mode smoke', () => {
    it('reports the exact empty ABP call instead of throwing during current generation', () => {
        const input = '#$#;';
        const differences = previousRelease(
            input,
            CorpusOption.Default,
            true,
            parseAst(input),
            0,
            previousApi(null),
        );
        expect(differences).toHaveLength(1);
        expect(differences[0]).toMatchObject({ input, kind: 'V4-GENERATION' });
        expect(differences[0].detail).toContain('current generation');
    });

    it('reports the exact empty ABP call with the real previous release', async () => {
        const input = '#$#;';
        const api = await import('agtree-v4');
        const differences = previousRelease(
            input,
            CorpusOption.Default,
            true,
            parseAst(input),
            0,
            api,
        );
        expect(differences).toHaveLength(1);
        expect(differences[0]).toMatchObject({ input, kind: 'V4-GENERATION' });
        expect(differences[0].detail).toContain('current generation');
    });

    it('reports previous-generation failures without throwing', () => {
        const input = '||example.com^';
        const differences = previousRelease(
            input,
            CorpusOption.Default,
            true,
            parseAst(input),
            0,
            previousApi('previous generation failed'),
        );
        expect(differences).toHaveLength(1);
        expect(differences[0]).toMatchObject({ input, kind: 'V4-GENERATION' });
        expect(differences[0].detail).toContain('previous generation');
    });
});
