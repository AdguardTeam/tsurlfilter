/**
 * @file Runtime export surface of a package entry. The package check copies
 * this file to an isolated project, so it must not import anything and may use
 * only the syntax that Node.js can strip.
 */

/**
 * Class constructor with an unknown signature.
 */
type ClassConstructor = abstract new (...args: never[]) => unknown;

/**
 * Runtime members of an exported class.
 */
export interface RuntimeClassSurface {
    /**
     * Export kind.
     */
    kind: 'class';

    /**
     * Public static members, including inherited members.
     */
    static: string[];

    /**
     * Public prototype members, including inherited members.
     */
    instance: string[];

    /**
     * Name of the native base class. Its members are not listed, because they
     * depend on the Node.js version.
     */
    nativeBase?: string;
}

/**
 * Runtime properties of an exported object.
 */
export interface RuntimeObjectSurface {
    /**
     * Export kind.
     */
    kind: 'object';

    /**
     * Sorted property names or a stable count for a large object.
     */
    keys: string[] | string;
}

/**
 * Runtime kind of another exported value.
 */
export interface RuntimeValueSurface {
    /**
     * Export kind.
     */
    kind: string;
}

/**
 * One exported value in the runtime surface snapshot.
 */
export type RuntimeExportSurface = RuntimeClassSurface | RuntimeObjectSurface | RuntimeValueSurface;

/**
 * Returns the runtime export kind used by the contract snapshot.
 *
 * @param value Exported value.
 *
 * @returns Stable runtime kind.
 */
export function runtimeKind(value: unknown): string {
    if (typeof value === 'function') {
        return /^class\s/.test(Function.prototype.toString.call(value)) ? 'class' : 'function';
    }
    if (value === null) {
        return 'null';
    }
    if (Array.isArray(value)) {
        return 'array';
    }
    return typeof value;
}

/**
 * Tells whether a constructor is built into the JavaScript runtime.
 *
 * @param constructor Class constructor.
 *
 * @returns True for native constructors, such as `Error`.
 */
function isNativeConstructor(constructor: ClassConstructor): boolean {
    return /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(constructor));
}

/**
 * Collects public static and prototype members through inheritance chains.
 * The members of a native base class depend on the Node.js version, so only
 * the name of that class is recorded.
 *
 * @param constructor Class constructor.
 *
 * @returns Sorted static and instance member names, and the native base class, if any.
 */
function collectClassMembers(constructor: ClassConstructor): Omit<RuntimeClassSurface, 'kind'> {
    const staticMembers = new Set<string>();
    const instanceMembers = new Set<string>();
    let nativeBase: ClassConstructor | undefined;
    for (
        let current = constructor;
        current && current !== Function.prototype && current !== Object.prototype;
        current = Object.getPrototypeOf(current)
    ) {
        if (isNativeConstructor(current)) {
            nativeBase = current;
            break;
        }
        for (const name of Object.getOwnPropertyNames(current)) {
            if (!['length', 'name', 'prototype'].includes(name)) {
                staticMembers.add(name);
            }
        }
    }
    for (
        let current = constructor.prototype;
        current && current !== Object.prototype && current !== nativeBase?.prototype;
        current = Object.getPrototypeOf(current)
    ) {
        for (const name of Object.getOwnPropertyNames(current)) {
            if (name !== 'constructor') {
                instanceMembers.add(name);
            }
        }
    }
    return {
        static: [...staticMembers].sort(),
        instance: [...instanceMembers].sort(),
        ...(nativeBase ? { nativeBase: nativeBase.name } : {}),
    };
}

/**
 * Collects runtime names, kinds, and inherited class members from one entry.
 *
 * @param moduleNamespace Imported entry namespace.
 *
 * @returns Runtime entry surface.
 */
export function collectRuntimeEntry(
    moduleNamespace: Record<string, unknown>,
): Record<string, RuntimeExportSurface> {
    const entry: Record<string, RuntimeExportSurface> = {};
    for (const name of Object.keys(moduleNamespace).sort()) {
        const value = moduleNamespace[name];
        const kind = runtimeKind(value);
        if (kind === 'class') {
            entry[name] = {
                kind,
                ...collectClassMembers(value as ClassConstructor),
            };
        } else if (kind === 'object') {
            const keys = Object.keys(value as object).sort();
            entry[name] = { kind, keys: keys.length <= 40 ? keys : `${keys.length} keys` };
        } else {
            entry[name] = { kind };
        }
    }
    return entry;
}
