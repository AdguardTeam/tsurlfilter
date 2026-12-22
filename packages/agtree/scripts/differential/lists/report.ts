import { type ReportMetadata as ReportMetadataData } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import type { KnownDifferenceRegistryData } from '../known-differences';
import { ReferenceRedaction } from '../redaction';
import type { DifferentialReportFiles, FilterListDefect } from '../report';

import type { ListCluster, ListReference, ListTally } from './types';
import type { ListCorpusLines } from './unique-lines';

/**
 * Schema of the list report.
 */
export const LIST_REPORT_SCHEMA = 'agtree-list-differential/1';

/**
 * Unexplained clusters written to the Markdown report. The JSON report has all of them.
 */
const MAX_MARKDOWN_CLUSTERS = 300;

/**
 * Longest rule text in the Markdown report.
 */
const MAX_MARKDOWN_TEXT = 300;

/**
 * Report of one reference.
 */
export interface ListReportData {
    /**
     * Report format.
     */
    readonly schema: typeof LIST_REPORT_SCHEMA;

    /**
     * `passed` only when a registry entry explains every difference.
     */
    readonly status: OperationStatus;

    /**
     * Compared reference.
     */
    readonly reference: ListReference;

    /**
     * Whether only a part of the pinned lists was compared.
     */
    readonly partial: boolean;

    /**
     * Shared metadata. Its corpus names every compared list.
     */
    readonly meta: ReportMetadataData;

    /**
     * Source line totals of the corpus.
     */
    readonly lines: ListCorpusLines;

    /**
     * Comparison totals. The number of compared and excluded rules is `lines.selected`.
     */
    readonly rules: Omit<ListTally, 'clusters'>;

    /**
     * Number of explained and unexplained clusters.
     */
    readonly clusterCounts: { readonly explained: number; readonly unexplained: number };

    /**
     * Clusters with the most affected rules first.
     */
    readonly clusters: readonly ListCluster[];

    /**
     * Known list errors. They are not differences.
     */
    readonly filterListDefects: readonly FilterListDefect[];
}

/**
 * Renders the reports of the list differential.
 */
export class ListReport {
    /**
     * Creates the report of one reference.
     *
     * @param input Report parts.
     * @param input.reference Compared reference.
     * @param input.partial Whether only a part of the pinned lists was compared.
     * @param input.meta Shared metadata.
     * @param input.lines Source line totals.
     * @param input.tally Combined comparison result.
     * @param input.defects Known list errors.
     *
     * @returns Report data. Private values of the CoreLibs reference are redacted.
     */
    public static create(input: {
        reference: ListReference;
        partial: boolean;
        meta: ReportMetadataData;
        lines: ListCorpusLines;
        tally: ListTally;
        defects: readonly FilterListDefect[];
    }): ListReportData {
        const { clusters, ...rules } = input.tally;
        const unexplained = clusters.filter((cluster) => cluster.entry === null).length;
        return {
            schema: LIST_REPORT_SCHEMA,
            status: rules.unexplained > 0 ? OperationStatus.Failed : OperationStatus.Passed,
            reference: input.reference,
            partial: input.partial,
            meta: input.meta,
            lines: input.lines,
            rules,
            clusterCounts: { explained: clusters.length - unexplained, unexplained },
            clusters: ReferenceRedaction.isSensitive(input.reference)
                ? clusters.map((cluster) => ListReport.redact(input.reference, cluster))
                : clusters,
            filterListDefects: input.defects,
        };
    }

    /**
     * Serializes a report.
     *
     * @param report Report data.
     * @param registry Known-difference registry of the reference.
     *
     * @returns JSON and Markdown reports, and one JSON line for every kept example.
     */
    public static render(report: ListReportData, registry: KnownDifferenceRegistryData): DifferentialReportFiles {
        const examples = report.clusters.flatMap((cluster) => cluster.examples.map((example) => ({
            key: cluster.key, entry: cluster.entry, ...example,
        })));
        return {
            reportJson: `${JSON.stringify(report, null, 4)}\n`,
            reportMarkdown: ListReport.markdown(report, registry),
            discrepanciesJsonl: examples.map((example) => `${JSON.stringify(example)}\n`).join(''),
        };
    }

    /**
     * States the result without hiding unexplained differences.
     *
     * @param report Report data.
     *
     * @returns One sentence.
     */
    public static statement(report: ListReportData): string {
        const { rules, clusterCounts, lines } = report;
        const scope = `${report.partial ? 'partial run, ' : ''}${lines.selected} unique lines`;
        if (rules.unexplained > 0) {
            const { unexplained } = clusterCounts;
            return `${rules.unexplained} rules in ${unexplained} clusters differ without an explanation (${scope})`;
        }
        const { explained } = clusterCounts;
        return `Every difference is explained: ${rules.differing} rules in ${explained} clusters (${scope})`;
    }

