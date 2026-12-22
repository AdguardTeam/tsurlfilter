/**
 * Target import matrix. A layer may also import itself. The `(entry)` layer may import everything.
 */
export const LAYERS: Readonly<Record<string, readonly string[] | '*'>> = Object.freeze({
    shared: [],
    vocabulary: ['shared'],
    errors: ['shared', 'vocabulary'],
    options: ['shared', 'vocabulary', 'errors'],
    tokenizer: ['shared', 'vocabulary', 'errors', 'options'],
    structural: ['shared', 'vocabulary', 'errors', 'options', 'tokenizer'],
    ast: ['shared', 'vocabulary', 'errors'],
    values: ['shared', 'errors'],
    'ast-builder': ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'ast'],
    cursor: ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'ast', 'ast-builder'],
    parser: ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'ast', 'ast-builder', 'cursor'],
    generator: ['shared', 'vocabulary', 'errors', 'ast'],
    walker: ['shared', 'vocabulary', 'ast'],
    'compatibility-tables': ['shared', 'vocabulary', 'errors', 'ast'],
    validator: ['shared', 'vocabulary', 'errors', 'ast', 'values', 'compatibility-tables', 'parser'],
    converter: [
        'shared',
        'vocabulary',
        'errors',
        'options',
        'tokenizer',
        'structural',
        'cursor',
        'ast',
        'parser',
        'generator',
        'walker',
        'compatibility-tables',
        'validator',
    ],
    'converter-structural': ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'cursor'],
    'converter-list': ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'cursor'],
    'converter-text': ['shared', 'vocabulary', 'errors', 'options', 'tokenizer', 'structural', 'cursor'],
    utils: ['shared', 'vocabulary', 'ast', 'walker'],
    testing: '*',
    '(entry)': '*',
});

/**
 * Source files that no other source file may import.
 */
export const ENTRY_ONLY_FILES = new Set([
    'src/index.ts',
    'src/utils/index.ts',
]);

const PARSING_LAYERS = ['tokenizer', 'structural', 'ast-builder', 'cursor', 'parser'];
const TEST_ONLY_LAYERS = ['testing'];

/**
 * Files and packages that an entry must not load at runtime.
 */
interface EntryRestriction {
    /**
     * Forbidden layers.
     */
    layers: readonly string[];

    /**
     * Forbidden npm packages.
     */
    externals?: readonly string[];

    /**
     * Whether generated vocabulary data is forbidden.
     */
    generatedVocabulary?: boolean;
}

/**
 * Runtime-closure restrictions for current and planned public entry files.
 */
export const ENTRY_FORBIDDEN: Readonly<Record<string, EntryRestriction>> = Object.freeze({
    'src/cursor/index.ts': {
        layers: [
            'parser',
            'generator',
            'converter',
            'validator',
            'compatibility-tables',
            'walker',
            'values',
            ...TEST_ONLY_LAYERS,
        ],
    },
    'src/vocabulary/index.ts': {
        layers: [
            ...PARSING_LAYERS,
            'ast',
            'values',
            'generator',
            'converter',
            'validator',
            'compatibility-tables',
            'walker',
            ...TEST_ONLY_LAYERS,
        ],
        externals: ['zod', 'tldts'],
    },
    'src/values/index.ts': {
        layers: [
            ...PARSING_LAYERS,
            'ast',
            'generator',
            'converter',
            'validator',
            'compatibility-tables',
            'walker',
            ...TEST_ONLY_LAYERS,
        ],
        externals: ['zod', 'tldts'],
        generatedVocabulary: true,
    },
    'src/generator/index.ts': {
        layers: [...PARSING_LAYERS, 'converter', 'validator', 'compatibility-tables', ...TEST_ONLY_LAYERS],
    },
    'src/utils/index.ts': {
        layers: [...PARSING_LAYERS, 'converter', 'validator', 'compatibility-tables', ...TEST_ONLY_LAYERS],
    },
    'src/walker/index.ts': {
        layers: [...PARSING_LAYERS, 'generator', 'converter', 'validator', 'compatibility-tables', ...TEST_ONLY_LAYERS],
    },
    'src/compatibility-tables/index.ts': {
        layers: [...PARSING_LAYERS, 'generator', 'converter', 'validator', ...TEST_ONLY_LAYERS],
    },
    'src/validator/index.ts': {
        layers: ['generator', 'converter', 'cursor', ...TEST_ONLY_LAYERS],
    },
});

/**
 * Constructor names forbidden at module scope.
 */
// eslint-disable-next-line max-len
export const MODULE_LEVEL_CONSTRUCTORS = /^(?:Tokenizer|\w*Parser|\w*Pipeline|\w*Scanner|CssCursor|(?:Int|Uint)(?:8|16|32)(?:Clamped)?Array|Float(?:32|64)Array|BigInt64Array|BigUint64Array)$/;

/**
 * File that may hold one lazy parser instance.
 */
export const ONE_SHOT_FILE = 'src/parser/one-shot.ts';

/**
 * Gets the target layer for a mapped source path.
 *
 * @param sourcePath Path relative to the package directory.
 *
 * @returns Layer name.
 */
export function layerOf(sourcePath: string): string {
    const parts = sourcePath.split('/');
    if (parts.length === 2) {
        return parts[1] === 'version.ts' ? 'shared' : '(entry)';
    }
    if (parts[1] === 'converter' && ['structural', 'list', 'text'].includes(parts[2])) {
        return `converter-${parts[2]}`;
    }
    return parts[1];
}

/**
 * Tests whether a target path contains generated vocabulary data.
 *
 * @param sourcePath Path relative to the package directory.
 *
 * @returns True for generated vocabulary data.
 */
export function isGeneratedVocabularyPath(sourcePath: string): boolean {
    return sourcePath.startsWith('src/vocabulary/generated/');
}
