/**
 * Browser engines supported by the benchmark configuration.
 */
export enum BenchmarkBrowser {
    Chromium = 'chromium',
    Firefox = 'firefox',
    WebKit = 'webkit',
}

/**
 * Browser revisions required by the benchmark installation.
 */
export const PLAYWRIGHT_BROWSER_REVISIONS: Readonly<Record<BenchmarkBrowser, string>> = {
    [BenchmarkBrowser.Chromium]: '1243',
    [BenchmarkBrowser.Firefox]: '1543',
    [BenchmarkBrowser.WebKit]: '2359',
};
