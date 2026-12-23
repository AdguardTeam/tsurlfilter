import { CommittedCorpus, type FuzzBaseCase } from '../corpus/corpus';
import { type CorpusOption, PRIMARY_CORPUS_OPTIONS } from '../corpus/options';

import { MUTATION_OPERATORS, MutationOperators } from './mutators';
import { SeededRandom } from './random';

/**
 * One independently reproducible mutation case.
 */
export interface FuzzCase {
    /**
     * Mutated text.
     */
    text: string;

    /**
     * Applied operator names.
     */
    operators: string[];

    /**
     * Base line text.
     */
    base: string;

    /**
     * Base line provenance.
     */
    origin: string;

    /**
     * Selected option set.
     */
    option: CorpusOption;

    /**
     * Case-local generator used for padding selection.
     */
    random: SeededRandom;
}

/**
 * Parsed semantic-seed classification.
 */
interface SeedClassification {
    /**
     * Parsed type discriminator.
     */
    type: string;
}

/**
 * Classifies one semantic seed for stratification.
 *
 * @param text Seed text.
 *
 * @returns Parsed type discriminator.
 */
type SeedClassifier = (text: string) => SeedClassification;

const EXTRA_SEEDS = [
    '[Adblock Plus 2.0]', '[AdGuard; uBlock Origin 1.50]', '! Title: Example', '! Homepage: https://example.org/',
    '! aglint-disable some-rule', '!+ NOT_OPTIMIZED', '!+ PLATFORM(windows, mac) NOT_VALIDATE',
    '!#if (adguard && !adguard_ext_safari)', '!#else', '!#endif', '!#include https://example.org/a.txt',
    '!#safari_cb_affinity(general)', '127.0.0.1 example.com example.org', '0.0.0.0 example.com # comment',
    '# hosts comment', '||example.com^$script,third-party,domain=example.org|~example.net',
    '@@||example.com^$document', '/ads/*$image,redirect=1x1.gif', '||example.com^$replace=/a/b/g',
    '||example.com^$removeparam=/^utm_/', '/^https?:\\/\\/a\\.com\\/b/$script',
    'example.com,~example.org##.ad', 'example.com#@#.ad', 'example.com#?#div:has(> .ad)',
    'example.com##div:matches-path(/a):style(color: red)',
    'example.com##:matches-media((min-width: 1px)) div:remove()',
    'example.com#$#.ad { display: none !important; }',
    'example.com#$#@media (min-width: 1px) { .ad { display: none } }',
    'example.com#$?#.ad { remove: true; }', '[$path=/a,domain=example.com]##.ad',
    "example.com#%#//scriptlet('set-constant', 'a.b', 'true')", 'example.com##+js(set-constant, a.b, true)',
    'example.com#$#abp-snippet a b; other c', 'example.com#%#window.a = 1;',
    'example.com$$script[tag-content="a"]', 'example.com##^script:has-text(a)', 'example.com$@$div[id="a"]',
    '$a,a.', '$a=a ', '#$#;', 'a##:remove()', '||a.com^$removeparam=/x,y,z/',
];

/**
 * Stratified base corpus and independent case generator.
 */
export class FuzzCaseGenerator {
    /**
     * Base lines grouped by parsed type.
     */
    private readonly groups = new Map<string, FuzzBaseCase[]>();

    /**
     * Sorted stratum names.
     */
    private readonly typeNames: string[];

    /**
     * Groups the supplied base lines by type.
     *
     * @param base Base lines.
     */
    private constructor(base: FuzzBaseCase[]) {
        for (const item of base) {
            const group = this.groups.get(item.type) ?? [];
            group.push(item);
            this.groups.set(item.type, group);
        }
        this.typeNames = [...this.groups.keys()].sort();
    }

    /**
     * Loads fixture strata and self-contained semantic seeds.
     *
     * @param classify Parser used to classify semantic seeds.
     *
     * @returns Initialized case generator.
     */
    public static async create(classify: SeedClassifier): Promise<FuzzCaseGenerator> {
        const base = await CommittedCorpus.fuzzBase();
        const extras = EXTRA_SEEDS.map((text, index): FuzzBaseCase => {
            let type = 'THROW';
            try {
                type = classify(text).type;
            } catch {
                // The semantic seed belongs to the rejection stratum.
            }
            return { text, type, origin: `semantic:${index}` };
        });
        return new FuzzCaseGenerator([...base, ...extras]);
    }

    /**
     * Creates one case as a pure function of seed and index.
     *
     * @param seed Run seed.
     * @param index Zero-based case index.
     *
     * @returns Reproducible mutation case.
     */
    public make(seed: number, index: number): FuzzCase {
        const random = new SeededRandom(SeededRandom.hash(seed, index));
        const stratum = this.groups.get(random.pick(this.typeNames))!;
        const base = random.pick(stratum);
        const other = random.pick(this.groups.get(random.pick(this.typeNames))!);
        let count = 3;
        if (random.next() < 0.7) {
            count = 1;
        } else if (random.next() < 0.67) {
            count = 2;
        }
        let { text } = base;
        const operators: string[] = [];
        for (let edit = 0; edit < count; edit += 1) {
            const operator = random.pick(MUTATION_OPERATORS);
            operators.push(operator);
            text = MutationOperators.apply(operator, random, text, other.text);
        }
        return {
            text,
            operators,
            base: base.text,
            origin: base.origin,
            option: random.pick(PRIMARY_CORPUS_OPTIONS),
            random,
        };
    }
}
