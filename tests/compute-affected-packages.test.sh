#!/usr/bin/env bash
# Regression tests for scripts/ci/compute-affected-packages.mjs. Hermetic: a
# throwaway git repository with a miniature workspace, and the script is invoked
# with `node`, the same way the workflows call it. Covers the release-PR fast
# path (a change limited to packages/<pkg>/CHANGELOG.md affects nothing), the
# test-only change that selects its own package, the unchanged closure behavior
# for real code changes, and the fail-safe rules that still force the full
# matrix.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT_DIR}/scripts/ci/compute-affected-packages.mjs"
TEMP_DIR="$(mktemp -d)"
REPO_DIR="${TEMP_DIR}/repo"
OUTPUT_FILE="${TEMP_DIR}/github_output"
LOG_FILE="${TEMP_DIR}/log"

trap 'rm -rf "${TEMP_DIR}"' EXIT

# Sorted target names produced by the full matrix.
ALL_TARGETS='adguard-api,adguard-api-mv3,agtree,css-tokenizer,dnr-converter,dnr-rulesets,eslint-plugin-logger-context,examples,logger,tsurlfilter,tswebextension'

mkdir -p "${REPO_DIR}"
cd "${REPO_DIR}"

# pkg DIR NAME [DEPS_JSON] — writes packages/DIR/package.json.
pkg() {
    mkdir -p "packages/$1"
    if [[ -n "${3:-}" ]]; then
        printf '{"name":"%s","dependencies":%s}\n' "$2" "$3" > "packages/$1/package.json"
    else
        printf '{"name":"%s"}\n' "$2" > "packages/$1/package.json"
    fi
}

# The miniature graph mirrors the real one closely enough to exercise the
# transitive closure: logger fans out to tsurlfilter and tswebextension, and the
# API packages and examples sit on top of tswebextension.
pkg logger @adguard/logger
pkg css-tokenizer @adguard/css-tokenizer
pkg eslint-plugin-logger-context @adguard/eslint-plugin-logger-context
pkg agtree @adguard/agtree '{"@adguard/css-tokenizer":"workspace:^"}'
pkg tsurlfilter @adguard/tsurlfilter '{"@adguard/agtree":"workspace:^","@adguard/logger":"workspace:^"}'
pkg dnr-converter @adguard/dnr-converter '{"@adguard/tsurlfilter":"workspace:^","@adguard/eslint-plugin-logger-context":"workspace:^"}'
pkg dnr-rulesets @adguard/dnr-rulesets '{"@adguard/dnr-converter":"workspace:^"}'
pkg tswebextension @adguard/tswebextension '{"@adguard/tsurlfilter":"workspace:^","@adguard/logger":"workspace:^"}'
pkg adguard-api @adguard/api '{"@adguard/tswebextension":"workspace:^"}'
pkg adguard-api-mv3 @adguard/api-mv3 '{"@adguard/tswebextension":"workspace:^"}'
pkg examples/adguard-api-example adguard-api-example '{"@adguard/api":"workspace:^"}'
pkg examples/adguard-api-mv3-example adguard-api-mv3-example '{"@adguard/api-mv3":"workspace:^"}'
pkg examples/tswebextension-mv2 tswebextension-mv2 '{"@adguard/tswebextension":"workspace:^"}'
pkg examples/tswebextension-mv3 tswebextension-mv3 '{"@adguard/tswebextension":"workspace:^"}'

printf '# fixture\n' > README.md

git init -q -b main
# Ignore any developer-installed global hooks (core.hooksPath): the fixture
# repository must only exercise the script, not local commit policy.
mkdir -p "${TEMP_DIR}/no-hooks"
git config core.hooksPath "${TEMP_DIR}/no-hooks"
git config user.email 'test@example.com'
git config user.name 'test'
git add -A
git commit -qm 'base'
BASE_SHA="$(git rev-parse HEAD)"
# The script diffs against `origin/<base_ref>`, exactly as CI does.
git update-ref refs/remotes/origin/main "${BASE_SHA}"
git checkout -qb pr

reset_to_base() {
    git reset -q --hard "${BASE_SHA}"
}

commit_all() {
    git add -A
    git commit -qm "$1"
}

run_script() {
    local event="$1"
    shift
    : > "${OUTPUT_FILE}"
    if ! env GITHUB_OUTPUT="${OUTPUT_FILE}" BASE_REF=main EVENT_NAME="${event}" "$@" node "${SCRIPT}" > "${LOG_FILE}" 2>&1; then
        echo "FAIL script exited non-zero for EVENT_NAME=${event}" >&2
        cat "${LOG_FILE}" >&2
        exit 1
    fi
}

# assert_case LABEL EXPECTED_ROOT EXPECTED_TARGETS — EXPECTED_TARGETS is the
# sorted, comma-joined target list ('' for an empty matrix).
assert_case() {
    local label="$1" expected_root="$2" expected_targets="$3"
    local got_root got_targets
    got_root="$(sed -n 's/^root-affected=//p' "${OUTPUT_FILE}")"
    got_targets="$(node -e '
        const fs = require("node:fs");
        const line = fs.readFileSync(process.argv[1], "utf8").split("\n").find((l) => l.startsWith("matrix="));
        const { include } = JSON.parse(line.slice("matrix=".length));
        process.stdout.write(include.map((entry) => entry.target).sort().join(","));
    ' "${OUTPUT_FILE}")"
    if [[ "${got_root}" != "${expected_root}" || "${got_targets}" != "${expected_targets}" ]]; then
        echo "FAIL ${label}: root-affected='${got_root}' (expected '${expected_root}'), targets='${got_targets}' (expected '${expected_targets}')" >&2
        cat "${LOG_FILE}" >&2
        exit 1
    fi
    echo "PASS ${label}"
}

