import { describe, expect, it } from 'vitest';

import { isWildcardTldDomain } from '../../../src/utils/domain';

describe('Domain utils', () => {
    describe('isWildcardTldDomain', () => {
        it.each([
            'example.*',
            'EXAMPLE.*',
            'sub.example.*',
            'a.*',
            'домен.*',
        ])('accepts a wildcard top-level domain: %s', (domain) => {
            expect(isWildcardTldDomain(domain)).toBe(true);
        });

        it.each([
            '',
            '*',
            '.*',
            'foo*',
            'example.com',
            '*.example.com',
            '*.example.*',
            'example.*.com',
            'example.*.*',
            'example.*com',
            '.example.*',
            '-.*',
            'example..*',
            'example-.com.*',
        ])('rejects a value that is not a wildcard top-level domain: %s', (domain) => {
            expect(isWildcardTldDomain(domain)).toBe(false);
        });
    });
});
