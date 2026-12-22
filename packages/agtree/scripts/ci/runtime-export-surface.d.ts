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
export declare function runtimeKind(value: unknown): string;

/**
 * Collects runtime names, kinds, and inherited class members from one entry.
 *
 * @param moduleNamespace Imported entry namespace.
 *
 * @returns Runtime entry surface.
 */
export declare function collectRuntimeEntry(
    moduleNamespace: Record<string, unknown>,
): Record<string, RuntimeExportSurface>;
