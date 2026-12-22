import { existsSync } from 'node:fs';
import path from 'node:path';

import { OperationStatus } from '../../shared/status';

/**
 * Built AGTree entry point that the differential commands compare.
 */
export interface BuiltEntryPoint {
    /**
     * Path of the entry point.
     */
    readonly distPath: string;

    /**
     * Result of the command when the package is not built.
     */
    readonly failure?: {
        readonly status: OperationStatus.InfraUnavailable;
        readonly reason: string;
    };
}

/**
 * Finds the built AGTree package.
 */
export class BuiltPackage {
    /**
     * Finds the entry point of the built package.
     *
     * @param packageRoot AGTree package root.
     * @param distPath Entry point that replaces the default one.
     *
     * @returns Entry point path, and the failure when the file does not exist.
     */
    public static entryPoint(
        packageRoot: string,
        distPath: string = path.join(packageRoot, 'dist', 'index.js'),
    ): BuiltEntryPoint {
        return existsSync(distPath) ? { distPath } : {
            distPath,
            failure: {
                status: OperationStatus.InfraUnavailable,
                reason: 'Build the AGTree package before the differential command',
            },
        };
    }
}
