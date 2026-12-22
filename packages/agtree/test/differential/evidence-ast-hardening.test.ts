import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { CanonicalField } from '../../scripts/differential/canon';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    KnownDifferenceRegistryAssertions,
    type KnownDifferenceRegistryData,
    RegistryBaseline,
} from '../../scripts/differential/known-differences';

const IMPORTS = "import { describe, it, suite, test } from 'vitest';\n";
const directories: string[] = [];
const makePackageRoot = (testSource: string, changelog = '- Keep raw behavior.\n'): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-evidence-options-'));
    directories.push(root);
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(path.join(root, 'test', 'differential', 'fixture.test.ts'), testSource);
    writeFileSync(path.join(root, 'CHANGELOG.md'), changelog);
    return root;
};

const makeRegistry = (reference = ReferenceKind.Ubo): KnownDifferenceRegistryData => ({
    reference,
    baseline: reference === ReferenceKind.Released ? RegistryBaseline.V5 : undefined,
    lock: 'test.lock.json',
    entries: [{
        id: 'UBO-D001',
        match: {
            field: CanonicalField.NetPattern,
            family: 'network/network',
            signature: '-a+a',
            inputPattern: '^\\|\\|example\\.',
            ...(reference === ReferenceKind.Released ? { aspect: AdapterAspect.Text } : {}),
        },
        class: DifferenceClass.NormalizationDifference,
        explanation: 'The implementations expose different raw values.',
        references: ['https://example.com/reference'],
        justification: 'The intentional representation retains all information.',
        regressionTest: 'test/differential/fixture.test.ts#keeps behavior',
        count: { 'test@1': 1 },
        owner: 'test-owner',
        review: { before: '7.0.0' },
        ...(reference === ReferenceKind.Released ? {
            example: { input: '! example', old: 'old', new: 'new' },
            changelog: 'CHANGELOG.md#Keep raw behavior.',
        } : {}),
    }],
});

const expectRejected = (source: string): void => {
    const packageRoot = makePackageRoot(`${IMPORTS}${source}`);
    expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot))
        .toThrow(/declared test/i);
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('Vitest options evidence', () => {
    it.each([
        "it('keeps behavior', { skip: true }, () => {});",
        "it('keeps behavior', { todo: true }, () => {});",
        "it('keeps behavior', { skipIf: true }, () => {});",
        "it('keeps behavior', { runIf: false }, () => {});",
        "it('keeps behavior', () => {}, { skip: true });",
        "describe('suite', { skip: true }, () => { it('keeps behavior', () => {}); });",
        "suite('suite', { todo: true }, () => { it('keeps behavior', () => {}); });",
        "describe('suite', { skipIf: true }, () => { it('keeps behavior', () => {}); });",
        "describe('suite', { runIf: false }, () => { it('keeps behavior', () => {}); });",
        [
            "describe('outer', { runIf: true }, () => {",
            "describe('inner', { skip: true }, () => { it('keeps behavior', () => {}); });",
            '});',
        ].join('\n'),
    ])('rejects literal inactive options %#', (source) => {
        expectRejected(source);
    });

    it('accepts explicit active options and separate known-failing options', () => {
        const packageRoot = makePackageRoot(`${IMPORTS}${[
            "describe('suite', { skip: false, todo: false, skipIf: false, runIf: true }, () => {",
            "it('keeps behavior', { fails: true, skip: false, todo: false, skipIf: false, runIf: true }, () => {});",
            '});',
        ].join('\n')}`);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot)).not.toThrow();
    });

    it('accepts active conditional modifiers', () => {
        const packageRoot = makePackageRoot(`${IMPORTS}${[
            "describe.runIf(true)('suite', () => {",
            "it.skipIf(false).runIf(true)('keeps behavior', () => {});",
            '});',
        ].join('\n')}`);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot)).not.toThrow();
    });

    it.each([
        "it('keeps behavior', { ['skip']: true }, () => {});",
        "it('keeps behavior', { ['todo']: true }, () => {});",
        "it('keeps behavior', { ['skipIf']: true }, () => {});",
        "it('keeps behavior', { ['runIf']: false }, () => {});",
        "it('keeps behavior', { get skip() { return true; } }, () => {});",
        "it('keeps behavior', { get todo() { return true; } }, () => {});",
        "it('keeps behavior', { get skipIf() { return true; } }, () => {});",
        "it('keeps behavior', { get runIf() { return true; } }, () => {});",
        "function options() { return { skip: true }; }\nit('keeps behavior', options(), () => {});",
        "declare const options: { skip?: boolean };\nit('keeps behavior', options, () => {});",
        "declare const options: { skip?: boolean };\nit('keeps behavior', { ...options }, () => {});",
        "declare function options(): { skip?: boolean };\nit('keeps behavior', { ...options() }, () => {});",
    ])('rejects computed, accessor, and unresolved options %#', (source) => {
        expectRejected(source);
    });

    it('accepts active literal spreads and a third-argument callback reference', () => {
        const packageRoot = makePackageRoot(`${IMPORTS}${[
            'function callback() {}',
            "it('keeps behavior', { ['skip']: false, ['runIf']: true, ...{ todo: false, skipIf: false } }, callback);",
        ].join('\n')}`);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot)).not.toThrow();
    });

    it.each([
        "it('keeps behavior', { skip() { return true; } }, () => {});",
        "it('keeps behavior', { todo() { return true; } }, () => {});",
        "it('keeps behavior', { skipIf() { return true; } }, () => {});",
        "it('keeps behavior', { runIf() { return true; } }, () => {});",
        [
            'declare const methodName: string;',
            "it('keeps behavior', { [methodName]() { return true; } }, () => {});",
        ].join('\n'),
        "it('keeps behavior', { skip: false, ...{ skip: true } }, () => {});",
        "it('keeps behavior', () => {}, 30000, 40000);",
        "it('keeps behavior', 30000, 40000, () => {});",
    ])('rejects method, overriding, and misplaced numeric options %#', (source) => {
        expectRejected(source);
    });

    it.each([
        "it('keeps behavior', () => {}, 30000);",
        "it('keeps behavior', 30000, () => {});",
        "it('keeps behavior', { skip: true, ...{ skip: false } }, () => {});",
        "it('keeps behavior', { skip: false }, () => {}, 30000);",
    ])('accepts numeric timeouts and final active spread values %#', (source) => {
        const packageRoot = makePackageRoot(`${IMPORTS}${source}`);
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot)).not.toThrow();
    });

    it.each([
        "it('keeps behavior', () => {}, { skip: false });",
        "it('keeps behavior', { skip: false }, () => {}, { skip: false });",
        "it('keeps behavior', () => {}, () => {});",
        "it('keeps behavior', { skip: false }, () => {}, 30000, 40000);",
    ])('rejects deprecated and extra test arguments %#', (source) => {
        expectRejected(source);
    });
});

