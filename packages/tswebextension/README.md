# TSWebExtension

TypeScript library that wraps webextension api for tsurlfilter library.

Table of content:

- [TSWebExtension](#tswebextension)
    - [Browser compatibility](#browser-compatibility)
    - [Install](#install)
    - [Usage](#usage)
    - [Canvas protection](#canvas-protection)
        - [Exceptions](#exceptions)
        - [Limits](#limits)
    - [CLI](#cli)
    - [Side effects](#side-effects)
    - [API](#api)
        - [configuration](#configuration)
            - [TSWEBEXTENSION\_VERSION](#tswebextension_version)
            - [EXTENDED\_CSS\_VERSION](#extended_css_version)
            - [filters (MV2 only)](#filters-mv2-only)
                - [filterId](#filterid)
                - [content](#content)
                - [trusted](#trusted)
            - [staticFiltersIds (MV3 only)](#staticfiltersids-mv3-only)
            - [customFilters (MV3 only)](#customfilters-mv3-only)
                - [filterId](#filterid-1)
                - [content](#content-1)
                - [conversionData](#conversiondata)
            - [filtersPath (MV3 only)](#filterspath-mv3-only)
            - [rulesetsPath (MV3 only)](#rulesetspath-mv3-only)
            - [declarativeLogEnabled (MV3 only)](#declarativelogenabled-mv3-only)
            - [preregisteredScripts (MV3 only)](#preregisteredscripts-mv3-only)
                - [domains](#domains)
                - [path](#path)
            - [allowlist](#allowlist)
            - [trustedDomains](#trusteddomains)
            - [userrules (MV2)](#userrules-mv2)
                - [content](#content-2)
                - [conversionData](#conversiondata-1)
            - [userrules (MV3)](#userrules-mv3)
                - [content](#content-3)
                - [conversionData](#conversiondata-2)
            - [verbose (deprecated)](#verbose-deprecated)
            - [logLevel](#loglevel)
            - [settings](#settings)
                - [allowlistInverted](#allowlistinverted)
                - [allowlistEnabled](#allowlistenabled)
                - [collectStats](#collectstats)
                - [debugScriptlets](#debugscriptlets)
                - [stealthModeEnabled](#stealthmodeenabled)
                - [filteringEnabled](#filteringenabled)
                - [documentBlockingPageUrl](#documentblockingpageurl)
                - [assistantUrl](#assistanturl)
                - [extCssScriptUrl](#extcssscripturl)
                - [gpcScriptUrl (MV3 only)](#gpcscripturl-mv3-only)
                - [hideDocumentReferrerScriptUrl (MV3 only)](#hidedocumentreferrerscripturl-mv3-only)
                - [stealthConfig](#stealthconfig)
                    - [selfDestructFirstPartyCookies](#selfdestructfirstpartycookies)
                    - [selfDestructFirstPartyCookiesTime](#selfdestructfirstpartycookiestime)
                    - [selfDestructThirdPartyCookies](#selfdestructthirdpartycookies)
                    - [selfDestructThirdPartyCookiesTime](#selfdestructthirdpartycookiestime)
                    - [hideReferrer](#hidereferrer)
                    - [hideSearchQueries](#hidesearchqueries)
                    - [blockChromeClientData](#blockchromeclientdata)
                    - [sendDoNotTrack](#senddonottrack)
                    - [blockWebRTC](#blockwebrtc)
                    - [protectCanvas](#protectcanvas)
        - [TsWebExtension](#tswebextension-1)
            - [Properties](#properties)
                - [configuration](#configuration-1)
                - [onFilteringLogEvent](#onfilteringlogevent)
                - [isStarted](#isstarted)
            - [Methods](#methods)
                - [Canvas protection methods](#canvas-protection-methods)
                - [initStorage()](#initstorage)
                - [start()](#start)
                - [configure()](#configure)
                - [stop()](#stop)
                - [openAssistant()](#openassistant)
                - [closeAssistant()](#closeassistant)
                - [getRulesCount()](#getrulescount)
                - [retrieveRuleNode](#retrieverulenode)
                - [getMessageHandler()](#getmessagehandler)
                - [setFilteringEnabled() (MV2 only)](#setfilteringenabled-mv2-only)
                - [setCollectHitStats()](#setcollecthitstats)
                - [setDebugScriptlets()](#setdebugscriptlets)
                - [setStealthModeEnabled() (MV2 only)](#setstealthmodeenabled-mv2-only)
                - [setSelfDestructFirstPartyCookies() (MV2 only)](#setselfdestructfirstpartycookies-mv2-only)
                - [setSelfDestructThirdPartyCookies() (MV2 only)](#setselfdestructthirdpartycookies-mv2-only)
                - [setSelfDestructFirstPartyCookiesTime() (MV2 only)](#setselfdestructfirstpartycookiestime-mv2-only)
                - [setSelfDestructThirdPartyCookiesTime() (MV2 only)](#setselfdestructthirdpartycookiestime-mv2-only)
                - [setHideReferrer() (MV2 only)](#sethidereferrer-mv2-only)
                - [setHideSearchQueries() (MV2 only)](#sethidesearchqueries-mv2-only)
                - [setBlockChromeClientData() (MV2 only)](#setblockchromeclientdata-mv2-only)
                - [setSendDoNotTrack() (MV2 only)](#setsenddonottrack-mv2-only)
                - [setBlockWebRTC() (MV2 only)](#setblockwebrtc-mv2-only)
    - [Utilities](#utilities)
        - [getFilterName](#getfiltername)
        - [isUserScriptsApiEnabled](#isuserscriptsapienabled)
    - [Filtering Log API (MV2 only)](#filtering-log-api-mv2-only)
        - [events](#events)
            - [sendRequest](#sendrequest)
            - [tabReload](#tabreload)
            - [applyBasicRule](#applybasicrule)
            - [applyCosmeticRule](#applycosmeticrule)
            - [applyCspRule](#applycsprule)
            - [receiveResponse](#receiveresponse)
            - [cookie](#cookie)
            - [removeHeader](#removeheader)
            - [removeParam](#removeparam)
            - [replaceRuleApply](#replaceruleapply)
            - [contentFilteringStart](#contentfilteringstart)
            - [contentFilteringFinish](#contentfilteringfinish)
            - [stealthAction](#stealthaction)
            - [stealthAllowlistAction](#stealthallowlistaction)
            - [JsInject](#jsinject)
        - [properties](#properties-1)
            - [onLogEvent](#onlogevent)
        - [methods](#methods-1)
            - [addEventListener()](#addeventlistener)
            - [publishEvent()](#publishevent)

## Browser compatibility

| Browser                     | Version |
|-----------------------------|---------|
| Chromium-based browsers MV2 | 106     |
| Chromium-based browsers MV3 | 121     |
| Firefox                     | 78      |
| Firefox Mobile              | 113     |

## Install

```sh
pnpm add @adguard/tswebextension
```

## Usage

You can find examples in `packages/examples/tswebextension-*`

**Note:**

Before running compiled app, load the web accessible resources for redirect rules

via built-in cli:

```sh
tswebextension war [path]
```

or integrate loading in your build pipeline:

```ts
import { copyWar, DEFAULT_WAR_PATH } from '@adguard/tswebextension/cli';

const build = async () => {
    ...
    await copyWar(DEFAULT_WAR_PATH);
    ...
};
```

If path is not defined, the resources will be loaded to `build/war`
relative to your current working directory by default

**Note:**

ExtendedCss rules are applied by a prebuilt script asset. Copy it into the
extension build and pass its path from the extension root as
`settings.extCssScriptUrl`:

```ts
import { copy } from 'fs-extra';

await copy(
    'node_modules/@adguard/tswebextension/dist/extcss-inject.js',
    'build/extcss-inject.js',
);
// ...
settings: { extCssScriptUrl: '/extcss-inject.js', /* ... */ }
```

Start the path with a slash: Firefox resolves a relative `file` path against
the calling page, not the extension root, so a background page in a
subdirectory would look for the asset next to itself.

The background injects the file into a frame before the ExtendedCss rules, so
an extension that does not ship the file gets no ExtendedCss filtering.

## Canvas protection

Opt-in protection against canvas fingerprinting for Chromium MV3, Chromium
MV2 and Firefox MV2. It adds noise to the pixels a page reads through
`getImageData()`, `toDataURL()` and `toBlob()` of an HTML canvas and
`getImageData()` and `convertToBlob()` of an OffscreenCanvas. Drawing and the
canvas bitmap stay untouched. The noise is stable for a site within one
browser session and differs between sites and sessions. A frame uses the site
of its top-level document.

Protection needs `settings.filteringEnabled`, `settings.stealthModeEnabled`
and `settings.stealth.protectCanvas`. The library compiles exceptions from
filter rules and the allowlist automatically.

```ts
import { type TsWebExtension } from '@adguard/tswebextension/mv3';

async function enableCanvasProtection(app: TsWebExtension) {
    return app.setCanvasProtectionEnabled(true);
}
```

For MV2, use the root package import.
The returned `RegistrationResult` tells whether the script is installed and,
if not, why.

Requirements:

- Chromium MV3: the `userScripts` permission, host permissions and user
  scripts allowed by the user.
- Chromium MV2: host permissions and the content script
  `@adguard/tswebextension/content-script` declared at `document_start` in
  all frames.
- Firefox MV2: host permissions.
- Private windows: the extension must be allowed to run there.

Only canvases that received rendering are noised: any 2D context call that
can put device-dependent pixels on a canvas marks it for good. A canvas
filled only from `<video>` elements or `putImageData()` is read natively.

### Exceptions

- `@@||host^$stealth` and `@@||host^$stealth=fingerprinting` exclude the
  host and its subdomains by the document's own URL. A list of stealth
  options containing `fingerprinting` and the `$important` modifier are
  supported. Frames from other sites remain protected. While protection is
  enabled, the [filtering log](#onfilteringlogevent) attaches the exception
  to the request of each document it keeps native, as a
  `FilteringEventType.StealthAllowlistAction` event.
- `@@||host^$document` and the allowlist, in normal or inverted mode,
  exclude the top-level document and its frames when the browser reveals
  the top-level document's URL and it has a hostname, so frames of a
  `file:` or `about:blank` top-level document are never excluded.
  See [Limits](#limits) for browser restrictions.
  `$document` may also use `$important` or combine with `$stealth`.
  In normal mode, MV2 entries such as `example.com` cover the host and
  `www.`, while `*.example.com` covers the host and all its subdomains.
  In MV3, every entry also covers subdomains.
  In inverted mode, protection follows the same host selection as frame
  matching: a plain entry covers the host and `www.`, a `*.` entry covers the
  host and all its subdomains, a wildcard TLD entry such as `example.*`
  covers the domain and its subdomains, and the full wildcard `*.*` leaves
  every document protected. MV3 adds a `*.` twin to every plain entry, so
  plain entries also cover subdomains there, and follows its DNR rule for
  entries it cannot express: a wildcard inside a label is ignored, so its
  hosts are not selected and protection stays off there, and a wildcard TLD
  covers only the popular top-level domains of the converter.
  Hosts that only start with an entry, such as `example.community` for
  `example.com`, never match.
- `$badfilter` cancels an exception. Other forms, including paths,
  `$domain`, regular expressions and wildcard hosts such as `example.*`,
  do not affect canvas protection; the debug log counts skipped rules by reason.
  `$urlblock`, `$genericblock`, `$content` and trusted domains do not
  disable it.
- Rules with a Unicode hostname apply to canvas protection after conversion
  to punycode. The rest of filtering currently does not apply these rules.

Exceptions follow the rules and allowlist of the last `start()` or
`configure()` and apply to documents loaded afterwards. They are compiled
only while protection is enabled.

### Limits

- Only fully opaque pixels change, on canvases up to 32767 px per side and
  268435456 px in area. The noise is chosen on 8-bit sRGB values. A readout
  in another color space or pixel format shows it at the same pixels: by one
  level in an 8-bit format, by 1/255 in a float one.
- Documents without a hostname, such as `file:` pages, stay native. A frame
  with a hostname inside one uses its own hostname.
- WebGL and WebGPU readouts, an OffscreenCanvas in a worker and copies made
  through `VideoFrame`, a WebGL texture or `captureStream()` stay native.
  Big-endian platforms get no noise.
- Same-origin `about:blank`, `about:srcdoc` and `blob:` frames are protected
  by the document that contains them, a frame without a URL as soon as it is
  inserted. A frame with a URL shows an empty `about:blank` document until its
  own one loads; read through `window[index]` or by the frame's name on
  `window` or `document` in the same synchronous run as its insertion, that
  document stays native. A frame in a shadow root created from markup, e.g.
  `<template shadowrootmode>` or `setHTMLUnsafe()`, is protected once the
  page reads it through `contentWindow`, `contentDocument` or
  `getSVGDocument()`. `data:` frames, sandboxed frames without `allow-same-origin` and
  `about:blank` or `blob:` popups stay native. A popup or a sandboxed frame
  that loads a matching URL gets the script like any other document.
- A cross-origin frame learns its top-level document from
  `location.ancestorOrigins`, which gives its origin only. Firefox before 148 has
  no such list, and Firefox 148 lists `"null"` when the embedder sets
  `referrerpolicy="no-referrer"` or `"same-origin"` on the frame. The frame
  then uses its own hostname, so it gets the same noise on every site, and
  inherits no document exclusions.
- Chromium MV2 has no early script registration. The content script sends
  one request per `http:` or `https:` document to
  `https://<extension ID>.tswebextension.invalid:1/`, which the background
  page answers with the engine, or with nothing when the document is not
  protected. The content script then inserts the engine as an inline page
  script before page scripts run. The content script cannot know whether the
  document is protected, so the request is synchronous except in documents
  that already got the engine, XML documents and frames that forbid
  `sync-xhr`: every document costs one synchronous round trip to the
  background page, whether protection is on or off. Without the background
  page, e.g. while it starts, the request fails in the browser without a DNS
  lookup or connection, because port 1 is blocked. Some documents get the
  engine injected with `tabs.executeScript` when they commit, after their
  first scripts: frames that forbid `sync-xhr` by Permissions Policy,
  documents with an opaque origin such as sandboxed frames, frames that
  load while their top-level document navigates, and documents where the
  request fails. Chromium before 106 sends no request, so all documents
  there get the engine this way.
- Firefox before 128 runs registered scripts only in the content script
  sandbox, so the script there inserts the engine as an inline page script.
  On a page whose CSP blocks inline scripts it falls back to a `blob:` script,
  which runs after the page's first scripts or not at all. Firefox before 97
  has no `canvas` on `ImageBitmapRenderingContext`, so a canvas filled only
  through `transferFromImageBitmap()` is read natively there.
- A document loaded before the script is registered stays native until
  reload. Chromium MV3 keeps registered user scripts across browser restarts:
  `initStorage()` removes the previous session's script, and documents loaded
  before that get the previous session's seed.
- The protection is detectable and a determined page can defeat it. The
  noise shows when the same content is read at several offsets, and page
  code that runs inside a wrapped call sees the engine's stack frames. The
  engine defines nothing on the global object, and its wrappers keep the
  native name, length and source text.
- A protected readout costs time proportional to its area: a few
  milliseconds for 1280×720. `toDataURL()` and `toBlob()` also copy the
  canvas before encoding, through one more private canvas when it has
  transparent pixels.

## CLI

The console interface provides useful tools for building extensions.

```text
Usage: tswebextension [options] [command]

CLI to some development utils

Options:
    -V, --version     output the version number
    -h, --help        display help for command

Commands:
    war [path]        Downloads web accessible resources for redirect rules
    help [command]    display help for command
```

## Side effects

In this project, the `sideEffects` field is defined as follows in the `package.json` file:

```json
"sideEffects": [
    "dist/assistant-inject.js",
    "dist/content-script.js",
    "dist/content-script.mv3.js",
    "dist/extcss-inject.js",
    "dist/gpc.mv3.js",
    "dist/hide-document-referrer.mv3.js"
]
```

This configuration indicates that the specified files have side effects
and should not be tree-shaken by the bundler. These files will modifying
the global scope, which are essential for the correct functioning of the
application.

By explicitly listing these files, we ensure that they are included
in the final bundle, even if they do not have any direct imports or
exports that are used elsewhere in the codebase.

In the content script, we need access to `@adguard/assistant` only
when the user clicks 'block ad manually'. Therefore, we marked files
with `@adguard/assistant` as side effects. We also added a required
field to the configuration object to ensure the assistant is bundled
inside the final extension, allowing `tswebextension` to load it
on-demand.

Same approach with dynamic injecting we use for stealth options GPC and Hide
Document Referrer. Handlers for these options will dynamically register content
scripts via `scripting.registerContentScript`.

The ExtendedCss engine follows the same pattern: `dist/extcss-inject.js`
installs the engine in the document's ISOLATED world, and the background
injects it before the matching rules. A consumer bundler must keep the file
and the extension must ship it under `settings.extCssScriptUrl`.

## API

The main idea of the library is to provide a common interface
for different browsers and manifest versions
via [Configuration](#configuration) object.

[TsWebExtension](#tswebextension-1) class provides a set of methods
for filtering content from the extension's background context.

MV2 submodule also provides a set of methods for [filtering log management](#filtering-log-api-mv2-only).

### configuration

type: `Configuration`

Configuration object.

#### TSWEBEXTENSION_VERSION

type: `string`

Version of the library.

#### EXTENDED_CSS_VERSION

type: `string`

Version of the extended css module, used in current library version.

#### filters (MV2 only)

type: `FilterMV2[]`

List of filters.

##### filterId

type: `number`

Filter identifier.

##### content

type: `Uint8Array[]`

AGTree byte buffer chunks.

##### trusted

type: `boolean`

Determines if filter list js rules should be executed.

#### staticFiltersIds (MV3 only)

type: `number[]`

List of static filters ids.

#### customFilters (MV3 only)

type: `CustomFilterMV3[]`

List of custom filters that can be added/edited/deleted by the user.

##### filterId

type: `number`

Filter identifier.

##### content

type: `string`

Converted filter list content (rules converted to AdGuard format).

##### conversionData

type: `ConversionData`

Conversion data from `FilterList.getConversionData()`, containing:

- `originals`: Array of original rule texts that were converted
- `conversions`: Map of line start offsets in converted content to indexes in the originals array

#### filtersPath (MV3 only)

type: `string`

Path to the filter list file.

#### rulesetsPath (MV3 only)

type: `string`

Path to directory with converted rule sets.

#### declarativeLogEnabled (MV3 only)

type: `boolean`

Enables matching declarative rules for filtering log.

#### preregisteredScripts (MV3 only)

type: `{ domains: string[]; path: string }` (optional)

Build-time preregistered script configuration. Registers persistent content
scripts for `domains` and skips dynamic injection of both JS (`#%#`) and
scriptlet (`#%#//scriptlet`) rules they cover. When preregistration is
configured, toggling debug scriptlets via `setDebugScriptlets()` queues an
asynchronous re-evaluation that disables or restores preregistration.

##### domains

type: `string[]`

Domains with build-time preregistered scripts. Each domain's `www.` alias
is derived automatically at runtime.

##### path

type: `string`

Path to the preregistered script artifacts directory (contains
`manifest.json`, the shared bundle, one function file per scriptlet, one file
per rule, and the cleanup file — see
`@adguard/tswebextension/mv3/preregistered-scripts/build-contract`).
If none of the configured hosts or their `www.` aliases has a surviving local
JS or scriptlet rule, the manifest is not needed and reconciliation removes
old preregistrations when it succeeds without errors. Hosts kept on the dynamic
path, `$url`-modified rules and rules cancelled by runtime cosmetic exceptions
do not count. While preregistration is enabled, if any expanded host still has
such a rule, a missing or invalid manifest fails the entire sync, even if that
rule would later prove to lack a generated file. Previous registrations and
coverage are kept, including those for hosts that have switched to dynamic
injection or have no surviving rules.
Coverage is derived from the registration plan or, after a partial failure,
from the active registrations. If syncing throws, the last published coverage
is kept, or the boot snapshot if none has been published. If the active
registrations cannot be read after a partial failure, coverage is empty even
if old registrations remain. Outermost documents that loaded before the
current service worker started are judged against the boot snapshot; if the
boot read failed, that snapshot is empty. Later outermost documents use the
last published coverage. Subframes are not part of either: their coverage is
always the dynamic path.

Coverage applies to outermost documents only, including a prerendered
document whose frame id is not zero: a subframe's verdict depends on the
main frame's rule and URL, and the page cannot read that URL when the
domains differ. Subframes therefore always stay on the dynamic injection
path, where the engine sees the main-frame rule; they trade
`document_start` timing for the correct verdict. The runtime registers each
hostname of the configured expansion with at least one covered rule unless
its exceptions require the dynamic path. Rules without generated files also
stay on the dynamic path.

At runtime, each configured hostname (plus its `www.` alias) is matched
against the engine with `$path` ignored, the matching rules are hashed, and
a persistent content script is registered with
`js: [shared bundle, ...scriptlet function files, ...per-rule files, cleanup]`
and `excludeMatches: [...supported URL exclusions]`. The
browser then skips the script on those pages, so no page gate is needed and
the exceptions apply before injection. The exclusions are resolved on each
sync from the allowlist lines of the filters the engine was created with
(`EngineApi.getExceptionSources()`), so a `$badfilter` of another filter, a
user rule and a filter update all resolve against the rules the engine
actually matches with when present. Remote custom filters enter the engine and
the scan only when the userScripts API is enabled; the enabled check calls
`getScripts()` and requires `execute` to be defined. When it is not enabled,
custom-filter exceptions may still be converted to dynamic network rules, but
they do not exclude preregistered scripts. A page could therefore receive a
preregistered script even when a custom-filter network exception is applied.
A scriptlet function file carries only the implementations the host's rules
use; the per-rule file enforces any `$path` condition via `location`; the
cleanup file runs last, deleting the coordination `window` property before
page scripts run.

The synthetic root request used by both the build-time collector and the
runtime sync is shared through
`@adguard/tswebextension/mv3/preregistered-scripts/root-request`
(`getPreregisteredRootUrl`, `createPreregisteredRootRequest`), so both sides
query the engine with the same URL.

Preregistered executions bypass hit logging; the filtering log lists the
matched local rules regardless of whether the preregistered or the dynamic
path applied them, and an in-page execution failure is not observable.

Known limitations:

- Scriptlet executions are deduped by rule hash, unlike the dynamic path;
  both paths rely on scriptlets being idempotent.
- The scanner keeps a host on the dynamic path for some JS-disabling exceptions
  it does not convert to exclusions, including a wildcard inside the path, a
  query, a scheme-agnostic host-wide exception, an uppercase path without
  `$match-case`, or an uppercase spelling of the host. A JS-keeping exception
  ranked at least as high as a disabling exception also keeps the host dynamic.
  Uppercase host spellings fall back conservatively because lowercasing them for
  an exclusion may change which pages lose scriptlets. Only affected hosts fall
  back, but a global wildcard host rule such as `@@*/ads$document` can keep all
  configured hosts and their `www.` aliases dynamic, even when it matches only
  some pages. Those hosts lose the earlier preregistered injection path.
- The path of a match pattern is compared case-sensitively by the browser and
  case-insensitively by the engine, so an uppercase spelling of an excluded
  path (`/ADS` for `/ads`) still receives the scriptlets. A rule whose path is
  written in uppercase without `$match-case` keeps its host on the dynamic path
  instead.
- An active JS-disabling bare exception with a recognized host token keeps a
  registered host on the dynamic path when the token occurs in its hostname:
  for example, `@@localhost/ads$document` and `@@localhost:8080/ads$document`
  for `localhost`, and `@@example.com:8080/ads$document` for `example.com`.
  Recognized bare single-label or port-bearing tokens that do not occur in the
  hostname use the host-less handling described below.
- A JS-disabling exception that names no host (`@@/ads/$document`, a regexp)
  cannot be excluded from a registration. One that matches the host's root
  page, or whose `$domain` list allows the host, keeps the host on the dynamic
  path; any other is only logged at debug level, so a page it happens to match
  still receives the scriptlets while the engine injects nothing there.
- A November 2026 report of a Chromium probe found that a match pattern without
  a port matches any port, while one with a port matches only that one. With
  that behavior, an exclusion emitted for a `||host/path` exception covers a URL
  with an explicit port (`https://youtube.com:8443/ads`) although the engine's
  `||host/path` does not match it. Coverage ignores the port, so dynamic injection
  also skips the covered rule: the page receives no scriptlet.
- A bare pattern that names another site with a multi-label host and no port,
  or a scheme substring of another site (`@@example.org/ads$document`,
  `@@https://example.org/ads$document`, `@@://example.org/ads$document`), is
  ignored, although the engine matches its text anywhere in a URL: a registered
  page whose path or query happens to contain that text still receives the
  scriptlets while the engine injects nothing there. Treating every such pattern
  as reaching every host may keep registered hosts on the dynamic path, so the
  fast path is kept and this divergence is stated instead.
- Subframes never take the fast path: they are injected dynamically, on
  `webRequest.onResponseStarted` or `webNavigation.onCommitted`, after the
  frame's document starts. A frame whose own inline script reads a property
  before that moment wins the race, and in the cold-start window (browser or
  service-worker start, while the engine is still being built) the frame may
  receive no rules at all. The top-level document is unaffected.
- The preregistered path is shipped for the Chromium-based MV3 targets only:
  the artifacts are generated and committed for Chromium, Opera and Edge, so
  the Firefox MV3 package has no preregistration and stays fully dynamic.
- `$url`-modified rules are never preregistered: the engine is queried per
  hostname root, so they stay on the dynamic injection path.
- A page that started before a sync removed a `#%#` JS rule can execute it
  twice: the preregistered file already ran it, and the dynamic path runs
  it again because the coordination set only dedupes within one
  registration execution and `cleanup` deletes it before page scripts run.
  Re-executing a scriptlet is harmless; arbitrary JS is not idempotent.

#### allowlist

type: `string[]`

List of hostnames or domains of sites, which should be excluded
from blocking or which should be included in blocking depending
on the value of [allowlistInverted](#allowlistinverted) setting value.

A plain entry such as `example.com` covers that host and its `www.` subdomain,
while a `*.example.com` entry covers the domain and all its subdomains. An entry
never covers a host that only starts with it: `example.com` does not cover
`example.community`. A scheme, credentials, a port, a path, a query, a
fragment or a trailing root label dot are not a part of an entry and are
ignored: `example.com/path` and `https://example.com./` cover the whole host.
An entry that describes no host, such as `*`, `**` or `*.`, is ignored; the
full wildcard is `*.*`.

In MV3, every entry also covers subdomains in the regular allowlist mode. In the
inverted mode network filtering, frame matching and canvas protection select the
same hosts: the listed domain together with all its subdomains, the `www.`
variant of a plain entry, and for a wildcard TLD only the popular top-level
domains of the DNR converter. A plain entry covers subdomains in MV3 as well,
through the `*.` twin that its DNR rule needs. An entry the DNR rule cannot
express, such as `*example.com`, is ignored, and the full wildcard `*.*` filters
every host.

#### trustedDomains

type: `string[]`

List of domain names of sites, which should be temporary excluded from document blocking.

#### userrules (MV2)

##### content

type: `string`

Converted filter list content (rules converted to AdGuard format).

##### conversionData

type: `ConversionData`

Conversion data from `FilterList.getConversionData()`, containing:

- `originals`: Array of original rule texts that were converted
- `conversions`: Map of line start offsets in converted content to indexes in the originals array

#### userrules (MV3)

##### content

type: `string`

Converted filter list content (rules converted to AdGuard format).

##### conversionData

type: `ConversionData`

Conversion data from `FilterList.getConversionData()`, containing:

- `originals`: Array of original rule texts that were converted
- `conversions`: Map of line start offsets in converted content to indexes in the originals array

#### <a name="verbose"></a>verbose (deprecated)

type: `boolean | undefined`

Optional flag responsible for logging. Defaults to true. Will be removed in the next minor version.

#### logLevel

type: `string | undefined`

Optional flag that sets logging level, defaults to 'error'.
Available levels: 'error', 'warn', 'info', 'debug', 'trace'.

#### settings

type: `SettingsConfig`

Settings configuration object.

##### allowlistInverted

type: `boolean`

If this flag is true, the application will work ONLY with domains
from the [allowlist](#allowlist), otherwise it will work everywhere
EXCLUDING domains from the list.

##### allowlistEnabled

type: `boolean`

Flag specifying [allowlist](#allowlist) enable state. We don't use
allowlist array length condition for calculate enable state,
because it's not cover case with empty list in inverted mode.

##### collectStats

type: `boolean`

Enables the CSS hits counter if true. Collection stays disabled on documents
where filtering is disabled by the allowlist.

##### debugScriptlets

Optional, type: `boolean`

Defaults to false. Enables scriptlets logging in console if true.

##### stealthModeEnabled

type: `boolean`

Enables stealth mode if true.

##### filteringEnabled

type: `boolean`

Enables filtering if true.

##### documentBlockingPageUrl

type: `string`

Redirect url for blocking rules with `$document` modifier. The page receives the
`url`, `rule` and `filterId` query parameters. When the applied rule has a
`$reason` modifier, the page also receives the unescaped reason text in the
`reason` query parameter. The `rule` and `reason` values are filter-list text,
so the page must escape them before it shows them.

##### assistantUrl

type: `string`

Path to the assembled `@adguard/assistant` module. Necessary for lazy on-demand loading of the assistant.

##### extCssScriptUrl

type: `string`

Path to the prebuilt script that applies ExtendedCss rules. Copy
`dist/extcss-inject.js` from this package into the extension and pass its path
from the extension root, starting with a slash, e.g. `/extcss-inject.js`.
Firefox resolves a relative path against the calling page, so the leading
slash is required when the background page lives in a subdirectory. The
background injects this file into a frame before it injects the matching
ExtendedCss rules, so the extension must ship it. Without the option
ExtendedCss rules do not apply.

The option is required: a configuration persisted by a previous version no
longer passes validation, so merge the stored settings with the new defaults
on upgrade. The file must also come from the same package version. The asset
carries its build version. When the versions differ, the apply function
reports the failure to the background, which logs it as an error instead of
running an older engine.

##### gpcScriptUrl (MV3 only)

type: `string`

Path to the content script that set GPC Signal. Necessary for `Do Not Track` stealth option.

##### hideDocumentReferrerScriptUrl (MV3 only)

type: `string`

Path to the content script that hides the document referrer.
Necessary for `Hide Search Queries` stealth option.

##### stealthConfig

type: `StealthConfig`

Stealth mode configuration object.

###### selfDestructFirstPartyCookies

type: `boolean`

Should the application set a fixed lifetime
from [selfDestructFirstPartyCookiesTime](#selfdestructfirstpartycookiestime)
for first-party cookies.

###### selfDestructFirstPartyCookiesTime

type: `number`

Time in minutes to delete first-party cookies.

###### selfDestructThirdPartyCookies

type: `boolean`

Should the application set a fixed lifetime
from [selfDestructThirdPartyCookiesTime](#selfdestructthirdpartycookiestime)
for third-party cookies.

###### selfDestructThirdPartyCookiesTime

type: `number`

Time in minutes to delete third-party cookies.

###### hideReferrer

type: `boolean`

Should the application hide the origin referrer in third-party
requests by replacing the referrer url with the request url.

###### hideSearchQueries

type: `boolean`

Should the application hide the original referrer from the search
page containing the search query in third-party queries, replacing
the referrer url with the request url.

###### blockChromeClientData

type: `boolean`

For Google Chrome, it removes the 'X-Client-Data' header from
the requests, which contains information about the browser version
and modifications.

###### sendDoNotTrack

type: `boolean`

Includes HTTP headers 'DNT' and 'Sec-GPC' in all requests.

Read more about DNT: <https://en.wikipedia.org/wiki/Do_Not_Track>.

Read more about GPC: <https://globalprivacycontrol.org>.

###### blockWebRTC

type: `boolean`

Blocks the possibility of leaking your IP address through WebRTC, even if you use a proxy server or VPN.

###### protectCanvas

type: `boolean | undefined`

Optional `settings.stealth.protectCanvas`; omitted means disabled. Requires
filtering and stealth mode. See
[Canvas protection](#canvas-protection) for scope and prerequisites.

### TsWebExtension

#### Properties

##### configuration

type: `ConfigurationMV2Context | ConfigurationMV3Context`

Configuration context with an omitted array of rule and domain strings loaded in the filter engine.

It is used to reduce memory consumption when storing configuration data in memory.

##### onFilteringLogEvent

type: `EventChannel<FilteringLogEvent>`

Event channel for [filtering log events](#filtering-log-api-mv2-only).

##### isStarted

type: `boolean`

Is app started.

#### Methods

##### Canvas protection methods

Available in MV2 and MV3:

- `setCanvasProtectionEnabled(enabled: boolean): Promise<RegistrationResult>`
- `getCanvasProtectionState(): RegistrationResult`

The setter rejects when there is no application configuration. Every method
returns the
registration state, `CanvasRegistrationStatus`: `Installed`, `Disabled`,
`Unavailable` with a `requiredUserAction`, or `Failed`. In Chromium MV2
`Installed` means the script is set up for injection: no browser
acknowledges it, and a document where injection fails, e.g. after the user
limited the extension's site access, stays native without an error. `start()` and
`configure()` return it as `canvasProtection`. A later `configure()`
replaces setter changes with its own `settings.stealth.protectCanvas` and
recalculates exceptions; omitting the setting disables protection. Changes
apply to documents loaded afterwards.

`RegistrationResult` fields:

- `status`, `reason`, `requiredUserAction`: the verdict. The texts are
  English diagnostics for logs.
- `requested`: the gates and the exceptions revision of the last request.
- `installed`: the revision and generation of the script the browser last
  accepted, or `Unavailable` when no script is registered.
- `operations`: browser calls of the request in order, with the browser
  error of each failed one.

On `Unavailable`, ask the user for `requiredUserAction`, e.g. to allow user
scripts in Chromium MV3, and call `setCanvasProtectionEnabled(true)` again
afterwards. A pending request also reports `Unavailable` until its promise
resolves.

##### initStorage()

type: `() => Promise<void>`

Initialize app persistent data. This method called as soon
as possible and allows access to the actual context before
the app is started.

##### start()

type: `(configuration: TConfiguration) => Promise<TConfigurationResult>`

Starts the app.

Also updates webRTC privacy.network settings on demand and flushes browser in-memory request cache.

##### configure()

type: `(configuration: TConfiguration) => Promise<TConfigurationResult>`

Updates the configuration.

Also updates webRTC privacy.network settings on demand and flushes browser in-memory request cache.

**MV3 Error Handling:** When using Manifest V3,
the `ConfigurationResult` returned by `configure()` and `start()`
contains multiple fields with errors and limitations
that **must be checked**:

- **`staticFiltersStatus.errors`**: Array of
  `FailedEnableRulesetsError` instances if
  `browser.declarativeNetRequest.updateEnabledRulesets` fails.
  The browser does not update or enable any rulesets if any single
  ruleset is not found.
- **`dynamicRules.errors`**: Array of conversion errors that occurred
  during dynamic rules conversion (custom filters, user rules,
  allowlist) and of rebuilt CSP rules from those filters.
- **`cspRules.errors`**: Array of conversion errors of rebuilt CSP rules
  from built-in filters. Errors of user rules are reported in
  `dynamicRules.errors`, so the two channels are disjoint.
- **`dynamicRules.limitations`**: Array of limitation errors for dynamic rules
  omitted due to the browser quotas: regular conversion and rebuilt CSP rules.
- **`sessionRules.limitations`**: Array of limitation errors for session
  rules omitted due to the browser quotas. Session rules have their own quota,
  so their limitations are never mixed into the dynamic counters.

Rebuilt CSP rules replace only the CSP rules stored in the rule set metadata,
so rule sets must be built with `exclude-unsafe-rules` (see
`@adguard/dnr-rulesets`). Otherwise the static copy of a CSP rule stays in the
rule set and a `$csp` exception has no effect.

Dynamic rules counters (`dynamicRules.counts`) are final: rebuilt CSP
rules are already included.

**These errors are not thrown** but returned in the result.
**You must check these fields for critical errors and handle them
appropriately** (e.g., throw, log, notify the user).

```ts
const result = await tsWebExtension.configure(configuration);

// Check static filter errors
if (result.staticFiltersStatus.errors.length > 0) {
    console.error('Failed to enable rulesets:', result.staticFiltersStatus.errors);
}

// Check dynamic rules errors
if (result.dynamicRules) {
    if (result.dynamicRules.errors.length > 0) {
        console.error('Dynamic rules conversion errors:', result.dynamicRules.errors);
    }
}

// Check CSP rules errors of built-in filters
if (result.cspRules && result.cspRules.errors.length > 0) {
    console.error('CSP rules conversion errors:', result.cspRules.errors);
}

// Check limitations
if (result.dynamicRules && result.dynamicRules.limitations.length > 0) {
    console.warn('Rules were omitted due to browser quotas:', result.dynamicRules.limitations);
}
if (result.sessionRules && result.sessionRules.limitations.length > 0) {
    console.warn('Session rules were omitted due to browser quotas:', result.sessionRules.limitations);
}
```

##### stop()

type: `() => Promise<void>`

Stops the app.

##### openAssistant()

type: `(tabId: number) => void`

Opens the assistant in the specified tab.

##### closeAssistant()

type: `(tabId: number) => void`

##### getRulesCount()

type: `() => number`

Returns number of active rules.

##### retrieveRuleNode

type: `(filterId: number, ruleIndex: number): AnyRule | null`

Retrieves rule node from engine by filter id and rule index.

##### getMessageHandler()

type: `() => MessageHandlerMV2 | MessageHandlerMV3`

Returns a message handler that will listen to internal messages,
for example: message for get computed css for content-script.

##### setFilteringEnabled() (MV2 only)

type: `(isFilteringEnabled: boolean) => Promise<void>`

Updates [filteringEnabled](#filteringenabled) configuration value without re-initialization of engine.

Also updates webRTC privacy.network settings on demand and flushes browser in-memory request cache.

Throws error if [configuration](#configuration) is not set.

##### setCollectHitStats()

type: `(isCollectStats: boolean) => void`

Updates [collectStats](#collectstats) configuration value without
re-initialization of engine.

The new value is propagated to content scripts. CSS hits collection is
paused or resumed in already-open tabs without a reload. Collection stays
disabled on documents where filtering is disabled by the allowlist.

Throws error if [configuration](#configuration) is not set.

##### setDebugScriptlets()

type: `(isDebugScriptlets: boolean) => void`

Updates [debugScriptlets](#debugscriptlets) configuration value
without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setStealthModeEnabled() (MV2 only)

type: `(value: isStealthModeEnabled) => Promise<void>`

Updates [stealthModeEnabled](#stealthmodeenabled) configuration value without re-initialization of engine.

Also updates webRTC privacy.network settings on demand.

Throws error if [configuration](#configuration) is not set.

##### setSelfDestructFirstPartyCookies() (MV2 only)

type: `(isSelfDestructFirstPartyCookies: boolean) => void`

Updates [selfDestructFirstPartyCookies](#selfdestructfirstpartycookies)
stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setSelfDestructThirdPartyCookies() (MV2 only)

type: `(isSelfDestructThirdPartyCookies: boolean) => void`

Updates [selfDestructThirdPartyCookies](#selfdestructthirdpartycookies)
stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setSelfDestructFirstPartyCookiesTime() (MV2 only)

type: `(selfDestructFirstPartyCookiesTime: number) => void`

Updates [selfDestructFirstPartyCookiesTime](#selfdestructfirstpartycookiestime)
stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setSelfDestructThirdPartyCookiesTime() (MV2 only)

type: `(selfDestructThirdPartyCookiesTime: number) => void`

Updates [selfDestructThirdPartyCookiesTime](#selfdestructthirdpartycookiestime)
stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setHideReferrer() (MV2 only)

type: `(isHideReferrer: boolean) => void`

Updates [hideReferrer](#hidereferrer) stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setHideSearchQueries() (MV2 only)

type: `(isHideSearchQueries: boolean) => void`

Updates [hideSearchQueries](#hidesearchqueries) stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setBlockChromeClientData() (MV2 only)

type: `(isBlockChromeClientData: boolean) => void`

Updates [blockChromeClientData](#blockchromeclientdata) stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setSendDoNotTrack() (MV2 only)

type: `(isSendDoNotTrack: boolean) => void`

Updates [sendDoNotTrack](#senddonottrack) stealth config value without re-initialization of engine.

Throws error if [configuration](#configuration) is not set.

##### setBlockWebRTC() (MV2 only)

type: `(isBlockWebRTC: boolean) => Promise<void>`

Updates [blockWebRTC](#blockwebrtc) stealth config value without re-initialization of engine.

Also updates webRTC privacy.network settings on demand.

Throws error if [configuration](#configuration) is not set.

## Utilities

Separate entry point for utilities that can be used in the extension.

They can be imported like this:

```ts
import { getFilterName, isUserScriptsApiEnabled } from '@adguard/tswebextension/mv3/utils';
```

### getFilterName

type: `(filterId: number) => string`

For the specified filter identifier the filter file name is generated
with an extension, in which the text filter rules should be saved.

### isUserScriptsApiEnabled

type: `() => boolean`

Returns `true` if user scripts API is available and enabled, `false` otherwise.

## Filtering Log API (MV2 only)

Provides a set of methods for [filtering log events](#filtering-log-api-mv2-only) management.

### events

#### sendRequest

type: `SendRequestEvent`

Dispatched on request sending.

#### tabReload

type: `TabReloadEvent`

Dispatched on tab reload.

#### applyBasicRule

type: `ApplyBasicRuleEvent`

Dispatched on request block or allowlist rule matching.

#### applyCosmeticRule

type: `ApplyCosmeticRuleEvent`

Dispatched on elemhide, css or html rule applying.

#### applyCspRule

type: `ApplyCspRuleEvent`

Dispatched on csp rule applying.

#### receiveResponse

type: `ReceiveResponseEvent`

Dispatched on response receiving.

#### cookie

type: `CookieEvent`

Dispatched on cookie removing or modifying.

#### removeHeader

type: `RemoveHeaderEvent`

Dispatched on request or response header removing.

#### removeParam

type: `RemoveParamEvent`

Dispatched on request or response param removing.

#### replaceRuleApply

type: `ReplaceRuleApplyEvent`

Dispatched on replace rule applying.

#### contentFilteringStart

type: `ContentFilteringStartEvent`

Dispatched on content filtering start.

#### contentFilteringFinish

type: `ContentFilteringFinishEvent`

Dispatched on content filtering end.

#### stealthAction

type: `StealthActionEvent`

Dispatched on stealth action.

#### stealthAllowlistAction

type: `StealthAllowlistActionEvent`

Dispatched on preventing stealth action with `$stealth` rule.

#### JsInject

type: `JsInjectEvent`

Dispatched on js inject into page context.

### properties

#### onLogEvent

type: `EventChannel<FilteringLogEvent>`

Event channel for [filtering log events](#filtering-log-api-mv2-only).

### methods

#### addEventListener()

type:

```ts
<T extends FilteringEventType>(type: T, listener: FilteringLogListener<ExtractedFilteringLogEvent<T>>) => void
```

Registers a listener for the specified filtering event type.

#### publishEvent()

type:

```ts
<T extends FilteringLogEvent>(event: T) => void
```

Dispatch the specified filtering event.

## Documentation

- [Changelog](CHANGELOG.md)
- [Development guide](../../DEVELOPMENT.md)
- [LLM agent rules](AGENTS.md)
