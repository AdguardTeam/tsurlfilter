import { describe, expect, it } from 'vitest';

import { ComplianceLayer, DialectConfiguration } from '../../cases/_schema';
import { formatCaseDiagnostic } from '../../helpers/diagnostics';

describe('case diagnostics', () => {
    it('prints the reproduction context and both ranges', () => {
        const message = formatCaseDiagnostic({
            testCase: {
                id: 'err-basic-001',
                input: '||example.com^$',
                spec: ['NET-1', 'kb:network-rules'],
            },
            layer: ComplianceLayer.Ast,
            configuration: DialectConfiguration.Default,
            expected: { code: 'UnexpectedText', at: '$' },
            actual: { code: 'MissingDelimiter', at: '^$' },
            expectedRange: { start: 14, end: 15, text: '$' },
            actualRange: { start: 13, end: 15, text: '^$' },
        }, 'coded error mismatch');

        expect(message).toContain('err-basic-001');
        expect(message).toContain('layer: ast');
        expect(message).toContain('configuration: default');
        expect(message).toContain('input: "||example.com^$"');
        expect(message).toContain('NET-1, kb:network-rules');
        expect(message).toContain('expected range: 14..15 "$"');
        expect(message).toContain('actual range: 13..15 "^$"');
        expect(message).toContain('pnpm vitest run test/compliance -t err-basic-001');
        expect(message).toContain('coded error mismatch');
    });
});