describe('Vitest binding and execution evidence', () => {
    it.each([
        [
            "import { it } from 'vitest';",
            '{ const it = (name: string, callback: () => void) => callback();',
            "it('keeps behavior', () => {}); }",
        ].join('\n'),
        "import { it } from 'node:test';\nit('keeps behavior', () => {});",
        "it('keeps behavior', () => {});",
        `${IMPORTS}if (false) { it('keeps behavior', () => {}); }`,
        `${IMPORTS}if (!true) { it('keeps behavior', () => {}); }`,
        `${IMPORTS}false && it('keeps behavior', () => {});`,
        `${IMPORTS}while (false) { it('keeps behavior', () => {}); }`,
        `${IMPORTS}function register() { return; it('keeps behavior', () => {}); }\nregister();`,
        `${IMPORTS}function register() { throw new Error('stop'); it('keeps behavior', () => {}); }\nregister();`,
        `${IMPORTS}function register() { it('keeps behavior', () => {}); }`,
        `${IMPORTS}const register = () => { it('keeps behavior', () => {}); };`,
        `${IMPORTS}function register() { it('keeps behavior', () => {}); register(); }`,
        `${IMPORTS}function register() { it('keeps behavior', () => {}); }\nif (false) { register(); }`,
        `${IMPORTS}function register() { it('keeps behavior', () => {}); }\ndescribe.skip('suite', register);`,
        `${IMPORTS}test('outer', () => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}helper(() => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}class Suite { register() { it('keeps behavior', () => {}); } }`,
        `${IMPORTS}it.each([])('keeps behavior', () => {});`,
        `${IMPORTS}const rows: string[] = [];\nit.each(rows)('keeps behavior', () => {});`,
        `${IMPORTS}describe.each([])('suite', () => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}[].forEach(() => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}for (const row of []) { it('keeps behavior', () => {}); }`,
        `${IMPORTS}it('keeps behavior');`,
        `${IMPORTS}it('keeps behavior', { timeout: 100 });`,
    ])('rejects non-Vitest, inactive, or unregistered evidence %#', (source) => {
        const packageRoot = makePackageRoot(source);
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot))
            .toThrow(/declared test/i);
    });

    it.each([
        "import { it as check } from 'vitest';\ncheck('keeps behavior', () => {});",
        "import { test as spec } from 'vitest';\nspec.each([1])('keeps behavior', () => {});",
        "import { it as check } from 'vitest';\ncheck.fails('keeps behavior', () => {});",
        "import * as vitest from 'vitest';\nvitest.it('keeps behavior', () => {});",
        `${IMPORTS}function callback() {}\nit('keeps behavior', callback);`,
        `${IMPORTS}it.each([1])('keeps behavior', () => {});`,
        `${IMPORTS}it.fails('keeps behavior', () => {});`,
        [
            `${IMPORTS}declare const condition: boolean;`,
            "function register() { if (condition) { return; } it('keeps behavior', () => {}); }",
            'register();',
        ].join('\n'),
        [
            `${IMPORTS}declare const condition: boolean;`,
            'function register() {',
            " while (condition) { throw new Error('stop'); }",
            " it('keeps behavior', () => {}); }",
            'register();',
        ].join('\n'),
        [
            `${IMPORTS}declare const condition: boolean;`,
            'function register() {',
            " while (condition) { it('keeps behavior', () => {}); return; } }",
            'register();',
        ].join('\n'),
        [
            `${IMPORTS}const register = () => { it('keeps behavior', () => {}); };`,
            "describe('suite', () => { register(); });",
        ].join('\n'),
        `${IMPORTS}function register() { it('keeps behavior', () => {}); }\ndescribe('suite', register);`,
        `${IMPORTS}(() => { it('keeps behavior', () => {}); })();`,
        `${IMPORTS}describe('suite', () => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}describe.each([1])('suite', () => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}['a'].forEach(() => { it('keeps behavior', () => {}); });`,
        `${IMPORTS}for (const row of ['a']) { it('keeps behavior', () => {}); }`,
        `${IMPORTS}for (let index = 0; index < 1; index += 1) { it('keeps behavior', () => {}); }`,
    ])('accepts valid imported, executable evidence %#', (source) => {
        const packageRoot = makePackageRoot(source);
        expect(() => KnownDifferenceRegistryAssertions.validateReferences(makeRegistry(), packageRoot)).not.toThrow();
    });
});

