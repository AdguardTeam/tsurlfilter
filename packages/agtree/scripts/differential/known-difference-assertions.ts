import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { z } from 'zod';

import { ReferenceKind } from './explainers';
import type { KnownDifferenceEntry, KnownDifferenceMatch, KnownDifferenceRegistryData } from './known-difference-types';

/**
 * Directory of the shared syntax cases.
 */
const CASES_DIRECTORY = 'test/cases/';

/**
 * Functions of the case schema module that define groups and the catalog.
 */
enum CaseSchemaFunction {
    DefineCases = 'defineCases',
    DefineCaseCatalog = 'defineCaseCatalog',
}

/**
 * Vitest functions that declare a test or a suite, and the skipped suite aliases of other test runners.
 */
enum VitestApi {
    Describe = 'describe',
    It = 'it',
    Suite = 'suite',
    Test = 'test',
    XDescribe = 'xdescribe',
    XSuite = 'xsuite',
}

/**
 * Names that declare a suite, also when the name has no Vitest import.
 */
const SUITE_NAMES: readonly string[] = [
    VitestApi.Describe,
    VitestApi.Suite,
    VitestApi.XDescribe,
    VitestApi.XSuite,
];

/**
 * Vitest declaration modifiers and options that change whether a test runs.
 */
enum VitestModifier {
    Concurrent = 'concurrent',
    Each = 'each',
    Fails = 'fails',
    Only = 'only',
    RunIf = 'runIf',
    Sequential = 'sequential',
    Skip = 'skip',
    SkipIf = 'skipIf',
    Todo = 'todo',
}

/**
 * Options that prevent execution when they are set to a dynamic or truthy value.
 */
const SKIP_OPTIONS: readonly string[] = [VitestModifier.Skip, VitestModifier.SkipIf, VitestModifier.Todo];

/**
 * Options that decide whether a test runs.
 */
const CONDITIONAL_OPTIONS: readonly string[] = [...SKIP_OPTIONS, VitestModifier.RunIf];

/**
 * Array methods that call their callback once for every element.
 */
enum ArrayIterator {
    FlatMap = 'flatMap',
    ForEach = 'forEach',
    Map = 'map',
}

/**
 * Names of the array iterators.
 */
const ARRAY_ITERATORS: readonly string[] = Object.values(ArrayIterator);

/**
 * Runtime kind of a parsed Vitest declaration.
 */
enum TestDeclarationKind {
    Active = 'active',
    KnownFailing = 'known-failing',
    Inactive = 'inactive',
}

/**
 * One property modifier in a Vitest declaration target.
 */
interface TestCallModifier {
    /**
     * Modifier property name.
     */
    name: string;

    /**
     * Modifier invocation for forms such as each, skipIf, and runIf.
     */
    call?: ts.CallExpression;
}

/**
 * Flattened Vitest call target.
 */
interface TestCallChain {
    /**
     * Local binding identifier at the root of the target.
     */
    root: ts.Identifier;

    /**
     * Ordered property modifiers after the root binding.
     */
    modifiers: TestCallModifier[];
}

/**
 * Vitest API binding and its remaining declaration modifiers.
 */
interface ResolvedDeclaration {
    /**
     * Exported Vitest API name.
     */
    apiName: string;

    /**
     * Modifiers remaining after resolving a named or namespace import.
     */
    modifiers: TestCallModifier[];
}

/**
 * Filesystem and public-confidentiality assertions for registries.
 */
export class KnownDifferenceRegistryAssertions {
    /**
     * Lists the narrow matches of one entry.
     *
     * @param entry Registry entry with a single match or a list of matches.
     *
     * @returns All matches of the entry.
     */
    public static matchesOf(entry: Pick<KnownDifferenceEntry, 'match'>): readonly KnownDifferenceMatch[] {
        return Array.isArray(entry.match) ? entry.match : [entry.match];
    }

