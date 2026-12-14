#!/usr/bin/env node
/**
 * @file Imports one package entry point and records a structured failure for
 * the dependency-floor release check. The parent runs this source with
 * `node --input-type=module -e` so package resolution starts at the temporary
 * consumer project rather than at this file.
 */

import fs from 'node:fs';
import process from 'node:process';

const [specifier] = process.argv.slice(1);
const resultPath = process.env.DEPENDENCY_FLOORS_RESULT_PATH;

try {
    await import(specifier);
} catch (error) {
    const value = error instanceof Error ? error : new Error(String(error));
    const code = 'code' in value && typeof value.code === 'string' ? value.code : undefined;

    if (resultPath) {
        fs.writeFileSync(resultPath, JSON.stringify({
            name: value.name,
            code,
            message: value.message,
            stack: value.stack,
        }));
    }

    process.exitCode = 1;
}
