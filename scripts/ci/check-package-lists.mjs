#!/usr/bin/env node
/**
 * @file Drift guard for the many places the publishable package list is
 * duplicated. The source of truth is the filesystem: a directory under
 * packages/ with a CHANGELOG.md is a publishable package. Every other place
 * that lists packages (Dockerfile COPY stanzas, CI targets, dispatch choice
 * options) must agree, or adding/removing a package currently loses coverage
 * silently. It also makes sure that the release checks of the dependency floors
 * stay in the workflows.
 *
 * Not a parser — targeted regexes tied to the current formatting. Cheap and
 * good enough to catch an added package before it ships untested.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { fail } from './std-errors.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Source of truth: packages/*/CHANGELOG.md.
const publishable = fs.readdirSync(path.join(repoRoot, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => fs.existsSync(path.join(repoRoot, 'packages', name, 'CHANGELOG.md')))
    .sort();

const assertSameSet = (label, actual) => {
    const sorted = [...new Set(actual)].sort();
    if (JSON.stringify(sorted) !== JSON.stringify(publishable)) {
        fail(`${label} list drifted from packages/*/CHANGELOG.md.\n  filesystem: ${publishable.join(', ')}\n  ${label}: ${sorted.join(', ')}`);
    }
    console.log(`${label}: OK (${sorted.length} packages)`);
};

// 1. Dockerfile must COPY every publishable package's package.json into the
//    workspace install (deps stage).
const dockerfile = fs.readFileSync(path.join(repoRoot, 'Dockerfile'), 'utf8');
const dockerfilePackages = [...dockerfile.matchAll(/^COPY packages\/([^/]+)\/package\.json \.\/packages\/\1\//gm)]
    .map((m) => m[1]);
assertSameSet('Dockerfile package.json COPY', dockerfilePackages);

// 2. The affected-packages classifier targets must cover every publishable
//    package. The targets list lives in scripts/ci/affected-classifier.mjs —
//    a pure, dependency-free module, so import it instead of regex-parsing the
//    source: a cosmetic reformat must not look like drift. The `examples`
//    target has npm: null and is skipped here. The regex approach stays for
//    the copies that cannot be imported (Dockerfile, YAML, shell).
const { targets: classifierTargets } = await import('./affected-classifier.mjs');
const affectedTargets = classifierTargets.filter(({ npm }) => npm).map(({ target }) => target);
assertSameSet('affected-classifier targets', affectedTargets);

// 3. prepare-release.yml / publish-release.yml workflow_dispatch `choice`
//    options must match. Both files are formatted identically with 10-space
//    option indentation.
for (const file of ['.github/workflows/prepare-release.yml', '.github/workflows/publish-release.yml']) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const options = [...text.matchAll(/^ {10}- ([a-z0-9-]+)$/gm)].map((m) => m[1]);
    if (options.length === 0) {
        fail(`${file}: could not find any dispatch choice options (format changed?)`);
    }
    assertSameSet(`${file} choice options`, options);
}

// 4. The release Allowlist in the guarded allowlists of the prepare/publish
//    engines must match too. The dispatch `choice` checks above do NOT cover
//    them — those allowlist copies (resolve-release-inputs.sh and
//    _prepare-release-monorepo.yml) are the ones that actually reject unknown
//    packages at prepare/publish time. Without this check, adding a package
//    would pass the guard green and then be rejected at release time.
//    Both files assign the allowlist as ALLOWLIST="a b c ..." on one line.
const allowlistRegex = /ALLOWLIST="([a-z0-9- ]+)"/g;
for (const file of ['scripts/ci/resolve-release-inputs.sh', '.github/workflows/_prepare-release-monorepo.yml']) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const matches = [...text.matchAll(allowlistRegex)];
    if (matches.length !== 1) {
        fail(`${file}: expected exactly one ALLOWLIST="..." assignment (format changed?)`);
    }
    assertSameSet(`${file} ALLOWLIST`, matches[0][1].split(' ').filter(Boolean));
}

// 4a. Every copy of the DevEx bridge package list must agree with
//     scripts/ci/bridged-packages.json — the single machine-readable source of
//     truth: the BRIDGED_PACKAGES env in devex-bridge.yml and the JSON read by
//     the Docker pack stage. (The consumer-side pin tool lives in the
//     browser-extension repo — tools/ci/use-dev-builds.ts — and declares its
//     set via --with-<package> flags, so it is not checked here.)
//     AG-63601 removed the six-way pack/publish matrices and the Dockerfile's
//     package loop reads the JSON directly, so the env assignment is the only
//     remaining in-repo copy. All copies must be a SUBSET of the publishable
//     packages (the six the browser extension consumes), so this checks
//     membership, not equality with `publishable`.
const bridgeJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts/ci/bridged-packages.json'), 'utf8'));
if (!Array.isArray(bridgeJson) || bridgeJson.length === 0) {
    fail('scripts/ci/bridged-packages.json: expected a non-empty JSON array of package names');
}
const canonicalBridged = [...bridgeJson].sort();

const bridgeWorkflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/devex-bridge.yml'), 'utf8');
const bridgeEnv = bridgeWorkflow.match(/BRIDGED_PACKAGES:\s*'([a-z0-9- ]+)'/);
if (!bridgeEnv) {
    fail('devex-bridge.yml: could not find the BRIDGED_PACKAGES: \'...\' env assignment (format changed?)');
}
const bridgeLists = [
    ['scripts/ci/bridged-packages.json', canonicalBridged],
    ['devex-bridge.yml env', bridgeEnv[1].split(' ').filter(Boolean).sort()],
];
const expectedBridgeJson = JSON.stringify(canonicalBridged);
for (const [label, list] of bridgeLists) {
    if (JSON.stringify(list) !== expectedBridgeJson) {
        fail(`Bridge package lists disagree.\n  scripts/ci/bridged-packages.json: ${canonicalBridged.join(', ')}\n  ${label}: ${list.join(', ')}`);
    }
}
const unknown = canonicalBridged.filter((name) => !publishable.includes(name));
if (unknown.length > 0) {
    fail(`Bridge package lists contain non-publishable packages: ${unknown.join(', ')}`);
}
console.log(`bridge package lists: OK (${canonicalBridged.length} packages, ${bridgeLists.length} copies agree, subset of publishable)`);

// 4b. The AK registry path in devex-bridge.yml must point at the dedicated dev
//     repository (npm-internal-dev). The PATH is read from the workflow's
//     actual AK_REGISTRY assignment (not a second hard-coded literal), so a
//     host or path change fails this check instead of silently publishing to
//     the wrong repository. (The consumer-side tool's registry URL is now fixed
//     inside browser-extension.)
const akRegistryRe = /AK_REGISTRY:\s*\$\{\{\s*vars\.ARTIFACT_KEEPER_URL\s*\}\}([^ \n]+)/;
const bridgeAk = bridgeWorkflow.match(akRegistryRe);
if (!bridgeAk) {
    fail('devex-bridge.yml: could not find AK_REGISTRY: ${{ vars.ARTIFACT_KEEPER_URL }}<path> (format changed?)');
}
const expectedAkPath = '/npm/npm-internal-dev';
if (bridgeAk[1] !== expectedAkPath) {
    fail(`devex-bridge.yml AK_REGISTRY path '${bridgeAk[1]}' != expected '${expectedAkPath}'`);
}
console.log(`bridge registry path: OK (AK_REGISTRY points at '${bridgeAk[1]}')`);

// 4c. The `-dev.pr<N>.<run>` version grammar is re-encoded in devex-bridge.yml
//     (VERSION_SUFFIX) and the consumer-side tool in browser-extension. Unlike
//     the package list there is no JSON source, so this keeps the in-repo copy
//     honest syntactically: every `-dev.<...>` literal in the bridge workflow
//     must be either a version-suffix interpolation (`-dev.${...}` /
//     `-dev.${{...}}`) or a `-dev.pr<N>...` form — any other stem (e.g.
//     `-dev.beta`) would silently stop the consumer-side tool from matching the
//     published versions.
const versionGrammarLiterals = [
    '.github/workflows/devex-bridge.yml',
];
for (const file of versionGrammarLiterals) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const bad = [];
    for (const m of text.matchAll(/-dev\.([A-Za-z0-9_$<>{}.()\\-]*)/g)) {
        const stem = m[1];
        // Accept `pr` only when followed by end-of-string, a digit (`-dev.pr1`),
        // `<` (the `-dev.pr<N>` placeholder) or `$` (a `-dev.pr${{...}}`
        // interpolation): /^pr($|[\d<$])/. `startsWith('pr')` alone would let
        // `-dev.prod` or a typo'd `-dev.prx` through — versions the consumer
        // tool's `-dev\.pr(\d+)` regex would never match.
        if (stem === '' || stem.startsWith('$') || /^pr($|[\d<$])/.test(stem)) {
            continue;
        }
        bad.push(`-dev.${stem}`);
    }
    if (bad.length > 0) {
        fail(`${file}: found non-pr dev-version stem(s): ${bad.join(', ')} — the -dev.pr<N> grammar must stay consistent with the consumer-side tool`);
    }
}
console.log('bridge version grammar: OK (all -dev.<...> literals are -dev.pr<N> or VERSION_SUFFIX interpolations)');

