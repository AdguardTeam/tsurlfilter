# Validators

This directory contains validators for modifier value formats. Validators are used to
validate modifier values in filter rules and provide detailed error messages when
validation fails.

## API

### `validate(validatorName, value, ctx, platform?)`

Validates a value using the specified validator. Issues are written into the
provided `ValidationContext`.

**Parameters:**

- `validatorName` - Name of the validator to use (see available validators below)
- `value` - String value to validate
- `ctx` - `ValidationContext` instance to collect issues into
- `platform` - Optional `Platform` to validate against. The products do not
  accept the same values in `csp_value`, `dns_rewrite_value`, `permissions_value`,
  `pipe_separated_dns_types`, `pipe_separated_domains`,
  `pipe_separated_denyallow_domains` and `pipe_separated_methods`.
  For several products, e.g. for `Platform.AdgAny`,
  only the values that all of them accept are valid, but the limits of content
  blockers and of Manifest V3 count only for their own platforms, e.g. for
  `Platform.UboExtChromeMv3`. The default is `Platform.Any`, or
  `Platform.AdgDnsAny` for the values that only the DNS products have.

**Throws:** Error if the validator name is not recognized.

**Example:**

```typescript
import { validate } from './compatibility-tables/validators';
import { ValidationContext } from './compatibility-tables/validators/validation-context';

const ctx = new ValidationContext();
validate('pipe_separated_domains', 'example.com|example.org', ctx);
if (!ctx.valid) {
  console.error(ctx.issues);
}
```

### `isRegisteredValidator(validatorName: string): boolean`

Type guard to check if a validator is registered. Unlike `KNOWN_VALIDATORS`, it does not include `redirect_resource`.

**Parameters:**

- `validatorName` - Name to check

**Returns:** `true` if the validator exists, `false` otherwise

**Example:**

```typescript
import { isRegisteredValidator } from './compatibility-tables/validators';

if (isRegisteredValidator('pipe_separated_domains')) {
  // validator exists
}
```

### `KNOWN_VALIDATORS: ReadonlySet<string>`

Set of all available validator names. Useful for iterating over all validators
or checking if a name exists.

**Example:**

```typescript
import { KNOWN_VALIDATORS } from './compatibility-tables/validators';

console.log(Array.from(KNOWN_VALIDATORS));
// ['pipe_separated_apps', 'pipe_separated_domains', ...]
```

## Available Validators

### Pipe-Separated List Validators

These validators validate lists of items separated by the vertical bar `|`.

#### `pipe_separated_apps`

Validates app names for the `$app` modifier.

**Supports:**

- Any name, because AdGuard uses the text as it is. A comma must be escaped
- Wildcard (`*`) at the end of a name
- Regex patterns

**Valid examples:**

- `Example.exe`
- `Example App (x64).exe`
- `Example\,App.exe` (escaped comma)
- `com.example.*`
- `com.example.app`
- `Example.exe|com.example.app`

**Invalid examples:**

- `*.example` (wildcard not at the end)
- `Example,App.exe` (unescaped comma)

---

#### `pipe_separated_domains`

Validates domain names for the `$domain`, `$to` and `$top` modifiers.

**Supports:**

- Valid domain names and hostnames, in any letter case
- Wildcard TLD (e.g., `example.*`), except for uBlock Origin with Manifest V3
- Wildcard subdomain (e.g., `*.example.com`), only for AdGuard apps
- `*`, only for the apps and the browser extensions of AdGuard
- Regex patterns (e.g., `/^example\.(com\|org)$/`), only for AdGuard and uBlock
  Origin. For AdGuard apps, `/` and `|` must be escaped in them, and for uBlock
  Origin, `/`. The syntax that only the regular expressions of AdGuard apps have,
  e.g. `(?i)`, is valid only for them
- IPv6 addresses in brackets
- Negation with `~` prefix (e.g., `~example.com`)

Regex patterns are not valid for the content blocker of Android and for uBlock
Origin with Manifest V3. For Safari content blockers, they have a warning, because
only Safari 26 and later versions support them.

