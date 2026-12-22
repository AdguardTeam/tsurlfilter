import { z } from 'zod';

/**
 * Compact source reference discriminators.
 */
export enum DatasetSourceKind {
    Corpus = 'c',
    Generated = 'g',
}

/**
 * Compact content-free source reference.
 */
export type DatasetSourceReference = string;

/**
 * Parsed real corpus reference.
 */
export interface ParsedCorpusSource {
    /**
     * Source kind discriminator.
     */
    kind: DatasetSourceKind.Corpus;

    /**
     * Zero-based corpus file index.
     */
    file: number;

    /**
     * One-based physical line number.
     */
    line: number;
}

/**
 * Parsed generated document reference.
 */
export interface ParsedGeneratedSource {
    /**
     * Source kind discriminator.
     */
    kind: DatasetSourceKind.Generated;

    /**
     * Zero-based generated document index.
     */
    document: number;

    /**
     * One-based physical line number.
     */
    line: number;
}

/**
 * Parsed compact reference.
 */
export type ParsedDatasetSource = ParsedCorpusSource | ParsedGeneratedSource;

/**
 * Compact reference construction, validation, and decoding.
 */
export class DatasetSource {
    /**
     * Strict content-free reference schema.
     */
    public static readonly schema = z.string().superRefine((reference, context) => {
        try {
            DatasetSource.parse(reference);
        } catch {
            context.addIssue({ code: 'custom', message: 'Invalid compact dataset source' });
        }
    });

    /**
     * Encodes one real corpus line.
     *
     * @param file Zero-based corpus file index.
     * @param line One-based physical line number.
     *
     * @returns Compact source reference.
     */
    public static corpus(file: number, line: number): DatasetSourceReference {
        return `${DatasetSourceKind.Corpus}:${file}:${line}`;
    }

    /**
     * Encodes one generated document line.
     *
     * @param document Zero-based generated document index.
     * @param line One-based physical line number.
     *
     * @returns Compact source reference.
     */
    public static generated(document: number, line: number): DatasetSourceReference {
        return `${DatasetSourceKind.Generated}:${document}:${line}`;
    }

    /**
     * Decodes a validated compact source reference.
     *
     * @param reference Compact source reference.
     *
     * @returns Parsed source identity.
     */
    public static parse(reference: DatasetSourceReference): ParsedDatasetSource {
        const match = /^([cg]):(\d+):(\d+)$/.exec(reference);
        if (!match) {
            throw new Error(`Invalid compact dataset source: ${reference}`);
        }
        const index = Number(match[2]);
        const line = Number(match[3]);
        if (!Number.isSafeInteger(index) || !Number.isSafeInteger(line) || line < 1) {
            throw new Error(`Invalid compact dataset source: ${reference}`);
        }
        if (match[1] === DatasetSourceKind.Corpus) {
            return { kind: DatasetSourceKind.Corpus, file: index, line };
        }
        return { kind: DatasetSourceKind.Generated, document: index, line };
    }
}
