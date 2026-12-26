/**
 * @file Reads the declarations in `contract/` with the TypeScript compiler, for the checks in this directory.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { ContractFile } from './contract-entries';

const PACKAGE_DIRECTORY = fileURLToPath(new URL('../..', import.meta.url));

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