With Manifest V3, some domains are supported only in the rules that the browser does
not apply, e.g. in rules with `$popup`: regex patterns and the `*` of `$domain` for
the AdGuard extension, and wildcard TLDs for Adblock Plus. This depends on the whole
rule, so `RuleValidator` checks it.

For AdGuard apps, a domain or a regex pattern can be at most 255 bytes long.

**Valid examples:**

- `example.com`
- `example.com|example.org`
- `~example.com` (negated domain)
- `[::1]` (IPv6 address)
- `example.*` (wildcard TLD)
- `*.example.com` for AdGuard apps (wildcard subdomain)
- `/^example\.(com\|org)$/` (regex pattern)

**Invalid examples:**

- `/^example\.(com|org)$/` for AdGuard apps (unescaped `|`)
- `example..com` (empty label)
- `exam[le.com` (invalid characters)

---

#### `pipe_separated_denyallow_domains`

Validates domain names for the `$denyallow` modifier.

**Supports:**

- Valid domain names and hostnames, in any letter case. For AdGuard apps, they can
  be at most 255 bytes long
- For the DNS products of AdGuard: only lowercase names of at most 253 characters
- IPv6 addresses in brackets, except for the DNS products of AdGuard
- For AdGuard Home and AdGuard DNS: wildcard TLD (e.g., `example.*`). A name with it can have a `_`
- For DNS filtering of AdGuard apps: names with a `_`, a dot at the end (e.g., `example.com.`), empty items, and spaces
  around an item

**Does not support:**

- Negation (`~`)
- Wildcards (`*`)
- Wildcard TLD (e.g., `example.*`) for the other products
- `xn--` labels with less than 8 characters, for AdGuard Home and AdGuard DNS
- Regex patterns

**Valid examples:**

- `example.com`
- `example.com|example.org`
- `[::1]` (IPv6 address), except for the DNS products

**Invalid examples:**

- `~example.com` (negation not allowed)
- `example.*` (wildcards not allowed), except for AdGuard Home and AdGuard DNS

---

#### `pipe_separated_methods`

Validates HTTP methods for the `$method` modifier.

**Supports:**

- Standard HTTP methods. `trace` is valid only for AdGuard
- Names in upper case, for AdGuard browser extensions and uBlock Origin only
- See `pipe-separated-methods.ts` for the complete list of allowed methods
- Negation with `~` prefix
- Consistent negation (all methods must be either negated or not negated)

**Valid examples:**

- `get`
- `get|post|put`
- `~get|~post` (all negated)

**Invalid examples:**

- `GET` (must be lowercase, except for AdGuard browser extensions and uBlock
  Origin)
- `get|~post` (mixed negation not allowed)
- `disconnect` (not an allowed method)

---

#### `pipe_separated_stealth_options`

Validates stealth options for the `$stealth` modifier.

**Supports:**

- Predefined stealth option names (lowercase only)
- See `pipe-separated-stealth-options.ts` for the complete list

**Does not support:**

- Negation (`~`)

**Valid examples:**

- `donottrack`
- `webrtc|push|location`

**Invalid examples:**

- `~donottrack` (negation not allowed)
- `PUSH` (must be lowercase)
- `mp3` (not a valid stealth option)

---

#### `pipe_separated_clients`

Validates the clients of the `$client` modifier.

**Supports:**

- Any text, because a client can be an IP address, a network, or any name
- Names in quotes. An escaped `|` does not end a name
- Negation with `~` prefix

**Valid examples:**

- `192.168.0.0/24`
- `'Frank\'s laptop'|~kids`

**Invalid examples:**

- `|` (no client)
- `~` (nothing after the `~`)

---

#### `pipe_separated_client_tags`

Validates the tags of clients for the `$ctag` modifier.

**Supports:**

- The tags of AdGuard Home (lowercase only)
- See `pipe-separated-client-tags.ts` for the complete list
- Negation with `~` prefix

**Valid examples:**

- `device_phone`
- `~device_pc|os_linux`

**Invalid examples:**

- `device_car` (unknown tag, the rule would have no effect)

---

#### `pipe_separated_dns_types`

