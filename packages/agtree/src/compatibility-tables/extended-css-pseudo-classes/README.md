# Extended CSS pseudo-classes compatibility tables

Each file represents a specific pseudo-class. The file name is one of its names. For example, `:upward()` is represented
by the file `upward.yml`.

## Which pseudo-classes are here

AdGuard and Adblock Plus call these features Extended CSS. uBlock Origin calls them procedural cosmetic filters and
action operators. The tables have:

- Every pseudo-class that at least one adblocker handles itself, e.g. `:contains()` or `:matches-css()`.
- Standard pseudo-classes that adblockers extend: `:has()`, `:is()` and `:not()`. They have an entry for every
  platform that accepts them, also if only the browser handles them there.
- Actions, e.g. `:remove()`, because they are written like pseudo-classes.

Standard pseudo-classes that only browsers handle, such as `:hover`, `:nth-child()` or `:where()`, are **not** here. So
a name that is not in the table is not necessarily an error. The old attribute form, e.g. `[-ext-has="..."]`, is not
here either.

## File structure

Each file contains an object, where the key is either:

- The special `common` key for properties shared across all platforms
- An [actual adblocker ID](../README.md#supported-adblockers-and-platforms)

### The `common` key

The `common` key has the properties that are the same on all platforms. They are merged into each platform-specific
entry. If a field is defined in both, the platform-specific value is used.

**Example:**

```yaml
common:
  argument_type: name_value

adg_os_any|adg_ext_any|adg_safari_any:
  name: matches-property

ubo_any:
  name: matches-prop
```

### Platform-specific entries

Platforms that do not support the pseudo-class have no entry. For example, AdGuard Mini for Android (`adg_cb_android`)
has no Extended CSS, so it has entries only for `:has()`, `:is()` and `:not()`.

If only some platforms of a product have `html_filtering: true`, their entry must be the first one. A query for several
platforms, e.g. `query('contains', Platform.AdgAny)`, returns the first entry.

Each platform-specific entry is an object with the following fields:

<!-- markdownlint-disable MD013 -->

| Field | Description | Type | Default value |
| --- | --- | --- | --- |
| `name`\* | Name of the pseudo-class, without the colon. | `string` | |
| `aliases` | List of aliases (if any). | `string[]\|null` | `null` (no aliases) |
| `description` | Short description. | `string\|null` | `null` (no description) |
| `docs` | Link to the documentation. | `string\|null` | `null` (no documentation) |
| `version_added` | The version of the adblocker in which the pseudo-class was added. For AdGuard, the version of the ExtendedCss library. It is `null` if the version is not known. | `string\|null` | `null` |
| `version_removed` | The version of the adblocker in which the pseudo-class was removed. | `string\|null` | `null` |
| `deprecated` | Whether the pseudo-class is deprecated. | `boolean` | `false` |
| `deprecation_message` | Message that tells what to use instead. Required if the pseudo-class is deprecated. | `string\|null` | `null` |
| `removed` | Whether the pseudo-class is removed, so it does not work any more. | `boolean` | `false` |
| `removal_message` | Message that tells what to use instead. | `string\|null` | `null` |
| `native` | Whether browsers know the pseudo-class too, and the adblocker can leave it to them. It is about the `name`, not about the aliases. | `boolean` | `false` |
| `extended` | Whether the adblocker has its own implementation. If it is `false`, only the browser handles the pseudo-class, so its argument cannot contain extended pseudo-classes. | `boolean` | `true` |
| `action` | Whether the pseudo-class does something with the selected elements instead of selecting them, e.g. `:remove()`. A selector can have only one action, and not inside another pseudo-class. | `boolean` | `false` |
| `end_only` | Whether the pseudo-class can be used only at the end of the selector. Only an action can follow it. Required for actions. | `boolean` | `false` |
| `html_filtering` | Whether the adblocker accepts the pseudo-class in HTML filtering rules. It is about the `name`, not about the aliases. It is `false` on platforms without such rules, e.g. in Chromium extensions. | `boolean` | `false` |
| `argument_type` | Kind of the argument, see below. | `string\|null` | `null` (no argument) |
| `argument_format` | Regular expression for the argument, e.g. for the range of a number. It does not check everything, e.g. whether a selector is valid. | `string\|null` | `null` (no format) |
| `parentheses` | `required`, also if there is no argument, e.g. `:remove()` in AdGuard. `optional`: they can be left out or be empty, e.g. `:others`. `forbidden`, e.g. `:empty-trimmed`. | `string` | `required` |

<!-- markdownlint-enable MD013 -->

\*: The field is required.

The build checks these rules too:

- At least one of `native` and `extended` must be `true`.
- The `aliases` must be unique.
- `action: true` needs `end_only: true`.
- `argument_format` needs an `argument_type`, and must be a valid regular expression.
- `argument_type` cannot be used with `parentheses: forbidden`.
- `deprecated: true` needs a `deprecation_message`, and the message cannot be used without it.

### Argument types

| Value | Argument | Example |
| --- | --- | --- |
| `css_property` | CSS property and a pattern for its value | `:matches-css(display: block)` |
| `declaration_list` | CSS declarations | `:style(color: red; margin: 0)` |
| `media_query` | Media query | `:matches-media((min-width: 800px))` |
| `name_list` | Comma-separated list of names | `:watch-attr(id, class)` |
| `name_value` | Name and an optional value | `:matches-attr("data-ad"="true")` |
| `number` | Number | `:nth-ancestor(2)` |
| `number_or_selector_list` | Number or selector list | `:upward(2)`, `:upward(.ad)` |
| `selector_list` | Selector list | `:has(.ad, .banner)` |
| `text` | Text or regular expression | `:contains(Sponsored)`, `:contains(/^ads?$/i)` |
| `xpath` | XPath expression | `:xpath(//div[@id="ad"])` |

In TypeScript, the values of `argumentType` and `parentheses` are the members of the enums
`ExtendedCssPseudoClassArgumentType` and `ExtendedCssPseudoClassParentheses`.

## Names

- **Letter case.** AdGuard ignores the case of the names, so a lookup for an AdGuard platform does it too:
  `supports('Contains', Platform.AdgAny)` is `true`. `Platform.Any` contains AdGuard, so it finds this name too. For
  the other platforms, and for the methods `has()` and `getAllVariants()` of the table, which have no platform, the
  case matters.
- **Separators.** The table does not know the separator of the rule. The names that start with `-abp-` need `#?#` in
  Adblock Plus and uBlock Origin. In Adblock Plus, everything else that is not `native` needs it too.
- **Different features with the same name.** In AdGuard, `:nth-ancestor()` is separate from `:upward()`. In uBlock
  Origin it is only an alias, so `translate('nth-ancestor', Platform.UboAny)` returns the entry of `:upward()`.

## Validation

`extendedCssPseudoClassesCompatibilityTable.validate(data, ctx, platform)` adds these issues to the context:

<!-- markdownlint-disable MD013 -->

| Message ID | Type | Meaning |
| --- | --- | --- |
| `PSEUDO_CLASS_INVALID_SYNTAX` | error | The string is not a pseudo-class |
| `PSEUDO_CLASS_NOT_SUPPORTED` | error | The platform has no entry with this name |
| `PSEUDO_CLASS_REMOVED` | error | The pseudo-class does not work any more |
| `PSEUDO_CLASS_DEPRECATED` | warning | The pseudo-class works, but something else is recommended |
| `PSEUDO_CLASS_PARENTHESES_REQUIRED` | error | The parentheses are missing, e.g. `:remove` in AdGuard |
| `PSEUDO_CLASS_PARENTHESES_NOT_ALLOWED` | error | The pseudo-class must not have parentheses, e.g. `:empty-trimmed()` |
| `PSEUDO_CLASS_ARGUMENT_REQUIRED` | error | The argument is missing or consists only of whitespace |
| `PSEUDO_CLASS_ARGUMENT_NOT_ALLOWED` | error | The pseudo-class has no argument |
| `PSEUDO_CLASS_INVALID_ARGUMENT` | error | The argument does not match `argument_format` |

<!-- markdownlint-enable MD013 -->

The locations of the issues are relative to the string, or are taken from the node. The base offset of the context is
added to them.

`validate()` does not check the position in the selector (`end_only`, `action`), the selectors in the argument, or the
type of the rule (`html_filtering`), because a single pseudo-class does not have this information.
