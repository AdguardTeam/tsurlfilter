import { describe, expect, it } from 'vitest';

import { NodeAcquisitionTransport } from '../../scripts/shared/node-transport';
import { OfflineAcquisitionTransport } from '../../scripts/shared/offline-transport';
import { type AcquisitionTransport } from '../../scripts/shared/transport';
import { TransportUnavailableError } from '../../scripts/shared/transport-error';

describe('acquisition transport failures', () => {
    it('classifies a failing Git transport as infrastructure unavailability', async () => {
        const transport = new NodeAcquisitionTransport();

        await expect(transport.lsRemote('/nonexistent/absent.git', 'HEAD'))
            .rejects.toBeInstanceOf(TransportUnavailableError);
    });

    it('names the failed Git command and its reason', async () => {
        const transport = new NodeAcquisitionTransport();

        await expect(transport.listFiles('/nonexistent/absent.git', 'a'.repeat(40)))
            .rejects.toThrow(/^git fetch failed: ./);
    });

    it('refuses offline network and Git operations with the same error type', async () => {
        const transport: AcquisitionTransport = new OfflineAcquisitionTransport();

        await expect(transport.request('https://example.org/list.txt', {
            timeoutMs: 1,
            headers: {},
        })).rejects.toBeInstanceOf(TransportUnavailableError);
        await expect(transport.lsRemote?.('https://example.org/repository.git', 'HEAD'))
            .rejects.toBeInstanceOf(TransportUnavailableError);
        await expect(transport.sparseCheckout?.({
            url: 'https://example.org/repository.git',
            commit: 'd'.repeat(40),
            paths: ['list.txt'],
            destination: '/nonexistent/destination',
            filter: 'blob:none',
            sparse: true,
        })).rejects.toBeInstanceOf(TransportUnavailableError);
    });
});
