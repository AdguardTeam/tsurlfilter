/* eslint-disable max-classes-per-file, class-methods-use-this, jsdoc/require-jsdoc -- Minimal v6 contract double. */

import { type ConsumerApi, ConsumerEntry } from '../../scripts/perf/consumer-api';

interface Span {
    start: number;
    end: number;
    negated: boolean;
}

const MODIFIERS = ['script', 'domain', 'replace', 'removeparam'];

/**
 * Splits a source range and records spans without the leading `~`.
 *
 * @param source Source text.
 * @param start Range start.
 * @param end Range end.
 * @param separator Item separator.
 *
 * @returns Item spans.
 */
const split = (source: string, start: number, end: number, separator: string): Span[] => {
    if (start === end) {
        return [];
    }
    let from = start;
    return source.slice(start, end).split(separator).map((text) => {
        const negated = text.startsWith('~');
        const span = { start: from + (negated ? 1 : 0), end: from + text.length, negated };
        from += text.length + separator.length;
        return span;
    });
};

class NetworkCursor {
    public readonly kind = 'Network';

    public readonly isException = false;

    public readonly patternStart: number;

    public readonly patternEnd: number;

    private readonly modifiers: Span[];

    constructor(public readonly source: string, start: number, end: number) {
        const dollar = source.indexOf('$', start);
        const hasModifiers = dollar !== -1 && dollar < end;
        this.patternStart = start;
        this.patternEnd = hasModifiers ? dollar : end;
        this.modifiers = hasModifiers ? split(source, dollar + 1, end, ',') : [];
    }

    public get modifierCount(): number {
        return this.modifiers.length;
    }

    public modifierId(i: number): number {
        return MODIFIERS.indexOf(this.text(i).split('=')[0]);
    }

    public isModifierNegated(i: number): boolean {
        return this.modifiers[i].negated;
    }

    public hasModifierValue(i: number): boolean {
        return this.text(i).includes('=');
    }

    public modifierValueStart(i: number): number {
        return this.source.indexOf('=', this.modifiers[i].start) + 1;
    }

    public modifierValueEnd(i: number): number {
        return this.modifiers[i].end;
    }

    private text(i: number): string {
        return this.source.slice(this.modifiers[i].start, this.modifiers[i].end);
    }
}

class CosmeticCursor {
    public readonly kind = 'Cosmetic';

    public readonly ruleType = 'ElementHidingRule';

    public readonly isException = false;

    public readonly hasModifiers = false;

    public readonly bodyStart: number;

    public readonly bodyEnd: number;

    private readonly domains: Span[];

    constructor(public readonly source: string, start: number, end: number) {
        const separator = source.indexOf('##', start);
        this.bodyStart = separator + 2;
        this.bodyEnd = end;
        this.domains = split(source, start, separator, ',');
    }

    public get domainCount(): number {
        return this.domains.length;
    }

    public domainStart(i: number): number {
        return this.domains[i].start;
    }

    public domainEnd(i: number): number {
        return this.domains[i].end;
    }

    public isDomainNegated(i: number): boolean {
        return this.domains[i].negated;
    }
}

type Cursor = NetworkCursor | CosmeticCursor | { kind: string };

class FilterListScanner {
    public line = -1;

    private source = '';

    private at = 0;

    public open(source: string): void {
        this.source = source;
        this.at = 0;
        this.line = -1;
    }

    public next(): Cursor | null {
        if (this.at >= this.source.length) {
            return null;
        }
        const start = this.at;
        const lineBreak = this.source.indexOf('\n', start);
        const end = lineBreak === -1 ? this.source.length : lineBreak;
        this.at = end + 1;
        this.line += 1;
        const text = this.source.slice(start, end);
        if (text === '') {
            return { kind: 'Empty' };
        }
        if (text.startsWith('!')) {
            return { kind: 'Comment' };
        }
        return text.includes('##')
            ? new CosmeticCursor(this.source, start, end)
            : new NetworkCursor(this.source, start, end);
    }
}

class ValueListReader {
    private items: Span[] = [];

    public readDomainList(source: string, start: number, end: number): string | null {
        this.items = split(source, start, end, '|');
        return this.items.length === 0 ? 'EmptyList' : null;
    }

    public get itemCount(): number {
        return this.items.length;
    }

    public itemStart(i: number): number {
        return this.items[i].start;
    }

    public itemEnd(i: number): number {
        return this.items[i].end;
    }

    public isItemNegated(i: number): boolean {
        return this.items[i].negated;
    }

