import { describe, expect, it } from 'vitest';

import { FileMover, type FileMoverResult, type FileTree } from '../../../scripts/structure/file-mover';
import { PATH_MAP_FILE, PathMapAction, type PathMapEntry } from '../../../scripts/structure-config';
import { KnownIssue } from '../../known-issues';

const MOVES = [
    { from: 'src/names/extra.ts', to: 'src/shared/names-extra.ts' },
    { from: 'src/names/stays.ts', to: 'src/shared/names-stays.ts' },
    { from: 'src/names/text.ts', to: 'src/shared/names-text.ts' },
    { from: 'src/old/names.ts', to: 'src/names/names.ts' },
    { from: 'test/old/names.test.ts', to: 'test/unit/names/names.test.ts' },
];

/**
 * Creates a row of the plan.
 *
 * @param current Current path.
 * @param target Planned path.
 * @param action What happens to the file.
 *
 * @returns Row.
 */
const createRow = (current: string, target: string, action = PathMapAction.Keep): PathMapEntry => ({
    current, target, action, issue: KnownIssue.V6Architecture,
});

const ROWS = [
    createRow('src/index.ts', 'src/index.ts'),
    createRow('src/old/later.ts', 'src/new/later.ts', PathMapAction.Move),
    createRow('src/old/later/file.ts', 'src/new/later/file.ts', PathMapAction.Move),
    createRow('src/old/names.ts', 'src/new/names.ts', PathMapAction.Merge),
    createRow('src/old/part/index.ts', 'src/shared/part/index.ts', PathMapAction.Move),
    createRow('src/old/stays.ts', 'src/old/stays.ts'),
    createRow('src/old/text.ts', 'src/shared/text.ts', PathMapAction.Rename),
    createRow('src/shared/stays.ts', 'src/shared/stays.ts'),
];

/**
 * Creates a small source tree at its old places.
 *
 * @returns Texts of the files.
 */
const createFiles = (): Map<string, string> => new Map([
    ['src/index.ts', "export { NAME } from './old/names';\nexport { toText } from './old/text.js';\n"],
    ['src/names/extra.ts', ''],
    ['src/names/stays.ts', ''],
    ['src/names/text.ts', "import './extra';\n"],
    ['src/old/later.ts', "import { NAME } from './names';\n"],
    ['src/old/later/file.ts', ''],
    ['src/old/names.ts', "import { toText } from './text';\nimport { STAYS } from './stays';\n"],
    ['src/old/part/index.ts', "import '../text';\nimport '../stays';\nimport '../../shared/more';\n"],
    ['src/old/stays.ts', 'export const STAYS = 1;\n'],
    ['src/old/text.ts', 'export const toText = String;\n'],
    ['src/shared/more.ts', ''],
    ['src/shared/stays.ts', 'export const STAYS = 2;\n'],
    ['test/old/names.test.ts', [
        "import { NAME } from '../../src/old/names';",
        "import raw from './names.txt?raw';",
        'import manifest from "../../../../package.json";',
    ].join('\n')],
    ['test/old/names.txt', ''],
    ['README.md', 'See `src/old/text.ts`, not `other/src/old/text.ts` or `src/old/text.ts-old`.\n'],
    ['CHANGELOG.md', 'Moved `src/old/text.ts`.\n'],
    ['../../package.json', '{}'],
    ['../../tests/paths.mjs', "check('packages/agtree/src/old/text.ts', 'src/old/text.ts');\n"],
    [PATH_MAP_FILE, `${JSON.stringify({ entries: ROWS }, null, 4)}\n`],
]);

/**
 * Runs the script on files in memory.
 *
 * @param files Texts of the files, which it changes.
 * @param moves Moves that the plan does not say.
 *
 * @returns Moved and changed files.
 */
const run = (files: Map<string, string>, moves = MOVES): FileMoverResult => {
    const tree: FileTree = {
        list: () => [...files.keys()],
        read: (file) => files.get(file)!,
        write: (file, text) => files.set(file, text),
        move: (from, to) => {
            files.set(to, files.get(from)!);
            files.delete(from);
        },
    };
    const { entries } = JSON.parse(files.get(PATH_MAP_FILE)!) as { entries: PathMapEntry[] };
    return new FileMover(tree, entries, { moves, later: ['src/old/later.ts', 'src/old/later/'] }).run();
};

