import { BenchmarkFamily } from './families';
import { RegexFamilyHeuristic } from './family-heuristic';

/**
 * Lines of the complete list behind the incremental scenario.
 */
export const CONSUMER_LIST_LINES = 100_000;

/**
 * Lines joined into one list text. One scan or conversion call reads one text.
 */
export const CONSUMER_CHUNK_LINES = 256;

/**
 * Prepared input selections.
 */
export enum ConsumerInputName {
    AdGuardBase = 'ag-base',
    UboFilters = 'ubo-filters',
    AdvancedValues = 'advanced-values',
    DomainValues = 'domain-values',
    Cosmetic = 'cosmetic',
    HtmlAndCss = 'html-and-css',
    Changed1 = 'changed-1',
    Changed10 = 'changed-10',
    Changed100 = 'changed-100',
    Changed1000 = 'changed-1000',
}

/**
 * One input prepared before timing.
 */
export interface ConsumerInput {
    /**
     * Number of selected lines.
     */
    size: number;

    /**
     * Lines read by one step.
     */
    unit: number;

    /**
     * Step inputs: joined list texts, or single changed lines.
     */
    items: string[];

    /**
     * Complete list that the changed lines belong to.
     */
    list?: string;
}

/**
 * Lines behind one input or fixture.
 */
export interface ConsumerSelection {
    /**
     * Stable corpus name.
     */
    name: string;

    /**
     * Fixture or selected lines.
     */
    lines: readonly string[];
}

/**
 * Prepared inputs with the lines that identify them.
 */
export interface ConsumerInputs {
    /**
     * Inputs keyed by selection.
     */
    inputs: Record<ConsumerInputName, ConsumerInput>;

    /**
     * Fixture lines and the lines of every selection.
     */
    selections: ConsumerSelection[];
}

const ADVANCED_VALUE = /[$,](?:replace|removeparam)=/g;
const DOMAIN_VALUE = /[$,](?:domain|from|denyallow|to)=/g;
const CHANGED_LINES: ReadonlyArray<readonly [ConsumerInputName, number]> = [
    [ConsumerInputName.Changed1, 1],
    [ConsumerInputName.Changed10, 10],
    [ConsumerInputName.Changed100, 100],
    [ConsumerInputName.Changed1000, 1000],
];

/**
 * Selects consumer inputs from fixture lines without the build under test.
 * It has no Node dependency, so browser rows use the same selections.
 */
export class ConsumerInputFactory {
    /**
     * Prepares every input from split fixture lines.
     *
     * @param adguard AdGuard Base lines.
     * @param ubo UBlock Origin lines.
     * @param maxLines Maximum lines per selection.
     * @param listLines Lines in the complete list of the incremental scenario.
     *
     * @returns Prepared inputs and their lines.
     */
    public static create(
        adguard: readonly string[],
        ubo: readonly string[],
        maxLines: number,
        listLines: number,
    ): ConsumerInputs {
        if (adguard.length < listLines) {
            throw new Error(`The incremental scenario needs a list of ${listLines} lines, got ${adguard.length}`);
        }
        const network: string[] = [];
        const cosmetic: string[] = [];
        const htmlAndCss: string[] = [];
        for (const [index, line] of [...adguard, ...ubo].entries()) {
            const { family } = RegexFamilyHeuristic.classify(line);
            if (family.startsWith('net.')) {
                network.push(line);
            } else if (family.startsWith('cos.') || family.startsWith('scr.')) {
                if (index < adguard.length) {
                    cosmetic.push(line);
                }
                if (family === BenchmarkFamily.CosmeticHtml || family === BenchmarkFamily.CosmeticCss) {
                    htmlAndCss.push(line);
                }
            }
        }
        const selections: Array<[ConsumerInputName, string[]]> = [
            [ConsumerInputName.AdGuardBase, [...adguard]],
            [ConsumerInputName.UboFilters, [...ubo]],
            // Exactly one value per rule makes the cost per line equal to the cost per value.
            [ConsumerInputName.AdvancedValues, network.filter((line) => line.match(ADVANCED_VALUE)?.length === 1)],
            [ConsumerInputName.DomainValues, network.filter((line) => line.match(DOMAIN_VALUE)?.length === 1)],
            [ConsumerInputName.Cosmetic, cosmetic],
            [ConsumerInputName.HtmlAndCss, htmlAndCss],
        ];
        const prepared: ConsumerSelection[] = [
            { name: 'fixture/ag-base', lines: adguard },
            { name: 'fixture/ubo-filters', lines: ubo },
        ];
        const inputs: Partial<Record<ConsumerInputName, ConsumerInput>> = {};
        for (const [name, lines] of selections) {
            if (lines.length === 0) {
                throw new Error(`Consumer input ${name} selected no lines`);
            }
            const selected = ConsumerInputFactory.sample(lines, maxLines);
            inputs[name] = {
                size: selected.length,
                unit: CONSUMER_CHUNK_LINES,
                items: ConsumerInputFactory.joinChunks(selected),
            };
            prepared.push({ name: `selection/${name}`, lines: selected });
        }
        const list = adguard.slice(0, listLines);
        const text = ConsumerInputFactory.join(list);
        // Changed lines are rules. Empty lines and comments would hide the cost of a rule.
        const rules = list.filter((line) => line.trim() !== '' && !line.startsWith('!'));
        for (const [name, count] of CHANGED_LINES) {
            const items = ConsumerInputFactory.sample(rules, count);
            inputs[name] = {
                size: items.length, unit: 1, items, list: text,
            };
            prepared.push({ name: `selection/${name}`, lines: items });
        }
        return { inputs: inputs as Record<ConsumerInputName, ConsumerInput>, selections: prepared };
    }

    /**
     * Takes evenly spaced lines, so a small profile still covers the whole list.
     *
     * @param lines Source lines.
     * @param count Maximum selected lines.
     *
     * @returns Selected lines in source order.
     */
    public static sample(lines: readonly string[], count: number): string[] {
        if (lines.length <= count) {
            return [...lines];
        }
        return Array.from({ length: count }, (_, index) => lines[Math.floor((index * lines.length) / count)]);
    }

    /**
     * Joins fixed line ranges into list texts.
     *
     * @param lines Selected lines.
     *
     * @returns One text per range.
     */
    private static joinChunks(lines: readonly string[]): string[] {
        const items: string[] = [];
        for (let from = 0; from < lines.length; from += CONSUMER_CHUNK_LINES) {
            items.push(ConsumerInputFactory.join(lines.slice(from, from + CONSUMER_CHUNK_LINES)));
        }
        return items;
    }

    /**
     * Terminates every line, so a text has exactly as many lines as it was given.
     *
     * @param lines Selected lines.
     *
     * @returns List text.
     */
    public static join(lines: readonly string[]): string {
        return `${lines.join('\n')}\n`;
    }
}
