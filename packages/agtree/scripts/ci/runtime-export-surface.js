/**
 * Returns the runtime export kind used by the contract snapshot.
 *
 * @param value Exported value.
 *
 * @returns Stable runtime kind.
 */
export function runtimeKind(value) {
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
function isNativeConstructor(constructor) {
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
function collectClassMembers(constructor) {
    const staticMembers = new Set();
    const instanceMembers = new Set();
    let nativeBase;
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
export function collectRuntimeEntry(moduleNamespace) {
    const entry = {};
    for (const name of Object.keys(moduleNamespace).sort()) {
        const value = moduleNamespace[name];
        const kind = runtimeKind(value);
        if (kind === 'class') {
            entry[name] = {
                kind,
                ...collectClassMembers(value),
            };
        } else if (kind === 'object') {
            const keys = Object.keys(value).sort();
            entry[name] = { kind, keys: keys.length <= 40 ? keys : `${keys.length} keys` };
        } else {
            entry[name] = { kind };
        }
    }
    return entry;
}
