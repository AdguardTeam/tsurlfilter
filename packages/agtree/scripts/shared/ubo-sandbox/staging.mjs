import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * One locked file of the trusted manifest.
 *
 * @typedef {object} StagedManifestFile
 * @property {string} repository Repository staging name.
 * @property {string} path Repository-relative path.
 * @property {number} bytes Locked byte count.
 * @property {string} sha256 Locked SHA-256.
 * @property {string} [role] Corpus file role.
 */

/**
 * Trusted manifest values used by the sandbox entries.
 *
 * @typedef {object} StagedManifest
 * @property {string} schema Manifest schema identifier.
 * @property {Record<string, {entry?: string}|undefined>} repositories Locked repositories.
 * @property {StagedManifestFile[]} files Locked files.
 */

const MANIFEST_SCHEMA = 'agtree-corpus-manifest/1';
const PARSER_REPOSITORY = 'uBO';
const PARSER_ROLE = 'ubo-module';

/**
 * Preprocessor environment shared by every sandbox entry.
 */
export const UBO_ENVIRONMENT = Object.freeze(['ublock', 'firefox', 'html_filtering', 'native_css_has']);

/**
 * Verified access to the private staging directory from inside the sandbox.
 */
export class UboStaging {
    /**
     * Creates the access for one staging directory.
     *
     * @param {string|undefined} directory Staging directory from the command line.
     *
     * @throws If the directory is absent.
     */
    constructor(directory) {
        if (!directory) {
            throw new Error('The verified staging directory is required');
        }
        this.directory = path.resolve(directory);
    }

    /**
     * Builds a confined path inside the staging directory.
     *
     * @param {...string} segments Path segments.
     *
     * @returns {string} Confined absolute path.
     *
     * @throws If the path leaves the staging directory.
     */
    path(...segments) {
        const resolved = path.resolve(this.directory, ...segments);
        const relative = path.relative(this.directory, resolved);
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            throw new Error('Path escapes the verified staging directory');
        }
        return resolved;
    }

    /**
     * Reads a locked file and verifies its size and SHA-256.
     *
     * @param {StagedManifestFile} file Locked manifest file.
     *
     * @returns {Buffer} Verified bytes.
     *
     * @throws If the bytes differ from the manifest.
     */
    readVerified(file) {
        const body = readFileSync(this.path('repositories', file.repository, ...file.path.split('/')));
        const sha256 = createHash('sha256').update(body).digest('hex');
        if (body.length !== file.bytes || sha256 !== file.sha256) {
            throw new Error(`Cached file failed integrity verification: ${file.path}`);
        }
        return body;
    }

    /**
     * Verifies every parser module and imports the locked entry.
     *
     * @param {StagedManifest} manifest Trusted manifest.
     *
     * @returns {Promise<any>} Imported parser module.
     *
     * @throws If the manifest is unsupported or has no locked parser entry.
     */
    async importParser(manifest) {
        if (manifest.schema !== MANIFEST_SCHEMA) {
            throw new Error('Unsupported corpus manifest');
        }
        const modules = manifest.files.filter((file) => (
            file.repository === PARSER_REPOSITORY && file.role === PARSER_ROLE
        ));
        const entry = manifest.repositories[PARSER_REPOSITORY]?.entry;
        if (!entry || !modules.some((file) => file.path === entry)) {
            throw new Error('The trusted manifest has no locked uBO parser module entry');
        }
        for (const file of modules) {
            this.readVerified(file);
        }
        return import(pathToFileURL(this.path('repositories', PARSER_REPOSITORY, ...entry.split('/'))).href);
    }
}