Validates the types of DNS records for the `$dnstype` modifier.

**Supports:**

- Types that the product knows, in any letter case
- See `dns-record-types.ts` for the complete list
- Numbers of types, e.g. `TYPE65`, only for DNS filtering of AdGuard apps
- Negation with `~` prefix, also together with types that are not negated

**Valid examples:**

- `AAAA`
- `A|~CNAME`

**Invalid examples:**

- `IPV6` (unknown type)
- `A|~A` for DNS filtering of AdGuard apps (repeated type)

---

#### `pipe_separated_response_locations`

Validates the locations of the `$respgeo` modifier.

**Supports:**

- Countries as two letters, in any letter case, or `--` if the country is not known
- Autonomous systems, e.g. `AS64496`, or `AS--` if the system is not known
- Negation with `~` prefix

**Valid examples:**

- `US`
- `~us|AS64496`

**Invalid examples:**

- `USA` (not two letters)
- `as64496` (`AS` must be uppercase)

---

### Special Value Validators

#### `csp_value`

Validates Content Security Policy directives for the `$csp` modifier.

**Format:** `directive value; directive value; ...`

**Requirements:**

- Each directive must be from the allowed CSP directives list
- Each directive must have a non-empty value, except for AdGuard and uBlock Origin
- Directives should not be quoted
- `report-uri` and `report-to` are forbidden, because the products drop a rule
  that contains them. Only AdGuard apps accept them after an escaped comma
- See `csp-value.ts` for the complete list of allowed CSP directives

**Valid examples:**

- `script-src 'self'`
- `child-src 'none'; frame-src 'self'`

**Invalid examples:**

- `script-src` (missing value, not for AdGuard and uBlock Origin)
- `'script-src' 'self'` (directive should not be quoted)
- `unknown-directive 'self'` (invalid directive)
- `report-uri /csp` (forbidden directive)

---

#### `dns_rewrite_value`

Validates the new response of the `$dnsrewrite` modifier.

**Formats:**

- `response code;record type;record`
- Only a response code, an IP address, or the name of a host

**Requirements:**

- The record types are `A`, `AAAA`, `CNAME`, `HTTPS`, `MX`, `PTR`, `SRV`, `SVCB`, and `TXT`. DNS filtering of AdGuard
  apps does not support `SRV`
- Only DNS filtering of AdGuard apps also reads the number of a type, e.g. `NOERROR;TYPE65;1 .`
- The record must be valid for its type. Only DNS filtering of AdGuard apps needs a dot at the end of a `PTR` record
- For DNS filtering of AdGuard apps, the response code must be uppercase
- See `dns-rewrite-value.ts` for the complete list of response codes

**Valid examples:**

- `192.0.2.1`
- `NXDOMAIN`
- `NOERROR;MX;10 mail.example.com`

**Invalid examples:**

- `NOERROR;A` (the record is missing)
- `NOERROR;A;2001:db8::1` (not an IPv4 address)
- `NOERROR;NS;example.com` (the record type is not supported)

---

#### `permissions_value`

Validates Permissions Policy directives for the `$permissions` modifier.

**Format:** `directive=allowlist|directive=allowlist|...`. An escaped comma (`\,`) is a separator too.

**Requirements:**

- A directive name starts with a lowercase letter, and consists of lowercase
  letters, digits and `-`. The names are not checked against a list, because the
  products accept any of them. Only uBlock Origin drops a rule with `report-to`,
  except after `|`
- An unescaped comma is not allowed

**Allowlist format:**

- `*` (all origins)
- `()` (empty allowlist)
- `(origin1 origin2 ...)` (list of origins)

**Origins must:**

- Be quoted with double quotes: `"https://example.com"`
- Or be the special token `self` (case-insensitive)

**Valid examples:**

- `autoplay=*`
- `autoplay=*|camera=()`
- `wi-fi=()` (any directive name)
- `geolocation=()`
- `camera=(self)`
- `autoplay=("https://example.com" "https://example.org")`

**Invalid examples:**

