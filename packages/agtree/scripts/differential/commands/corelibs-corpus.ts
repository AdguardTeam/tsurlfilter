import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OfflineCorpus, type OfflineDocument, OfflineSuite } from './corpus';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ADGUARD_BASE_FIXTURE = path.join('test', 'fixtures', 'ag-base.txt');

/**
 * Inputs for the CoreLibs comparison corpus.
 */
export interface CoreLibsCorpusOptions {
    /**
     * AGTree package root. Defaults to this package.
     */
    readonly packageRoot?: string;

    /**
     * Additional offline suites compared with the AdGuard Base corpus.
     */
    readonly suites?: readonly OfflineSuite[];

    /**
     * Optional total line limit for smoke runs.
     */
    readonly limit?: number;
}

/**
 * AdGuard Base corpus with an optional offline fixture, mutant, and padding selection.
 */
export class CoreLibsCorpus {
    /**
     * Stable report name for the AdGuard Base fixture.
     */
    public static readonly adGuardBaseName = 'ag-base';

    /**
     * Package-relative AdGuard Base fixture path.
     */
    public static readonly adGuardBaseFile = 'test/fixtures/ag-base.txt';

    /**
     * Loads the real AdGuard Base corpus and optionally adds offline suites.
     *
     * The revision key hashes the complete selected corpus before any smoke
     * limit is applied, so registry counts identify the corpus version rather
     * than a truncated run.
     *
     * @param options Package root, additional suites, and optional line limit.
     *
     * @returns Documents with one shared content-derived revision key.
     *
     * @throws Error when the AdGuard Base fixture is missing or unreadable.
     */
    public static load(options: CoreLibsCorpusOptions = {}): OfflineDocument[] {
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const fixturePath = path.join(packageRoot, ADGUARD_BASE_FIXTURE);
        if (!existsSync(fixturePath)) {
            throw new Error('The CoreLibs corpus is unavailable');
        }
        let text: string;
        try {
            text = readFileSync(fixturePath, 'utf8');
        } catch {
            throw new Error('The CoreLibs corpus is unavailable');
        }
        const baseDocument = OfflineCorpus.fromFixtures([{
            name: 'fixtures/ag-base.txt',
            text,
        }], [OfflineSuite.Fixtures])[0];
        const base: OfflineDocument = {
            ...baseDocument,
            name: CoreLibsCorpus.adGuardBaseName,
            file: CoreLibsCorpus.adGuardBaseFile,
            revision: '',
        };
        const suites = options.suites ?? [];
        const additional = suites.length === 0
            ? []
            : OfflineCorpus.load({ packageRoot, suites }).filter((document) => !(
                document.fixture
                && document.suite === OfflineSuite.Fixtures
                && document.name === 'fixtures/ag-base.txt'
            ));
        const documents = [base, ...additional];
        const revision = CoreLibsCorpus.revision(documents);
        const revised = documents.map((document) => ({ ...document, revision }));
        return options.limit === undefined ? revised : CoreLibsCorpus.limit(revised, options.limit);
    }

    /**
     * Computes the content revision key for the complete selected corpus.
     *
     * @param documents Complete documents before any smoke limit.
     *
     * @returns Shared CoreLibs revision key.
     */
    public static revision(documents: readonly OfflineDocument[]): string {
        const hash = createHash('sha256');
        const ordered = [...documents].sort((left, right) => left.name.localeCompare(right.name));
        for (const document of ordered) {
            hash.update(document.name);
            hash.update('\0');
            hash.update(document.text);
            hash.update('\0');
        }
        return `corelibs@${hash.digest('hex')}`;
    }

    /**
     * Truncates documents to one deterministic total line limit.
     *
     * @param documents Source documents in stable order.
     * @param limit Maximum total lines.
     *
     * @returns Truncated documents with unchanged revision keys.
     */
    private static limit(documents: readonly OfflineDocument[], limit: number): OfflineDocument[] {
        let remaining = limit;
        const result: OfflineDocument[] = [];
        for (const document of documents) {
            if (remaining <= 0) {
                break;
            }
            const take = Math.min(remaining, document.lines.length);
            if (take === 0) {
                continue;
            }
            if (take === document.lines.length) {
                result.push(document);
            } else {
                const lines = document.lines.slice(0, take);
                result.push({
                    ...document,
                    text: `${lines.join('\n')}\n`,
                    lines,
                });
            }
            remaining -= take;
        }
        return result;
    }
}