describe('syntax case evidence', () => {
    const CASE = "{ id: 'net-example-001' }";
    const validate = (group: string, catalog: string): void => {
        const packageRoot = makePackageRoot('');
        const cases = path.join(packageRoot, 'test', 'cases');
        mkdirSync(cases, { recursive: true });
        writeFileSync(path.join(cases, 'example.cases.ts'), group);
        writeFileSync(path.join(cases, 'index.ts'), catalog);
        const registry = makeRegistry();
        registry.entries[0].regressionTest = 'test/cases/example.cases.ts#net-example-001';
        KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot);
    };
    const CATALOG = "import example from './example.cases';\nconst catalog = defineCaseCatalog({ example });";

    it.each([
        [`export default defineCases('example', [${CASE}]);`, CATALOG],
        [`const cases: readonly Case[] = [${CASE}];\nexport default defineCases('example', cases);`, CATALOG],
        [`const more = [${CASE}];\nexport default defineCases('example', [...more]);`, CATALOG],
        [
            `export default defineCases('example', [${CASE}]);`,
            "import group from './example.cases';\nconst catalog = defineCaseCatalog({ 'a/b': group });",
        ],
    ])('accepts a case of an exported catalog group %#', (group, catalog) => {
        expect(() => validate(group, catalog)).not.toThrow();
    });

    it.each([
        ['an unused import', `export default defineCases('example', [${CASE}]);`,
            "import example from './example.cases';\nconst catalog = defineCaseCatalog({});"],
        ['no import', `export default defineCases('example', [${CASE}]);`, 'const catalog = defineCaseCatalog({});'],
        ['a case outside the group', `const unused = ${CASE};\nexport default defineCases('example', []);`, CATALOG],
        ['a group without an export', `defineCases('example', [${CASE}]);`, CATALOG],
        ['a nested identifier', `export default defineCases('example', [{ id: 'other', data: ${CASE} }]);`, CATALOG],
    ])('rejects a case with %s', (_name, group, catalog) => {
        expect(() => validate(group, catalog)).toThrow(/declared test/i);
    });
});

describe('indented changelog code', () => {
    it.each([
        '    - Keep raw behavior.\n',
        '\t- Keep raw behavior.\n',
    ])('rejects a bullet that exists only in indented code', (changelog) => {
        const packageRoot = makePackageRoot(`${IMPORTS}it('keeps behavior', () => {});`, changelog);
        const registry = makeRegistry(ReferenceKind.Released);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot))
            .toThrow(/bullet|changelog/i);
    });

    it('accepts an active bullet outside code blocks', () => {
        const packageRoot = makePackageRoot(
            `${IMPORTS}it('keeps behavior', () => {});`,
            '    - Keep raw behavior.\n\n- Keep raw behavior.\n',
        );
        const registry = makeRegistry(ReferenceKind.Released);

        expect(() => KnownDifferenceRegistryAssertions.validateReferences(registry, packageRoot)).not.toThrow();
    });
});
