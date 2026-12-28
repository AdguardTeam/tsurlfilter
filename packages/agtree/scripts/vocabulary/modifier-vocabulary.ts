/**
 * @file Collects the modifiers of the compatibility tables for the generated vocabulary.
 */

import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { modifiersCompatibilityTableData } from '../../src/compatibility-tables/modifiers-compatibility-table-data';
import { Platform } from '../../src/compatibility-tables/platform';
import type { ModifierDataSchema } from '../../src/compatibility-tables/schemas';
import { RESOURCE_TYPE_MODIFIERS } from '../../src/compatibility-tables/utils/resource-type-modifiers';
import { NEGATION_MARKER } from '../../src/shared/constants';
import { MODIFIERS_WITHOUT_TYPES, SINGLE_USE_MODIFIERS } from '../../src/vocabulary/modifier-groups';
import { ProductCode } from '../../src/vocabulary/products';
import { ValueGrammar } from '../../src/vocabulary/verdicts';

import { SourcePrinter } from './source-printer';
import { TextList } from './text-list';

/**
 * Character of a product that does not know the name or the modifier.
 */
const NOT_SUPPORTED = '-';

/**
 * Character of a modifier without a list of conflicts.
 */
const NO_LIST = '.';

/**
 * First character of an index in a row.
 */
const FIRST_INDEX = 'A';

/**
 * Modifiers with a value that a public reader can split. The compatibility tables do not know the grammars.
 */
const VALUE_GRAMMARS: ReadonlyMap<string, ValueGrammar> = new Map([
    ['app', ValueGrammar.PipeList],
    ['denyallow', ValueGrammar.DomainList],
    ['domain', ValueGrammar.DomainList],
    ['method', ValueGrammar.PipeList],
    ['redirect', ValueGrammar.ResourceName],
    ['redirect-rule', ValueGrammar.ResourceName],
    ['removeparam', ValueGrammar.RemoveParam],
    ['replace', ValueGrammar.RegexSubstitution],
    ['stealth', ValueGrammar.PipeList],
    ['to', ValueGrammar.DomainList],
    ['top', ValueGrammar.DomainList],
]);

/**
 * The only names that are another modifier in another product, with the file of the modifier that owns them.
 */
const SHARED_NAMES: ReadonlyMap<string, string> = new Map([
    ['object-subrequest', 'object-subrequest'],
]);

/**
 * Data of the modifiers, and the source file with it.
 */
export class ModifierVocabulary {
    /**
     * Products, sorted by their numbers.
     */
    private readonly products = (Object.entries(ProductCode) as [keyof typeof ProductCode, ProductCode][])
        .sort(([, a], [, b]) => a - b)
        .map(([name]) => Platform[name]);

    /**
     * Files of the compatibility tables without their extension. The index of a file is the number of its modifier.
     */
    private readonly files: readonly string[];

    /**
     * Number of the modifier for each entry of the tables.
     */
    private readonly idsByEntry = new Map<ModifierDataSchema, number>();

    /**
     * Number of the modifier for each name and alias.
     */
    private readonly idsByName = new Map<string, number>();

    /**
     * Collects the modifiers.
     *
     * @param files Files of the modifiers in the compatibility tables, without their extension.
     */
    constructor(files: readonly string[]) {
        this.files = [...files].sort();
        this.collectEntries();
        this.collectNames();
    }