    /**
     * Removes the private values of a cluster.
     *
     * @param reference Sensitive reference.
     * @param cluster Cluster of the reference.
     *
     * @returns Cluster without reference values.
     */
    private static redact(reference: ListReference, cluster: ListCluster): ListCluster {
        return {
            ...cluster,
            ...ReferenceRedaction.identity(reference, cluster),
            examples: cluster.examples.map((example) => ({ ...example, reference: ReferenceRedaction.marker })),
        };
    }

    /**
     * Renders the Markdown report.
     *
     * @param report Report data.
     * @param registry Known-difference registry of the reference.
     *
     * @returns Markdown text.
     */
    private static markdown(report: ListReportData, registry: KnownDifferenceRegistryData): string {
        const { lines, rules, meta } = report;
        const unexplained = report.clusters.filter((cluster) => cluster.entry === null);
        return `${[
            `# List differential: ${report.reference}`,
            '',
            `**${report.status}** — ${ListReport.statement(report)}`,
            '',
            '## Accounting',
            '',
            '| Source lines | Count |',
            '| --- | ---: |',
            `| Lines in ${meta.corpus.length} lists | ${lines.physical} |`,
            `| Joined with the previous line | ${lines.joined} |`,
            `| Blank | ${lines.blank} |`,
            `| Inactive for uBlock Origin | ${lines.inactive} |`,
            `| Repeated | ${lines.duplicate} |`,
            `| Unique | ${lines.unique} |`,
            `| Selected | ${lines.selected} |`,
            '',
            '| Selected lines | Count |',
            '| --- | ---: |',
            `| Matching | ${rules.matching} |`,
            `| Differing | ${rules.differing} |`,
            `| Differing without an explanation | ${rules.unexplained} |`,
            `| Not comparable | ${rules.notComparable} |`,
            ...Object.entries(rules.excluded).map(([syntax, count]) => `| Out of scope: ${syntax} | ${count} |`),
            '',
            `AGTree revision ${meta.agtreeRev}, recorded at ${meta.recordedAt}.`,
            `References: ${JSON.stringify(meta.refs)}.`,
            ...(meta.warnings.length > 0 ? ['', `Warnings: ${meta.warnings.join('; ')}`] : []),
            '',
            '## Unexplained clusters',
            '',
            ...unexplained.slice(0, MAX_MARKDOWN_CLUSTERS).flatMap(ListReport.clusterLines),
            ...(unexplained.length > MAX_MARKDOWN_CLUSTERS
                ? [`${unexplained.length - MAX_MARKDOWN_CLUSTERS} more unexplained clusters are in report.json.`, '']
                : []),
            '## Explained differences',
            '',
            '| Entry | Class | Rules | Clusters | Explanation |',
            '| --- | --- | ---: | ---: | --- |',
            ...registry.entries.flatMap((entry) => {
                const clusters = report.clusters.filter((cluster) => cluster.entry === entry.id);
                const count = clusters.reduce((total, cluster) => total + cluster.rules, 0);
                return clusters.length === 0 ? [] : [
                    `| ${entry.id} | ${entry.class} | ${count} | ${clusters.length} `
                    + `| ${entry.explanation.replaceAll('|', '\\|')} |`,
                ];
            }),
            '',
            '## Known list errors',
            '',
            ...ListReport.defectLines(report.filterListDefects),
        ].join('\n')}\n`;
    }

    /**
     * Renders one unexplained cluster.
     *
     * @param cluster Cluster.
     *
     * @returns Markdown lines.
     */
    private static clusterLines(cluster: ListCluster): string[] {
        const [example] = cluster.examples;
        const text = (value: string): string => {
            const short = value.length > MAX_MARKDOWN_TEXT ? `${value.slice(0, MAX_MARKDOWN_TEXT)}…` : value;
            return `    ${JSON.stringify(short)}`;
        };
        return [
            `### ${cluster.rules} rules: ${cluster.field}, ${cluster.family}`,
            '',
            `Occurrences: ${cluster.occurrences}. Adapters: ${cluster.adapters.join(', ')}.`
            + `${cluster.hint ? ` Hint: ${cluster.hint}.` : ''}`,
            '',
            `Example from ${example.file}:${example.line}; then the minimized text, the reference, the candidate, `
            + 'and the signature:',
            '',
            text(example.input),
            text(cluster.minimized ?? `not available: ${cluster.minimizationError ?? 'not requested'}`),
            text(example.reference),
            text(example.candidate),
            text(cluster.signature),
            '',
        ];
    }

    /**
     * Renders the known list errors by explanation.
     *
     * @param defects List errors.
     *
     * @returns Markdown lines.
     */
    private static defectLines(defects: readonly FilterListDefect[]): string[] {
        const groups = new Map<string, FilterListDefect[]>();
        for (const defect of defects) {
            groups.set(defect.explanation, [...groups.get(defect.explanation) ?? [], defect]);
        }
        return groups.size === 0 ? ['None.'] : [...groups].map(([explanation, members]) => {
            const [{ provenance }] = members;
            return `- ${members.length} rules: ${explanation} First: ${provenance.file}:${provenance.line}`;
        });
    }
}
