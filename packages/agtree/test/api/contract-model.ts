/**
 * @file Reads the declarations in `contract/` with the TypeScript compiler, for the checks in this directory.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { FieldKind } from '../../src/ast/schema';

import { CONTRACT_FILES, ContractEntry } from './contract-entries';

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
    kind: FieldKind;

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
 * Fields with plain data, by the names of their types.
 */
const DATA_FIELDS: ReadonlyMap<string, FieldKind> = new Map([
    ['SyntaxErrorInfo', FieldKind.Error],
    ['LimitErrorInfo,SyntaxErrorInfo', FieldKind.RuleError],
    ['OperatorPlace', FieldKind.Place],
]);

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
 * One export of an entry.
 */
interface ContractExport {
    /**
     * Entry whose file declares it.
     */
    entry: ContractEntry;

    /**
     * Whether the entry exports a value, and not only a type.
     */
    isValue: boolean;

    /**
     * Whether a comment describes it.
     */
    isDocumented: boolean;
}

/**
 * One name that a contract file declares as a type or as a value.
 */
interface ContractDeclaration {
    /**
     * Declared name.
     */
    name: string;

    /**
     * Whether it is a type. A class is a type and a value, so it gives two declarations.
     */
    isType: boolean;

    /**
     * Whether the declaration has the keyword `export`.
     */
    isExported: boolean;
}

/**
 * How the type of a parameter uses the nodes of the contract.
 */
enum NodeUsage {
    /**
     * A mutable node, without `DeepReadonly`.
     */
    Mutable = 'mutable',

    /**
     * A node in `DeepReadonly`.
     */
    Readonly = 'readonly',
}

