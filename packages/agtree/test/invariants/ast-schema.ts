/**
 * @file Shape checks that are derived from `src/ast/schema.ts`, the planned AST of 6.0.0.
 */

import type { LimitErrorInfo, OperatorPlace, SyntaxErrorInfo } from '../../contract';
import { AST_SCHEMA, FieldKind } from '../../src/ast/schema';
import type { ContractNodeType, SchemaField } from '../api/contract-model';

import type { NODE_SIGNATURES } from './node-signatures';

/**
 * Description of a node type, without the literal types of the data.
 */
interface SchemaNodeType extends ContractNodeType {
    /**
     * Whether its location can have the length 0.
     */
    canBeEmpty: boolean;
}

/**
 * Result of `typeof` for each field of an object without nodes.
 */
type FieldTypes<T> = {
    readonly [K in keyof T]:
    T[K] extends string ? 'string' : T[K] extends number ? 'number' : T[K] extends boolean ? 'boolean' : never;
};

/**
 * Fields of a syntax error, with the type of each.
 */
const ERROR_FIELDS: FieldTypes<SyntaxErrorInfo> = {
    code: 'string',
    message: 'string',
    start: 'number',
    end: 'number',
};

/**
 * Fields of the error of an exceeded limit, with the type of each.
 */
const LIMIT_ERROR_FIELDS: FieldTypes<LimitErrorInfo> = {
    ...ERROR_FIELDS,
    limit: 'string',
    max: 'number',
    actual: 'number',
};

/**
 * Fields of the place of an operator, with the type of each.
 */
const PLACE_FIELDS: FieldTypes<OperatorPlace> = {
    offset: 'number',
    order: 'number',
    spaceBefore: 'boolean',
    spaceAfter: 'boolean',
};

/**
 * The schema by node type.
 */
export const SCHEMA: Readonly<Record<string, SchemaNodeType>> = AST_SCHEMA;

/**
 * Catalog of key signatures, in the format of `NODE_SIGNATURES`. The new AST has one signature per node type.
 */
export const SCHEMA_SIGNATURES: typeof NODE_SIGNATURES = Object.fromEntries(
    Object.entries(SCHEMA).map(([type, { fields }]) => [type, [['type', ...Object.keys(fields)]]]),
);

/**
 * Compares single nodes with the schema.
 */
export class AstSchema {
    /**
     * Checks the keys of one node and the values of its fields. It does not check the nodes below it.
     *
     * @param node Node to check.
     *
     * @returns Differences, empty for a node with the planned shape.
     */
    public static checkNode(node: Readonly<Record<string, unknown>>): string[] {
        const type = String(node.type);
        const declared = Object.hasOwn(SCHEMA, type) ? SCHEMA[type] : null;
        if (!declared) {
            return [`${type}: no such node type`];
        }
        const optional = ['start', 'end', ...(declared.isRule ? ['raws'] : [])];
        const keys = Object.keys(node).filter((key) => !optional.includes(key));
        const [expected] = SCHEMA_SIGNATURES[type];
        if (keys.join() !== expected.join()) {
            return [`${type}: ${keys.join()} instead of ${expected.join()}`];
        }
        const differences = Object.entries(declared.fields)
            .filter(([name, field]) => !AstSchema.matches(node[name], field))
            .map(([name]) => `${type}.${name}: ${JSON.stringify(node[name])}`);
        if (!declared.canBeEmpty && node.start !== undefined && node.start === node.end) {
            differences.push(`${type}: empty location`);
        }
        return differences;
    }

    /**
     * Compares the value of a field with its description.
     *
     * @param value Value of the field.
     * @param field Description of the field.
     *
     * @returns Whether the value is allowed.
     */
    private static matches(value: unknown, field: SchemaField): boolean {
        if (value === null) {
            return field.nullable === true;
        }
        switch (field.kind) {
            case FieldKind.String:
                return typeof value === 'string' && (!field.values || field.values.includes(value));
            case FieldKind.Boolean:
                return typeof value === 'boolean';
            case FieldKind.Number:
                return typeof value === 'number';
            case FieldKind.List:
                return Array.isArray(value)
                    && Array.from(value).every((item) => AstSchema.isNodeOf(item, field));
            case FieldKind.Node:
                return AstSchema.isNodeOf(value, field);
            case FieldKind.Error:
                return !AstSchema.isLimitError(value) && AstSchema.hasFields(value, ERROR_FIELDS);
            case FieldKind.RuleError:
                return AstSchema.hasFields(value, AstSchema.isLimitError(value) ? LIMIT_ERROR_FIELDS : ERROR_FIELDS);
            case FieldKind.Place:
                return AstSchema.hasFields(value, PLACE_FIELDS);
            default:
                return field.kind satisfies never;
        }
    }

    /**
     * Checks whether an error reports an exceeded limit.
     *
     * @param error Error of a node.
     *
     * @returns Whether its code is `LimitExceeded`.
     */
    private static isLimitError(error: unknown): boolean {
        return (error as Partial<LimitErrorInfo> | undefined)?.code === 'LimitExceeded';
    }

    /**
     * Compares the fields of plain data with their names and types.
     *
     * @param value Data to check.
     * @param fields Types of the fields by name, in order.
     *
     * @returns Whether the data has exactly these fields.
     */
    private static hasFields(value: unknown, fields: Readonly<Record<string, string>>): boolean {
        const describe = (entries: [string, string][]): string => entries.map((entry) => entry.join(':')).join();
        const types = Object.entries(value ?? {}).map(([name, part]): [string, string] => [name, typeof part]);
        return describe(types) === describe(Object.entries(fields));
    }

    /**
     * Checks the type of a node in a field.
     *
     * @param value Value of the field, or an item of its list.
     * @param field Description of the field.
     *
     * @returns Whether the field can hold the node.
     */
    private static isNodeOf(value: unknown, field: SchemaField): boolean {
        const node = value as Readonly<Record<string, unknown>> | null | undefined;
        return (field.types ?? []).includes(String(node?.type))
            && (node?.type !== 'Raw' || (field.rawKinds ?? []).includes(String(node.kind)));
    }
}
