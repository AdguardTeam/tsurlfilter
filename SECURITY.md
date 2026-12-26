<!--
This comment is used to simplify checking local copies of the file. Bump this
number every time a significant change is made to this file.

AdGuard-Project-Version: 1
-->

# Security Policy

## <a href="#scope" id="scope" name="scope">Scope</a>

AdGuard Extensions Libraries are TypeScript libraries for content blocking in
browser extensions. They cover filter parsing, rule conversion, request
matching, and extension integration; they are not a standalone security
boundary.

We assume the integrator chooses the extension code, configuration, filter
lists, allowlist, and file paths. Those settings and the browser’s
WebExtension APIs are trusted. Web pages, URLs, network requests, DOM content,
and filter data downloaded from external sources are not trusted.

The closer a report matches the threat model above, the faster we act on it.
See [How we triage reports](#triage).

## <a href="#report" id="report" name="report">Reporting vulnerabilities</a>

Please report vulnerabilities through [GitHub Security Advisories][advisories].

> [!IMPORTANT]
> Please don’t open public issues for security vulnerabilities.

Please attach a minimal reproduction: a short TypeScript snippet using a
published package, an example filter rule, an HTTP request, or a short POSIX
shell script. Tell us what the attacker controls and what they need.

### <a href="#report-email" id="report-email" name="report-email">Email</a>

You can also send a copy of your report by email to <security@adguard.com>. To
make sure that your report reaches us, please:

1. Include the words “AdGuard Extensions Libraries” and “vulnerability” in the
   subject line as well as a short description of the vulnerability. For
   example:

   > AdGuard Extensions Libraries vulnerability: possible filter matching bypass

1. Make sure that the message body contains a clear description of the
   vulnerability.

1. Keep the report short: describe the problem and how to reproduce it.

If we have not replied within 7 days, send a follow-up to
<security@adguard.com> with the word “vulnerability” in the subject line.

> [!TIP]
> See also AdGuard’s [Responsible Disclosure Program (PDF)][rdp].

[advisories]: https://github.com/AdguardTeam/tsurlfilter/security/advisories/new
[rdp]:        https://agrd.io/rdp

## <a href="#triage" id="triage" name="triage">How we triage reports</a>

We read every report and reply to each one that describes a concrete,
reproducible problem. If the report matches the threat model above, we aim for a
fix in a regular release and credit you in the advisory.

If a similar report has already been submitted, we will inform you about that.

Some reports only make sense with an attacker who already controls the host,
the browser, or the extension code, or who has privileged extension APIs. For
such reports, we may not publish an advisory. If you are not sure where your
report falls, write to <security@adguard.com> and describe the issue.
