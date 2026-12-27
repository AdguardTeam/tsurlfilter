import matrixDefinition from '../compliance/syntax-matrix.json';

import { defineCaseCatalog } from './_schema';
import commentAgent from './comment/agent.cases';
import commentBasic from './comment/basic.cases';
import commentClassification from './comment/classification.cases';
import commentHint from './comment/hint.cases';
import commentMetadata from './comment/metadata.cases';
import commentPreprocessor from './comment/preprocessor.cases';
import commentSimple from './comment/simple.cases';
import cosmeticAbpCssInjection from './cosmetic/abp-css-injection.cases';
import cosmeticAdguardModifiers from './cosmetic/adguard-modifiers.cases';
import cosmeticBasic from './cosmetic/basic.cases';
import cosmeticCssInjection from './cosmetic/css-injection.cases';
import cosmeticElementHiding from './cosmetic/element-hiding.cases';
import cosmeticHtmlFiltering from './cosmetic/html-filtering.cases';
import cosmeticJsInjection from './cosmetic/js-injection.cases';
import cosmeticScriptlets from './cosmetic/scriptlets.cases';
import cosmeticSeparators from './cosmetic/separators.cases';
import cosmeticUboCssInjection from './cosmetic/ubo-css-injection.cases';
import cosmeticUboModifiers from './cosmetic/ubo-modifiers.cases';
import dialectBodySyntax from './dialects/body-syntax.cases';
import dialectMarkers from './dialects/markers.cases';
import modifierErrors from './errors/modifier.cases';
import networkBasic from './network/basic.cases';
import networkHost from './network/host.cases';
import networkModifierValues from './network/modifier-values.cases';
import networkModifiers from './network/modifiers.cases';
import networkPattern from './network/pattern.cases';
import networkSeparator from './network/separator.cases';
import corelibsDerived from './upstream/corelibs-derived.cases';
import documentation from './upstream/docs.cases';
import matrix from './upstream/matrix.cases';
import released from './upstream/released.cases';
import ubo from './upstream/ubo.cases';
import whitespace from './whitespace.cases';

const catalog = defineCaseCatalog({
    'comment/agent': commentAgent,
    'comment/basic': commentBasic,
    'comment/classification': commentClassification,
    'comment/hint': commentHint,
    'comment/metadata': commentMetadata,
    'comment/preprocessor': commentPreprocessor,
    'comment/simple': commentSimple,
    'cosmetic/abp-css-injection': cosmeticAbpCssInjection,
    'cosmetic/adguard-modifiers': cosmeticAdguardModifiers,
    'cosmetic/basic': cosmeticBasic,
    'cosmetic/css-injection': cosmeticCssInjection,
    'cosmetic/element-hiding': cosmeticElementHiding,
    'cosmetic/html-filtering': cosmeticHtmlFiltering,
    'cosmetic/js-injection': cosmeticJsInjection,
    'cosmetic/scriptlets': cosmeticScriptlets,
    'cosmetic/separators': cosmeticSeparators,
    'cosmetic/ubo-css-injection': cosmeticUboCssInjection,
    'cosmetic/ubo-modifiers': cosmeticUboModifiers,
    'dialects/body-syntax': dialectBodySyntax,
    'dialects/markers': dialectMarkers,
    'errors/modifier': modifierErrors,
    'network/basic': networkBasic,
    'network/host': networkHost,
    'network/modifier-values': networkModifierValues,
    'network/modifiers': networkModifiers,
    'network/pattern': networkPattern,
    'network/separator': networkSeparator,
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
