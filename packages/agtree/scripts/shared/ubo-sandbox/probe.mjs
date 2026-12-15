import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

const probes = [];

/**
 * Records whether one operation is refused.
 *
 * @param {string} name Public probe name.
 * @param {() => unknown} operation Operation that must be refused.
 * @returns {Promise<void>} Resolves after recording the result.
 */
const probe = async (name, operation) => {
    try {
        const result = await operation();
        if (result?.error) {
            throw result.error;
        }
        probes.push({ name, refused: false });
    } catch (error) {
        probes.push({
            name,
            refused: true,
            code: error?.code ?? error?.constructor?.name ?? 'Error',
        });
    }
};

await probe('network', () => fetch('https://example.com', {
    signal: AbortSignal.timeout(2000),
}));
await probe('write', () => writeFileSync(new URL('./forbidden-write.tmp', import.meta.url), 'refused'));
await probe('child-process', () => spawnSync(process.execPath, ['--version']));
await probe('worker', () => {
    const worker = new Worker(new URL('./child.mjs', import.meta.url));
    return worker.terminate();
});
await probe('eval', () => eval('0'));
await probe('outside-read', () => readFileSync('/etc/hosts'));
await probe('environment', () => {
    const allowed = new Set(['PATH', 'LANG']);
    const visible = Object.keys(process.env).filter((name) => !allowed.has(name));
    if (visible.length > 0) {
        throw new Error(`Visible environment variables: ${visible.length}`);
    }
    return process.env;
});

for (const result of probes) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
}
const passed = probes.every((result) => result.refused);
process.stdout.write(`${JSON.stringify({ kind: 'footer', passed })}\n`);
process.exitCode = passed ? 0 : 1;