// 4d. The bridge must stay ONE pack job and ONE publish job over the whole
//     bridged set (AG-63601), and the pack build must be the single Docker
//     stage that builds the chain once and packs all six. The workflow-level
//     VERSION_SUFFIX must be the only definition and must carry the workflow
//     run number: the consumer groups published versions by (PR, run), selects
//     the highest run, and requires its complete set. A suffix without the run
//     number silently breaks run grouping and reintroduces the ambiguous-heads
//     failure this workflow exists to fix; a per-job recomputation is what the
//     single-pack change removed.
//
//     - exactly one docker-build step, targeting build-bridge-packages-output;
//     - that stage exists in the Dockerfile;
//     - the Dockerfile has no second hard-coded copy of the package list (the
//       pack loop reads scripts/ci/bridged-packages.json);
//     - exactly one VERSION_SUFFIX assignment (the workflow-level env), holding
//       pr<PR>.<run>.
// Comments must not count: this file quotes steps in prose, and a quoted
// step must not make the single-step assertion fail. Strip comment lines
// once and use the filtered text for every structural assertion below.
const bridgeWorkflowInstructions = bridgeWorkflow.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n');
const dockerBuildSteps = [...bridgeWorkflowInstructions.matchAll(/uses:\s*\.\/\.github\/actions\/docker-build\b/g)].length;
if (dockerBuildSteps !== 1) {
    fail(`devex-bridge.yml: expected exactly 1 docker-build step (the single pack build), found ${dockerBuildSteps}`);
}
// The single-job shape is the invariant this workflow exists to protect: a
// re-added strategy/matrix on pack or publish silently restores the 6+6
// cold-rebuild matrix while every other assertion still passes. Slice the two
// job blocks out and reject any matrix there.
const bridgeJobBlock = (jobName) => {
    const start = bridgeWorkflow.indexOf(`\n  ${jobName}:`);
    if (start === -1) {
        fail(`devex-bridge.yml: '${jobName}' job block is missing`);
    }
    const rest = bridgeWorkflow.slice(start + 1);
    const nextJob = rest.slice(1).match(/^\n  [a-z-]+:/m);
    return nextJob ? rest.slice(0, nextJob.index + 1) : rest;
};
for (const jobName of ['pack', 'publish']) {
    if (/^\s+(strategy:|matrix:)/m.test(bridgeJobBlock(jobName))) {
        fail(`devex-bridge.yml: '${jobName}' must stay a single job — no strategy/matrix (the 6+6 cold-rebuild matrix is the regression AG-63601 removes)`);
    }
}
const bridgeTarget = 'build-bridge-packages-output';
// Assert the target on the docker-build step itself, not anywhere in the file:
// a stray comment elsewhere must not satisfy the check.
const dockerBuildUses = bridgeWorkflowInstructions.match(/uses:\s*\.\/\.github\/actions\/docker-build\b/);
if (!dockerBuildUses || !new RegExp(`target:\\s*${bridgeTarget}\\b`).test(bridgeWorkflowInstructions.slice(bridgeWorkflowInstructions.indexOf(dockerBuildUses[0]), bridgeWorkflowInstructions.indexOf(dockerBuildUses[0]) + 300))) {
    fail(`devex-bridge.yml: the docker-build step must target ${bridgeTarget} (format changed?)`);
}
if (!new RegExp(`^FROM\\s+\\S+\\s+AS\\s+${bridgeTarget}\\s*$`, 'm').test(dockerfile)) {
    fail(`Dockerfile: stage '${bridgeTarget}' is missing`);
}

