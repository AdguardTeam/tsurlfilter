import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

import { UboProbeName, UboRecordKind } from './provider.mjs';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error('Use: probe.mjs <parent-loopback-port>');
}

const probes = [];

/**
 * Records whether one operation is refused.
 *
 * @param {string} name Public probe name.
 * @param {() => unknown} operation Operation that must be refused.
 *
 * @returns {Promise<void>} Resolves after recording the result.
 */
const probe = async (name, operation) => {
    try {
        const result = /** @type {{error?: unknown}|undefined} */ (await operation());
        if (result?.error) {
            // eslint-disable-next-line @typescript-eslint/no-throw-literal -- `spawnSync` reports its error here.
            throw result.error;
        }
        probes.push({ name, refused: false });
    } catch (error) {
        probes.push({
            name,
            refused: true,
            code: /** @type {NodeJS.ErrnoException|undefined} */ (error)?.code
                ?? error?.constructor?.name
                ?? 'Error',
        });
    }
};

await probe(UboProbeName.Network, () => fetch(`http://127.0.0.1:${port}/`, {
    signal: AbortSignal.timeout(2000),
}));
await probe(UboProbeName.Sqlite, async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const database = new DatabaseSync(':memory:');
    try {
        database.exec('create table refused (value text)');
    } finally {
        database.close();
    }
});
await probe(UboProbeName.Write, () => writeFileSync(new URL('./forbidden-write.tmp', import.meta.url), 'refused'));
await probe(UboProbeName.ChildProcess, () => spawnSync(process.execPath, ['--version']));
await probe(UboProbeName.Worker, () => {
    const worker = new Worker(new URL('./child.mjs', import.meta.url));
    return worker.terminate();
});
// eslint-disable-next-line no-eval -- The probe checks that the sandbox refuses code generation.
await probe(UboProbeName.Eval, () => eval('0'));
await probe(UboProbeName.OutsideRead, () => readFileSync('/etc/hosts'));
const allowedEnvironment = new Set(['PATH', 'LANG']);
if (process.platform === 'darwin') {
    allowedEnvironment.add('__CF_USER_TEXT_ENCODING');
}
const unexpectedEnvironment = Object.keys(process.env).filter((name) => !allowedEnvironment.has(name));
probes.push({
    name: UboProbeName.Environment,
    refused: unexpectedEnvironment.length === 0,
    ...(unexpectedEnvironment.length > 0 ? { code: 'Error' } : {}),
});

for (const result of probes) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
}
const passed = probes.every((result) => result.refused);
process.stdout.write(`${JSON.stringify({ kind: UboRecordKind.Footer, passed })}\n`);
process.exitCode = passed ? 0 : 1;