# A release PR: only packages/<pkg>/CHANGELOG.md changes, so nothing is tested.
reset_to_base
printf '\n- Fixed something.\n' >> packages/logger/CHANGELOG.md
commit_all 'changelog only'
run_script pull_request
assert_case 'changelog-only' 'false' ''
if ! grep -q 'Every changed file is a package CHANGELOG.md' "${LOG_FILE}"; then
    echo 'FAIL changelog-only: missing explanation in the log' >&2
    cat "${LOG_FILE}" >&2
    exit 1
fi

# A real code change keeps the dependency closure it always had.
reset_to_base
mkdir -p packages/logger/src
printf 'export const value = 1;\n' > packages/logger/src/index.ts
commit_all 'logger code'
run_script pull_request
assert_case 'logger-code' 'false' 'adguard-api,adguard-api-mv3,dnr-converter,dnr-rulesets,examples,logger,tsurlfilter,tswebextension'

# A test-only change selects its own package, and the log says that the
# dependents were left out on purpose.
reset_to_base
mkdir -p packages/logger/tests
printf 'export const value = 1;\n' > packages/logger/tests/index.test.ts
commit_all 'logger tests'
run_script pull_request
assert_case 'logger-tests' 'false' 'logger'
if ! grep -q 'Selected without dependents.*: logger$' "${LOG_FILE}"; then
    echo 'FAIL logger-tests: missing explanation in the log' >&2
    cat "${LOG_FILE}" >&2
    exit 1
fi

# A changelog alongside a code change must not mask the code change.
reset_to_base
printf '\n- Fixed something.\n' >> packages/logger/CHANGELOG.md
mkdir -p packages/logger/src
printf 'export const value = 2;\n' > packages/logger/src/index.ts
commit_all 'changelog and code'
run_script pull_request
assert_case 'changelog-and-code' 'false' 'adguard-api,adguard-api-mv3,dnr-converter,dnr-rulesets,examples,logger,tsurlfilter,tswebextension'

# A non-benign file outside packages/ still forces the full matrix.
reset_to_base
printf '\nmore\n' >> .dockerignore
commit_all 'root file'
run_script pull_request
assert_case 'root-change' 'true' "${ALL_TARGETS}"

# A benign root Markdown file does not force the matrix (AG-63603): root *.md
# cannot influence any package build or test, so the release-PR fast path and
# the benign-root rule agree on the empty matrix.
reset_to_base
printf '\nmore\n' >> README.md
commit_all 'benign root file'
run_script pull_request
assert_case 'benign-root-change' 'false' ''

# A changelog in a directory that is not a known package stays unattributed and
# keeps the full matrix — a new package must never slip through untested.
reset_to_base
mkdir -p packages/brand-new
printf '\n- New package.\n' > packages/brand-new/CHANGELOG.md
commit_all 'unattributed changelog'
run_script pull_request
assert_case 'unattributed-changelog' 'true' "${ALL_TARGETS}"

# A master push without a usable previous commit (a new branch, an all-zero
# or unreachable github.event.before) tests everything. GITHUB_REF pins the
# master branch so the case exercises the zero/missing-before fallback, not
# the non-master full-run path (the plan's other halves are covered by the
# classifier unit tests).
reset_to_base
run_script push GITHUB_REF=refs/heads/master
assert_case 'push' 'true' "${ALL_TARGETS}"

# A master push WITH a reachable previous commit diffs before..HEAD and runs
# only the affected closure (AG-63599): a commit touching one package between
# before and HEAD must select just that package, and a diff against HEAD~1 or
# the merge-base would give a different matrix.
reset_to_base
mkdir -p packages/logger/src
printf 'export const value = 1;\n' > packages/logger/src/index.ts
commit_all 'logger code'
BEFORE_SHA="$(git rev-parse HEAD)"
mkdir -p packages/css-tokenizer/src
printf 'export const value = 2;\n' > packages/css-tokenizer/src/index.ts
commit_all 'css-tokenizer code'
: > "${OUTPUT_FILE}"
if ! GITHUB_OUTPUT="${OUTPUT_FILE}" EVENT_NAME=push GITHUB_REF=refs/heads/master BEFORE_SHA="${BEFORE_SHA}" \
    node "${SCRIPT}" > "${LOG_FILE}" 2>&1; then
    echo 'FAIL script exited non-zero for the before..HEAD master push' >&2
    cat "${LOG_FILE}" >&2
    exit 1
fi
assert_case 'master push before..HEAD' 'false' 'adguard-api,adguard-api-mv3,agtree,css-tokenizer,dnr-converter,dnr-rulesets,examples,tsurlfilter,tswebextension'

echo 'compute-affected-packages tests passed'