// The single pack stage must derive its package list from the JSON source of
// truth, not repeat it. Inspect only that stage block so unrelated COPY lines
// elsewhere cannot trip the check, and only instruction lines — a comment
// mentioning packages or the JSON path must not satisfy or fail the guard.
const bridgeStageMatch = dockerfile.match(/^FROM\s+\S+\s+AS\s+build-bridge-packages\s*$([\s\S]*?)(?=^FROM\s)/m);
if (!bridgeStageMatch) {
    fail('Dockerfile: stage build-bridge-packages is missing');
}
const bridgeStage = bridgeStageMatch[1];
const bridgeStageInstructions = bridgeStage.split('\n').filter((line) => !line.trimStart().startsWith('#'));
if (!bridgeStageInstructions.some((line) => line.includes('scripts/ci/bridged-packages.json'))) {
    fail('Dockerfile build-bridge-packages: the pack loop must read scripts/ci/bridged-packages.json');
}
// The JSON read must drive a pack loop, not sit next to a hand-written list:
// require the `for pkg in $(node -e ...bridged-packages.json...)` shape, which
// the runtime backstop (verify-bridge-pack-output.mjs) alone cannot pin at
// lint time.
if (!bridgeStageInstructions.some((line) => /for\s+\w+\s+in\s+\$\(.*node\b.*bridged-packages\.json/.test(line))) {
    fail('Dockerfile build-bridge-packages: the pack loop must iterate over scripts/ci/bridged-packages.json (for pkg in $(node -e ...))');
}
for (const line of bridgeStageInstructions) {
    const namesInLine = canonicalBridged
        .filter((name) => new RegExp(`(^|[^a-z0-9-])${name}([^a-z0-9-]|$)`).test(line));
    if (namesInLine.length > 1) {
        fail(`Dockerfile build-bridge-packages: package list duplicated on one line (${namesInLine.join(', ')}); read scripts/ci/bridged-packages.json instead`);
    }
}

const suffixAssignments = [...bridgeWorkflow.matchAll(/^\s*VERSION_SUFFIX:\s*(.+)$/gm)]
    .map((m) => m[1].trim());
if (suffixAssignments.length !== 1) {
    fail(`devex-bridge.yml: expected exactly one VERSION_SUFFIX assignment (the workflow-level env), found ${suffixAssignments.length}`);
}
const suffixValue = suffixAssignments[0];
if (!/^pr\$\{\{/.test(suffixValue)
    || !suffixValue.includes('github.event.pull_request.number')
    || !suffixValue.includes('github.run_number')) {
    fail(`devex-bridge.yml: VERSION_SUFFIX '${suffixValue}' must be pr\${{ github.event.pull_request.number }}.\${{ github.run_number }} — the consumer selects the highest run number`);
}
if (/Compute dev version suffix/.test(bridgeWorkflowInstructions)) {
    fail('devex-bridge.yml: per-job suffix recomputation must be gone; VERSION_SUFFIX is defined once at workflow level');
}
console.log('bridge single pack/publish: OK (one docker-build step, one VERSION_SUFFIX with github.run_number)');

// 4e. The opt-in `dev-builds` gate must stay effective. `labeled` must be in
//     the pull_request trigger types, the `changes` gate must carry the open
//     state, the label literal and the action/label.name clause, and the
//     concurrency group must embed the gate predicate verbatim.
//
//     The group and the gate are two copies of one condition: `concurrency`
//     cannot read job state, and a workflow cannot share a scalar between the
//     two. If the gate becomes stricter alone, a run that skips every job still
//     joins the real group and can cancel (push-style events) or displace
//     (label events) a publishing run; if the group drifts, a publishing run
//     stops serializing. Both failures are silent — the symptom is only "the
//     dev builds did not update" — so the duplication is pinned here instead
//     of by the "Keep this condition in sync" comment.
//
//     Folded scalars (`>-`) are read with YAML line folding (single newlines
//     become spaces), so the comparison sees the expression the runner sees.
/**
 * Reads a folded YAML scalar (`key: >-`) that starts at the matching line and
 * returns it as one whitespace-normalized string.
 *
 * @param {string[]} lines Workflow lines to scan.
 * @param {RegExp} pattern Matches the scalar's key line.
 * @returns {string | null} The folded value, or null when the key is absent.
 */
const readFoldedScalar = (lines, pattern) => {
    const start = lines.findIndex((line) => pattern.test(line));
    if (start === -1) return null;
    const indent = lines[start].match(/^(\s*)/)[1].length;
    const parts = [];
    for (let i = start + 1; i < lines.length; i += 1) {
        const line = lines[i];
        if (line.trim() === '') continue;
        if (line.match(/^(\s*)/)[1].length <= indent) break;
        parts.push(line.trim());
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
};

const groupPredicate = readFoldedScalar(bridgeWorkflow.split(/\r?\n/), /^\s*group:\s*>-\s*$/);
const changesGate = readFoldedScalar(
    bridgeJobBlock('changes').split(/\r?\n/),
    /^\s*if:\s*>-\s*$/,
);
if (!groupPredicate || !changesGate) {
    fail('devex-bridge.yml: could not read the concurrency group / changes gate folded scalars (format changed?)');
}
if (!/^\s*types:\s*\[[^\]]*\blabeled\b[^\]]*\]/m.test(bridgeWorkflowInstructions)) {
    fail('devex-bridge.yml: pull_request types must include `labeled` — adding the dev-builds label must start a run without a push (format changed?)');
}
const gateFragments = [
    "github.event.pull_request.state == 'open'",
    "contains(github.event.pull_request.labels.*.name, 'dev-builds')",
    "(github.event.action != 'labeled' || github.event.label.name == 'dev-builds')",
];
for (const fragment of gateFragments) {
    if (!changesGate.includes(fragment)) {
        fail(`devex-bridge.yml: the changes gate is missing '${fragment}' (format changed?)`);
    }
}
if (!groupPredicate.includes(changesGate)) {
    fail(`devex-bridge.yml: the concurrency group does not embed the changes gate verbatim — a skipped run could cancel or displace a publishing run, or a publishing run could stop serializing.\n  gate:  ${changesGate}\n  group: ${groupPredicate}`);
}
console.log('bridge opt-in gate: OK (labeled trigger, gate clauses, group embeds the gate)');

console.log('package list drift check passed');

// 5. The supported stable DNR ruleset lines have a single source of truth — the
//    ALL_LINES="..." assignment in publish-stable-dnr-rulesets.yml — and every
//    other place that enumerates them must agree (the workflow's own header
//    comment, DEPLOYMENT.md, AGENTS.md). Without this, adding/dropping a line
//    (e.g. a new 5.1 branch) silently leaves a stale second copy and the new
//    line is either skipped forever or the docs lie about what's published.
const stableWorkflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/publish-stable-dnr-rulesets.yml'), 'utf8');
const lineVarMatch = stableWorkflow.match(/ALL_LINES="([0-9. ]+)"/);
if (!lineVarMatch || lineVarMatch[1].trim() === '') {
    fail('publish-stable-dnr-rulesets.yml: could not find the ALL_LINES="..." assignment (format changed?)');
}
const stableLines = lineVarMatch[1].split(' ').filter(Boolean);

const assertStableLines = (label, actual) => {
    const sortedActual = [...new Set(actual)].sort();
    const sortedExpected = [...stableLines].sort();
    if (JSON.stringify(sortedActual) !== JSON.stringify(sortedExpected)) {
        fail(`${label} stable-lines list drifted from publish-stable-dnr-rulesets.yml ALL_LINES.\n  workflow: ${stableLines.join(', ')}\n  ${label}: ${sortedActual.join(', ')}`);
    }
    console.log(`${label}: OK (${sortedActual.length} lines)`);
};

// 5a. The workflow's header comment enumerates the lines as "(7.0)".
const headerMatch = stableWorkflow.match(/^# supported stable\/dnr-rulesets-\* branches \(([0-9., ]+)\)/m);
if (headerMatch) {
    assertStableLines('publish-stable-dnr-rulesets.yml header comment', headerMatch[1].split(',').map((s) => s.trim()).filter(Boolean));
} else {
    fail('publish-stable-dnr-rulesets.yml: could not find the supported stable lines header comment (format changed?)');
}

// 5a-bis. The workflow_dispatch `line` input description enumerates the lines
// for the operator ("Stable line to publish (7.0); empty = all lines"). It is
// the only list an operator reads before dispatching, and the header comment
// above does not cover it.
const lineInputMatch = stableWorkflow.match(
    /description: 'Stable line to publish \(([^)]*)\); empty = all lines'/,
);
if (!lineInputMatch) {
    fail('publish-stable-dnr-rulesets.yml: could not find the workflow_dispatch line input description (format changed?)');
}
assertStableLines(
    'publish-stable-dnr-rulesets.yml line input description',
    lineInputMatch[1].split(/,\s*|\s+or\s+/).map((s) => s.trim()).filter(Boolean),
);

// 5b. DEPLOYMENT.md enumerates the same lines in its publish-stable bullet.
const deployment = fs.readFileSync(path.join(repoRoot, 'DEPLOYMENT.md'), 'utf8');
const deploymentLines = [...deployment.matchAll(/stable\/dnr-rulesets-([0-9]+\.[0-9]+)/g)].map((m) => m[1]);
if (deploymentLines.length > 0) {
    assertStableLines('DEPLOYMENT.md', deploymentLines);
} else {
    fail('DEPLOYMENT.md: could not find any stable/dnr-rulesets-<line> branch mentions (format changed?)');
}

// 5c. AGENTS.md enumerates the same lines in the workflow inventory.
const agents = fs.readFileSync(path.join(repoRoot, 'AGENTS.md'), 'utf8');
const agentsLines = [...agents.matchAll(/stable\/dnr-rulesets-([0-9]+\.[0-9]+)/g)].map((m) => m[1]);
if (agentsLines.length > 0) {
    assertStableLines('AGENTS.md', agentsLines);
} else {
    fail('AGENTS.md: could not find any stable/dnr-rulesets-<line> branch mentions (format changed?)');
}

// 6. LATEST_LINE in the same workflow names the line that publishes under
//    `latest`. It must be one of ALL_LINES (otherwise no line gets `latest`
//    and no job fails), and the docs that name the `latest` line — the
//    DEPLOYMENT.md table row (7.0) and the AGENTS.md workflow inventory — must
//    agree with it, so moving `latest` cannot leave them stale.
const latestVarMatch = stableWorkflow.match(/LATEST_LINE="([^"]*)"/);
if (!latestVarMatch) {
    fail('publish-stable-dnr-rulesets.yml: could not find the LATEST_LINE="..." assignment (format changed?)');
}
const latestLine = latestVarMatch[1];
if (!stableLines.includes(latestLine)) {
    fail(`publish-stable-dnr-rulesets.yml: LATEST_LINE "${latestLine}" is not in ALL_LINES (${stableLines.join(', ')})`);
}

const assertLatestLine = (label, content, pattern) => {
    const lines = [...content.matchAll(pattern)].map((m) => m[1]);
    if (lines.length === 0) {
        fail(`${label}: could not find the line published under \`latest\` (format changed?)`);
    }
    if (lines.some((line) => line !== latestLine)) {
        fail(`${label} names ${lines.join(', ')} as the \`latest\` line; publish-stable-dnr-rulesets.yml LATEST_LINE is ${latestLine}`);
    }
    console.log(`${label}: OK (latest = ${latestLine})`);
};

// 6a. DEPLOYMENT.md table row
//     "| 7.0 | `stable/dnr-rulesets-7.0` | `latest` | `stable-7.0` |".
const deploymentTableHeader = '| Line | Branch | npm dist-tag | AK dist-tag |';
const deploymentHeaderIndex = deployment.indexOf(deploymentTableHeader);
if (deploymentHeaderIndex === -1) {
    fail('DEPLOYMENT.md: could not find the dist-tag table header (format changed?)');
}
const deploymentTableText = deployment
    .slice(deploymentHeaderIndex + deploymentTableHeader.length)
    .split(/\n\s*\n/)[0]
    .split('\n')
    .filter((line) => line.trim() !== '' && !/^\s*\|\s*-/.test(line))
    .join('\n');
const deploymentRowRegex = /^\s*\| ([0-9]+\.[0-9]+) \| `stable\/dnr-rulesets-([0-9]+\.[0-9]+)` \| (?:`([^`—]+)`|`?—`?) \| `(stable-[0-9]+\.[0-9]+)` \|$/gm;
const deploymentRows = [...deploymentTableText.matchAll(deploymentRowRegex)];
const deploymentTableRows = [...deploymentTableText.matchAll(/^\s*\|.*\|\s*$/gm)];
if (deploymentTableRows.length !== deploymentRows.length) {
    const checkedIndexes = new Set(deploymentRows.map((m) => m.index));
    const uncheckedRows = deploymentTableRows
        .filter((m) => !checkedIndexes.has(m.index))
        .map((m) => m[0].trim());
    fail(`DEPLOYMENT.md: ${uncheckedRows.length} stable-line table row(s) are not checked: ${uncheckedRows.join('; ')}`);
}
if (deploymentRows.length === 0) {
    fail('DEPLOYMENT.md: could not find the stable line table row (format changed?)');
}
let hasLatestRow = false;
for (const [, line, branchLine, npmTag, akTag] of deploymentRows) {
    if (branchLine !== line) {
        fail(`DEPLOYMENT.md table row ${line} names branch ${branchLine}`);
    }
    if (akTag !== `stable-${line}`) {
        fail(`DEPLOYMENT.md table row ${line} names AK tag ${akTag}; expected stable-${line}`);
    }
    if (npmTag !== undefined && npmTag !== 'latest') {
        fail(`DEPLOYMENT.md table row ${line} names npm dist-tag ${npmTag}; only \`latest\` is published to npm`);
    }
    if (npmTag === 'latest') {
        if (line !== latestLine) {
            fail(`DEPLOYMENT.md names ${line} as the latest line; publish-stable-dnr-rulesets.yml LATEST_LINE is ${latestLine}`);
        }
        hasLatestRow = true;
    }
}
if (!hasLatestRow) {
    fail('DEPLOYMENT.md: could not find the line published under `latest` (format changed?)');
}
console.log(`DEPLOYMENT.md: OK (latest = ${latestLine}, AK tag = stable-${latestLine})`);

