import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OfflineCorpus, type OfflineDocument, OfflineSuite } from './corpus';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ADGUARD_BASE_FIXTURE = path.join('test', 'fixtures', 'ag-base.txt');
const ADGUARD_BASE_LIST = 'ag-base.txt';
const UBO_LIST = 'ubo-filters.txt';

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
     * Whether the uBlock Origin list is added. Without it, all documents come from AdGuard Base.
     */
    readonly uboList?: boolean;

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
     * Every document keeps the revision key of the offline corpus, so the registry counts of one document do not
     * depend on the other selected suites or on a line limit.
     *
     * @param options Package root, additional suites, and optional line limit.
     *
     * @returns Documents in stable order, cut to the total line limit.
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
        };
        const suites = options.suites ?? [];
        const additional = suites.length === 0
            ? []
            : OfflineCorpus.load({
                packageRoot,
                suites,
                fixtures: options.uboList ? [ADGUARD_BASE_LIST, UBO_LIST] : [ADGUARD_BASE_LIST],
            }).filter((document) => !(
                document.fixture
                && document.suite === OfflineSuite.Fixtures
                && document.name === 'fixtures/ag-base.txt'
            ));
        const documents: OfflineDocument[] = [];
        let remaining = options.limit ?? Infinity;
        for (const document of [base, ...additional]) {
            if (remaining <= 0) {
                break;
            }
            const cut = OfflineCorpus.cut(document, remaining);
            documents.push(cut);
            remaining -= cut.lines.length;
        }
        return documents;
    }

    /**
     * Checks whether a document is the uBlock Origin list or is derived from it.
     *
     * @param document Corpus document.
     *
     * @returns Whether the document comes from the uBlock Origin list.
     */
    public static isUboList(document: OfflineDocument): boolean {
        return path.posix.basename(document.name) === UBO_LIST;
    }
}
