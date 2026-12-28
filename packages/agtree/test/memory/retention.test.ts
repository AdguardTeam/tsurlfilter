import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as waitImmediate } from 'node:timers/promises';
import { setFlagsFromString, writeHeapSnapshot } from 'node:v8';
import { runInNewContext } from 'node:vm';

import {
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { FilterListScanner } from '../../src/cursor/filter-list-scanner';
import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { parseDomainList } from '../../src/parser/fragments';
import type { ParserContext } from '../../src/structural/context';
import { filterListScannerTestAccess, listParserTestAccess, ruleParserTestAccess } from '../../src/testing';
import type { Tokenizer } from '../../src/tokenizer/tokenizer';
import { KnownIssues } from '../known-issues';

import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

const SOURCE_SIZE = 16 * 1024 * 1024;

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc') as () => void;

interface RetentionScenario {
    /**
     * Stable scenario name.
     */
    name: string;

    /**
     * Marker fragments that do not form the full marker until the snapshot is read.
     */
    markerParts: readonly [string, string];

    /**
     * Weak references to parser results, instances, and grown buffers.
     */
    references: WeakRef<object>[];
}

/**
 * Retention scenario measured before any later parser call.
 */
interface MeasuredRetentionScenario extends RetentionScenario {
    /**
     * Whether the scenario's own heap snapshot contains its complete marker.
     */
    sourceRetained: boolean;
}

/**
 * Parsers and scanners that must not be collected before the end of the tests.
 */
const liveObjects: object[] = [];

let nextScenario = 0;
let scenarios: MeasuredRetentionScenario[] = [];

/**
 * Creates marker fragments without retaining their joined value.
 *
 * @param name Scenario name.
 *
 * @returns Marker fragments.
 */
function markerParts(name: string): readonly [string, string] {
    nextScenario += 1;
    return [`agtree-retention-${nextScenario}-${name}-`, '-marker'];
}

/**
 * Creates weak references to a parser or a scanner and its buffers.
 *
 * @param owner Parser or scanner.
 * @param tokenizer Tokenizer of the owner.
 * @param context Context of the owner.
 *
 * @returns Weak references.
 */
function referBuffers(owner: object, tokenizer: Tokenizer, context: ParserContext): WeakRef<object>[] {
    return [owner, tokenizer.types, tokenizer.ends, context.data].map((object) => new WeakRef(object));
}

/**
 * Runs a one-shot rule parse with small initial buffers.
 *
 * @returns Retention observations.
 */
function runRuleScenario(): RetentionScenario {
    const parts = markerParts('ubo-style');
    const marker = parts.join('');
    const parser = new RuleParserPipeline({ tokenCapacity: 1, itemCapacity: 1, secondaryCapacity: 1 });
    const source = `example.com##div:style(color: ${marker}${'x'.repeat(SOURCE_SIZE)})`;
    parser.parse(source, { parseCssSelectorList: true, parseCssDeclarationList: true });
    const tokenizer = ruleParserTestAccess.getTokenizer(parser);
    const context = ruleParserTestAccess.getContext(parser);
    return {
        name: 'uBO style rule',
        markerParts: parts,
        references: referBuffers(parser, tokenizer, context),
    };
}

/**
 * Parses a rule that ends like a plain network rule, but is a cosmetic rule.
 *
 * @returns Retention observations.
 */
function runAlmostPlainRuleScenario(): RetentionScenario {
    const parts = markerParts('almost-plain');
    const parser = new RuleParserPipeline();
    parser.parseStructural(`##.${parts.join('')}^${' '.repeat(SOURCE_SIZE)}`);
    return {
        name: 'almost plain rule',
        markerParts: parts,
        references: [new WeakRef(parser)],
    };
}

/**
 * Runs a list scan and drops its AST results immediately.
 *
 * @returns Retention observations.
 */
function runScannerScenario(): RetentionScenario {
    const parts = markerParts('scanner');
    const marker = parts.join('');
    const scanner = new FilterListScanner({ tokenCapacity: 1, itemCapacity: 1, secondaryCapacity: 1 });
    const source = `! ${marker}${'x'.repeat(SOURCE_SIZE)}\nexample.com##div:style(color: red)`;
    scanner.scan(source, () => {}, () => {});
    const tokenizer = filterListScannerTestAccess.getTokenizer(scanner);
    const context = filterListScannerTestAccess.getContext(scanner);
    return {
        name: 'list scanner',
        markerParts: parts,
        references: referBuffers(scanner, tokenizer, context),
    };
}

/**
 * Parses a long comment, and then a text that needs no tokens. The parser stays
 * alive.
 *
 * @param name Scenario name.
 * @param nextSource Second text.
 *
 * @returns Retention observations.
 */
function runLiveParserScenario(name: string, nextSource: string): RetentionScenario {
    const parts = markerParts(name);
    const parser = new RuleParserPipeline();
    liveObjects.push(parser);
    parser.parse(`! ${parts.join('')}${'x'.repeat(SOURCE_SIZE)}`);
    parser.parse(nextSource);
    return { name, markerParts: parts, references: [] };
}

/**
 * Scans a long list, and then a list that needs no tokens. The scanner stays
 * alive.
 *
 * @param name Scenario name.
 * @param nextSource Second list.
 *
 * @returns Retention observations.
 */
function runLiveScannerScenario(name: string, nextSource: string): RetentionScenario {
    const parts = markerParts(name);
    const scanner = new FilterListScanner();
    liveObjects.push(scanner);
    scanner.scan(`! ${parts.join('')}${'x'.repeat(SOURCE_SIZE)}`, () => {}, () => {});
    scanner.scan(nextSource, () => {}, () => {});
    return { name, markerParts: parts, references: [] };
}

/**
 * Runs the shared domain-list parser.
 *
 * @returns Retention observations.
 */
function runDomainListScenario(): RetentionScenario {
    const parts = markerParts('domain-list');
    const marker = parts.join('');
    const source = `${marker}${'x'.repeat(SOURCE_SIZE)}`;
    const result = parseDomainList(source);
    return {
        name: 'domain list',
        markerParts: parts,
        references: [new WeakRef(result)],
    };
}

/**
 * Runs the shared domain-list parser through its throw path.
 *
 * @returns Retention observations.
 */
function runDomainListThrowScenario(): RetentionScenario {
    const parts = markerParts('domain-list-throw');
    const marker = parts.join('');
    const source = `/${marker}${'x'.repeat(SOURCE_SIZE)}|example.com`;
    let thrown: unknown;
    try {
        parseDomainList(source);
    } catch (error) {
        thrown = error;
    }
    const context = listParserTestAccess.getContext();
    const tokenizer = listParserTestAccess.getTokenizer();
    expect(thrown).toBeInstanceOf(AdblockSyntaxError);
    expect(context.source).toBe(source);
    expect(context.tokenCount).toBeGreaterThan(0);
    expect(tokenizer.source).toBe(source);
    return {
        name: 'domain list throw',
        markerParts: parts,
        references: [],
    };
}

/**
 * Runs a rule parse that throws after tokenization and context initialization.
 *
 * @returns Retention observations.
 */
function runRuleThrowScenario(): RetentionScenario {
    const parts = markerParts('rule-throw');
    const marker = parts.join('');
    const parser = new RuleParserPipeline({ tokenCapacity: 1, itemCapacity: 1, secondaryCapacity: 1 });
    const source = `example.com##+js(set, /${marker}${'x'.repeat(SOURCE_SIZE)}`;
    let thrown: unknown;
    try {
        parser.parse(source);
    } catch (error) {
        thrown = error;
    }
    const tokenizer = ruleParserTestAccess.getTokenizer(parser);
    const context = ruleParserTestAccess.getContext(parser);
    expect(thrown).toBeInstanceOf(AdblockSyntaxError);
    expect(context.source).toBe(source);
    expect(context.tokenCount).toBeGreaterThan(0);
    expect(tokenizer.source).toBe(source);
    return {
        name: 'rule parser throw',
        markerParts: parts,
        references: referBuffers(parser, tokenizer, context),
    };
}

/**
 * Runs a list scan that throws after tokenization and context initialization.
 *
 * @returns Retention observations.
 */
function runScannerThrowScenario(): RetentionScenario {
    const parts = markerParts('scanner-throw');
    const marker = parts.join('');
    const scanner = new FilterListScanner({ tokenCapacity: 1, itemCapacity: 1, secondaryCapacity: 1 });
    const source = `example.com##+js(set, /${marker}${'x'.repeat(SOURCE_SIZE)}`;
    let thrown: unknown;
    try {
        scanner.scan(source, () => {}, () => {});
    } catch (error) {
        thrown = error;
    }
    const tokenizer = filterListScannerTestAccess.getTokenizer(scanner);
    const context = filterListScannerTestAccess.getContext(scanner);
    expect(thrown).toBeInstanceOf(AdblockSyntaxError);
    expect(context.source).toBe(source);
    expect(context.tokenCount).toBeGreaterThan(0);
    expect(tokenizer.source).toBe(source);
    return {
        name: 'list scanner throw',
        markerParts: parts,
        references: referBuffers(scanner, tokenizer, context),
    };
}

/**
 * Runs and measures one scenario before any later parser call.
 *
 * @param runScenario Scenario factory.
 *
 * @returns Scenario with its independent source observation.
 */
async function measureScenario(
    runScenario: () => RetentionScenario,
): Promise<MeasuredRetentionScenario> {
    const scenario = runScenario();
    for (let index = 0; index < 4; index += 1) {
        collectGarbage();
        // Weak references need separate collection turns before the heap snapshot.
        // eslint-disable-next-line no-await-in-loop
        await waitImmediate();
    }
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'agtree-retention-'));
    try {
        const snapshotPath = join(temporaryDirectory, 'retention.heapsnapshot');
        writeHeapSnapshot(snapshotPath);
        const heapSnapshot = readFileSync(snapshotPath, 'utf8');
        return {
            ...scenario,
            sourceRetained: heapSnapshot.includes(scenario.markerParts.join('')),
        };
    } finally {
        rmSync(temporaryDirectory, { recursive: true, force: true });
    }
}

