import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { BenchmarkBrowser, PLAYWRIGHT_BROWSER_REVISIONS } from '../../scripts/perf/browser';
import { BrowserInstaller } from '../../scripts/perf/install-browsers';

const VALID_PACKAGE_METADATA = {
    name: 'playwright',
    version: '1.63.0',
};

const VALID_BROWSER_METADATA = {
    browsers: [
        { name: 'chromium-headless-shell', revision: 'other' },
        ...Object.entries(PLAYWRIGHT_BROWSER_REVISIONS).map(([name, revision]) => ({ name, revision })),
    ],
};

describe('pinned Playwright browser installation', () => {
    it('installs all browsers when the installed Playwright provides the pinned revisions', () => {
        const spawn = vi.fn(() => ({ status: 0 }));

        BrowserInstaller.main([], spawn);

        expect(spawn).toHaveBeenCalledExactlyOnceWith(
            'pnpm',
            ['exec', 'playwright', 'install', 'chromium', 'firefox', 'webkit'],
            { stdio: 'inherit' },
        );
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
        expect(() => BrowserInstaller.parseArgs(['--unknown'])).toThrow(/unknown option '--unknown'/);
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
                browsers: VALID_BROWSER_METADATA.browsers.map((browser) => (
                    browser.name === BenchmarkBrowser.Firefox ? { ...browser, revision: 'wrong' } : browser
                )),
            },
        )).toThrow(
            `Playwright 1.63.1: firefox needs revision ${PLAYWRIGHT_BROWSER_REVISIONS.firefox}, found wrong`,
        );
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
