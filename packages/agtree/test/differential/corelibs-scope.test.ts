import { describe, expect, it } from 'vitest';

import { CoreLibsScope } from '../../scripts/differential/commands/corelibs-scope';
import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';

describe('CoreLibs comparison scope', () => {
    it('trims every line before both sides get it', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/padding.txt',
            text: ' ||example.com^$script \nexample.com##.ad\t\n',
        }], [OfflineSuite.Fixtures]);

        expect(CoreLibsScope.select(documents).entries.map(({ text, line }) => [text, line])).toEqual([
            ['||example.com^$script', 1],
            ['example.com##.ad', 2],
        ]);
        expect(CoreLibsScope.rule('\t||example.com^ ')).toBe('||example.com^');
    });
});
