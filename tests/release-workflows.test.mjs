import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const read = (relativePath) => readFileSync(path.join(ROOT, relativePath), 'utf8');

const publishWorkflow = read('.github/workflows/_publish-release-monorepo.yml');
const publishDocs = read('.github/docs/publish-release-monorepo.md');
const prepareDocs = read('.github/docs/prepare-release-monorepo.md');
const deploymentDocs = read('DEPLOYMENT.md');

/**
 * Extracts a top-level job block (including its indented body) from a workflow.
 *
 * @param workflow Workflow YAML text.
 * @param jobName Job key under `jobs:`.
 *
 * @returns The job block text.
 */
const getJobBlock = (workflow, jobName) => {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line === `  ${jobName}:`);
  assert.notEqual(start, -1, `job ${jobName} exists`);

  const rest = lines.slice(start + 1);
  const nextJobOffset = rest.findIndex((line) => /^ {0,2}\S/.test(line));
  const block = nextJobOffset === -1 ? rest : rest.slice(0, nextJobOffset);
  return [lines[start], ...block].join('\n');
};

/**
 * Extracts the permissions of a job block as key/value pairs.
 *
 * @param jobBlock Job block text.
 *
 * @returns Permission key/value pairs.
 */
const getPermissions = (jobBlock) => {
  const match = jobBlock.match(/^ {4}permissions:\n((?: {6}[^\n]*\n?)*)/m);
  assert.ok(match, 'permissions block exists');
  return Object.fromEntries(
    match[1]
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf(':');
        assert.notEqual(separator, -1, `permission line has key and value: ${line}`);
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
};

const stampJob = getJobBlock(publishWorkflow, 'stamp-changelog-date');
const notifyJob = getJobBlock(publishWorkflow, 'notify');
const notifyFailureJob = getJobBlock(publishWorkflow, 'notify-failure');

test('stamp job waits for parse, private gh-release and mirror-and-release', () => {
  assert.match(stampJob, /needs:\s*\[parse, gh-release, mirror-and-release\]/);
  assert.match(
    stampJob,
    /if:\s*\$\{\{\s*!cancelled\(\)\s*&&\s*needs\.gh-release\.result\s*==\s*'success'\s*\}\}/,
  );
  assert.doesNotMatch(stampJob, /needs\.mirror-and-release\.result\s*==\s*'success'/);
  assert.match(stampJob, /runs-on:\s*team-\$\{\{\s*inputs\.team\s*\}\}/);
  assert.match(stampJob, /timeout-minutes:\s*10/);
  assert.deepEqual(getPermissions(stampJob), {
    contents: 'read',
    'id-token': 'write',
  });
  assert.match(stampJob, /uses:\s*actions\/checkout@v6/);
  assert.match(stampJob, /ref:\s*master/);
  assert.match(stampJob, /persist-credentials:\s*false/);
});

test('stamp job uses private release endpoint and parsed package version', () => {
  assert.match(stampJob, /RELEASE_REPO:\s*AdGuardSoftwareLimited\/ext-tsurlfilter/);
  assert.match(stampJob, /id:\s*release/);
  assert.match(stampJob, /uses:\s*actions\/github-script@v8/);
  assert.match(stampJob, /github-token:\s*\$\{\{\s*github\.token\s*\}\}/);
  assert.match(stampJob, /RELEASE_ID:\s*\$\{\{\s*needs\.gh-release\.outputs\.release-id\s*\}\}/);
  assert.match(stampJob, /process\.env\.RELEASE_ID/);
  assert.match(stampJob, /GET \/repos\/\$\{RELEASE_REPO\}\/releases\/\$\{RELEASE_ID\}/);
  assert.doesNotMatch(stampJob, /releases\/\$\{\{/);
  assert.match(stampJob, /release\.draft\s*!==\s*false/);
  assert.match(stampJob, /release\.published_at/);
  assert.match(stampJob, /core\.setOutput\(['"]date['"],/);

  assert.match(stampJob, /uses:\s*AdGuardSoftwareLimited\/actions\/actions\/stamp-changelog-date@master/);
  assert.match(stampJob, /changelog-path:\s*packages\/\$\{\{\s*inputs\.package\s*\}\}\/CHANGELOG\.md/);
  assert.match(stampJob, /version:\s*\$\{\{\s*needs\.parse\.outputs\.version\s*\}\}/);
  assert.match(stampJob, /date:\s*\$\{\{\s*steps\.release\.outputs\.date\s*\}\}/);

  assert.doesNotMatch(stampJob, /inputs\.target_repo/);
});

test('stamp push edits only the package changelog on master', () => {
  assert.match(stampJob, /uses:\s*AdGuardSoftwareLimited\/actions\/actions\/protected-push@master/);
  assert.match(stampJob, /repository:\s*\$\{\{\s*github\.repository\s*\}\}/);
  assert.match(stampJob, /branch:\s*master/);
  assert.match(stampJob, /files:\s*packages\/\$\{\{\s*inputs\.package\s*\}\}\/CHANGELOG\.md/);
  assert.match(
    stampJob,
    /commit-message:.*\$\{\{\s*inputs\.package\s*\}\}.*\$\{\{\s*needs\.parse\.outputs\.version\s*\}\}/,
  );
  assert.ok(stampJob.includes('git rev-parse HEAD'));
  assert.match(stampJob, /expected-sha:\s*\$\{\{\s*steps\.head\.outputs\.sha\s*\}\}/);
});

test('notify waits for stamp and failure reports stamp', () => {
  assert.match(notifyJob, /needs:\s*\[[^\]]*\bstamp-changelog-date\b[^\]]*\]/);
  assert.match(notifyJob, /needs\.stamp-changelog-date\.result\s*==\s*'success'/);

  assert.match(notifyFailureJob, /needs:\s*\[[^\]]*\bstamp-changelog-date\b[^\]]*\]/);
  assert.match(notifyFailureJob, /STAMP:\s*\$\{\{\s*needs\.stamp-changelog-date\.result\s*\}\}/);
  assert.match(notifyFailureJob, /stamp-changelog-date:\$STAMP/);
});

test('documentation states private release of record and draft coordination gate', () => {
  const allDocs = `${publishDocs}\n${prepareDocs}\n${deploymentDocs}`;

  assert.match(allDocs, /private GitHub Release/i);
  assert.match(allDocs, /release of record/i);
  assert.match(publishDocs, /stamp-changelog-date/);
  assert.match(publishDocs, /public/i);
  assert.match(publishDocs, /unchanged/i);
  assert.match(publishDocs, /Re-run failed jobs/);
  assert.match(publishDocs, /idempotent/i);
  assert.match(publishDocs, /release\.published/);
  assert.match(allDocs, /do not start new workflow runs/i);
  assert.doesNotMatch(allDocs, /do not emit `release\.published`/);
  assert.match(publishDocs, /coordination gate/i);
  assert.match(prepareDocs, /undated/i);
  assert.match(prepareDocs, /publication date/i);
});
