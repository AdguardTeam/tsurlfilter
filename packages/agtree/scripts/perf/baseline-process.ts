import { execFileSync } from 'node:child_process';

const PROCESS_TIMEOUT_MS = 30 * 60 * 1000;
const PROCESS_MAX_BUFFER_BYTES = 16 * 1024 * 1024;

/**
 * Synchronous command runner used by Git and build adapters.
 */
export interface BaselineProcessAdapter {
    /**
     * Runs one command without a shell.
     *
     * @param command Executable name.
     * @param args Exact command arguments.
     * @param cwd Command working directory.
     *
     * @returns Standard output text.
     */
    run: (command: string, args: string[], cwd: string) => string;
}

/**
 * Node process adapter that never invokes a shell.
 */
export class NodeBaselineProcessAdapter implements BaselineProcessAdapter {
    /**
     * Runs one process and returns its standard output.
     *
     * @param command Executable name.
     * @param args Exact command arguments.
     * @param cwd Command working directory.
     *
     * @returns Standard output text.
     */
    // eslint-disable-next-line class-methods-use-this -- This method implements the injectable process interface.
    public run(command: string, args: string[], cwd: string): string {
        return execFileSync(command, args, {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'inherit'],
            timeout: PROCESS_TIMEOUT_MS,
            maxBuffer: PROCESS_MAX_BUFFER_BYTES,
            killSignal: 'SIGTERM',
        });
    }
}
