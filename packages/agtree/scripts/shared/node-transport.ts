/* eslint-disable class-methods-use-this -- Network methods implement the injectable transport interface. */

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    type AcquisitionRequestOptions,
    type AcquisitionResponse,
    type AcquisitionTransport,
    type SparseCheckoutRequest,
} from './transport';
import { TransportUnavailableError } from './transport-error';

/**
 * Network and Git transport used only by explicit command entry points.
 */
export class NodeAcquisitionTransport implements AcquisitionTransport {
    /**
     * Downloads one URL with the caller's timeout.
     *
     * @param url Resource URL.
     * @param options Timeout and HTTP headers.
     *
     * @returns HTTP status and response bytes.
     */
    public async request(url: string, options: AcquisitionRequestOptions): Promise<AcquisitionResponse> {
        const response = await fetch(url, {
            headers: options.headers,
            signal: AbortSignal.timeout(options.timeoutMs),
        });
        return {
            status: response.status,
            body: Buffer.from(await response.arrayBuffer()),
        };
    }

    /**
     * Resolves one remote Git ref.
     *
     * @param url Repository URL.
     * @param ref Git ref.
     *
     * @returns Resolved commit SHA.
     */
    public async lsRemote(url: string, ref: 'HEAD'): Promise<string> {
        const output = NodeAcquisitionTransport.runGit(['ls-remote', url, ref]);
        const commit = output.trim().split(/\s+/)[0];
        if (!/^[0-9a-f]{40}$/.test(commit)) {
            throw new Error(`Unexpected git ls-remote output for ${url}`);
        }
        return commit;
    }

    /**
     * Lists the file paths of one commit without downloading the files.
     *
     * @param url Repository URL.
     * @param commit Exact commit.
     *
     * @returns Repository-relative paths.
     */
    public async listFiles(url: string, commit: string): Promise<string[]> {
        const directory = await mkdtemp(path.join(tmpdir(), 'agtree-list-files-'));
        try {
            NodeAcquisitionTransport.runGit(['init', '--quiet', '--bare', directory]);
            NodeAcquisitionTransport.runGit([
                '-C', directory, 'fetch', '--quiet', '--depth', '1', '--filter=blob:none', url, commit,
            ]);
            return NodeAcquisitionTransport.runGit(['-C', directory, 'ls-tree', '-r', '--name-only', '-z', commit])
                .split('\0')
                .filter((filePath) => filePath !== '');
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    }

    /**
     * Creates a blobless sparse checkout at an exact commit.
     *
     * @param request Checkout parameters.
     */
    public async sparseCheckout(request: SparseCheckoutRequest): Promise<void> {
        await rm(request.destination, { recursive: true, force: true });
        await mkdir(request.destination, { recursive: true });
        NodeAcquisitionTransport.runGit(['init', '--quiet', request.destination]);
        NodeAcquisitionTransport.runGit(['-C', request.destination, 'remote', 'add', 'origin', request.url]);
        NodeAcquisitionTransport.runGit(['-C', request.destination, 'sparse-checkout', 'init', '--no-cone']);
        NodeAcquisitionTransport.runGit(
            ['-C', request.destination, 'sparse-checkout', 'set', '--no-cone', '--stdin'],
            `${request.paths.join('\n')}\n`,
        );
        NodeAcquisitionTransport.runGit([
            '-C',
            request.destination,
            'fetch',
            '--depth',
            '1',
            '--filter=blob:none',
            'origin',
            request.commit,
        ]);
        NodeAcquisitionTransport.runGit(['-C', request.destination, 'checkout', '--detach', 'FETCH_HEAD']);
    }

    /**
     * Runs Git without a shell and enforces the acquisition timeout.
     *
     * @param args Git arguments.
     * @param input Optional standard input.
     *
     * @returns Standard output.
     *
     * @throws {TransportUnavailableError} If Git cannot run or returns a non-zero status.
     */
    private static runGit(args: string[], input?: string): string {
        const result = spawnSync('git', args, {
            encoding: 'utf8',
            input,
            timeout: 60_000,
            maxBuffer: 10 * 1024 * 1024,
        });
        if (result.error || result.status !== 0) {
            const detail = result.error?.message || result.stderr.trim() || `exit ${result.status}`;
            // `-C <directory>` comes before the name of the command.
            const command = args[0] === '-C' ? args[2] : args[0];
            throw new TransportUnavailableError(`git ${command} failed: ${detail}`);
        }
        return result.stdout;
    }
}