- `Wi Fi=()` (invalid directive)
- `report-to=()` (only for uBlock Origin)
- `autoplay=('*')` (use `*` without quotes or parentheses)
- `autoplay=(*)` (use `*` without parentheses)
- `geolocation=(https://example.com)` (origins must be quoted)
- `geolocation=('https://example.com')` (use double quotes, not single)

---

#### `referrerpolicy_value`

Validates Referrer-Policy directives for the `$referrerpolicy` modifier.

**Requirements:**

- Value must be one of the standard Referrer-Policy directive names
- See `referrerpolicy-value.ts` for the complete list of allowed directives

**Valid examples:**

- `no-referrer`
- `strict-origin-when-cross-origin`

**Invalid examples:**

- `no-origin` (invalid directive)
- `autoplay=self` (wrong directive from another modifier)

---

#### `app_url_transform` and `extension_url_transform`

Check each `pct`, `b64` or `/pattern/replacement/flags` stage of a `$urltransform`
pipeline. Pipes inside a substitution belong to that stage. The pattern must be
a valid regular expression. Apps support the `i` and `s` flags, and have their
own syntax, e.g. `(?i)`. The extension uses JavaScript regular expressions.

#### `mv3_remove_param`

Rejects negation and regular expressions. Each pipe-separated parameter name
must decode successfully with `decodeURIComponent`.

### Generic Validators

#### `url`

Validates that the value is a valid URL.

**Valid examples:**

- `https://example.com`
- `http://example.org/path`

**Invalid examples:**

- `not-a-url`
- `example.com` (missing scheme)

---

#### `regexp`

Validates that the value is a valid regular expression. A value without slashes
is read as the pattern, so `example.com` is valid too.

> **Note:** This validates that the value itself is a regex pattern,
> not that it matches a regex pattern.

**Valid examples:**

- `/^[a-z0-9]+$/`
- `/example\.(com|org)/i`

**Invalid examples:**

- `[invalid(regex` (syntax error)

---

## Error Messages

Validators write structured issues into the `ValidationContext`. Each issue has
a `messageId` and optional `data`:

- **Parser errors**: e.g. `DOMAIN_LIST_PARSE_ERROR` with `{ message }`
- **Invalid list values**: e.g. `INVALID_DOMAIN_LIST_VALUES` with `{ values }`
- **Negated values**: e.g. `NEGATED_DOMAIN_VALUES` with `{ values }`
- **Mixed negations**: e.g. `MIXED_METHOD_NEGATIONS` with `{ values }`
- **CSP errors**: `INVALID_CSP_DIRECTIVES`, `FORBIDDEN_CSP_DIRECTIVE`, `CSP_DIRECTIVE_QUOTED`, etc.
- **Permissions errors**: `INVALID_PERMISSIONS_VALUE` with `{ message, permission }`
- **Referrer-Policy errors**: `INVALID_REFERRER_POLICY_DIRECTIVE` with `{ value }`
- **Safari warning**: `DOMAIN_REGEXP_IN_SAFARI` with `{ values }`

## Implementation Details

Each validator is implemented as a `Validator` object with:

- `name`: The validator name (string)
- `validate`: A `ValidatorFn` — `(value: string, ctx: ValidationContext, platform?: Platform) => void`

Validators are exported individually and collected in a map for the
`validate()` function to use.

## Adding a New Validator

1. Create a new file in this directory (e.g., `my-validator.ts`)
2. Implement a `ValidatorFn` that writes issues into the `ValidationContext`
3. Export a `Validator` object with a unique name
4. Add the message ids of its issues to `ValueIssueId` in `messages.ts`
5. Import and add it to the `VALIDATORS` array in `index.ts`
6. Update this README with the validator documentation

Example:

```typescript
// my-validator.ts
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

const validateMyFormat = (value: string, ctx: ValidationContext): void => {
  if (!value) {
    ctx.addError(ValueIssueId.EmptyMyFormat);
    return;
  }

  // Your validation logic
  if (!isValid(value)) {
    ctx.addError(ValueIssueId.InvalidMyFormat, { value });
  }
};

export const MyFormatValidator: Validator = {
  name: 'my_format',
  validate: validateMyFormat,
};
```
