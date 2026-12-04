import { describe, expect, it } from 'vitest';

import { EntityHandler } from '../../../../../../src/lib/mv2/background/services/content-filtering/entity-handler';

describe('EntityHandler', () => {
    it('should preserve character references through DOM parsing', () => {
        const initial = '<div class="foo">&#x2764; &#8288; &#128293; &#128522; &larr; &rarr; &#128293 &copy</div>';
        const escaped = EntityHandler.escapeEntities(initial);
        expect(escaped).toBe('<div class="foo">&amp;#x2764; &amp;#8288; &amp;#128293; '
            + '&amp;#128522; &amp;larr; &amp;rarr; &amp;#128293 &amp;copy</div>');
        expect(EntityHandler.revertEntities(escaped)).toBe(initial);
    });
});
