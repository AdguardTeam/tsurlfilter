import { createHash } from 'node:crypto';

/**
 * Stable corpus revision keys built from full content hashes and suite names.
 *
 * Registry counts use these keys instead of hand-maintained ordinal keys such
 * as `fixtures@1`, so any content or generator-pin change invalidates the
 * registered counts.
 */
export class CorpusRevision {
    /**
     * Creates the full SHA-256 hex digest of one value.
     *
     * @param value Exact text or bytes.
     *
     * @returns Lowercase 64-character SHA-256 digest.
     */
    public static sha256(value: string | Uint8Array): string {
        return createHash('sha256').update(value).digest('hex');
    }

    /**
     * Creates a revision key from a suite, its content hash, and an optional pin.
     *
     * @param suite Corpus suite name, such as `fixtures` or `mutants`.
     * @param contentSha256 Full SHA-256 digest of the complete document text.
     * @param pin Optional full source or generator pin digest.
     *
     * @returns `<suite>@<sha256>` revision key.
     */
    public static key(suite: string, contentSha256: string, pin?: string): string {
        CorpusRevision.assertSuite(suite);
        CorpusRevision.assertDigest(contentSha256, 'contentSha256');
        if (pin !== undefined) {
            CorpusRevision.assertDigest(pin, 'pin');
        }
        const identity = pin === undefined
            ? contentSha256
            : CorpusRevision.sha256(`${suite}\0${pin}\0${contentSha256}`);
        return `${suite}@${identity}`;
    }

    /**
     * Creates the revision key for a committed fixture document.
     *
     * @param contentSha256 Full SHA-256 digest of the exact fixture text.
     *
     * @returns Fixture revision key.
     */
    public static fixture(contentSha256: string): string {
        return CorpusRevision.key('fixtures', contentSha256);
    }

    /**
     * Creates the pin digest for one derived generator and source pair.
     *
     * @param sourceSha256 Full SHA-256 digest of the source fixture.
     * @param generatorRevision Exact generator implementation revision.
     * @param seed Exact generation seed.
     *
     * @returns Full SHA-256 pin digest.
     */
    public static derivedPin(sourceSha256: string, generatorRevision: string, seed: string): string {
        CorpusRevision.assertDigest(sourceSha256, 'sourceSha256');
        if (generatorRevision.length === 0 || seed.length === 0) {
            throw new Error('Derived corpus pins require a generator revision and seed');
        }
        return CorpusRevision.sha256(`${sourceSha256}\0${generatorRevision}\0${seed}`);
    }

    /**
     * Validates one suite name.
     *
     * @param suite Suite name.
     */
    private static assertSuite(suite: string): void {
        if (!/^[a-z][a-z0-9-]*$/.test(suite)) {
            throw new Error(`Invalid corpus suite name: ${suite}`);
        }
    }

    /**
     * Validates one full SHA-256 hex digest.
     *
     * @param digest Digest to validate.
     * @param name Human-readable input name.
     */
    private static assertDigest(digest: string, name: string): void {
        if (!/^[0-9a-f]{64}$/.test(digest)) {
            throw new Error(`${name} must be a full lowercase SHA-256 digest`);
        }
    }
}
