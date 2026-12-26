/**
 * @file Reads the declarations in `contract/` with the TypeScript compiler, for the checks in this directory.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { ContractFile } from './contract-entries';

const PACKAGE_DIRECTORY = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Fields that a node has only with an option of the parser.
 */
const OPTIONAL_FIELDS: ReadonlySet<string> = new Set(['start', 'end', 'raws']);

/**
 * Field of a node type, in the format of `src/ast/schema.ts`.
 */
export interface SchemaField {
    /**
     * Kind of the field.
     */
    kind: 'boolean' | 'error' | 'list' | 'node' | 'number' | 'place' | 'string';

    /**
     * Values of a string field that is no free text.
     */
    values?: readonly string[];

    /**
     * Types of the nodes in a node or list field.
     */
    types?: readonly string[];

    /**
     * Values of `kind` that a `Raw` can have in the field.
     */
    rawKinds?: readonly string[];

    /**
     * Whether the field can be `null`.
     */
    nullable?: true;
}

/**
 * One node type of the contract.
 */
export interface ContractNodeType {
    /**
     * Whether it can have `raws`.
     */
    isRule: boolean;

    /**
     * Fields without `type`, in order.
     */
    fields: Readonly<Record<string, SchemaField>>;
}

/**
 * One exported name of a contract file.
 */
interface ContractExport {
    /**
     * File that declares it, relative to the package directory.
     */
    file: string;

    /**
     * Whether it has a value at run time.
     */
    isValue: boolean;

    /**
     * Whether a comment describes it.
     */
    isDocumented: boolean;
}

/**
 * The declarations of all contract files.
 */
export class ContractModel {
    /**
     * The compiled model.
     */
    private static instance: ContractModel | null = null;

    /**
     * Type checker of the compiled contract.
     */
    private readonly checker: ts.TypeChecker;

    /**
     * Contract files by path.
     */
    private readonly files = new Map<string, ts.SourceFile>();

    /**
     * Compiles the contract files.
     */
    private constructor() {
        const names = Object.values(ContractFile);
        const program = ts.createProgram(names.map((name) => path.join(PACKAGE_DIRECTORY, name)), {
            strict: true,
            target: ts.ScriptTarget.ES2022,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            module: ts.ModuleKind.ESNext,
            types: [],
        });
        this.checker = program.getTypeChecker();
        for (const name of names) {
            const file = program.getSourceFile(path.join(PACKAGE_DIRECTORY, name));
            if (!file) {
                throw new Error(`Missing contract file: ${name}`);
            }
            this.files.set(name, file);
        }
    }

    /**
     * Returns the model. It is compiled once per test file.
     *
     * @returns The model.
     */
    public static load(): ContractModel {
        ContractModel.instance ??= new ContractModel();
        return ContractModel.instance;
    }

    /**
     * Returns the exports of a contract file, re-exports included.
     *
     * @param name Path relative to the package directory.
     *
     * @returns Exports by name.
     */
    public getExports(name: ContractFile): Map<string, ContractExport> {
        const result = new Map<string, ContractExport>();
        const moduleSymbol = this.checker.getSymbolAtLocation(this.getFile(name));
        for (const exported of moduleSymbol ? this.checker.getExportsOfModule(moduleSymbol) : []) {
            const symbol = this.resolve(exported);
            const [declaration] = symbol.declarations ?? [];
            result.set(exported.name, {
                file: path.relative(PACKAGE_DIRECTORY, declaration.getSourceFile().fileName).split(path.sep).join('/'),
                isValue: (symbol.flags & ts.SymbolFlags.Value) !== 0,
                isDocumented: symbol.getDocumentationComment(this.checker).length > 0,
            });
        }
        return result;
    }

