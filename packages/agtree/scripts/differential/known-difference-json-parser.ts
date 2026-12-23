/**
 * JSON value kinds.
 */
export enum JsonNodeKind {
    Object = 'object',
    Array = 'array',
    String = 'string',
    Number = 'number',
    Literal = 'literal',
}

/**
 * Parsed JSON node with source offsets used for byte-preserving count updates.
 */
export interface JsonNode {
    /**
     * JSON value kind.
     */
    kind: JsonNodeKind;

    /**
     * Inclusive source offset.
     */
    start: number;

    /**
     * Exclusive source offset.
     */
    end: number;

    /**
     * Decoded string value.
     */
    value?: string;

    /**
     * Object members in source order.
     */
    members?: JsonMember[];

    /**
     * Array elements in source order.
     */
    elements?: JsonNode[];
}

/**
 * Parsed JSON object member.
 */
export interface JsonMember {
    /**
     * Decoded member key.
     */
    key: string;

    /**
     * Member value node.
     */
    value: JsonNode;
}

/**
 * Small JSON parser that retains only offsets needed by the count updater.
 */
export class RegistryJsonParser {
    /**
     * Current source offset.
     */
    private offset = 0;

    /**
     * Creates a parser for one complete JSON document.
     *
     * @param source JSON source text.
     */
    constructor(private readonly source: string) {}

    /**
     * Parses a complete JSON document.
     *
     * @returns Root node with source offsets.
     */
    public parse(): JsonNode {
        this.skipWhitespace();
        const root = this.parseValue();
        this.skipWhitespace();
        if (this.offset !== this.source.length) {
            throw new Error(`Unexpected JSON content at offset ${this.offset}`);
        }
        return root;
    }

    /**
     * Parses one JSON value.
     *
     * @returns Parsed value node.
     */
    private parseValue(): JsonNode {
        const character = this.source[this.offset];
        if (character === '{') {
            return this.parseObject();
        }
        if (character === '[') {
            return this.parseArray();
        }
        if (character === '"') {
            return this.parseString();
        }
        if (character === '-' || /\d/.test(character ?? '')) {
            return this.parseNumber();
        }
        return this.parseLiteral();
    }

    /**
     * Parses an object and its members.
     *
     * @returns Object node.
     */
    private parseObject(): JsonNode {
        const start = this.offset;
        this.offset += 1;
        this.skipWhitespace();
        const members: JsonMember[] = [];
        if (this.source[this.offset] === '}') {
            this.offset += 1;
            return {
                kind: JsonNodeKind.Object, start, end: this.offset, members,
            };
        }
        while (this.offset < this.source.length) {
            if (this.source[this.offset] !== '"') {
                throw new Error(`Expected an object key at offset ${this.offset}`);
            }
            const key = this.parseString();
            this.skipWhitespace();
            this.expect(':');
            this.skipWhitespace();
            const value = this.parseValue();
            members.push({ key: key.value!, value });
            this.skipWhitespace();
            if (this.source[this.offset] === '}') {
                this.offset += 1;
                return {
                    kind: JsonNodeKind.Object, start, end: this.offset, members,
                };
            }
            this.expect(',');
            this.skipWhitespace();
        }
        throw new Error(`Unterminated JSON object at offset ${start}`);
    }

    /**
     * Parses an array and its elements.
     *
     * @returns Array node.
     */
    private parseArray(): JsonNode {
        const start = this.offset;
        this.offset += 1;
        this.skipWhitespace();
        const elements: JsonNode[] = [];
        if (this.source[this.offset] === ']') {
            this.offset += 1;
            return {
                kind: JsonNodeKind.Array, start, end: this.offset, elements,
            };
        }
        while (this.offset < this.source.length) {
            elements.push(this.parseValue());
            this.skipWhitespace();
            if (this.source[this.offset] === ']') {
                this.offset += 1;
                return {
                    kind: JsonNodeKind.Array, start, end: this.offset, elements,
                };
            }
            this.expect(',');
            this.skipWhitespace();
        }
        throw new Error(`Unterminated JSON array at offset ${start}`);
    }

    /**
     * Parses and decodes a JSON string.
     *
     * @returns String node.
     */
    private parseString(): JsonNode {
        const start = this.offset;
        this.offset += 1;
        let escaped = false;
        while (this.offset < this.source.length) {
            const character = this.source[this.offset];
            this.offset += 1;
            if (escaped) {
                escaped = false;
            } else if (character === '\\') {
                escaped = true;
            } else if (character === '"') {
                const raw = this.source.slice(start, this.offset);
                return {
                    kind: JsonNodeKind.String,
                    start,
                    end: this.offset,
                    value: JSON.parse(raw) as string,
                };
            }
        }
        throw new Error(`Unterminated JSON string at offset ${start}`);
    }

    /**
     * Parses a JSON number.
     *
     * @returns Number node.
     */
    private parseNumber(): JsonNode {
        const start = this.offset;
        const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(this.source.slice(start));
        if (!match) {
            throw new Error(`Invalid JSON number at offset ${start}`);
        }
        this.offset += match[0].length;
        return { kind: JsonNodeKind.Number, start, end: this.offset };
    }

    /**
     * Parses a true, false, or null literal.
     *
     * @returns Literal node.
     */
    private parseLiteral(): JsonNode {
        const start = this.offset;
        for (const literal of ['true', 'false', 'null']) {
            if (this.source.startsWith(literal, start)) {
                this.offset += literal.length;
                return { kind: JsonNodeKind.Literal, start, end: this.offset };
            }
        }
        throw new Error(`Invalid JSON value at offset ${start}`);
    }

    /**
     * Skips JSON whitespace.
     */
    private skipWhitespace(): void {
        while (/\s/.test(this.source[this.offset] ?? '')) {
            this.offset += 1;
        }
    }

    /**
     * Consumes one required punctuation character.
     *
     * @param character Required character.
     */
    private expect(character: string): void {
        if (this.source[this.offset] !== character) {
            throw new Error(`Expected ${character} at offset ${this.offset}`);
        }
        this.offset += 1;
    }
}
