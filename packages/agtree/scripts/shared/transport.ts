/**
 * HTTP response needed by acquisition.
 */
export interface AcquisitionResponse {
    status: number;
    body: Buffer;
}

/**
 * HTTP request settings needed by acquisition.
 */
export interface AcquisitionRequestOptions {
    timeoutMs: number;
    headers: Record<string, string>;
}

/**
 * Sparse checkout request used after raw download failures.
 */
export interface SparseCheckoutRequest {
    url: string;
    commit: string;
    paths: string[];
    destination: string;
    filter: 'blob:none';
    sparse: true;
}

/**
 * Injectable acquisition transport.
 */
export interface AcquisitionTransport {
    request(url: string, options: AcquisitionRequestOptions): Promise<AcquisitionResponse>;
    lsRemote?(url: string, ref: 'HEAD'): Promise<string>;
    sparseCheckout?(request: SparseCheckoutRequest): Promise<void>;
}