    /**
     * Returns the names that a contract file declares itself, exported or not.
     *
     * @param name Path relative to the package directory.
     *
     * @returns Declared names with a flag for exported ones. Overloads and a type next to its value give one entry.
     */
    public getDeclarations(name: ContractFile): Map<string, boolean> {
        const result = new Map<string, boolean>();
        for (const statement of this.getFile(name).statements) {
            if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
                continue;
            }
            const isExported = ts.canHaveModifiers(statement)
                && (ts.getModifiers(statement) ?? []).some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
            const declared = ts.isVariableStatement(statement)
                ? statement.declarationList.declarations.map((declaration) => declaration.name.getText())
                : [(statement as ts.DeclarationStatement).name?.getText() ?? statement.getText()];
            for (const item of declared) {
                result.set(item, isExported);
            }
        }
        return result;
    }

    /**
     * Returns the functions of a contract file that take a node, but no `DeepReadonly` one in any overload.
     *
     * @param name Path relative to the package directory.
     *
     * @returns Names of the functions.
     */
    public getFunctionsForMutableNodes(name: ContractFile): string[] {
        const anyNode = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractFile.Root, 'AnyNode'));
        const functions = this.getFile(name).statements.filter(ts.isFunctionDeclaration);
        const getNames = (isMatch: (parameter: ts.ParameterDeclaration) => boolean): string[] => (
            functions.filter(({ parameters }) => parameters.some(isMatch)).map((item) => item.name?.text ?? '')
        );
        const readonly = getNames((parameter) => parameter.type?.getText().includes('DeepReadonly<') === true);
        const takingNodes = getNames((parameter) => (
            this.checker.isTypeAssignableTo(this.checker.getTypeAtLocation(parameter), anyNode)
        ));
        return takingNodes.filter((item) => !readonly.includes(item));
    }

    /**
     * Returns the string or number values of a value set.
     *
     * @param file Contract file that exports it.
     * @param name Name of the value set.
     *
     * @returns Values by member name.
     */
    public getValueSet(file: ContractFile, name: string): Map<string, string | number> {
        const type = this.checker.getTypeOfSymbol(this.getSymbol(file, name));
        const result = new Map<string, string | number>();
        for (const member of type.getProperties()) {
            const memberType = this.checker.getTypeOfSymbol(member);
            if (!memberType.isStringLiteral() && !memberType.isNumberLiteral()) {
                throw new Error(`${name}.${member.name} is no literal`);
            }
            result.set(member.name, memberType.value);
        }
        return result;
    }

    /**
     * Describes the node types of the contract in the format of `src/ast/schema.ts`.
     *
     * @returns Fields by the value of `type`. The fields of a base interface come first.
     */
    public getNodeTypes(): Map<string, ContractNodeType> {
        const result = new Map<string, ContractNodeType>();
        const members = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractFile.Root, 'AnyNode'));
        for (const member of members.isUnion() ? members.types : []) {
            const { symbol } = member;
            const type = ContractModel.getLiterals(this.checker.getTypeOfSymbol(this.getProperty(member, 'type')))[0];
            const fields: Record<string, SchemaField> = {};
            for (const name of this.getPropertyNames(symbol)) {
                const property = this.getProperty(member, name);
                const isOptional = (property.flags & ts.SymbolFlags.Optional) !== 0;
                if (isOptional !== OPTIONAL_FIELDS.has(name)) {
                    throw new Error(`${type}.${name} must ${isOptional ? 'not ' : ''}be optional`);
                }
                if (!isOptional && name !== 'type') {
                    fields[name] = this.describeField(this.checker.getTypeOfSymbol(property));
                }
            }
            result.set(type, { isRule: member.getProperty('raws') !== undefined, fields });
        }
        return result;
    }

    /**
     * Returns the property names of an interface, those of its base interfaces first.
     *
     * @param symbol Symbol of the interface.
     *
     * @returns Names without duplicates.
     */
    private getPropertyNames(symbol: ts.Symbol): Set<string> {
        const names = new Set<string>();
        for (const declaration of symbol.declarations?.filter(ts.isInterfaceDeclaration) ?? []) {
            for (const base of declaration.heritageClauses?.flatMap(({ types }) => [...types]) ?? []) {
                const baseSymbol = this.checker.getTypeAtLocation(base).symbol;
                this.getPropertyNames(baseSymbol).forEach((name) => names.add(name));
            }
            for (const member of declaration.members) {
                if (member.name) {
                    names.add(member.name.getText());
                }
            }
        }
        return names;
    }

    /**
     * Describes the type of a field.
     *
     * @param type Type of the field.
     *
     * @returns Description in the format of the schema.
     */
    private describeField(type: ts.Type): SchemaField {
        const parts = type.isUnion() ? type.types : [type];
        const present = parts.filter((part) => (part.flags & ts.TypeFlags.Null) === 0);
        return {
            ...this.describePresent(present),
            ...(present.length < parts.length ? { nullable: true } : {}),
        };
    }

    /**
     * Describes the type of a field without `null`.
     *
     * @param present Members of the type.
     *
     * @returns Description in the format of the schema.
     *
     * @throws If the schema cannot describe the type.
     */
    private describePresent(present: readonly ts.Type[]): SchemaField {
        const [first] = present;
        if (first.flags & ts.TypeFlags.String) {
            return { kind: 'string' };
        }
        if (first.flags & ts.TypeFlags.Number) {
            return { kind: 'number' };
        }
        if (first.flags & ts.TypeFlags.BooleanLike) {
            return { kind: 'boolean' };
        }
        const literals = present.flatMap(ContractModel.getLiterals);
        if (literals.length > 0) {
            return { kind: 'string', values: literals };
        }
        if (this.checker.isArrayType(first)) {
            const [element] = this.checker.getTypeArguments(first as ts.TypeReference);
            return { ...this.describeNodes(element.isUnion() ? element.types : [element]), kind: 'list' };
        }
        if (first.symbol.name.endsWith('ErrorInfo')) {
            return { kind: 'error' };
        }
        if (first.symbol.name === 'OperatorPlace') {
            return { kind: 'place' };
        }
        return { ...this.describeNodes(present), kind: 'node' };
    }

    /**
     * Describes the nodes that a field can hold.
     *
     * @param nodes Types of the nodes.
     *
     * @returns Values of `type`, and values of `kind` for `Raw`.
     */
    private describeNodes(nodes: readonly ts.Type[]): { types: string[]; rawKinds?: string[] } {
        const types = new Set<string>();
        const rawKinds: string[] = [];
        for (const node of nodes) {
            const [type] = ContractModel.getLiterals(this.checker.getTypeOfSymbol(this.getProperty(node, 'type')));
            types.add(type);
            if (type === 'Raw') {
                const kinds = this.checker.getTypeOfSymbol(this.getProperty(node, 'kind'));
                rawKinds.push(...ContractModel.getLiterals(kinds));
            }
        }
        return { types: [...types], ...(rawKinds.length > 0 ? { rawKinds } : {}) };
    }

    /**
     * Returns the values of a string literal type or of a union of them.
     *
     * @param type Type to read.
     *
     * @returns Values, empty for another type.
     */
    private static getLiterals(type: ts.Type): string[] {
        const parts = type.isUnion() ? type.types : [type];
        return parts.flatMap((part) => (part.isStringLiteral() ? [part.value] : []));
    }

    /**
     * Returns a property of a type.
     *
     * @param type Type that has it.
     * @param name Name of the property.
     *
     * @returns Symbol of the property.
     *
     * @throws If the type has no such property.
     */
    private getProperty(type: ts.Type, name: string): ts.Symbol {
        const property = this.checker.getPropertyOfType(type, name);
        if (!property) {
            throw new Error(`${this.checker.typeToString(type)} has no property ${name}`);
        }
        return property;
    }

    /**
     * Returns the symbol behind an export.
     *
     * @param file Contract file that exports it.
     * @param name Exported name.
     *
     * @returns The symbol of the declaration.
     */
    private getSymbol(file: ContractFile, name: string): ts.Symbol {
        const moduleSymbol = this.checker.getSymbolAtLocation(this.getFile(file));
        const exported = moduleSymbol
            && this.checker.getExportsOfModule(moduleSymbol).find((symbol) => symbol.name === name);
        if (!exported) {
            throw new Error(`${file} does not export ${name}`);
        }
        return this.resolve(exported);
    }

    /**
     * Follows a re-export.
     *
     * @param symbol Exported symbol.
     *
     * @returns The symbol of the declaration.
     */
    private resolve(symbol: ts.Symbol): ts.Symbol {
        return (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? this.checker.getAliasedSymbol(symbol) : symbol;
    }

    /**
     * Returns a parsed contract file.
     *
     * @param name Path relative to the package directory.
     *
     * @returns The file.
     */
    private getFile(name: ContractFile): ts.SourceFile {
        const file = this.files.get(name);
        if (!file) {
            throw new Error(`No contract file: ${name}`);
        }
        return file;
    }
}