beforeAll(async () => {
    scenarios = [];
    for (const runScenario of [
        runRuleScenario,
        runAlmostPlainRuleScenario,
        runScannerScenario,
        runDomainListScenario,
        runDomainListThrowScenario,
        runRuleThrowScenario,
        runScannerThrowScenario,
        () => runLiveParserScenario('live parser with a plain rule', '||example.com^'),
        () => runLiveParserScenario('live parser with a blank text', ' '),
        () => runLiveScannerScenario('live scanner with a plain rule', '||example.com^'),
        () => runLiveScannerScenario('live scanner with an empty list', ''),
        () => runLiveScannerScenario('live scanner with a blank list', '\n\n'),
    ]) {
        // Each shared-singleton scenario must be measured before the next parse.
        // eslint-disable-next-line no-await-in-loop
        scenarios.push(await measureScenario(runScenario));
    }
}, 300_000);

describe('source and buffer retention', () => {
    it('collects dropped parsers, results, and grown buffers', () => {
        const retained = scenarios.flatMap((scenario) => scenario.references
            .filter((reference) => reference.deref() !== undefined)
            .map(() => scenario.name));

        expect(retained).toEqual([]);
    });

    it('does not mask a return-only marker with a later shared-parser throw', () => {
        const successful = scenarios.find((scenario) => scenario.name === 'domain list');
        const thrown = scenarios.find((scenario) => scenario.name === 'domain list throw');

        expect(successful?.sourceRetained).toBe(true);
        expect(thrown?.sourceRetained).toBe(true);
    });

    it('does not retain any unique 16 MB source marker', () => {
        const retained = scenarios
            .filter((scenario) => scenario.sourceRetained)
            .map((scenario) => scenario.name);

        // Keeps the parsers and the scanners alive until here
        expect(liveObjects).toHaveLength(5);
        expect(known.sourceMarkers.scenarios).toHaveLength(known.sourceMarkers.count);
        expect(
            retained,
            `${known.sourceMarkers.issue}: ${known.sourceMarkers.invariant}`,
        ).toEqual(known.sourceMarkers.scenarios);
    });
});