    public itemKind(): string {
        return 'Plain';
    }
}

class SelectorReader {
    public pseudoCount = 0;

    private cursor: CosmeticCursor | null = null;

    public read(cursor: CosmeticCursor): number {
        this.cursor = cursor;
        this.pseudoCount = cursor.source.slice(cursor.bodyStart, cursor.bodyEnd).includes(':') ? 1 : 0;
        return 0;
    }

    public pseudoNameStart(): number {
        return this.cursor!.source.indexOf(':', this.cursor!.bodyStart) + 1;
    }

    public pseudoNameEnd(): number {
        return this.cursor!.bodyEnd;
    }

    public pseudoFlags(): number {
        return 1;
    }
}

class ValueReader {
    public isNegated = false;

    public partCount = 0;

    private start = 0;

    private end = 0;

    public readRegexSubstitution(source: string, start: number, end: number): string | null {
        this.start = start;
        this.end = end;
        this.partCount = 1;
        return source[start] === '/' ? null : 'MissingDelimiter';
    }

    public readRemoveParam(source: string, start: number, end: number): string | null {
        this.start = start;
        this.end = end;
        this.partCount = 1;
        return null;
    }

    public partKind(): string {
        return 'Literal';
    }

    public partStart(): number {
        return this.start;
    }

    public partEnd(): number {
        return this.end;
    }

    public partHasEscapes(): boolean {
        return false;
    }
}

class StructuralConverter {
    public convert(cursor: Cursor): { status: number; text: string } {
        return cursor.kind === 'Cosmetic' ? { status: 1, text: 'converted\n' } : { status: 0, text: '' };
    }
}

interface Conversion {
    lines: Int32Array;
    status: Uint8Array;
    formCounts: Int32Array;
    formEnds: Int32Array;
    forms: string;
}

class ListConversionBuilder {
    private added: Array<{ line: number; text: string }> = [];

    public add(line: number, conversion: { status: number; text: string }): void {
        if (conversion.status !== 0) {
            this.added.push({ line, text: conversion.text });
        }
    }

    public finish(lineCount: number): Conversion {
        const { added } = this;
        this.added = [];
        if (added.some(({ line }) => line >= lineCount)) {
            throw new RangeError('lineCount must exceed every added line');
        }
        let end = 0;
        return {
            lines: Int32Array.from(added, ({ line }) => line),
            status: Uint8Array.from(added, () => 1),
            formCounts: Int32Array.from(added, () => 1),
            formEnds: Int32Array.from(added, ({ text }) => {
                end += text.length;
                return end - 1;
            }),
            forms: added.map(({ text }) => text).join(''),
        };
    }
}

/**
 * Creates a small implementation of the v6 contract API read by consumer rows.
 *
 * @returns Entry namespaces.
 */
export const createContractApi = (): Required<ConsumerApi> => ({
    [ConsumerEntry.Root]: {},
    [ConsumerEntry.Cursor]: {
        FilterListScanner,
        ValueListReader,
        SelectorReader,
        DomainItemKind: { Plain: 'Plain' },
    },
    [ConsumerEntry.Vocabulary]: {
        checkModifierAt: () => 'Ok',
        getValueGrammar: (id: number) => ['None', 'DomainList', 'RegexSubstitution', 'RemoveParam'][id],
        ModifierCheck: { Ok: 'Ok' },
        ProductCode: { AdgExtChrome: 'adg_ext_chrome' },
        ValueGrammar: {
            DomainList: 'DomainList',
            RegexSubstitution: 'RegexSubstitution',
            RemoveParam: 'RemoveParam',
        },
    },
    [ConsumerEntry.Values]: { ValueReader, ValuePart: { Flags: 'Flags' } },
    [ConsumerEntry.Converter]: {
        StructuralConverter,
        ListConversionBuilder,
        listConversionToText: (conversion: Conversion, text: string) => conversion.forms + text,
    },
});

/**
 * AdGuard-like input lines that reach every scenario read.
 */
export const ADGUARD_LINES = [
    '! comment',
    '||example.org^$script',
    '||example.org^$domain=example.com|~example.net',
    '||example.org^$replace=/a/b/',
    '||example.org^$removeparam=utm',
    'example.com,~example.org##.ad:hover',
    'example.com$$div[class="ad"]',
];

/**
 * UBlock Origin-like input lines.
 */
export const UBO_LINES = ['||example.net^', 'example.net##.ad:style(color: red)'];
