/**
 * HTTP response needed by acquisition.
 */
export interface AcquisitionResponse {
    /**
     * HTTP status code.
     */
    status: number;

    /**
     * Response body bytes.
     */
    body: Buffer;
}

/**
 * HTTP request settings needed by acquisition.
 */
export interface AcquisitionRequestOptions {
    /**
     * Request timeout in milliseconds.
     */
    timeoutMs: number;

    /**
     * HTTP request headers.
     */
    headers: Record<string, string>;
}

/**
 * Sparse checkout request used after raw download failures.
 */
export interface SparseCheckoutRequest {
    /**
     * Repository Git URL.
     */
    url: string;

    /**
     * Exact commit to fetch.
     */
    commit: string;

    /**
     * Repository-relative paths to check out.
     */
    paths: string[];

    /**
     * Local checkout directory.
     */
    destination: string;

    /**
     * Git partial clone filter.
     */
    filter: 'blob:none';

    /**
     * Whether sparse checkout is required.
     */
    sparse: true;
}

/**
 * Injectable acquisition transport.
 */
export interface AcquisitionTransport {
    /**
     * Downloads one URL.
     */
    request(url: string, options: AcquisitionRequestOptions): Promise<AcquisitionResponse>;

    /**
     * Resolves one remote Git ref when supported.
     */
    lsRemote?(url: string, ref: 'HEAD'): Promise<string>;

    /**
     * Lists the file paths of one commit when supported.
     */
    listFiles?(url: string, commit: string): Promise<string[]>;

    /**
     * Creates a sparse checkout when supported.
     */
    sparseCheckout?(request: SparseCheckoutRequest): Promise<void>;
}