describe('moves of source files', () => {
    it('moves the files and corrects what names them', () => {
        const files = createFiles();

        expect(run(files).moved.sort()).toEqual([
            'src/names/names.ts',
            'src/shared/names-extra.ts',
            'src/shared/names-stays.ts',
            'src/shared/names-text.ts',
            'src/shared/part/index.ts',
            'src/shared/text.ts',
            'test/unit/names/names.test.ts',
        ]);
        expect(Object.fromEntries([...files].filter(([file]) => file !== PATH_MAP_FILE))).toEqual({
            'src/index.ts': "export { NAME } from './names/names';\nexport { toText } from './shared/text.js';\n",
            'src/old/later.ts': "import { NAME } from '../names/names';\n",
            'src/names/names.ts': "import { toText } from '../shared/text';\nimport { STAYS } from '../old/stays';\n",
            'src/old/later/file.ts': '',
            'src/old/stays.ts': 'export const STAYS = 1;\n',
            'src/shared/more.ts': '',
            'src/shared/names-extra.ts': '',
            'src/shared/names-stays.ts': '',
            'src/shared/names-text.ts': "import './names-extra';\n",
            'src/shared/part/index.ts': "import '../text';\nimport '../../old/stays';\nimport '../more';\n",
            'src/shared/stays.ts': 'export const STAYS = 2;\n',
            'src/shared/text.ts': 'export const toText = String;\n',
            'test/unit/names/names.test.ts': [
                "import { NAME } from '../../../src/names/names';",
                "import raw from '../../old/names.txt?raw';",
                'import manifest from "../../../../../package.json";',
            ].join('\n'),
            'test/old/names.txt': '',
            'README.md': 'See `src/shared/text.ts`, not `other/src/old/text.ts` or `src/old/text.ts-old`.\n',
            'CHANGELOG.md': 'Moved `src/old/text.ts`.\n',
            '../../package.json': '{}',
            '../../tests/paths.mjs': "check('packages/agtree/src/shared/text.ts', 'src/old/text.ts');\n",
        });
        expect(JSON.parse(files.get(PATH_MAP_FILE)!).entries).toEqual([
            createRow('src/index.ts', 'src/index.ts'),
            createRow('src/names/names.ts', 'src/new/names.ts', PathMapAction.Merge),
            createRow('src/old/later.ts', 'src/new/later.ts', PathMapAction.Move),
            createRow('src/old/later/file.ts', 'src/new/later/file.ts', PathMapAction.Move),
            createRow('src/old/stays.ts', 'src/old/stays.ts'),
            {
                ...createRow('src/shared/part/index.ts', 'src/shared/part/index.ts'),
                previous: 'src/old/part/index.ts',
            },
            createRow('src/shared/stays.ts', 'src/shared/stays.ts'),
            { ...createRow('src/shared/text.ts', 'src/shared/text.ts'), previous: 'src/old/text.ts' },
        ]);
    });

    it('changes nothing in a second run', () => {
        const files = createFiles();
        run(files);

        expect(run(files)).toEqual({ moved: [], changed: [], unclear: [] });
    });

    it.each([
        ['src/index.ts', "import { toText } from './old/text';", "import { toText } from './shared/text';"],
        ['src/index.ts', "import './old/text.ts';", "import './shared/text.ts';"],
        ['src/index.ts', "import './old/part';", "import './shared/part';"],
        ['src/index.ts', "import './old/part/index';", "import './shared/part/index';"],
        ['src/names/names.ts', "import { toText } from './text';", "import { toText } from '../shared/text';"],
        ['src/names/names.ts', "import { STAYS } from './stays';", "import { STAYS } from '../old/stays';"],
        ['src/names/names.ts', "import { STAYS } from '../old/stays';", "import { STAYS } from '../old/stays';"],
        ['src/names/names.ts', "import { NAME } from './unknown';", "import { NAME } from './unknown';"],
        // `src/names/extra.ts` and `src/names/text.ts` are old paths too, but only the first one has no other meaning
        ['src/names/names.ts', "import './extra';", "import '../shared/names-extra';"],
        ['test/unit/names/names.test.ts', "import '../../src/old/names';", "import '../../../src/names/names';"],
        ['scripts/tool.mjs', "import '../src/old/text.ts';", "import '../src/shared/text.ts';"],
        ['tool.cjs', "require('./src/old/text');", "require('./src/shared/text');"],
    ])('corrects an old path that a merge brings into %s: %s', (file, before, after) => {
        const files = createFiles();
        run(files);
        files.set(file, before);

        expect(run(files)).toEqual({ moved: [], changed: before === after ? [] : [file], unclear: [] });
        expect(files.get(file)).toBe(after);
    });

    it('reports a path that exists from the new and from the old place of a file', () => {
        const files = createFiles();
        run(files);
        files.set('src/shared/part/index.ts', "import '../stays';\nimport '../text';\n");

        expect(run(files)).toEqual({ moved: [], changed: [], unclear: ['src/shared/part/index.ts: ../stays'] });
    });

    it.each([
        'cjs', 'js', 'json', 'md', 'mjs', 'sh', 'ts', 'yaml', 'yml',
    ])('corrects paths in the text of .%s files', (type) => {
        const files = createFiles();
        files.set(`file.${type}`, '// src/old/text.ts');
        run(files);

        expect(files.get(`file.${type}`)).toBe('// src/shared/text.ts');
    });

    describe('imports of the public barrel of the utilities', () => {
        const barrel = [
            "export { NAME } from '../old/names';",
            "export { toText } from '../old/text';",
        ].join('\n');

        it.each([
            [
                'src/old/later.ts',
                "import { NAME, type toText as Text } from '../utils';",
                "import { NAME } from '../names/names';\nimport { type toText as Text } from '../shared/text';",
            ],
            [
                'src/old/later.ts',
                "import type { toText } from '../utils/index';",
                "import type { toText } from '../shared/text';",
            ],
            [
                'test/old/other.test.ts',
                "import { NAME } from '../../src/utils';",
                "import { NAME } from '../../src/utils';",
            ],
        ])('become imports of the modules behind it in src only: %s: %s', (file, before, after) => {
            const files = createFiles();
            files.set('src/utils/index.ts', barrel);
            files.set(file, before);
            run(files);

            expect(files.get(file)).toBe(after);
        });

        it.each([
            ["import * as utils from '../utils';", barrel, 'src/old/later.ts: cannot split the import'],
            ["import { other } from '../utils';", barrel, 'src/utils/index.ts does not export other'],
            ["import { NAME } from '../utils';", "export { NAME } from './none';", "'./none' leads nowhere"],
        ])('are an error if the module is unknown: %s', (text, exports, message) => {
            const files = createFiles();
            files.set('src/utils/index.ts', exports);
            files.set('src/old/later.ts', text);

            expect(() => run(files)).toThrow(message);
        });
    });

    it('checks all moves before the first one', () => {
        const files = createFiles();
        files.set('src/shared/text.ts', '');
        const before = new Map(files);

        expect(() => run(files, [...MOVES, { from: 'src/old/none.ts', to: 'src/new/none.ts' }])).toThrow(
            'Both src/old/text.ts and src/shared/text.ts exist\nNeither src/old/none.ts nor src/new/none.ts exists',
        );
        expect(files).toEqual(before);
    });

    it('rejects two moves with the same path', () => {
        expect(() => run(createFiles(), [...MOVES, { from: 'src/old/stays.ts', to: 'src/names/names.ts' }]))
            .toThrow('These paths occur twice in the list of moves: src/names/names.ts');
    });
});

