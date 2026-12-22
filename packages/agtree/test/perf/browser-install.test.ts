import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import packageJson from '../../package.json';
import { PLAYWRIGHT_BROWSER_REVISIONS } from '../../scripts/perf/browser';
import { BrowserInstaller } from '../../scripts/perf/install-browsers';

const VALID_PACKAGE_METADATA = {
    name: 'playwright',
    version: '1.63.0',
};

const VALID_BROWSER_METADATA = {
    browsers: [
        { name: 'chromium', revision: '1243' },
        { name: 'chromium-headless-shell', revision: '1243' },
        { name: 'firefox', revision: '1543' },
        { name: 'webkit', revision: '2359' },
    ],
};

describe('pinned Playwright browser installation', () => {
    it('pins the browser revisions', () => {
        expect(PLAYWRIGHT_BROWSER_REVISIONS).toEqual({
            chromium: '1243',
            firefox: '1543',
            webkit: '2359',
        });
    });

    it('registers the explicit installation command', () => {
        expect(packageJson.scripts['bench:browser:install']).toBe('tsx scripts/perf/install-browsers.ts');
    });

    it('runs the explicit installation command only when requested', () => {
        const spawn = vi.fn(() => ({ status: 0 }));

        BrowserInstaller.install(VALID_PACKAGE_METADATA, VALID_BROWSER_METADATA, spawn);

        expect(spawn).toHaveBeenCalledExactlyOnceWith(
            'pnpm',
            ['exec', 'playwright', 'install', 'chromium', 'firefox', 'webkit'],
            { stdio: 'inherit' },
        );
    });

    it('parses the Linux dependency option with an optional pnpm separator', () => {
        expect(BrowserInstaller.parseArgs([])).toBe(false);
        expect(BrowserInstaller.parseArgs(['--with-deps'])).toBe(true);
        expect(BrowserInstaller.parseArgs(['--', '--with-deps'])).toBe(true);
        expect(() => BrowserInstaller.parseArgs(['--unknown'])).toThrow(/usage/i);
    });

    it('passes the Linux dependency option to Playwright', () => {
        const spawn = vi.fn(() => ({ status: 0 }));

        BrowserInstaller.install(VALID_PACKAGE_METADATA, VALID_BROWSER_METADATA, spawn, true);

        expect(spawn).toHaveBeenCalledExactlyOnceWith(
            'pnpm',
            ['exec', 'playwright', 'install', '--with-deps', 'chromium', 'firefox', 'webkit'],
            { stdio: 'inherit' },
        );
    });

    it('accepts a Playwright patch release with the required browser revisions', () => {
        expect(() => BrowserInstaller.verifyMetadata(
            { ...VALID_PACKAGE_METADATA, version: '1.63.1' },
            VALID_BROWSER_METADATA,
        )).not.toThrow();
    });

    it('rejects a wrong revision and reports the resolved Playwright version', () => {
        expect(() => BrowserInstaller.verifyMetadata(
            { ...VALID_PACKAGE_METADATA, version: '1.63.1' },
            {
                browsers: [
                    { name: 'chromium', revision: '1243' },
                    { name: 'firefox', revision: '1544' },
                    { name: 'webkit', revision: '2359' },
                ],
            },
        )).toThrow(/Playwright 1\.63\.1.*firefox.*1543/i);
    });

    it('reports process start errors and non-zero exit statuses', () => {
        const startError = new Error('spawn failed');
        expect(() => BrowserInstaller.install(
            VALID_PACKAGE_METADATA,
            VALID_BROWSER_METADATA,
            () => ({ status: null, error: startError }),
        )).toThrow(startError);

        expect(() => BrowserInstaller.install(
            VALID_PACKAGE_METADATA,
            VALID_BROWSER_METADATA,
            () => ({ status: 1 }),
        )).toThrow(/exit status 1/i);
    });
});
