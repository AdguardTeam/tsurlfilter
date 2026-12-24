import {
    afterAll,
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { StealthModifier, StealthOptionName } from '../../src/modifiers/stealth-modifier';
import { loggerMocks } from '../setup';

describe('Stealth modifier api', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    afterAll(() => {
        vi.resetAllMocks();
    });

    it('handles different constructor params', () => {
        let modifier = new StealthModifier('xclientdata|referrer');
        expect(modifier.hasStealthOption(StealthOptionName.XClientData)).toBeTruthy();
        expect(modifier.hasStealthOption(StealthOptionName.HideReferrer)).toBeTruthy();

        modifier = new StealthModifier('    ');
        expect(modifier.hasValues()).toBeFalsy();
        expect(modifier.isValueless()).toBeTruthy();
        expect(loggerMocks.trace).toHaveBeenCalledTimes(0);

        modifier = new StealthModifier('referrer|flash');
        expect(modifier.hasValues()).toBeTruthy();
        expect(modifier.isValueless()).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.HideReferrer)).toBeTruthy();
        expect(loggerMocks.trace).toHaveBeenCalledTimes(0);

        let traceCalls = 0;
        modifier = new StealthModifier('donottrack|donottrack');
        traceCalls += 1;
        expect(modifier.hasValues()).toBeTruthy();
        expect(modifier.isValueless()).toBeFalsy();
        expect(loggerMocks.trace).toHaveBeenCalledTimes(traceCalls);
        expect(loggerMocks.trace).toHaveBeenCalledWith(
            // eslint-disable-next-line max-len
            '[tsurl.StealthModifier.constructor]: duplicate $stealth modifier value "donottrack" in "donottrack|donottrack"',
        );

        modifier = new StealthModifier('webrtc|java');
        traceCalls += 1;
        expect(modifier.hasValues()).toBeFalsy();
        expect(modifier.isValueless()).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.HideReferrer)).toBeFalsy();
        expect(loggerMocks.trace).toHaveBeenCalledTimes(traceCalls);
        expect(loggerMocks.trace).toHaveBeenCalledWith(
            // eslint-disable-next-line max-len
            '[tsurl.StealthModifier.constructor]: $stealth modifier does not contain any options supported by browser extension: "webrtc|java"',
        );

        expect(() => {
            new StealthModifier('xclientdata,referrer');
        }).toThrowError('Invalid separator of stealth options used: "xclientdata,referrer"');

        expect(() => {
            new StealthModifier('not-a-valid-option');
        }).toThrowError('Invalid $stealth option in modifier value: "not-a-valid-option"');
    });

    it('parses the fingerprinting value', () => {
        for (const value of ['fingerprinting', 'referrer|fingerprinting']) {
            const modifier = new StealthModifier(value);
            expect(modifier.hasStealthOption(StealthOptionName.Fingerprinting)).toBeTruthy();
            expect(modifier.hasValues()).toBeTruthy();
            expect(modifier.isValueless()).toBeFalsy();
        }

        const modifier = new StealthModifier('referrer');
        expect(modifier.hasStealthOption(StealthOptionName.Fingerprinting)).toBeFalsy();
    });

    it('checks if given string is a valid stealth option', () => {
        // @ts-ignore
        const { isValidStealthOption } = StealthModifier;

        expect(isValidStealthOption(StealthOptionName.XClientData)).toBeTruthy();
        expect(isValidStealthOption('xclientdata')).toBeTruthy();
        expect(isValidStealthOption('invalid')).toBeFalsy();
    });

    it('shows if given option is present', () => {
        let modifier = new StealthModifier('xclientdata|referrer');
        expect(modifier.hasStealthOption(StealthOptionName.XClientData)).toBeTruthy();
        expect(modifier.hasStealthOption(StealthOptionName.HideReferrer)).toBeTruthy();
        expect(modifier.hasStealthOption(StealthOptionName.HideSearchQueries)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.DoNotTrack)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.FirstPartyCookies)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.ThirdPartyCookies)).toBeFalsy();

        modifier = new StealthModifier('');
        expect(modifier.hasStealthOption(StealthOptionName.XClientData)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.HideReferrer)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.HideSearchQueries)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.DoNotTrack)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.FirstPartyCookies)).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.ThirdPartyCookies)).toBeFalsy();
    });

    it('indicates if a supported option is set or the value is valueless', () => {
        let modifier = new StealthModifier('3p-cookie');
        expect(modifier.hasValues()).toBeTruthy();
        expect(modifier.isValueless()).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.ThirdPartyCookies)).toBeTruthy();

        modifier = new StealthModifier('1p-cookie|donottrack');
        expect(modifier.hasValues()).toBeTruthy();
        expect(modifier.isValueless()).toBeFalsy();
        expect(modifier.hasStealthOption(StealthOptionName.FirstPartyCookies)).toBeTruthy();

        modifier = new StealthModifier('');
        expect(modifier.hasValues()).toBeFalsy();
        expect(modifier.isValueless()).toBeTruthy();
    });
});