    /**
     * Creates the source file.
     *
     * @returns Text of the file.
     */
    public generate(): string {
        const names = [...this.idsByName.keys()].sort();
        const traits = new TextList();
        const lists = this.collectLists();
        const nameRows = names.map((name) => this.products.map((product) => {
            const entry = modifiersCompatibilityTable.query(name, product);
            return entry
                ? ModifierVocabulary.toCharacter(traits.add(ModifierVocabulary.describe(entry)))
                : NOT_SUPPORTED;
        }));
        const listRows = this.files.map((_, id) => this.products.map((product) => {
            const entry = this.findEntry(id, product);
            if (!entry) {
                return NOT_SUPPORTED;
            }
            const list = this.toList(entry);
            return list ? ModifierVocabulary.toCharacter(lists.indexOf(list)) : NO_LIST;
        }));
        // Products without a difference share a column
        const columns = new TextList();
        const columnsByProduct = this.products.map((_, product) => (
            columns.add([...nameRows, ...listRows].map((row) => row[product]).join(''))
        ));
        const firstProducts = columns.texts.map((_, column) => columnsByProduct.indexOf(column));
        const shorten = (rows: TextList, row: readonly string[]): number => (
            rows.add(firstProducts.map((product) => row[product]).join(''))
        );
        const shortNameRows = new TextList();
        const shortListRows = new TextList();
        const nameRowIndexes = nameRows.map((row) => shorten(shortNameRows, row));
        const listRowIndexes = listRows.map((row) => shorten(shortListRows, row));
        const { quote } = SourcePrinter;

        return [
            '/**',
            ' * @file Modifiers of the compatibility tables. Generated by `pnpm generate:vocabulary`, do not edit.',
            ' */',
            '',
            "import type { ModifierTraits } from '../modifier-traits';",
            "import type { ValueGrammar } from '../verdicts';",
            '',
            ...SourcePrinter.printComment(
                'Canonical modifiers. Aliases have the number of their modifier. The numbers can change in every '
                    + 'release, so do not store them.',
            ),
            'export const ModifierId = {',
            '    Unknown: -1,',
            ...this.files.map((file, id) => `    ${ModifierVocabulary.toMemberName(file)}: ${id},`),
            '} as const;',
            '',
            ...SourcePrinter.printComment('One of the modifiers.'),
            '// intentionally naming the variable the same as the type',
            '// eslint-disable-next-line @typescript-eslint/no-redeclare',
            'export type ModifierId = typeof ModifierId[keyof typeof ModifierId];',
            '',
            ...SourcePrinter.printList(
                'MODIFIER_NAMES',
                'string',
                'Every spelling of the modifiers, sorted.',
                names.map(quote),
            ),
            ...SourcePrinter.printList(
                'NAME_MODIFIERS',
                'ModifierId',
                'Modifier of each name.',
                names.map((name) => `${this.idsByName.get(name)}`),
            ),
            ...SourcePrinter.printList(
                'NAME_ROWS',
                'number',
                'Row of each name in `TRAIT_ROWS`.',
                nameRowIndexes.map(String),
            ),
            ...SourcePrinter.printList(
                'PRODUCT_COLUMNS',
                'number',
                'Position of each product in the rows. The first one is the product with the number 1.',
                columnsByProduct.map(String),
            ),
            ...SourcePrinter.printList(
                'TRAIT_ROWS',
                'string',
                'Index in `TRAITS` for every product, as a letter from `A`. A product with `-` does not know the '
                    + 'name.',
                shortNameRows.texts.map(quote),
            ),
            ...SourcePrinter.printList(
                'TRAITS',
                'ModifierTraits',
                'Different traits of the modifiers.',
                traits.texts,
                1,
            ),
            ...SourcePrinter.printList(
                'MODIFIER_LIST_ROWS',
                'number',
                'Row of each modifier in `LIST_ROWS`.',
                listRowIndexes.map(String),
            ),
            ...SourcePrinter.printList(
                'LIST_ROWS',
                'string',
                'Index in `CONFLICTS` for every product, as a character from `A`. `.` is a modifier without a list, '
                    + 'and a product with `-` does not have the modifier.',
                shortListRows.texts.map(quote),
            ),
            ...SourcePrinter.printList(
                'CONFLICTS',
                'readonly ModifierId[]',
                'Lists of modifiers that another one conflicts with. From `FIRST_ONLY_WITH_LIST` on, a list has the '
                    + 'only ones that it does not conflict with.',
                lists.map((list) => list.replace('!', '')),
                1,
            ),
            ...SourcePrinter.printComment(
                'Index of the first list in `CONFLICTS` with the modifiers that are allowed.',
            ),
            `export const FIRST_ONLY_WITH_LIST = ${lists.findIndex((list) => list.startsWith('!'))};`,
            '',
            ...this.printGroup(
                'REQUEST_TYPES',
                'Modifiers that are a type of the request. A negated one is not a type of the rule.',
                RESOURCE_TYPE_MODIFIERS,
            ),
            ...this.printGroup(
                'MODIFIERS_WITHOUT_NEGATED_TYPES',
                'Modifiers whose conflicts with a request type include the negated type.',
                MODIFIERS_WITHOUT_TYPES,
            ),
            ...this.printGroup(
                'SINGLE_USE_MODIFIERS',
                'Modifiers that can be in a rule of AdGuard apps only once.',
                SINGLE_USE_MODIFIERS,
            ),
            ...SourcePrinter.printList(
                'VALUE_GRAMMARS',
                'ValueGrammar',
                'Grammar of the value of each modifier.',
                this.files.map((_, id) => quote(this.getValueGrammar(id))),
            ),
        ].join('\n').trimEnd().concat('\n');
    }

    /**
     * Gives every entry of the tables the number of its modifier.
     */
    private collectEntries(): void {
        const used = new Set<object>();

        this.files.forEach((file, id) => {
            // The name of a file can also be an alias in an earlier file, so its own row is the first unused one
            const row = modifiersCompatibilityTableData.rows.get(file)?.find((candidate) => !used.has(candidate));
            if (!row) {
                throw new Error(`No compatibility data for the file: '${file}'`);
            }
            used.add(row);
            row.shared.forEach((entry) => this.idsByEntry.set(entry, id));
        });
    }

    /**
     * Finds the modifier of every name.
     */
    private collectNames(): void {
        for (const name of modifiersCompatibilityTableData.rows.keys()) {
            const entries = this.products.flatMap((product) => modifiersCompatibilityTable.query(name, product) ?? []);
            const ids = [...new Set(entries.map((entry) => this.getId(entry)))];
            const owner = SHARED_NAMES.get(name);

            if (ids.length > 1 && owner === undefined) {
                throw new Error(`Name of several modifiers: '${name}'`);
            }

            // The `~` is not a part of a name. A file name that is not a name of its modifier has no product
            if (ids.length > 0 && !name.startsWith(NEGATION_MARKER)) {
                this.idsByName.set(name, owner === undefined ? ids[0] : this.files.indexOf(owner));
            }
        }
    }

