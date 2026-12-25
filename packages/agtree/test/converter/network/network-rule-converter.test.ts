import {
    afterEach,
    describe,
    expect,
    test,
    vi,
} from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { modifiersCompatibilityTable } from '../../../src/compatibility-tables';
import { RuleConverter } from '../../../src/converter/rule';
import { RuleGenerator } from '../../../src/generator';
import { type ConversionErrorRow, type ConversionRow, expectConversionError } from '../conversion-table';

const TO_ADG_ROWS: ConversionRow[] = [
    // No modifiers
    {
        actual: 'example.com',
        expected: ['example.com'],
        shouldConvert: false,
    },
    {
        actual: '||example.com/image.png',
        expected: ['||example.com/image.png'],
        shouldConvert: false,
    },

    // Leave unknown modifiers as is
    {
        actual: 'example.com$aaa',
        expected: ['example.com$aaa'],
        shouldConvert: false,
    },
    {
        actual: 'example.com$aaa,1p,bbb',
        expected: ['example.com$aaa,~third-party,bbb'],
    },

    // Convert modifiers
    // first-party and 1p
    {
        actual: 'example.com$1p',
        expected: ['example.com$~third-party'],
    },
    {
        actual: 'example.com$first-party',
        expected: ['example.com$~third-party'],
    },
    {
        actual: 'example.com$~1p',
        expected: ['example.com$third-party'],
    },
    {
        actual: 'example.com$~first-party',
        expected: ['example.com$third-party'],
    },

    // 3p
    {
        actual: 'example.com$3p',
        expected: ['example.com$third-party'],
    },
    {
        actual: 'example.com$~3p',
        expected: ['example.com$~third-party'],
    },

    // xhr
    {
        actual: 'example.com$xhr',
        expected: ['example.com$xmlhttprequest'],
    },
    {
        actual: 'example.com$~xhr',
        expected: ['example.com$~xmlhttprequest'],
    },

    // css
    {
        actual: 'example.com$css',
        expected: ['example.com$stylesheet'],
    },
    {
        actual: 'example.com$~css',
        expected: ['example.com$~stylesheet'],
    },

    // frame
    {
        actual: 'example.com$frame',
        expected: ['example.com$subdocument'],
    },
    {
        actual: 'example.com$~frame',
        expected: ['example.com$~subdocument'],
    },

    // queryprune
    {
        actual: 'example.com$queryprune=utm_source',
        expected: ['example.com$removeparam=utm_source'],
    },
    {
        actual: 'example.com$queryprune',
        expected: ['example.com$removeparam'],
    },

    // doc
    {
        actual: 'example.com$doc',
        expected: ['example.com$document'],
    },
    {
        actual: 'example.com$~doc',
        expected: ['example.com$~document'],
    },

    // ghide
    {
        actual: 'example.com$ghide',
        expected: ['example.com$generichide'],
    },

    // ehide
    {
        actual: 'example.com$ehide',
        expected: ['example.com$elemhide'],
    },

    // shide
    {
        actual: 'example.com$shide',
        expected: ['example.com$specifichide'],
    },

    // empty
    {
        actual: 'example.com$empty',
        expected: ['example.com$redirect=nooptext'],
    },
    {
        actual: 'example.com$empty,important',
        expected: ['example.com$redirect=nooptext,important'],
    },

    // mp4
    {
        actual: 'example.com$mp4',
        expected: ['example.com$redirect=noopmp4-1s,media'],
    },
    {
        actual: 'example.com$mp4,important',
        expected: ['example.com$redirect=noopmp4-1s,media,important'],
    },

    // inline-script
    {
        actual: 'example.com$inline-script',
        // eslint-disable-next-line max-len
        expected: ['example.com$csp=script-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },
    {
        actual: 'example.com$inline-script,important',
        // Note: $important precedes $csp because $csp handled at the end of the conversion
        // eslint-disable-next-line max-len
        expected: ['example.com$important,csp=script-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },

    // inline-font
    {
        actual: 'example.com$inline-font',
        // eslint-disable-next-line max-len
        expected: ['example.com$csp=font-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },
    {
        actual: 'example.com$inline-font,important',
        // Note: $important precedes $csp because $csp handled at the end of the conversion
        // eslint-disable-next-line max-len
        expected: ['example.com$important,csp=font-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },

    // Combine multiple $csp
    {
        actual: 'example.com$inline-font,inline-script,important',
        // Note: $important precedes $csp because $csp handled at the end of the conversion
        // eslint-disable-next-line max-len
        expected: ['example.com$important,csp=font-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:; script-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },

    // Should convert redirect resources

    // Should return the original redirect name if its already an ADG redirect name
    // (i.e. leave ADG redirect names unchanged)
    {
        actual: '||example.com/resource$redirect=1x1-transparent.gif',
        expected: [
            '||example.com/resource$redirect=1x1-transparent.gif',
        ],
        shouldConvert: false,
    },
    {
        actual: '||example.com/resource$image,redirect=1x1-transparent.gif',
        expected: [
            '||example.com/resource$image,redirect=1x1-transparent.gif',
        ],
        shouldConvert: false,
    },

    // Should handle $redirect-rule
    {
        actual: '||example.com/resource$redirect-rule=1x1-transparent.gif',
        expected: [
            '||example.com/resource$redirect-rule=1x1-transparent.gif',
        ],
        shouldConvert: false,
    },

    // Should convert uBO redirect names to ADG redirect names
    {
        actual: '||example.com/resource$redirect=1x1.gif',
        expected: [
            '||example.com/resource$redirect=1x1-transparent.gif',
        ],
    },
    {
        actual: '||example.com/resource$image,redirect=1x1.gif',
        expected: [
            '||example.com/resource$image,redirect=1x1-transparent.gif',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=nobab.js',
        expected: [
            '||example.com/resource$script,redirect=prevent-bab',
        ],
    },

    // Should convert uBO aliases and canonical names added by the audit
    {
        actual: '||example.com/resource$xhr,redirect=noop-vmap1.xml',
        expected: [
            '||example.com/resource$xmlhttprequest,redirect=noopvmap-1.0',
        ],
    },
    {
        actual: '||example.com/resource$xhr,redirect=noop-vast2.xml',
        expected: [
            '||example.com/resource$xmlhttprequest,redirect=noopvast-2.0',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=google-ima-dai.js',
        expected: [
            '||example.com/resource$script,redirect=google-ima3-dai',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=google-analytics.com/analytics.js',
        expected: [
            '||example.com/resource$script,redirect=google-analytics',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=google-analytics.com/ga.js',
        expected: [
            '||example.com/resource$script,redirect=google-analytics-ga',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=static.chartbeat.com/chartbeat.js',
        expected: [
            '||example.com/resource$script,redirect=chartbeat',
        ],
    },
    {
        actual: '||example.com/resource$script,redirect=scorecardresearch.com/beacon.js',
        expected: [
            '||example.com/resource$script,redirect=scorecardresearch-beacon',
        ],
    },

    // Should convert ABP -> ADG
    {
        actual: '||example.com/resource$rewrite=1x1-transparent-gif',
        expected: [
            '||example.com/resource$redirect=1x1-transparent.gif',
        ],
    },
    {
        actual: '||example.com/resource$stylesheet,rewrite=blank-css',
        expected: [
            '||example.com/resource$stylesheet,redirect=noopcss',
        ],
    },

    // Should handle the case where the redirect name starts with 'abp-resource:'
    {
        actual: '||example.com/resource$script,rewrite=abp-resource:blank-js',
        expected: [
            '||example.com/resource$script,redirect=noopjs',
        ],
    },

    // remove suffix from noop.js
    // https://github.com/AdguardTeam/tsurlfilter/issues/59#issuecomment-1673064170
    {
        actual: '||cdn.cookielaw.org^$important,redirect=noop.js:99,script,domain=open.spotify.com',
        expected: [
            '||cdn.cookielaw.org^$important,redirect=noopjs,script,domain=open.spotify.com',
        ],
    },
    {
        actual: '||cdn.cookielaw.org^$important,redirect=noop.js:100,script,domain=open.spotify.com',
        expected: [
            '||cdn.cookielaw.org^$important,redirect=noopjs,script,domain=open.spotify.com',
        ],
    },

    // should convert googlesyndication.com/adsbygoogle.js to googlesyndication-adsbygoogle
    {
        actual: '||example.com/adsbygoogle.js^$script,redirect-rule=googlesyndication.com/adsbygoogle.js',
        expected: [
            '||example.com/adsbygoogle.js^$script,redirect-rule=googlesyndication-adsbygoogle',
        ],
    },
    {
        actual: '||example.com/adsbygoogle.js$script,redirect=googlesyndication.com/adsbygoogle.js,important',
        expected: [
            '||example.com/adsbygoogle.js$script,redirect=googlesyndication-adsbygoogle,important',
        ],
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L272
    // converts empty and mp4 modifiers into redirect rules
    {
        actual: '/(pagead2)/$domain=vsetv.com,empty,important',
        expected: ['/(pagead2)/$domain=vsetv.com,redirect=nooptext,important'],
    },
    {
        actual: '||fastmap33.com^$empty',
        expected: ['||fastmap33.com^$redirect=nooptext'],
    },

    // converts ubo nobab into prevent-bab redirect rule
    {
        actual: '/blockadblock.$script,redirect=nobab.js',
        expected: ['/blockadblock.$script,redirect=prevent-bab'],
    },

    // checks $mp4 modifier should always go with $media modifier together
    {
        actual: '||video.example.org^$mp4',
        expected: ['||video.example.org^$redirect=noopmp4-1s,media'],
    },
    {
        actual: '||video.example.org^$media,mp4',
        expected: ['||video.example.org^$media,redirect=noopmp4-1s'],
    },
    {
        actual: '||video.example.org^$media,mp4,domain=example.org',
        expected: ['||video.example.org^$media,redirect=noopmp4-1s,domain=example.org'],
    },
    {
        actual: '||video.example.org^$mp4,domain=example.org,media',
        expected: ['||video.example.org^$redirect=noopmp4-1s,media,domain=example.org'],
    },

    // converts inline-script modifier into csp rule
    {
        actual: '||vcrypt.net^$inline-script',
        // eslint-disable-next-line max-len
        expected: ['||vcrypt.net^$csp=script-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },
    {
        actual: '||vcrypt.net^$frame,inline-script',
        // eslint-disable-next-line max-len
        expected: ['||vcrypt.net^$subdocument,csp=script-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },

    // converts inline-font modifier into csp rule
    {
        actual: '||vcrypt.net^$inline-font',
        // eslint-disable-next-line max-len
        expected: ['||vcrypt.net^$csp=font-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },
    {
        actual: '||vcrypt.net^$inline-font,domain=example.org',
        // eslint-disable-next-line max-len
        expected: ['||vcrypt.net^$domain=example.org,csp=font-src \'self\' \'unsafe-eval\' http: https: data: blob: mediastream: filesystem:'],
    },

    // converts ghide, ehide, shide options
    {
        actual: '@@||example.com^$ghide',
        expected: ['@@||example.com^$generichide'],
    },
    {
        actual: '@@||example.com^$shide',
        expected: ['@@||example.com^$specifichide'],
    },
    {
        actual: '@@||example.com^$ehide',
        expected: ['@@||example.com^$elemhide'],
    },
    {
        actual: '@@||example.com^$ehide,jsinject',
        expected: ['@@||example.com^$elemhide,jsinject'],
    },

    // converts queryprune options
    {
        actual: '@@||example.com^$queryprune',
        expected: ['@@||example.com^$removeparam'],
    },
    {
        actual: '@@||example.com^$queryprune,jsinject',
        expected: ['@@||example.com^$removeparam,jsinject'],
    },
    {
        actual: '@@||example.com^$queryprune=test,jsinject',
        expected: ['@@||example.com^$removeparam=test,jsinject'],
    },

    // converts doc options
    {
        actual: '@@||example.com^$doc',
        expected: ['@@||example.com^$document'],
    },
    {
        actual: '@@||example.com^$doc,jsinject',
        expected: ['@@||example.com^$document,jsinject'],
    },
    // converts css options
    {
        actual: '$image,css,domain=salefiles.com',
        expected: ['$image,stylesheet,domain=salefiles.com'],
    },
    {
        actual: '$css,domain=salefiles.com',
        expected: ['$stylesheet,domain=salefiles.com'],
    },
    {
        actual: '-ad-manager/$~css',
        expected: ['-ad-manager/$~stylesheet'],
    },
    {
        actual: '-ad-manager/$css,script',
        expected: ['-ad-manager/$stylesheet,script'],
    },
    {
        actual: 'example.org$script,css',
        expected: ['example.org$script,stylesheet'],
    },

    // converts rule with $all modifier into one rule
    {
        actual: '||example.org^$all',
        expected: ['||example.org^$all'],
        shouldConvert: false,
    },
    {
        actual: '||example.org^$all,important',
        expected: ['||example.org^$all,important'],
        shouldConvert: false,
    },

    // converts 1p,3p options
    {
        actual: '||vidads.gr^$3p',
        expected: ['||vidads.gr^$third-party'],
    },
    {
        actual: '@@.com/ads.js|$3p,domain=~3ppt.com',
        expected: ['@@.com/ads.js|$third-party,domain=~3ppt.com'],
    },
    {
        actual: '||www.ynet.co.il^$important,websocket,1p,domain=www.ynet.co.il',
        expected: ['||www.ynet.co.il^$important,websocket,~third-party,domain=www.ynet.co.il'],
    },

    // converts removeparam option properly
    {
        actual: String.raw`||example.org^$removeparam=/^__s=[A-Za-z0-9]{6\,}/`,
        expected: [String.raw`||example.org^$removeparam=/^__s=[A-Za-z0-9]{6\,}/`],
        shouldConvert: false,
    },

    // converts hls option properly
    {
        actual: String.raw`||example.org^$hls=/#UPLYNK-SEGMENT:.*\,ad/t`,
        expected: [String.raw`||example.org^$hls=/#UPLYNK-SEGMENT:.*\,ad/t`],
        shouldConvert: false,
    },

    // converts jsonprune option properly
    {
        actual: '||example.org/*/*/$xmlhttprequest,jsonprune=\\$..[ac\\, ab]',
        expected: ['||example.org/*/*/$xmlhttprequest,jsonprune=\\$..[ac\\, ab]'],
        shouldConvert: false,
    },

    // allow $redirect without value if the rule is exception
    {
        actual: '@@||example.org^$redirect',
        expected: ['@@||example.org^$redirect'],
        shouldConvert: false,
    },
    {
        actual: '@@||example.org^$rewrite',
        expected: ['@@||example.org^$redirect'],
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L46
    {
        actual: String.raw`/\/\?[0-9a-zA-Z]{32}&[0-9]{5}&(https?|undefined$)/$1p,script`,
        expected: [String.raw`/\/\?[0-9a-zA-Z]{32}&[0-9]{5}&(https?|undefined$)/$~third-party,script`],
    },

    // Redirect resources
    // should keep ADG redirect resources as is
    {
        actual: '||example.com/banner$image,redirect=1x1-transparent.gif',
        expected: ['||example.com/banner$image,redirect=1x1-transparent.gif'],
        shouldConvert: false,
    },

    // should convert uBO redirect resource
    {
        actual: '*$image,redirect-rule=1x1.gif,domain=seznamzpravy.cz',
        expected: ['*$image,redirect-rule=1x1-transparent.gif,domain=seznamzpravy.cz'],
    },

    // the `%` prefix of uBlock Origin
    {
        actual: '||example.com^$redirect=%noopjs',
        expected: ['||example.com^$redirect=noopjs'],
    },
    {
        actual: '||example.com^$script,redirect-rule=%noop.js:100',
        expected: ['||example.com^$script,redirect-rule=noopjs'],
    },

    // should convert ABP redirect resource
    {
        actual: '||example.com^$script,rewrite=abp-resource:blank-js',
        expected: ['||example.com^$script,redirect=noopjs'],
    },
    {
        actual: '||example.com^$script,redirect=abp-resource:blank-js:5',
        expected: ['||example.com^$script,redirect=noopjs'],
    },

    // complex cases
    {
        actual: '||googletagservices.com/test.js$domain=test.com,redirect=googletagservices_gpt.js',
        expected: ['||googletagservices.com/test.js$domain=test.com,redirect=googletagservices-gpt'],
    },
    {
        actual: '||delivery.tf1.fr/pub$media,rewrite=abp-resource:blank-mp3,domain=tf1.fr',
        expected: ['||delivery.tf1.fr/pub$media,redirect=noopmp3-0.1s,domain=tf1.fr'],
    },
];

const TO_ADG_ERRORS: ConversionErrorRow[] = [
    // Redirect modifiers should have a value
    {
        actual: '||example.com/resource$redirect',
        error: 'No redirect resource specified for \'redirect\' modifier',
    },
    {
        actual: '||example.com/resource$redirect-rule',
        error: 'No redirect resource specified for \'redirect-rule\' modifier',
    },
    {
        actual: '||example.com/resource$rewrite',
        error: 'No redirect resource specified for \'rewrite\' modifier',
    },

    // Redirect modifiers can't be negated
    {
        actual: '||example.com/resource$~redirect=1x1-transparent.gif',
        error: "Modifier 'redirect' cannot be negated",
    },
    {
        actual: '||example.com/resource$~redirect-rule=1x1-transparent.gif',
        error: "Modifier 'redirect-rule' cannot be negated",
    },
    {
        actual: '||example.com/resource$~rewrite=abp-resource:blank-js',
        error: "Modifier 'rewrite' cannot be negated",
    },
    {
        actual: '||example.com^$redirect=%%noopjs',
        error: "Redirect resource '%%noopjs' has no AdGuard equivalent",
    },
    {
        actual: '||example.com/resource$redirect=this-redirect-name-does-not-exist',
        error: "Redirect resource 'this-redirect-name-does-not-exist' has no AdGuard equivalent",
    },
    {
        actual: '||example.com^$domain=a.com,from=b.com',
        error: "The rule has more than one 'domain' modifier",
    },
];

// Based on https://github.com/AdguardTeam/Scriptlets/blob/673d48442bb43c7e32caeaeee13a33f94985a9a2/tests/api/index.spec.js#L685-L781
const TO_UBO_ROWS: ConversionRow[] = [
    // `%` is a prefix of uBlock Origin, so the rule stays as it is
    {
        actual: '||example.com^$redirect=%noopjs',
        expected: ['||example.com^$redirect=%noopjs'],
        shouldConvert: false,
    },
    {
        actual: '||example.com^$script,redirect-rule=%noop.js:100',
        expected: ['||example.com^$script,redirect-rule=%noop.js:100'],
        shouldConvert: false,
    },
    {
        actual: 'example.com$responseheader=set-cookie:foo',
        expected: ['example.com$header=set-cookie:foo'],
    },
    {
        actual: 'example.com$beacon',
        expected: ['example.com$ping'],
    },
    {
        actual: 'example.com$strict-third-party,queryprune=utm_source',
        expected: ['example.com$strict3p,removeparam=utm_source'],
    },
    // the priority is kept
    {
        actual: '||example.com^$script,redirect=noopjs:99',
        expected: ['||example.com^$script,redirect=noop.js:99'],
    },
    {
        actual: '@@||example.com^$script,redirect=noopjs:-1',
        expected: ['@@||example.com^$script,redirect=noop.js:-1'],
    },
    {
        actual: '||example.com^$image,redirect-rule=nooptext:5',
        expected: ['||example.com^$image,redirect-rule=noop.txt:5'],
    },
    {
        actual: '||example.com^$script,redirect=abp-resource:blank-js:5',
        expected: ['||example.com^$script,redirect=noop.js:5'],
    },
    // uBlock Origin does not have this name of Adblock Plus
    {
        actual: '||example.com^$rewrite=abp-resource:blank-css',
        expected: ['||example.com^$redirect=noop.css,stylesheet'],
    },
    {
        actual: '||example.com^$script,redirect=none:5',
        expected: ['||example.com^$script,redirect=none:5'],
        shouldConvert: false,
    },
    // an unknown resource stays as it is
    {
        actual: '||example.com^$script,redirect=unknown:5',
        expected: ['||example.com^$script,redirect=unknown:5'],
        shouldConvert: false,
    },
    // a priority has at least one digit
    {
        actual: '||example.com^$script,redirect=noopjs:',
        expected: ['||example.com^$script,redirect=noopjs:'],
        shouldConvert: false,
    },
    {
        actual: '||example.com^$script,rewrite=abp-resource:unknown',
        expected: ['||example.com^$script,redirect=abp-resource:unknown'],
    },
    {
        actual: '||example.com^$xmlhttprequest,redirect=nooptext',
        expected: ['||example.com^$xhr,redirect=noop.txt'],
    },
    // the other names of the resource types
    {
        actual: '||example.com^$xhr,redirect=nooptext',
        expected: ['||example.com^$xhr,redirect=noop.txt'],
    },
    {
        actual: '||example.com^$css,redirect=nooptext',
        expected: ['||example.com^$stylesheet,redirect=noop.txt'],
    },
    {
        actual: '||example.com^$object-subrequest,redirect=noopjs',
        expected: ['||example.com^$object,redirect=noop.js'],
    },
    {
        actual: '||example.com^$all,redirect=noopjs',
        expected: ['||example.com^$all,redirect=noop.js'],
    },
    // uBlock Origin knows the names only in lower case
    {
        actual: '||example.com^$IMAGE,redirect=noopjs',
        expected: ['||example.com^$image,redirect=noop.js'],
    },
    {
        actual: '||example.com^$~Script,DOMAIN=Example.org',
        expected: ['||example.com^$~script,domain=Example.org'],
    },
    {
        actual: '@@||example.com^$REDIRECT',
        expected: ['@@||example.com^$redirect'],
    },
    // the type is after the redirect
    {
        actual: '||example.com^$redirect=noop.js,xhr',
        expected: ['||example.com^$redirect=noop.js,xhr'],
        shouldConvert: false,
    },
    {
        actual: '||example.com^$subdocument,redirect-rule=noop.txt:-1',
        expected: ['||example.com^$subdocument,redirect-rule=noop.txt:-1'],
        shouldConvert: false,
    },
    // a type that the resource does not have
    {
        actual: '||example.com^$font,redirect=nooptext',
        expected: ['||example.com^$font,redirect=noop.txt'],
    },
    {
        actual: '||example.com^$~object,redirect=nooptext',
        expected: ['||example.com^$~object,redirect=noop.txt'],
    },
    {
        actual: '||example.com^$xmlhttprequest,redirect=noopjs',
        expected: ['||example.com^$xhr,redirect=noop.js'],
    },
    // not a resource type
    {
        actual: '||example.com^$app=com.example,redirect=noopjs',
        expected: ['||example.com^$app=com.example,redirect=noop.js,script'],
    },
    {
        actual: '||example.com^$3p,redirect=nooptext',
        expected: ['||example.com^$3p,redirect=noop.txt,image,media,subdocument,stylesheet,script,xhr,other'],
    },
    {
        actual: '||example.com/*.css$important,redirect=noopcss',
        expected: ['||example.com/*.css$important,redirect=noop.css,stylesheet'],
    },
    {
        // image type is supported by nooptext too
        actual: '||example.com^$image,redirect=nooptext',
        expected: ['||example.com^$image,redirect=noop.txt'],
    },
    {
        // eslint-disable-next-line max-len
        actual: '||example.com/images/*.png$image,important,redirect=1x1-transparent.gif,domain=example.com|example.org',
        expected: ['||example.com/images/*.png$image,important,redirect=1x1.gif,domain=example.com|example.org'],
    },
    {
        actual: '||example.com/vast/$important,redirect=empty,~third-party',
        expected: ['||example.com/vast/$important,redirect=empty,~3p'],
    },
    {
        // add source type modifiers while conversion if there is no one of them
        actual: '||example.com/images/*.png$redirect=1x1-transparent.gif,domain=example.com|example.org,important',
        expected: ['||example.com/images/*.png$redirect=1x1.gif,domain=example.com|example.org,important,image'],
    },
    {
        actual: '||example.com/*.mp4$important,redirect=noopmp4-1s,~third-party',
        expected: ['||example.com/*.mp4$important,redirect=noop-1s.mp4,~3p,media'],
    },
    {
        actual: '||ad.example.com^$redirect=nooptext,important',
        expected: ['||ad.example.com^$redirect=noop.txt,important,image,media,subdocument,stylesheet,script,xhr,other'],
    },
    {
        actual: '||imasdk.googleapis.com/js/sdkloader/ima3.js$script,important,redirect=google-ima3,domain=example.org',
        // eslint-disable-next-line max-len
        expected: ['||imasdk.googleapis.com/js/sdkloader/ima3.js$script,important,redirect=google-ima.js,domain=example.org'],
    },
    {
        actual: '||example.com^$redirect=noopvast-2.0',
        expected: ['||example.com^$redirect=noop-vast2.xml,xhr'],
    },
    {
        actual: '||example.com^$redirect=noopvmap-1.0',
        expected: ['||example.com^$redirect=noop-vmap1.xml,xhr'],
    },
    {
        actual: '||example.com^$redirect=google-ima3-dai',
        expected: ['||example.com^$redirect=google-ima-dai.js,script'],
    },
    {
        // A removed target is not emitted; the modifier stays unchanged.
        actual: '||example.com^$redirect=prevent-bab',
        expected: ['||example.com^$redirect=prevent-bab'],
        shouldConvert: false,
    },
    // $redirect-rule
    {
        actual: '||example.com^$xmlhttprequest,redirect-rule=nooptext',
        expected: ['||example.com^$xhr,redirect-rule=noop.txt'],
    },
    {
        // image type is supported by nooptext too
        actual: '||example.com^$image,redirect-rule=nooptext',
        expected: ['||example.com^$image,redirect-rule=noop.txt'],
    },
    {
        // eslint-disable-next-line max-len
        actual: '||example.com/images/*.png$image,important,redirect-rule=1x1-transparent.gif,domain=example.com|example.org',
        expected: ['||example.com/images/*.png$image,important,redirect-rule=1x1.gif,domain=example.com|example.org'],
    },
    {
        actual: '||example.com/vast/$important,redirect-rule=empty,~third-party',
        expected: ['||example.com/vast/$important,redirect-rule=empty,~3p'],
    },
    {
        // add source type modifiers while conversion if there is no one of them
        actual: '||example.com/images/*.png$redirect-rule=1x1-transparent.gif,domain=example.com|example.org,important',
        expected: ['||example.com/images/*.png$redirect-rule=1x1.gif,domain=example.com|example.org,important,image'],
    },
    {
        actual: '||example.com/*.mp4$important,redirect-rule=noopmp4-1s,~third-party',
        expected: ['||example.com/*.mp4$important,redirect-rule=noop-1s.mp4,~3p,media'],
    },
    {
        actual: '||ad.example.com^$redirect-rule=nooptext,important',
        // eslint-disable-next-line max-len
        expected: ['||ad.example.com^$redirect-rule=noop.txt,important,image,media,subdocument,stylesheet,script,xhr,other'],
    },
];

describe('network rule conversion', () => {
    describe('convertToAdg', () => {
        test.each(TO_ADG_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToAdg');
        });

        test.each(TO_ADG_ERRORS)("should throw '$error' on '$actual'", (row) => {
            expectConversionError(row, RuleConverter.convertToAdg);
        });
    });

    describe('aliases that come only from the compatibility data', () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        test('are converted to the main AdGuard name', () => {
            // The data has no such name, so another alias answers for it
            const { supports, translate } = modifiersCompatibilityTable;
            const getName = (name: string) => (name === 'new-alias' ? 'ghide' : name);
            vi.spyOn(modifiersCompatibilityTable, 'supports')
                .mockImplementation((name, platform) => supports.call(
                    modifiersCompatibilityTable,
                    getName(name),
                    platform,
                ));
            vi.spyOn(modifiersCompatibilityTable, 'translate')
                .mockImplementation((name, platform) => translate.call(
                    modifiersCompatibilityTable,
                    getName(name),
                    platform,
                ));

            const parser = new RuleParserPipeline();
            const { result } = RuleConverter.convertToAdg(parser.parse('@@||example.com^$new-alias,script'));

            expect(result.map((rule) => RuleGenerator.generate(rule))).toEqual(['@@||example.com^$generichide,script']);
            expect(() => RuleConverter.convertToAdg(parser.parse('@@||example.com^$~new-alias')))
                .toThrow("Negated modifier 'new-alias' has no AdGuard equivalent");
        });
    });

    describe('convertToUbo', () => {
        test.each(TO_UBO_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToUbo');
        });
    });
});