/**
 * The declarations of the contract files.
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
     * Contract files by entry.
     */
    private readonly files = new Map<ContractEntry, ts.SourceFile>();

    /**
     * Compiles declaration files.
     *
     * @param declarations Path of the file by entry, relative to the package or absolute.
     */
    private constructor(declarations: Readonly<Partial<Record<ContractEntry, string>>>) {
        const files = Object.entries(declarations)
            .map(([entry, file]) => [entry as ContractEntry, path.resolve(PACKAGE_DIRECTORY, file)] as const);
        const program = ts.createProgram(files.map(([, file]) => file), {
            strict: true,
            target: ts.ScriptTarget.ES2022,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            module: ts.ModuleKind.ESNext,
            types: [],
        });
        this.checker = program.getTypeChecker();
        for (const [entry, file] of files) {
            const sourceFile = program.getSourceFile(file);
            if (!sourceFile) {
                throw new Error(`Missing contract file: ${file}`);
            }
            this.files.set(entry, sourceFile);
        }
    }

    /**
     * Returns the model of the contract. It is compiled once per test file.
     *
     * @returns The model.
     */
    public static load(): ContractModel {
        ContractModel.instance ??= new ContractModel(CONTRACT_FILES);
        return ContractModel.instance;
    }

    /**
     * Compiles a small contract, to test the checks.
     *
     * @param source Declarations of the root entry.
     *
     * @returns The model.
     */
    public static compile(source: string): ContractModel {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-contract-'));
        try {
            const file = path.join(directory, 'index.d.ts');
            writeFileSync(file, source);
            return new ContractModel({ [ContractEntry.Root]: file });
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    }

    /**
     * Returns the exports of an entry, re-exports included.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Exports by name.
     */
    public getExports(entry: ContractEntry): Map<string, ContractExport> {
        const result = new Map<string, ContractExport>();
        const entries = new Map([...this.files].map(([key, file]) => [file, key]));
        const moduleSymbol = this.checker.getSymbolAtLocation(this.getFile(entry));
        for (const exported of moduleSymbol ? this.checker.getExportsOfModule(moduleSymbol) : []) {
            const symbol = this.resolve(exported);
            const owner = entries.get(symbol.declarations![0].getSourceFile());
            if (!owner) {
                throw new Error(`${exported.name} is not declared in the contract`);
            }
            result.set(exported.name, {
                entry: owner,
                isValue: !this.isTypeOnly(exported) && (symbol.flags & ts.SymbolFlags.Value) !== 0,
                isDocumented: symbol.getDocumentationComment(this.checker).length > 0,
            });
        }
        return result;
    }

    /**
     * Checks whether `type` in an export or in an import behind it removes the value of a name.
     *
     * @param exported Exported symbol.
     *
     * @returns Whether only the type is exported.
     */
    private isTypeOnly(exported: ts.Symbol): boolean {
        let symbol: ts.Symbol | undefined = exported;
        while (symbol && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
            if (symbol.declarations?.some(ts.isTypeOnlyImportOrExportDeclaration)) {
                return true;
            }
            symbol = this.checker.getImmediateAliasedSymbol(symbol);
        }
        return false;
    }

    /**
     * Returns the names that the file of an entry declares itself.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Every declaration in order. The overloads of a function are one declaration.
     */
    public getDeclarations(entry: ContractEntry): ContractDeclaration[] {
        const result: ContractDeclaration[] = [];
        let previousFunction = '';
        for (const statement of this.getFile(entry).statements) {
            if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
                continue;
            }
            const isExported = ts.canHaveModifiers(statement)
                && (ts.getModifiers(statement) ?? []).some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
            const names = ts.isVariableStatement(statement)
                ? statement.declarationList.declarations.map((declaration) => declaration.name.getText())
                : [(statement as ts.DeclarationStatement).name?.getText() ?? statement.getText()];
            const isOverload = ts.isFunctionDeclaration(statement) && names[0] === previousFunction;
            previousFunction = ts.isFunctionDeclaration(statement) ? names[0] : '';
            const isClass = ts.isClassDeclaration(statement);
            const isType = isClass || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement);
            for (const name of isOverload ? [] : names) {
                result.push({ name, isType, isExported });
                if (isClass) {
                    result.push({ name, isType: false, isExported });
                }
            }
        }
        return result;
    }

    /**
     * Returns the parameters of functions and methods that need a mutable node: no overload takes `DeepReadonly` nodes
     * at the same place. The type checker cannot tell this, because a readonly field can be assigned to a mutable one.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Names of the functions with the name of the parameter: `generateRule(node)`.
     */
    public getParametersForMutableNodes(entry: ContractEntry): string[] {
        const result: string[] = [];
        for (const [name, signatures] of this.getSignatures(entry)) {
            const parameterLists = signatures.map(({ parameters }) => parameters);
            const longest = parameterLists.reduce((a, b) => (b.length > a.length ? b : a));
            longest.forEach((parameter, index) => {
                const usages = parameterLists.map((parameters) => this.getNodeUsages(parameters[index]?.type));
                if (
                    usages.some((usage) => usage.has(NodeUsage.Mutable))
                    && !usages.some((usage) => usage.has(NodeUsage.Readonly) && !usage.has(NodeUsage.Mutable))
                ) {
                    result.push(`${name}(${parameter.name.getText()})`);
                }
            });
        }
        return result;
    }

    /**
     * Returns the functions and methods that take readonly nodes and return mutable ones. This is right only for a
     * copy, because any other result can be a part of the input.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Names of the functions.
     */
    public getFunctionsWithMutableResults(entry: ContractEntry): string[] {
        return [...this.getSignatures(entry)].filter(([, signatures]) => signatures.some(({ parameters, type }) => (
            parameters.some((parameter) => this.getNodeUsages(parameter.type).has(NodeUsage.Readonly))
            && this.getNodeUsages(type).has(NodeUsage.Mutable)
        ))).map(([name]) => name);
    }

    /**
     * Returns the signatures of all functions, methods and constructors.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Overloads by name. A method has the name of its class or interface in front.
     */
    private getSignatures(entry: ContractEntry): Map<string, ts.SignatureDeclaration[]> {
        const result = new Map<string, ts.SignatureDeclaration[]>();
        const add = (name: string, signature: ts.SignatureDeclaration): void => {
            result.set(name, [...result.get(name) ?? [], signature]);
        };
        for (const statement of this.getFile(entry).statements) {
            if (ts.isFunctionDeclaration(statement)) {
                add(statement.name!.text, statement);
            } else if (ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
                for (const member of statement.members) {
                    if (ts.isFunctionLike(member)) {
                        add(`${statement.name!.text}.${member.name?.getText() ?? 'constructor'}`, member);
                    }
                }
            }
        }
        return result;
    }

    /**
     * Finds the nodes of the contract in a type. It also looks into the fields of its objects and into the parameters
     * and results of their methods.
     *
     * @param typeNode Type as written.
     *
     * @returns Kinds of nodes in it, empty for a type without nodes.
     */
    private getNodeUsages(typeNode: ts.TypeNode | undefined): Set<NodeUsage> {
        const result = new Set<NodeUsage>();
        const node = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractEntry.Root, 'Node'));
        const visited = new Set<ts.Type>();
        const visit = (type: ts.Type): void => {
            if (visited.has(type)) {
                return;
            }
            visited.add(type);
            if (type.isUnionOrIntersection()) {
                type.types.forEach(visit);
            } else if ((type.flags & ts.TypeFlags.Instantiable) !== 0) {
                // A type parameter, or a type that depends on one: its constraint says which nodes it can have
                const constraint = this.checker.getBaseConstraintOfType(type);
                if (constraint) {
                    visit(constraint);
                }
            } else if ((type.flags & ts.TypeFlags.Object) !== 0) {
                if (this.checker.isTypeAssignableTo(type, node)) {
                    result.add(ContractModel.isReadonlyMapping(type) ? NodeUsage.Readonly : NodeUsage.Mutable);
                } else {
                    this.getPartsOfObject(type as ts.ObjectType).forEach(visit);
                }
            }
        };
        if (typeNode) {
            visit(this.checker.getTypeFromTypeNode(typeNode));
        }
        return result;
    }

    /**
     * Checks whether a type is the result of `DeepReadonly`. The checker ignores `readonly` when it compares types, so
     * only the declaration of the mapped type tells this.
     *
     * @param type Type of an object.
     *
     * @returns Whether the type makes all its fields readonly.
     */
    private static isReadonlyMapping(type: ts.Type): boolean {
        return (type.getSymbol()?.declarations ?? []).some((declaration) => (
            ts.isMappedTypeNode(declaration) && declaration.readonlyToken?.kind === ts.SyntaxKind.ReadonlyKeyword
        ));
    }

    /**
     * Returns the types that an object consists of.
     *
     * @param type Type of the object.
     *
     * @returns Types of its fields, and of the parameters and results of its functions. For a list or another generic
     * type of the standard library, only its type arguments.
     */
    private getPartsOfObject(type: ts.ObjectType): readonly ts.Type[] {
        const isReference = (type.objectFlags & ts.ObjectFlags.Reference) !== 0;
        if (isReference && !this.isDeclaredInContract(type)) {
            return this.checker.getTypeArguments(type as ts.TypeReference);
        }
        return [
            ...type.getProperties().map((property) => this.checker.getTypeOfSymbol(property)),
            ...this.checker.getIndexInfosOfType(type).map((info) => info.type),
            ...type.getCallSignatures().flatMap((signature) => [
                ...signature.getParameters().map((parameter) => this.checker.getTypeOfSymbol(parameter)),
                signature.getReturnType(),
            ]),
        ];
    }

    /**
     * Checks whether a contract file declares a type.
     *
     * @param type Type to check.
     *
     * @returns `false` for a type of the standard library and for a tuple.
     */
    private isDeclaredInContract(type: ts.Type): boolean {
        const files = new Set(this.files.values());
        return (type.getSymbol()?.declarations ?? []).some((declaration) => files.has(declaration.getSourceFile()));
    }

    /**
     * Returns the values of `type` of all nodes in a union.
     *
     * @param name Name of the union in the root entry.
     *
     * @returns Names of the node types.
     *
     * @throws If a member of the union has no single value for `type`.
     */
    public getUnionTypes(name: string): string[] {
        const union = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractEntry.Root, name));
        return (union.isUnion() ? union.types : [union]).map((member) => {
            const property = this.checker.getPropertyOfType(member, 'type');
            const type = property && this.checker.getTypeOfSymbol(property);
            if (!type?.isStringLiteral()) {
                throw new Error(`${this.checker.typeToString(member)} in ${name} has no single value for \`type\``);
            }
            return type.value;
        });
    }

    /**
     * Returns the string or number values of a value set.
     *
     * @param entry Entry that exports it.
     * @param name Name of the value set.
     *
     * @returns Values by member name.
     */
    public getValueSet(entry: ContractEntry, name: string): Map<string, string | number> {
        const result = this.readValueSet(this.getSymbol(entry, name));
        if (!result) {
            throw new Error(`${name} is no value set`);
        }
        return result;
    }

    /**
     * Returns all value sets of an entry.
     *
     * @param entry Entry with a contract file.
     *
     * @returns Values by the name of the set and the name of the member.
     */
    public getValueSets(entry: ContractEntry): Map<string, Map<string, string | number>> {
        const result = new Map<string, Map<string, string | number>>();
        for (const [name, { isValue }] of this.getExports(entry)) {
            const values = isValue ? this.readValueSet(this.getSymbol(entry, name)) : null;
            if (values) {
                result.set(name, values);
            }
        }
        return result;
    }

    /**
     * Reads the members of a constant that is a value set.
     *
     * @param symbol Symbol of the constant.
     *
     * @returns Values by member name, `null` for a value that is no object with literals and has no type with the same
     * name.
     *
     * @throws If a member is no literal, or if the members are strings and numbers.
     */
    private readValueSet(symbol: ts.Symbol): Map<string, string | number> | null {
        const result = new Map<string, string | number>();
        const type = this.checker.getTypeOfSymbol(symbol);
        const members = (type.flags & ts.TypeFlags.Object) !== 0 ? type.getProperties() : [];
        for (const member of members) {
            const memberType = this.checker.getTypeOfSymbol(member);
            if (memberType.isStringLiteral() || memberType.isNumberLiteral()) {
                result.set(member.name, memberType.value);
            }
        }
        if (result.size === 0 && (symbol.flags & ts.SymbolFlags.TypeAlias) === 0) {
            return null;
        }
        const kinds = new Set([...result.values()].map((value) => typeof value));
        if (result.size < members.length || kinds.size !== 1) {
            throw new Error(`Every member of ${symbol.name} must be a literal of the same type`);
        }
        return result;
    }

    /**
     * Describes the node types of the contract in the format of `src/ast/schema.ts`.
     *
     * @returns Fields by the value of `type`. The fields of a base interface come first.
     *
     * @throws If the schema cannot describe a field. The message starts with the name of the node type and the field.
     */
    public getNodeTypes(): Map<string, ContractNodeType> {
        const result = new Map<string, ContractNodeType>();
        const members = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractEntry.Root, 'AnyNode'));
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
                    try {
                        fields[name] = this.describeField(this.checker.getTypeOfSymbol(property));
                    } catch (cause) {
                        throw new Error(`${type}.${name}: ${(cause as Error).message}`, { cause });
                    }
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
        if (present.length === 0) {
            throw new Error('has no type besides null');
        }
        const all = (flag: ts.TypeFlags): boolean => present.every(({ flags }) => (flags & flag) !== 0);
        if (all(ts.TypeFlags.String)) {
            return { kind: FieldKind.String };
        }
        if (all(ts.TypeFlags.Number)) {
            return { kind: FieldKind.Number };
        }
        if (all(ts.TypeFlags.BooleanLiteral) && present.length === 2) {
            return { kind: FieldKind.Boolean };
        }
        if (all(ts.TypeFlags.StringLiteral)) {
            return { kind: FieldKind.String, values: present.flatMap(ContractModel.getLiterals) };
        }
        const [first] = present;
        if (present.length === 1 && this.checker.isArrayType(first)) {
            const [element] = this.checker.getTypeArguments(first as ts.TypeReference);
            return { ...this.describeNodes(element.isUnion() ? element.types : [element]), kind: FieldKind.List };
        }
        const data = DATA_FIELDS.get(present.map((part) => this.checker.typeToString(part)).sort().join());
        return data ? { kind: data } : { ...this.describeNodes(present), kind: FieldKind.Node };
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
     * @param entry Entry that exports it.
     * @param name Exported name.
     *
     * @returns The symbol of the declaration.
     */
    private getSymbol(entry: ContractEntry, name: string): ts.Symbol {
        const moduleSymbol = this.checker.getSymbolAtLocation(this.getFile(entry));
        const exported = moduleSymbol
            && this.checker.getExportsOfModule(moduleSymbol).find((symbol) => symbol.name === name);
        if (!exported) {
            throw new Error(`${entry} does not export ${name}`);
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
     * Returns the parsed file of an entry.
     *
     * @param entry Entry with a contract file.
     *
     * @returns The file.
     */
    private getFile(entry: ContractEntry): ts.SourceFile {
        const file = this.files.get(entry);
        if (!file) {
            throw new Error(`No contract file for ${entry}`);
        }
        return file;
    }
}