    /**
     * Collects the different lists of conflicts.
     *
     * @returns Lists as text. The ones that name the allowed modifiers start with a `!` and are the last ones.
     */
    private collectLists(): string[] {
        const lists = new Set<string>();

        this.files.forEach((_, id) => this.products.forEach((product) => {
            const entry = this.findEntry(id, product);
            const list = entry && this.toList(entry);
            if (list) {
                lists.add(list);
            }
        }));

        return [...lists].sort((a, b) => Number(a.startsWith('!')) - Number(b.startsWith('!')));
    }

    /**
     * Finds the entry of a modifier for a product. A name that is another modifier there has the data of that one.
     *
     * @param id Number of the modifier.
     * @param product Product.
     *
     * @returns Entry, if the product has the modifier.
     */
    private findEntry(id: number, product: Platform): ModifierDataSchema | undefined {
        for (const [name, nameId] of this.idsByName) {
            const entry = nameId === id ? modifiersCompatibilityTable.query(name, product) : null;
            if (entry) {
                return entry;
            }
        }
        return undefined;
    }

    /**
     * Gets the number of the modifier of an entry.
     *
     * @param entry Entry of the tables.
     *
     * @returns Number of the modifier.
     */
    private getId(entry: ModifierDataSchema): number {
        const id = this.idsByEntry.get(entry);
        if (id === undefined) {
            throw new Error(`Entry without a file: '${entry.name}'`);
        }
        return id;
    }

    /**
     * Gets the number of a modifier by its name.
     *
     * @param name Name of the modifier.
     *
     * @returns Number of the modifier.
     */
    private getIdByName(name: string): number {
        const id = this.idsByName.get(name);
        if (id === undefined) {
            throw new Error(`Unknown modifier: '${name}'`);
        }
        return id;
    }

    /**
     * Writes the conflicts of an entry as text.
     *
     * @param entry Entry of the tables.
     *
     * @returns List with the numbers of the modifiers, or `undefined` if there are no conflicts.
     */
    private toList(entry: ModifierDataSchema): string | undefined {
        const { conflicts, inverseConflicts } = entry;
        if (!conflicts && !inverseConflicts) {
            return undefined;
        }
        const ids = [...new Set((conflicts ?? []).map((name) => this.getIdByName(name)))].sort((a, b) => a - b);
        return `${inverseConflicts ? '!' : ''}[${ids.join(', ')}]`;
    }

    /**
     * Gets the grammar of the value of a modifier.
     *
     * @param id Number of the modifier.
     *
     * @returns Grammar.
     */
    private getValueGrammar(id: number): ValueGrammar {
        const file = this.files[id];
        const isAssignable = this.products.some((product) => this.findEntry(id, product)?.assignable);
        const grammar = VALUE_GRAMMARS.get(file);

        if (grammar && !isAssignable) {
            throw new Error(`Grammar for a modifier without a value: '${file}'`);
        }

        return grammar ?? (isAssignable ? ValueGrammar.Opaque : ValueGrammar.None);
    }

    /**
     * Writes a group of modifiers.
     *
     * @param name Name of the constant.
     * @param comment Comment of the constant.
     * @param modifiers Main names of the modifiers.
     *
     * @returns Lines of the source file.
     */
    private printGroup(name: string, comment: string, modifiers: ReadonlySet<string>): string[] {
        const ids = [...modifiers].map((modifier) => this.getIdByName(modifier)).sort((a, b) => a - b);
        return SourcePrinter.printList(name, 'ModifierId', comment, ids.map(String));
    }

    /**
     * Writes the traits of an entry as an object.
     *
     * @param entry Entry of the tables.
     *
     * @returns Source text of the object.
     */
    private static describe(entry: ModifierDataSchema): string {
        const traits = [
            ['isRemoved', entry.removed],
            ['isDeprecated', entry.deprecated],
            ['isBlockOnly', entry.blockOnly],
            ['isExceptionOnly', entry.exceptionOnly],
            ['isNegatable', entry.negatable],
            ['hasValue', entry.assignable],
            ['needsValue', entry.assignable && (!entry.valueOptional || entry.valueOptionalExceptionOnly)],
            ['needsValueInException', entry.assignable && !entry.valueOptional],
        ] as const;
        const names = traits.filter(([, isSet]) => isSet).map(([name]) => `        ${name}: true,\n`);
        return names.length === 0 ? '{}' : `{\n${names.join('')}    }`;
    }

    /**
     * Writes an index as one character.
     *
     * @param index Index.
     *
     * @returns Character.
     */
    private static toCharacter(index: number): string {
        return String.fromCharCode(FIRST_INDEX.charCodeAt(0) + index);
    }

    /**
     * Writes the name of a file in the style of a member name.
     *
     * @param file Name of the file, e.g. `inline-font`.
     *
     * @returns Member name, e.g. `InlineFont`.
     */
    private static toMemberName(file: string): string {
        return file.split('-').map((word) => `${word[0].toUpperCase()}${word.slice(1)}`).join('');
    }
}
