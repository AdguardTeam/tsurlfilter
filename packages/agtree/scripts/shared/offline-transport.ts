/* eslint-disable class-methods-use-this -- Offline methods implement the injectable transport interface. */

import { type AcquisitionTransport } from './transport';
import { TransportUnavailableError } from './transport-error';

/**
 * Transport that proves cache behavior without network access.
 */
export class OfflineAcquisitionTransport implements AcquisitionTransport {
    /**
     * Refuses an HTTP request.
     *
     * @returns Never returns a response.
     */
    public async request(): Promise<never> {
        throw new TransportUnavailableError();
    }

    /**
     * Refuses a remote Git query.
     *
     * @returns Never returns a commit.
     */
    public async lsRemote(): Promise<never> {
        throw new TransportUnavailableError();
    }

    /**
     * Refuses a Git checkout.
     *
     * @returns Never completes a checkout.
     */
    public async sparseCheckout(): Promise<never> {
        throw new TransportUnavailableError();
    }
}
