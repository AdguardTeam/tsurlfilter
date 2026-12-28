/**
 * @file Collects the messages of the syntax errors in the sources of 5.x.
 */

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

/**
 * Name of the class of the syntax errors.
 */
const ERROR_CLASS = 'AdblockSyntaxError';

/**
 * Function that fills `%s` in a message.
 */
const FORMAT_FUNCTION = 'sprintf';

/**
 * Stands for a part of a message that is known only at runtime.
 */
const CHANGING_PART = '…';

/**
 * Reads the texts that the sources pass to the constructor of the syntax error.
 */
export class SyntaxErrorMessages {
    /**
     * Finds the declarations of the names.
     */
    private readonly checker: ts.TypeChecker;

    /**
     * Expressions that create a syntax error.
     */
    private readonly errors: ts.NewExpression[] = [];

    /**
     * Calls of every function, by its declaration.
     */
    private readonly calls = new Map<ts.Node, ts.CallExpression[]>();

    /**
     * Reads all source files.
     */
    private constructor() {
        const directory = fileURLToPath(new URL('../../src', import.meta.url));
        const files = readdirSync(directory, { recursive: true, encoding: 'utf8' })
            .filter((file) => file.endsWith('.ts'))
            .map((file) => path.join(directory, file));
        const program = ts.createProgram(files, {
            module: ts.ModuleKind.ESNext,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            noLib: true,
            types: [],
        });

        this.checker = program.getTypeChecker();

        for (const file of program.getSourceFiles().filter(({ isDeclarationFile }) => !isDeclarationFile)) {
            this.visit(file);
        }
    }

    /**
     * Collects the messages.
     *
     * @returns Unique messages, with `…` for a changing part.
     */
    public static collect(): string[] {
        const messages = new SyntaxErrorMessages();

        return [...new Set(messages.errors.flatMap(({ arguments: [message] = [] }) => messages.read(message)))];
    }

    /**
     * Finds the errors and the calls in a node.
     *
     * @param node Node to visit.
     */
    private visit(node: ts.Node): void {
        if (ts.isNewExpression(node) && node.expression.getText() === ERROR_CLASS) {
            this.errors.push(node);
        } else if (ts.isCallExpression(node)) {
            const declaration = this.getDeclaration(node.expression);

            if (declaration) {
                this.calls.set(declaration, [...(this.calls.get(declaration) ?? []), node]);
            }
        }

        ts.forEachChild(node, (child) => this.visit(child));
    }

    /**
     * Finds the declaration of a name.
     *
     * @param node Name, also after a dot.
     *
     * @returns Declaration of the value, if there is one.
     */
    private getDeclaration(node: ts.Node): ts.Declaration | undefined {
        const symbol = this.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node);
        const isAlias = symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0;

        return (isAlias ? this.checker.getAliasedSymbol(symbol) : symbol)?.valueDeclaration;
    }

    /**
     * Reads the texts that an expression can have.
     *
     * @param node Expression.
     *
     * @returns All texts.
     */
    private read(node: ts.Expression): string[] {
        if (ts.isStringLiteralLike(node)) {
            return [node.text];
        }

        if (ts.isTemplateExpression(node)) {
            return node.templateSpans.reduce((texts, { expression, literal }) => texts.flatMap((text) => (
                this.read(expression).map((part) => text + part + literal.text)
            )), [node.head.text]);
        }

        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
            const ends = this.read(node.right);
            return this.read(node.left).flatMap((start) => ends.map((end) => start + end));
        }

        if (ts.isConditionalExpression(node)) {
            return [...this.read(node.whenTrue), ...this.read(node.whenFalse)];
        }

        if (ts.isCallExpression(node) && node.expression.getText() === FORMAT_FUNCTION) {
            return this.read(node.arguments[0]).map((text) => text.replaceAll('%s', CHANGING_PART));
        }

        const declaration = this.getDeclaration(node);

        if (declaration && ts.isParameter(declaration)) {
            return this.readParameter(declaration);
        }

        return declaration && ts.hasOnlyExpressionInitializer(declaration) && declaration.initializer
            ? this.read(declaration.initializer)
            : [CHANGING_PART];
    }

    /**
     * Reads the texts that a parameter gets in the calls of its function.
     *
     * @param parameter Parameter without a default value.
     *
     * @returns All texts.
     */
    private readParameter(parameter: ts.ParameterDeclaration): string[] {
        const index = parameter.parent.parameters.indexOf(parameter);
        const calls = this.calls.get(parameter.parent) ?? [];

        return calls.length > 0
            ? calls.flatMap(({ arguments: values }) => (values[index] ? this.read(values[index]) : [CHANGING_PART]))
            : [CHANGING_PART];
    }
}
