import matrixDefinition from '../compliance/syntax-matrix.json';

import { defineCaseCatalog } from './_schema';
import commentBasic from './comment/basic.cases';
import cosmeticBasic from './cosmetic/basic.cases';
import modifierErrors from './errors/modifier.cases';
import networkBasic from './network/basic.cases';
import corelibsDerived from './upstream/corelibs-derived.cases';
import documentation from './upstream/docs.cases';
import matrix from './upstream/matrix.cases';
import released from './upstream/released.cases';
import ubo from './upstream/ubo.cases';
import whitespace from './whitespace.cases';

const catalog = defineCaseCatalog({
    'comment/basic': commentBasic,
    'cosmetic/basic': cosmeticBasic,
    'errors/modifier': modifierErrors,
    'network/basic': networkBasic,
    'upstream/corelibs-derived': corelibsDerived,
    'upstream/docs': documentation,
    'upstream/matrix': matrix,
    'upstream/released': released,
    'upstream/ubo': ubo,
    whitespace,
}, {
    specIds: new Set(matrixDefinition.rows.map((row) => row.id)),
});

/**
 * All committed syntax cases.
 */
export const allCases = Object.values(catalog).flat();
