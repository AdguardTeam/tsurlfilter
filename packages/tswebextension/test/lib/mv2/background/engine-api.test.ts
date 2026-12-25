import browser from 'sinon-chrome';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    type MockInstance,
    vi,
} from 'vitest';

import { type CosmeticOption, CosmeticResult, Engine } from '@adguard/tsurlfilter';

import { CanvasExceptionRules } from '../../../../src/lib/common/canvas-protection/exception-rules';
import { type MatchQuery } from '../../../../src/lib/common/interfaces';
import { Allowlist } from '../../../../src/lib/mv2/background/allowlist';
import { stealthApi } from '../../../../src/lib/mv2/background/api';
import { appContext } from '../../../../src/lib/mv2/background/app-context';
import { EngineApi } from '../../../../src/lib/mv2/background/engine-api';

import { getConfigurationMv2Fixture } from './fixtures/configuration';

vi.mock('../../../../src/lib/mv2/background/allowlist');
vi.mock('../../../../src/lib/mv2/background/app-context');
vi.mock('../../../../src/lib/mv2/background/stealth-api');

describe('Engine Api', () => {
    let engineApi: EngineApi;

    beforeAll(() => {
        browser.runtime.getManifest.returns({ version: '2' });
    });

    beforeEach(() => {
        const allowlist = new Allowlist();
        engineApi = new EngineApi(allowlist, appContext, stealthApi);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    afterAll(() => {
        browser.runtime.getManifest.reset();
    });

    const startEngine = async (): Promise<void> => {
        const configuration = getConfigurationMv2Fixture();

        await engineApi.startEngine(configuration);
    };

    const setFilteringEnabled = (enabled: boolean): void => {
        vi.spyOn(engineApi, 'isFilteringEnabled', 'get').mockReturnValue(enabled);
    };

    describe('startEngine method', () => {
        it('should run tsurlfilter engine and return conversion errors', async () => {
            vi.spyOn(Engine, 'createAsync');

            // Mock getConversionErrors so we can verify the return value
            const mockConversionErrors = [
                {
                    rule: '##^:bad-rule()',
                    offset: 0,
                    message: 'bad rule',
                    filterId: 1,
                },
            ];
            const getConversionErrorsSpy = vi.spyOn(Engine.prototype, 'getConversionErrors')
                .mockReturnValue(mockConversionErrors);

            const configuration = getConfigurationMv2Fixture();

            const result = await engineApi.startEngine(configuration);

            expect(Engine.createAsync).toHaveBeenCalled();
            expect(result).toEqual({ conversionErrors: mockConversionErrors });

            getConversionErrorsSpy.mockRestore();
        });
    });

    describe('matchRequest method', () => {
        it('should return tsurlfilter data when engine is started', async () => {
            vi.spyOn(Engine.prototype, 'matchRequest');

            await startEngine();
            setFilteringEnabled(true);

            engineApi.matchRequest({
                requestUrl: 'https://example.com',
                frameUrl: 'https://example.com',
            } as MatchQuery);

            expect(Engine.prototype.matchRequest).toHaveBeenCalled();
        });

        it('should return null when filtering is disabled', async () => {
            vi.spyOn(Engine.prototype, 'matchRequest');

            await startEngine();
            setFilteringEnabled(false);

            expect(engineApi.matchRequest({
                requestUrl: 'https://example.com',
                frameUrl: 'https://example.com',
            } as MatchQuery)).toBeNull();
            expect(Engine.prototype.matchRequest).not.toHaveBeenCalled();
        });

        it('should return null when engine is not started', () => {
            vi.spyOn(Engine.prototype, 'matchRequest');

            expect(engineApi.matchRequest({
                requestUrl: 'https://example.com',
                frameUrl: 'https://example.com',
            } as MatchQuery)).toBeNull();
            expect(Engine.prototype.matchRequest).not.toHaveBeenCalled();
        });
    });

    describe('matchFrame method', () => {
        let matchFrameSpy: MockInstance<typeof Engine.prototype.matchFrame>;

        beforeEach(() => {
            matchFrameSpy = vi.spyOn(Engine.prototype, 'matchFrame');
        });

        afterEach(() => {
            matchFrameSpy.mockClear();
        });

        it('should return tsurlfilter data when engine is started', async () => {
            await startEngine();
            setFilteringEnabled(true);

            engineApi.matchFrame('https://example.com');

            expect(Engine.prototype.matchFrame).toHaveBeenCalled();
        });

        it('should return null when filtering is disabled', async () => {
            await startEngine();
            setFilteringEnabled(false);

            expect(engineApi.matchFrame('https://example.com')).toBeNull();
            expect(Engine.prototype.matchFrame).not.toHaveBeenCalled();
        });

        it('should return null when engine is not started', () => {
            expect(engineApi.matchFrame('https://example.com')).toBeNull();
            expect(Engine.prototype.matchFrame).not.toHaveBeenCalled();
        });
    });

    describe('getCosmeticResult method', () => {
        let getCosmeticResultSpy: MockInstance<typeof Engine.prototype.getCosmeticResult>;

        beforeEach(() => {
            getCosmeticResultSpy = vi.spyOn(Engine.prototype, 'getCosmeticResult');
        });

        afterEach(() => {
            getCosmeticResultSpy.mockClear();
        });

        it('should return tsurlfilter data', async () => {
            await startEngine();
            setFilteringEnabled(true);

            engineApi.getCosmeticResult('https://example.com', {} as CosmeticOption);

            expect(Engine.prototype.getCosmeticResult).toHaveBeenCalled();
        });

        it('should return default CosmeticResult when filtering is disabled', async () => {
            await startEngine();
            setFilteringEnabled(false);

            expect(engineApi.getCosmeticResult('https://example.com', {} as CosmeticOption)).toBeInstanceOf(CosmeticResult);
            expect(Engine.prototype.getCosmeticResult).not.toHaveBeenCalled();
        });

        it('should return default CosmeticResult when engine is not started', () => {
            expect(engineApi.getCosmeticResult('https://example.com', {} as CosmeticOption)).toBeInstanceOf(CosmeticResult);
            expect(Engine.prototype.getCosmeticResult).not.toHaveBeenCalled();
        });
    });

    describe('getRulesCount method', () => {
        let getRulesCountSpy: MockInstance<typeof Engine.prototype.getRulesCount>;

        beforeEach(() => {
            getRulesCountSpy = vi.spyOn(Engine.prototype, 'getRulesCount');
        });

        afterEach(() => {
            getRulesCountSpy.mockClear();
        });

        it('should return tsurlfilter data when engine is started', async () => {
            await startEngine();
            setFilteringEnabled(true);

            engineApi.getRulesCount();

            expect(Engine.prototype.getRulesCount).toHaveBeenCalled();
        });

        it('should return 0 when engine is not started', () => {
            expect(engineApi.getRulesCount()).toBe(0);
            expect(Engine.prototype.getRulesCount).not.toHaveBeenCalled();
        });
    });

    describe('retrieveRuleText and retrieveOriginalRuleText methods', () => {
        it('should return the texts of a line', async () => {
            const configuration = getConfigurationMv2Fixture();
            const content = '! comment\n  \nexample.com#$#log arg0';
            await engineApi.startEngine({ ...configuration, filters: [{ filterId: 1, content, trusted: true }] });

            expect(engineApi.retrieveRuleText(1, 0)).toBe('! comment');
            expect(engineApi.retrieveRuleText(1, 10)).toBeNull();
            expect(engineApi.retrieveRuleText(1, 13)).toBe("example.com#%#//scriptlet('abp-log', 'arg0')");
            expect(engineApi.retrieveOriginalRuleText(1, 0)).toBeNull();
            expect(engineApi.retrieveOriginalRuleText(1, 13)).toBe('example.com#$#log arg0');
        });

        it('should return null when engine is not started', () => {
            expect(engineApi.retrieveRuleText(1, 0)).toBeNull();
            expect(engineApi.retrieveOriginalRuleText(1, 0)).toBeNull();
        });
    });

    describe('getDocumentOrStealthExceptionRuleTexts method', () => {
        it('delegates to the common extractor when the engine is started', async () => {
            const configuration = getConfigurationMv2Fixture();
            expect(engineApi.getDocumentOrStealthExceptionRuleTexts()).toEqual([]);
            const extract = vi.spyOn(CanvasExceptionRules, 'getRuleTexts')
                .mockReturnValueOnce(['@@||example.org^$stealth=fingerprinting']);

            await engineApi.startEngine(configuration);

            expect(engineApi.getDocumentOrStealthExceptionRuleTexts())
                .toEqual(['@@||example.org^$stealth=fingerprinting']);
            expect(extract).toHaveBeenCalledWith(expect.any(Engine));
            extract.mockRestore();
        });
    });
});