    /**
     * Checks behavior-only wording for a public CoreLibs entry.
     *
     * @param entry Registry entry.
     * @param index Entry index.
     * @param context Zod refinement context.
     */
    public static validateNeutralEntry(
        entry: KnownDifferenceEntry,
        index: number,
        context: z.RefinementCtx,
    ): void {
        const matchValues = KnownDifferenceRegistryAssertions.matchesOf(entry)
            .flatMap((match) => Object.values(match))
            .filter((value): value is string => typeof value === 'string');
        const prose = [entry.explanation, entry.justification, ...entry.references, ...matchValues];
        if (prose.some((value) => /corelibs|conan/i.test(value))) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['entries', index],
                message: 'Public CoreLibs entries must use neutral behavior-only wording '
                    + 'without implementation identifiers',
            });
        }
        const values = [
            entry.explanation,
            entry.justification,
            entry.regressionTest,
            ...entry.references,
            ...matchValues,
        ];
        if (values.some((value) => /(?:[A-Za-z]:\\|\/(?:Users|home|Volumes|private|tmp)\/)/.test(value))) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['entries', index],
                message: 'Public registry entries cannot contain private paths',
            });
        }
    }

    /**
     * Validates regression test paths, test names, and released changelog text.
     *
     * @param registry Validated registry.
     * @param packageRoot AGTree package root.
     *
     * @throws Error when a referenced file or text does not exist.
     */
    public static validateReferences(registry: KnownDifferenceRegistryData, packageRoot: string): void {
        for (const entry of registry.entries) {
            const [testPath, testName] = KnownDifferenceRegistryAssertions.splitPointer(entry.regressionTest);
            const isCase = testPath.startsWith(CASES_DIRECTORY) && testPath.endsWith('.cases.ts');
            if (!isCase && !testPath.endsWith('.test.ts')) {
                throw new Error(
                    `Registry entry ${entry.id} regressionTest must use a .test.ts path or a syntax case path`,
                );
            }
            if (!testName?.trim()) {
                throw new Error(`Registry entry ${entry.id} regressionTest requires a test-name fragment`);
            }
            let testText: string;
            try {
                const absoluteTestPath = KnownDifferenceRegistryAssertions.resolveInside(packageRoot, testPath);
                testText = readFileSync(absoluteTestPath, 'utf8');
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                    throw error;
                }
                throw new Error(`Registry entry ${entry.id} has a missing regressionTest file: ${testPath}`);
            }
            const declared = isCase
                ? KnownDifferenceRegistryAssertions.hasCase(packageRoot, testPath, testText, testName)
                : KnownDifferenceRegistryAssertions.hasDeclaredTest(testText, testName);
            if (!declared) {
                throw new Error(
                    `Registry entry ${entry.id} has a regressionTest with no declared test named: ${testName}`,
                );
            }
            if (registry.reference === ReferenceKind.Released) {
                const [changelogPath, changelogText] = KnownDifferenceRegistryAssertions.splitPointer(entry.changelog!);
                if (!changelogText?.trim()) {
                    throw new Error(`Registry entry ${entry.id} must point to existing changelog entry text`);
                }
                let changelog: string;
                try {
                    const absoluteChangelogPath = KnownDifferenceRegistryAssertions.resolveInside(
                        packageRoot,
                        changelogPath,
                    );
                    changelog = readFileSync(absoluteChangelogPath, 'utf8');
                } catch (error) {
                    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                        throw error;
                    }
                    throw new Error(`Registry entry ${entry.id} has a missing changelog file: ${changelogPath}`);
                }
                if (!KnownDifferenceRegistryAssertions.hasChangelogBullet(changelog, changelogText)) {
                    throw new Error(
                        `Registry entry ${entry.id} points to no complete changelog bullet: ${changelogText}`,
                    );
                }
            }
        }
    }

    /**
     * Checks that a syntax case exists in its exported group and that the case catalog contains the group.
     *
     * The compliance runners execute every case of the catalog, so the case is an active test.
     *
     * @param packageRoot AGTree package root.
     * @param casePath Case group path relative to the package root.
     * @param source Case group source.
     * @param caseId Case identifier.
     *
     * @returns Whether an executed case has the identifier.
     */
    private static hasCase(packageRoot: string, casePath: string, source: string, caseId: string): boolean {
        const catalog = readFileSync(
            KnownDifferenceRegistryAssertions.resolveInside(packageRoot, `${CASES_DIRECTORY}index.ts`),
            'utf8',
        );
        const specifier = `./${casePath.slice(CASES_DIRECTORY.length, -'.ts'.length)}`;
        return KnownDifferenceRegistryAssertions.hasCatalogGroup(catalog, specifier)
            && KnownDifferenceRegistryAssertions.hasGroupCase(source, caseId);
    }

    /**
     * Checks that the catalog definition uses the default export of a case group.
     *
     * @param source Catalog source.
     * @param specifier Module specifier of the case group.
     *
     * @returns Whether the catalog contains the group. An unused import does not count.
     */
    private static hasCatalogGroup(source: string, specifier: string): boolean {
        const sourceFile = KnownDifferenceRegistryAssertions.parseSource('index.ts', source);
        const group = sourceFile.statements
            .filter(ts.isImportDeclaration)
            .find((statement) => (
                ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === specifier
            ))?.importClause?.name?.text;
        if (group === undefined) {
            return false;
        }
        const isGroup = (property: ts.ObjectLiteralElementLike): boolean => {
            if (ts.isShorthandPropertyAssignment(property)) {
                return property.name.text === group;
            }
            return ts.isPropertyAssignment(property)
                && ts.isIdentifier(property.initializer)
                && property.initializer.text === group;
        };
        const visit = (node: ts.Node): boolean => {
            if (KnownDifferenceRegistryAssertions.isCallOf(node, CaseSchemaFunction.DefineCaseCatalog)) {
                const [groups] = node.arguments;
                return groups !== undefined && ts.isObjectLiteralExpression(groups) && groups.properties.some(isGroup);
            }
            return ts.forEachChild(node, visit) ?? false;
        };
        return visit(sourceFile);
    }

    /**
     * Checks that the default export of a case group defines a case.
     *
     * @param source Case group source.
     * @param caseId Case identifier.
     *
     * @returns Whether the exported group contains the case. An object outside the group does not count.
     */
    private static hasGroupCase(source: string, caseId: string): boolean {
        const sourceFile = KnownDifferenceRegistryAssertions.parseSource('group.cases.ts', source);
        const checker = KnownDifferenceRegistryAssertions.createTypeChecker(sourceFile);
        const exported = sourceFile.statements.find((statement): statement is ts.ExportAssignment => (
            ts.isExportAssignment(statement) && !statement.isExportEquals
        ));
        if (!exported) {
            return false;
        }
        const group = KnownDifferenceRegistryAssertions.resolveInitializer(exported.expression, checker);
        if (!KnownDifferenceRegistryAssertions.isCallOf(group, CaseSchemaFunction.DefineCases)
            || group.arguments.length < 2) {
            return false;
        }
        const contains = (expression: ts.Expression): boolean => {
            const resolved = KnownDifferenceRegistryAssertions.resolveInitializer(expression, checker);
            if (ts.isArrayLiteralExpression(resolved)) {
                return resolved.elements.some((element) => (
                    contains(ts.isSpreadElement(element) ? element.expression : element)
                ));
            }
            return ts.isObjectLiteralExpression(resolved) && resolved.properties.some((property) => (
                ts.isPropertyAssignment(property)
                && KnownDifferenceRegistryAssertions.optionsPropertyName(property.name) === 'id'
                && ts.isStringLiteralLike(property.initializer)
                && property.initializer.text === caseId
            ));
        };
        return contains(group.arguments[1]);
    }

    /**
     * Checks whether a node calls a case schema function by its name.
     *
     * @param node Node to check.
     * @param name Function name.
     *
     * @returns Whether the node is a direct call of the function.
     */
    private static isCallOf(node: ts.Node, name: CaseSchemaFunction): node is ts.CallExpression {
        return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name;
    }

    /**
     * Parses TypeScript source with parent links.
     *
     * @param fileName In-memory file name.
     * @param source Source text.
     *
     * @returns Parsed source file.
     */
    private static parseSource(fileName: string, source: string): ts.SourceFile {
        return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    }

    /**
     * Checks that a fragment names an actual Vitest test declaration.
     *
     * @param source Test source text.
     * @param testName Expected test name.
     *
     * @returns Whether the declared test exists.
     */
    private static hasDeclaredTest(source: string, testName: string): boolean {
        const sourceFile = KnownDifferenceRegistryAssertions.parseSource('evidence.test.ts', source);
        const checker = KnownDifferenceRegistryAssertions.createTypeChecker(sourceFile);
        const visit = (node: ts.Node): boolean => {
            if (ts.isCallExpression(node)) {
                const [title] = node.arguments;
                if (title && ts.isStringLiteralLike(title) && title.text === testName) {
                    const kind = KnownDifferenceRegistryAssertions.testDeclarationKind(node, checker);
                    if (kind !== TestDeclarationKind.Inactive
                        && KnownDifferenceRegistryAssertions.hasExecutableCallback(node, checker)
                        && KnownDifferenceRegistryAssertions.isExecutedSite(node, checker, new Set())) {
                        return true;
                    }
                }
            }
            return ts.forEachChild(node, visit) ?? false;
        };
        return visit(sourceFile);
    }

    /**
     * Creates a dependency-free checker for local bindings and callback signatures.
     *
     * @param sourceFile Parsed test source.
     *
     * @returns Type checker for the single in-memory source file.
     */
    private static createTypeChecker(sourceFile: ts.SourceFile): ts.TypeChecker {
        const options: ts.CompilerOptions = {
            noLib: true,
            noResolve: true,
            target: ts.ScriptTarget.Latest,
        };
        const baseHost = ts.createCompilerHost(options);
        const host: ts.CompilerHost = {
            ...baseHost,
            fileExists: (fileName) => fileName === sourceFile.fileName,
            readFile: (fileName) => (fileName === sourceFile.fileName ? sourceFile.text : undefined),
            getSourceFile: (fileName, languageVersion) => (
                fileName === sourceFile.fileName
                    ? sourceFile
                    : ts.createSourceFile(fileName, '', languageVersion, true)
            ),
        };
        return ts.createProgram([sourceFile.fileName], options, host).getTypeChecker();
    }

    /**
     * Classifies a Vitest call without treating known-failing tests as active tests.
     *
     * @param call Test call expression.
     * @param checker Single-file type checker.
     *
     * @returns Active, known-failing, or inactive declaration kind.
     */
    private static testDeclarationKind(call: ts.CallExpression, checker: ts.TypeChecker): TestDeclarationKind {
        const declaration = KnownDifferenceRegistryAssertions.resolveDeclaration(call.expression, checker);
        if (!declaration || !KnownDifferenceRegistryAssertions.isTestApi(declaration)) {
            return TestDeclarationKind.Inactive;
        }
        const modifierKind = KnownDifferenceRegistryAssertions.modifiersKind(declaration.modifiers, checker);
        const optionsKind = KnownDifferenceRegistryAssertions.optionsKind(call, checker);
        if (modifierKind === TestDeclarationKind.Inactive || optionsKind === TestDeclarationKind.Inactive) {
            return TestDeclarationKind.Inactive;
        }
        return modifierKind === TestDeclarationKind.KnownFailing
            || optionsKind === TestDeclarationKind.KnownFailing
            ? TestDeclarationKind.KnownFailing
            : TestDeclarationKind.Active;
    }

    /**
     * Classifies declaration modifiers, including statically evaluable conditional forms.
     *
     * @param modifiers Ordered declaration modifiers.
     * @param checker Single-file type checker.
     *
     * @returns Active, known-failing, or inactive modifier result.
     */
    private static modifiersKind(
        modifiers: readonly TestCallModifier[],
        checker: ts.TypeChecker,
    ): TestDeclarationKind {
        let kind = TestDeclarationKind.Active;
        for (const modifier of modifiers) {
            if (modifier.name === VitestModifier.Fails) {
                kind = TestDeclarationKind.KnownFailing;
                continue;
            }
            if (modifier.name === VitestModifier.Concurrent
                || modifier.name === VitestModifier.Only
                || modifier.name === VitestModifier.Sequential) {
                continue;
            }
            if (modifier.name === VitestModifier.Each) {
                const [table] = modifier.call?.arguments ?? [];
                if (!table || KnownDifferenceRegistryAssertions.isEmptyArray(table, checker)) {
                    return TestDeclarationKind.Inactive;
                }
                continue;
            }
            if (modifier.name === VitestModifier.SkipIf) {
                const condition = modifier.call?.arguments[0];
                if (!condition || KnownDifferenceRegistryAssertions.staticBoolean(condition) !== false) {
                    return TestDeclarationKind.Inactive;
                }
                continue;
            }
            if (modifier.name === VitestModifier.RunIf) {
                const condition = modifier.call?.arguments[0];
                if (!condition || KnownDifferenceRegistryAssertions.staticBoolean(condition) !== true) {
                    return TestDeclarationKind.Inactive;
                }
                continue;
            }
            return TestDeclarationKind.Inactive;
        }
        return kind;
    }

    /**
     * Evaluates literal test or suite options, including detectable variable initializers.
     *
     * @param call Test or suite call expression.
     * @param checker Single-file type checker.
     *
     * @returns Active, known-failing, or inactive options result.
     */
    private static optionsKind(call: ts.CallExpression, checker: ts.TypeChecker): TestDeclarationKind {
        const values = new Map<string, boolean | undefined>();
        for (const [index, argument] of call.arguments.entries()) {
            if (index === 0) {
                continue;
            }
            if (ts.isNumericLiteral(KnownDifferenceRegistryAssertions.unwrapExpression(argument))) {
                if (!KnownDifferenceRegistryAssertions.isNumericTimeoutPosition(call, index, checker)) {
                    return TestDeclarationKind.Inactive;
                }
                continue;
            }
            if (index >= 3) {
                return TestDeclarationKind.Inactive;
            }
            if (index === 2 && KnownDifferenceRegistryAssertions.isCallableArgument(call.arguments[1], checker)) {
                return TestDeclarationKind.Inactive;
            }
            if (KnownDifferenceRegistryAssertions.isCallableArgument(argument, checker)) {
                continue;
            }
            const options = KnownDifferenceRegistryAssertions.resolveOptionsObject(argument, checker);
            if (!options || !KnownDifferenceRegistryAssertions.applyLiteralOptions(options, checker, values)) {
                return TestDeclarationKind.Inactive;
            }
        }
        for (const name of SKIP_OPTIONS) {
            if (values.has(name) && values.get(name) !== false) {
                return TestDeclarationKind.Inactive;
            }
        }
        if (values.has(VitestModifier.RunIf) && values.get(VitestModifier.RunIf) !== true) {
            return TestDeclarationKind.Inactive;
        }
        return values.get(VitestModifier.Fails) === true
            ? TestDeclarationKind.KnownFailing
            : TestDeclarationKind.Active;
    }

    /**
     * Checks a numeric timeout against Vitest's legacy and current call signatures.
     *
     * @param call Test or suite call expression.
     * @param index Numeric argument index.
     * @param checker Single-file type checker.
     *
     * @returns Whether the numeric value is in a supported timeout position.
     */
    private static isNumericTimeoutPosition(
        call: ts.CallExpression,
        index: number,
        checker: ts.TypeChecker,
    ): boolean {
        if (index === 1) {
            return call.arguments.length === 3
                && KnownDifferenceRegistryAssertions.isCallableArgument(call.arguments[2], checker);
        }
        if (index === 2) {
            return call.arguments.length === 3
                && KnownDifferenceRegistryAssertions.isCallableArgument(call.arguments[1], checker);
        }
        if (index === 3) {
            return call.arguments.length === 4
                && !KnownDifferenceRegistryAssertions.isCallableArgument(call.arguments[1], checker)
                && KnownDifferenceRegistryAssertions.isCallableArgument(call.arguments[2], checker);
        }
        return false;
    }

    /**
     * Applies literal options in source order so later properties and spreads override earlier values.
     *
     * @param options Options object literal.
     * @param checker Single-file type checker.
     * @param values Effective option values collected so far.
     *
     * @returns Whether every option was statically resolvable and non-dynamic.
     */
    private static applyLiteralOptions(
        options: ts.ObjectLiteralExpression,
        checker: ts.TypeChecker,
        values: Map<string, boolean | undefined>,
    ): boolean {
        for (const property of options.properties) {
            if (ts.isSpreadAssignment(property)) {
                const spread = KnownDifferenceRegistryAssertions.resolveOptionsObject(property.expression, checker);
                if (!spread || !KnownDifferenceRegistryAssertions.applyLiteralOptions(spread, checker, values)) {
                    return false;
                }
                continue;
            }
            if (ts.isGetAccessorDeclaration(property) || ts.isSetAccessorDeclaration(property)
                || ts.isMethodDeclaration(property)) {
                const name = KnownDifferenceRegistryAssertions.optionsPropertyName(property.name);
                if (name === null || CONDITIONAL_OPTIONS.includes(name)) {
                    return false;
                }
                continue;
            }
            if (ts.isShorthandPropertyAssignment(property)) {
                if (CONDITIONAL_OPTIONS.includes(property.name.text)) {
                    return false;
                }
                continue;
            }
            if (!ts.isPropertyAssignment(property)) {
                continue;
            }
            const name = KnownDifferenceRegistryAssertions.optionsPropertyName(property.name);
            if (name === null) {
                return false;
            }
            if (name === VitestModifier.Fails || CONDITIONAL_OPTIONS.includes(name)) {
                values.set(name, KnownDifferenceRegistryAssertions.staticBoolean(property.initializer));
            }
        }
        return true;
    }

    /**
     * Resolves identifier, literal, and computed-literal option property names.
     *
     * @param name Option property name.
     *
     * @returns Static property name, or null when it cannot be resolved.
     */
    private static optionsPropertyName(name: ts.PropertyName): string | null {
        if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) {
            return name.text;
        }
        if (ts.isComputedPropertyName(name)) {
            const expression = KnownDifferenceRegistryAssertions.unwrapExpression(name.expression);
            if (ts.isStringLiteralLike(expression)) {
                return expression.text;
            }
        }
        return null;
    }

    /**
     * Resolves an object literal directly or through a local variable initializer.
     *
     * @param expression Candidate options expression.
     * @param checker Single-file type checker.
     *
     * @returns Options object literal, when statically detectable.
     */
    private static resolveOptionsObject(
        expression: ts.Expression,
        checker: ts.TypeChecker,
    ): ts.ObjectLiteralExpression | null {
        const resolved = KnownDifferenceRegistryAssertions.resolveInitializer(expression, checker);
        return ts.isObjectLiteralExpression(resolved) ? resolved : null;
    }

    /**
     * Requires a callable test implementation in any documented callback position.
     *
     * @param call Test call expression.
     * @param checker Single-file type checker.
     *
     * @returns Whether an executable callback is present.
     */
    private static hasExecutableCallback(call: ts.CallExpression, checker: ts.TypeChecker): boolean {
        return call.arguments.slice(1).some((argument) => (
            KnownDifferenceRegistryAssertions.isCallableArgument(argument, checker)
        ));
    }

    /**
     * Checks whether an argument is callable rather than an options value.
     *
     * @param argument Test or suite argument.
     * @param checker Single-file type checker.
     *
     * @returns Whether the argument has an executable call signature.
     */
    private static isCallableArgument(argument: ts.Expression, checker: ts.TypeChecker): boolean {
        const unwrapped = KnownDifferenceRegistryAssertions.unwrapExpression(argument);
        return ts.isArrowFunction(unwrapped) || ts.isFunctionExpression(unwrapped)
            || checker.getTypeAtLocation(argument).getCallSignatures().length > 0;
    }

    /**
     * Checks whether Vitest reaches a node while it collects the file.
     *
     * @param node Test declaration, or a reference to the function that contains it.
     * @param checker Single-file type checker.
     * @param visited Functions that are already being checked, which stops recursion.
     *
     * @returns Whether every enclosing suite, branch, and function is executed.
     */
    private static isExecutedSite(
        node: ts.Node,
        checker: ts.TypeChecker,
        visited: ReadonlySet<ts.Node>,
    ): boolean {
        if (KnownDifferenceRegistryAssertions.hasInactiveSuite(node, checker)
            || KnownDifferenceRegistryAssertions.hasInactiveContext(node, checker)) {
            return false;
        }
        for (let { parent } = node; parent; parent = parent.parent) {
            if (ts.isFunctionLike(parent)
                && !KnownDifferenceRegistryAssertions.isExecutedFunction(parent, checker, visited)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Checks whether a function runs during collection. An unknown caller does not count as evidence.
     *
     * @param node Function that contains a test declaration.
     * @param checker Single-file type checker.
     * @param visited Functions that are already being checked.
     *
     * @returns Whether a known call executes the function.
     */
    private static isExecutedFunction(
        node: ts.SignatureDeclaration,
        checker: ts.TypeChecker,
        visited: ReadonlySet<ts.Node>,
    ): boolean {
        if (visited.has(node)) {
            return false;
        }
        const nextVisited = new Set([...visited, node]);
        if (ts.isFunctionDeclaration(node)) {
            return node.name !== undefined
                && KnownDifferenceRegistryAssertions.isExecutedBinding(node.name, checker, nextVisited);
        }
        if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) {
            return false;
        }
        let expression: ts.Node = node;
        while (ts.isParenthesizedExpression(expression.parent) || ts.isAsExpression(expression.parent)
            || ts.isSatisfiesExpression(expression.parent)) {
            expression = expression.parent;
        }
        const { parent } = expression;
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
            return KnownDifferenceRegistryAssertions.isExecutedBinding(parent.name, checker, nextVisited);
        }
        return KnownDifferenceRegistryAssertions.isExecutedReference(expression, checker);
    }

    /**
     * Checks whether any reference to a local function executes it.
     *
     * @param name Name in the function declaration.
     * @param checker Single-file type checker.
     * @param visited Functions that are already being checked.
     *
     * @returns Whether an executed reference exists.
     */
    private static isExecutedBinding(
        name: ts.Identifier,
        checker: ts.TypeChecker,
        visited: ReadonlySet<ts.Node>,
    ): boolean {
        const symbol = checker.getSymbolAtLocation(name);
        const visit = (node: ts.Node): boolean => (
            ts.isIdentifier(node)
            && node !== name
            && node.text === name.text
            && checker.getSymbolAtLocation(node) === symbol
            && KnownDifferenceRegistryAssertions.isExecutedReference(node, checker)
            && KnownDifferenceRegistryAssertions.isExecutedSite(node, checker, visited)
        ) || (ts.forEachChild(node, visit) ?? false);
        return visit(name.getSourceFile());
    }

    /**
     * Checks whether the parent of a function expression or reference calls the function.
     *
     * Known callers are a direct call, a suite declaration, and an array iterator. A test callback is not a known
     * caller, because Vitest does not collect tests that are declared in a running test.
     *
     * @param expression Function expression, or identifier that refers to a function.
     * @param checker Single-file type checker.
     *
     * @returns Whether the function is called.
     */
    private static isExecutedReference(expression: ts.Node, checker: ts.TypeChecker): boolean {
        const { parent } = expression;
        if (!ts.isCallExpression(parent)) {
            return false;
        }
        if (parent.expression === expression) {
            return true;
        }
        const declaration = KnownDifferenceRegistryAssertions.resolveDeclaration(parent.expression, checker);
        if (declaration) {
            return KnownDifferenceRegistryAssertions.isSuiteApi(declaration);
        }
        return parent.arguments[0] === expression
            && ts.isPropertyAccessExpression(parent.expression)
            && ARRAY_ITERATORS.includes(parent.expression.name.text)
            && !KnownDifferenceRegistryAssertions.isEmptyArray(parent.expression.expression, checker);
    }

    /**
     * Checks whether a declaration target is a Vitest test function.
     *
     * @param declaration Resolved declaration target.
     *
     * @returns Whether the target declares a test.
     */
    private static isTestApi(declaration: ResolvedDeclaration): boolean {
        return declaration.apiName === VitestApi.It || declaration.apiName === VitestApi.Test;
    }

    /**
     * Checks whether a declaration target is a Vitest suite function.
     *
     * @param declaration Resolved declaration target.
     *
     * @returns Whether the target declares a suite.
     */
    private static isSuiteApi(declaration: ResolvedDeclaration): boolean {
        return declaration.apiName === VitestApi.Describe || declaration.apiName === VitestApi.Suite;
    }

    /**
     * Checks whether an expression is an array literal without elements, directly or through a local variable.
     *
     * @param expression Candidate array expression.
     * @param checker Single-file type checker.
     *
     * @returns Whether the array is known to be empty.
     */
    private static isEmptyArray(expression: ts.Expression, checker: ts.TypeChecker): boolean {
        const array = KnownDifferenceRegistryAssertions.resolveInitializer(expression, checker);
        return ts.isArrayLiteralExpression(array) && array.elements.length === 0;
    }

    /**
     * Follows local variables to their initializer.
     *
     * @param expression Expression to resolve.
     * @param checker Single-file type checker.
     *
     * @returns Initializer expression, or the unwrapped expression when it is not a local variable.
     */
    private static resolveInitializer(expression: ts.Expression, checker: ts.TypeChecker): ts.Expression {
        let current = KnownDifferenceRegistryAssertions.unwrapExpression(expression);
        const visited = new Set<ts.Node>();
        while (ts.isIdentifier(current) && !visited.has(current)) {
            visited.add(current);
            const initializer: ts.Expression | undefined = checker.getSymbolAtLocation(current)
                ?.declarations?.find(ts.isVariableDeclaration)?.initializer;
            if (!initializer) {
                break;
            }
            current = KnownDifferenceRegistryAssertions.unwrapExpression(initializer);
        }
        return current;
    }

    /**
     * Rejects declarations in branches that are obvious from syntax never to execute.
     *
     * @param node Test call expression.
     * @param checker Single-file type checker.
     *
     * @returns Whether an ancestor statically prevents execution.
     */
    private static hasInactiveContext(node: ts.Node, checker: ts.TypeChecker): boolean {
        for (let child = node, { parent } = node; parent; child = parent, parent = parent.parent) {
            if (ts.isBlock(parent) || ts.isSourceFile(parent)) {
                const statementIndex = parent.statements.findIndex((statement) => statement === child);
                const terminated = statementIndex > 0
                    && parent.statements.slice(0, statementIndex).some((statement) => (
                        ts.isReturnStatement(statement) || ts.isThrowStatement(statement)
                    ));
                if (terminated) {
                    return true;
                }
            }
            if (ts.isIfStatement(parent)) {
                const condition = KnownDifferenceRegistryAssertions.staticBoolean(parent.expression);
                if ((child === parent.thenStatement && condition === false)
                    || (child === parent.elseStatement && condition === true)) {
                    return true;
                }
            }
            if (ts.isConditionalExpression(parent)) {
                const condition = KnownDifferenceRegistryAssertions.staticBoolean(parent.condition);
                if ((child === parent.whenTrue && condition === false)
                    || (child === parent.whenFalse && condition === true)) {
                    return true;
                }
            }
            if (ts.isBinaryExpression(parent) && child === parent.right) {
                const left = KnownDifferenceRegistryAssertions.staticBoolean(parent.left);
                if ((parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && left === false)
                    || (parent.operatorToken.kind === ts.SyntaxKind.BarBarToken && left === true)) {
                    return true;
                }
            }
            if (ts.isForOfStatement(parent) && child === parent.statement
                && KnownDifferenceRegistryAssertions.isEmptyArray(parent.expression, checker)) {
                return true;
            }
            if (ts.isWhileStatement(parent) && child === parent.statement
                && KnownDifferenceRegistryAssertions.staticBoolean(parent.expression) === false) {
                return true;
            }
            if (ts.isForStatement(parent) && child === parent.statement && parent.condition
                && KnownDifferenceRegistryAssertions.staticBoolean(parent.condition) === false) {
                return true;
            }
        }
        return false;
    }

    /**
     * Checks whether a test is nested in a suite that cannot run actively.
     *
     * @param node Test call expression.
     * @param checker Single-file type checker.
     *
     * @returns Whether an enclosing suite is skipped, conditional, or otherwise inactive.
     */
    private static hasInactiveSuite(node: ts.Node, checker: ts.TypeChecker): boolean {
        for (let { parent } = node; parent; parent = parent.parent) {
            if (!ts.isCallExpression(parent)) {
                continue;
            }
            const declaration = KnownDifferenceRegistryAssertions.resolveDeclaration(parent.expression, checker);
            if (declaration && KnownDifferenceRegistryAssertions.isSuiteApi(declaration)) {
                if (KnownDifferenceRegistryAssertions.modifiersKind(declaration.modifiers, checker)
                    === TestDeclarationKind.Inactive
                    || KnownDifferenceRegistryAssertions.optionsKind(parent, checker)
                        === TestDeclarationKind.Inactive) {
                    return true;
                }
                continue;
            }
            const chain = KnownDifferenceRegistryAssertions.testCallChain(parent.expression);
            if (chain && SUITE_NAMES.includes(chain.root.text)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Resolves a declaration target to a directly imported Vitest API.
     *
     * @param expression Call target expression.
     * @param checker Single-file type checker.
     *
     * @returns Imported API name and modifiers, or null for another binding.
     */
    private static resolveDeclaration(
        expression: ts.Expression,
        checker: ts.TypeChecker,
    ): ResolvedDeclaration | null {
        const chain = KnownDifferenceRegistryAssertions.testCallChain(expression);
        if (!chain) {
            return null;
        }
        const importedName = KnownDifferenceRegistryAssertions.vitestImportName(chain.root, checker);
        if (importedName === null) {
            return null;
        }
        if (importedName === '*') {
            const [api, ...modifiers] = chain.modifiers;
            return api ? { apiName: api.name, modifiers } : null;
        }
        return { apiName: importedName, modifiers: chain.modifiers };
    }

    /**
     * Gets the exported Vitest name for a direct named or namespace import binding.
     *
     * @param identifier Local binding identifier.
     * @param checker Single-file type checker.
     *
     * @returns Exported name, namespace marker, or null for shadowed and non-Vitest bindings.
     */
    private static vitestImportName(identifier: ts.Identifier, checker: ts.TypeChecker): string | null {
        const declarations = checker.getSymbolAtLocation(identifier)?.declarations ?? [];
        if (declarations.length !== 1) {
            return null;
        }
        const declaration = declarations[0];
        let importDeclaration: ts.Node;
        let importedName: string;
        if (ts.isImportSpecifier(declaration)) {
            importDeclaration = declaration.parent.parent.parent;
            importedName = declaration.propertyName?.text ?? declaration.name.text;
            if (declaration.isTypeOnly) {
                return null;
            }
        } else if (ts.isNamespaceImport(declaration)) {
            importDeclaration = declaration.parent.parent;
            importedName = '*';
        } else {
            return null;
        }
        if (!ts.isImportDeclaration(importDeclaration)
            || importDeclaration.importClause?.isTypeOnly
            || !ts.isStringLiteral(importDeclaration.moduleSpecifier)
            || importDeclaration.moduleSpecifier.text !== 'vitest') {
            return null;
        }
        return importedName;
    }

    /**
     * Flattens identifiers, property access, and modifier calls in a Vitest call target.
     *
     * @param expression Call target expression.
     *
     * @returns Root identifier and ordered modifiers, or null for another call shape.
     */
    private static testCallChain(expression: ts.Expression): TestCallChain | null {
        const modifierCall = ts.isCallExpression(expression) ? expression : undefined;
        const target = modifierCall?.expression ?? expression;
        if (ts.isIdentifier(target)) {
            return { root: target, modifiers: [] };
        }
        if (ts.isPropertyAccessExpression(target)) {
            const parent = KnownDifferenceRegistryAssertions.testCallChain(target.expression);
            if (parent) {
                return {
                    root: parent.root,
                    modifiers: [...parent.modifiers, { name: target.name.text, call: modifierCall }],
                };
            }
        }
        return null;
    }

    /**
     * Evaluates literal truthiness used by conditional execution and Vitest options.
     *
     * @param expression Condition or option value.
     *
     * @returns Static boolean value, or undefined when it is not detectable.
     */
    private static staticBoolean(expression: ts.Expression): boolean | undefined {
        const unwrapped = KnownDifferenceRegistryAssertions.unwrapExpression(expression);
        if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) {
            return true;
        }
        if (unwrapped.kind === ts.SyntaxKind.FalseKeyword || unwrapped.kind === ts.SyntaxKind.NullKeyword) {
            return false;
        }
        if (ts.isIdentifier(unwrapped) && unwrapped.text === 'undefined') {
            return false;
        }
        if (ts.isNumericLiteral(unwrapped)) {
            return Number(unwrapped.text) !== 0;
        }
        if (ts.isBigIntLiteral(unwrapped)) {
            return unwrapped.text !== '0n';
        }
        if (ts.isStringLiteralLike(unwrapped)) {
            return unwrapped.text.length > 0;
        }
        if (ts.isObjectLiteralExpression(unwrapped) || ts.isArrayLiteralExpression(unwrapped)
            || ts.isArrowFunction(unwrapped) || ts.isFunctionExpression(unwrapped)
            || ts.isClassExpression(unwrapped)) {
            return true;
        }
        if (ts.isVoidExpression(unwrapped)) {
            return false;
        }
        if (ts.isPrefixUnaryExpression(unwrapped)) {
            if (unwrapped.operator === ts.SyntaxKind.ExclamationToken) {
                const operand = KnownDifferenceRegistryAssertions.staticBoolean(unwrapped.operand);
                return operand === undefined ? undefined : !operand;
            }
        }
        return undefined;
    }

    /**
     * Removes compile-only wrappers without evaluating runtime expressions.
     *
     * @param expression Expression to unwrap.
     *
     * @returns Underlying runtime expression.
     */
    private static unwrapExpression(expression: ts.Expression): ts.Expression {
        let current = expression;
        while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)
            || ts.isSatisfiesExpression(current) || ts.isTypeAssertionExpression(current)
            || ts.isNonNullExpression(current)) {
            current = current.expression;
        }
        return current;
    }

    /**
     * Matches complete changelog bullets with an optional bullet prefix in the pointer.
     *
     * @param source Changelog source text.
     * @param evidence Expected bullet text.
     *
     * @returns Whether the complete bullet exists.
     */
    private static hasChangelogBullet(source: string, evidence: string): boolean {
        const expected = evidence.trim();
        let fence: { marker: string; length: number } | null = null;
        return source.split(/\r?\n/).some((line) => {
            const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
            if (fence) {
                const closing = /^ {0,3}(`+|~+)[\t ]*$/.exec(line);
                if (closing && closing[1][0] === fence.marker && closing[1].length >= fence.length) {
                    fence = null;
                }
                return false;
            }
            if (fenceMarker) {
                fence = { marker: fenceMarker[1][0], length: fenceMarker[1].length };
                return false;
            }
            const bullet = /^ {0,3}[-*+][\t ]+(.*)$/.exec(line);
            return bullet !== null && (bullet[1] === expected || line.trim() === expected);
        });
    }

    /**
     * Splits a file pointer from its optional text fragment.
     *
     * @param pointer File pointer.
     *
     * @returns File path and optional text.
     */
    private static splitPointer(pointer: string): [string, string?] {
        const separator = pointer.indexOf('#');
        return separator === -1
            ? [pointer]
            : [pointer.slice(0, separator), pointer.slice(separator + 1)];
    }

    /**
     * Resolves a registry reference without allowing package-root escapes.
     *
     * @param packageRoot AGTree package root.
     * @param reference Relative reference path.
     *
     * @returns Confined absolute path.
     */
    private static resolveInside(packageRoot: string, reference: string): string {
        if (!reference || path.isAbsolute(reference)) {
            throw new Error(`Registry reference path must be relative: ${reference}`);
        }
        const root = realpathSync(path.resolve(packageRoot));
        const resolved = realpathSync(path.resolve(root, reference));
        const relative = path.relative(root, resolved);
        if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            throw new Error(`Registry reference escapes the package root through a symlink: ${reference}`);
        }
        return resolved;
    }
}
