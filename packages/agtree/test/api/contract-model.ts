/**
 * @file Reads the declarations in `contract/` with the TypeScript compiler, for the checks in this directory.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { CONTRACT_FILES, ContractEntry } from './contract-entries';

const PACKAGE_DIRECTORY = fileURLToPath(new URL('../..', import.meta.url));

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
     * Contract files by entry.
     */
    private readonly files = new Map<ContractEntry, ts.SourceFile>();

    /**
     * Compiles the contract files.
     */
    private constructor() {
        const files = Object.entries(CONTRACT_FILES) as [ContractEntry, string][];
        const program = ts.createProgram(files.map(([, file]) => path.join(PACKAGE_DIRECTORY, file)), {
            strict: true,
            target: ts.ScriptTarget.ES2022,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            module: ts.ModuleKind.ESNext,
            types: [],
        });
        this.checker = program.getTypeChecker();
        for (const [entry, file] of files) {
            const sourceFile = program.getSourceFile(path.join(PACKAGE_DIRECTORY, file));
            if (!sourceFile) {
                throw new Error(`Missing contract file: ${file}`);
            }
            this.files.set(entry, sourceFile);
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
            // `export { type X }` exports no value, although the symbol behind it can have one.
            const isTypeOnly = exported.declarations?.some(ts.isTypeOnlyImportOrExportDeclaration) === true;
            result.set(exported.name, {
                entry: owner,
                isValue: !isTypeOnly && (symbol.flags & ts.SymbolFlags.Value) !== 0,
                isDocumented: symbol.getDocumentationComment(this.checker).length > 0,
            });
        }
        return result;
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
        const overloads = new Map<string, ts.NodeArray<ts.ParameterDeclaration>[]>();
        const add = (name: string, { parameters }: ts.SignatureDeclaration): void => {
            overloads.set(name, [...overloads.get(name) ?? [], parameters]);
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

        const result: string[] = [];
        for (const [name, signatures] of overloads) {
            const longest = signatures.reduce((a, b) => (b.length > a.length ? b : a));
            longest.forEach((parameter, index) => {
                const usages = signatures.map((parameters) => this.getNodeUsages(parameters[index]?.type));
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
     * Finds the nodes of the contract in a type.
     *
     * @param type Type as written.
     *
     * @returns Kinds of nodes in it, empty for a type without nodes.
     */
    private getNodeUsages(type: ts.TypeNode | undefined): Set<NodeUsage> {
        const result = new Set<NodeUsage>();
        const anyNode = this.checker.getDeclaredTypeOfSymbol(this.getSymbol(ContractEntry.Root, 'AnyNode'));
        const visit = (item: ts.Node): void => {
            if (ts.isTypeReferenceNode(item)) {
                if (item.typeName.getText() === 'DeepReadonly') {
                    result.add(NodeUsage.Readonly);
                    return;
                }
                const reference = this.checker.getTypeFromTypeNode(item);
                if (reference.isTypeParameter()) {
                    reference.symbol.declarations?.filter(ts.isTypeParameterDeclaration).forEach(({ constraint }) => {
                        this.getNodeUsages(constraint).forEach((usage) => result.add(usage));
                    });
                } else if (this.checker.isTypeAssignableTo(reference, anyNode)) {
                    result.add(NodeUsage.Mutable);
                }
            }
            ts.forEachChild(item, visit);
        };
        if (type) {
            visit(type);
        }
        return result;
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
        const type = this.checker.getTypeOfSymbol(this.getSymbol(entry, name));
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