// 6b. AGENTS.md "7.0 publishes under `latest`" (may wrap after "under").
assertLatestLine('AGENTS.md', agents, /([0-9]+\.[0-9]+) publishes under\s+`latest`/g);

console.log('stable-lines drift check passed');

// 7. The checks of the dependency floors must stay in the workflows. A merge once
//    removed them from the publish workflow, together with their tests in
//    build.yml, and nothing noticed it. This only looks for their lines, so it
//    does not notice a step that never runs, for example because of `if: false`.
const floorCheckLines = {
    '_publish-release-monorepo.yml': [
        ['check-dependencies', 'run: node scripts/ci/check-dependency-floor-versions.mjs '],
        ['check-dependencies', 'run: node scripts/ci/check-dependency-floors.mjs '],
        ['publish', 'needs: \\[[^\\]]*check-dependencies'],
        ['publish-ak', 'needs: \\[[^\\]]*check-dependencies'],
    ],
    'build.yml': [
        ['workflows', 'run: bash tests/check-dependency-floors.test.sh$'],
    ],
};
for (const [file, lines] of Object.entries(floorCheckLines)) {
    const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows', file), 'utf8');
    for (const [job, line] of lines) {
        // The name of a job is indented by two spaces, and everything that belongs to it by four or more
        if (!new RegExp(`^ {2}${job}:\\n(?: {4}.*\\n|\\n)*? {4,}${line}`, 'm').test(workflow)) {
            fail(`${file}: the job '${job}' has no line that matches /${line}/, which is a part of the dependency floor checks`);
        }
    }
}
console.log('dependency floor checks: OK (no workflow lost the lines that run them)');