describe('known violations after the moves', () => {
    const issue = KnownIssue.V6Architecture;
    const known = {
        rule: 'L2', file: 'src/b.ts', detail: 'shared -> parser (src/parser/a.ts)', issue,
    };
    const stale = {
        rule: 'L7', file: 'src/a.ts', detail: 'loads files of a layer, e.g. src/old/a.ts', issue,
    };
    const novel = { rule: 'L7', file: 'src/a.ts', detail: 'loads files of a layer, e.g. src/new/a.ts' };
    const edge = { rule: 'L4', file: 'new', detail: 'directory cycle edge: new -> shared' };

    it('keeps a violation that only has another name', () => {
        expect(FileMover.renameViolations(
            { known: [known], novel: [novel, edge], stale: [stale] },
            [{ ...edge, issue }],
        )).toEqual([known, { ...edge, issue }, { ...novel, issue }]);
    });

    it('leaves out a violation that is gone', () => {
        expect(FileMover.renameViolations({ known: [known], novel: [], stale: [stale] }, [])).toEqual([known]);
    });

    it('rejects any other new violation', () => {
        expect(() => FileMover.renameViolations({ known: [], novel: [edge], stale: [stale] }, []))
            .toThrow('New violation L4 new: directory cycle edge: new -> shared');
    });
});
