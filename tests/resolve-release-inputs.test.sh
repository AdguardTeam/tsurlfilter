#!/usr/bin/env bash
# Regression tests for scripts/ci/resolve-release-inputs.sh. Hermetic: the
# script is invoked with explicit env and a temp GITHUB_OUTPUT, and the test
# compares the emitted lines. Covers both triggers (workflow_dispatch and a
# merged release-bump PR), the package allowlist, hyphenated package name
# mapping and the publish_target registry decision.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT_DIR}/scripts/ci/resolve-release-inputs.sh"
TEMP_DIR="$(mktemp -d)"
GITHUB_OUTPUT_FILE="${TEMP_DIR}/github_output"
trap 'rm -rf "${TEMP_DIR}"' EXIT

fail() {
    echo "FAIL $1: $2" >&2
    exit 1
}

# run_script KEY=VALUE... -> sets STATUS and OUTPUT; resets the output file.
# All script env vars start empty so a caller's environment cannot leak into a
# case and set -u never sees an unset variable; KEY=VALUE arguments override.
run_script() {
    : > "${GITHUB_OUTPUT_FILE}"
    set +e
    OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" \
        EVENT_NAME='' HEAD_REF='' MERGE_SHA='' \
        INPUT_PACKAGE='' INPUT_REF='' INPUT_DRY_RUN='' \
        "$@" bash "${SCRIPT}" 2>&1)"
    STATUS=$?
    set -e
}

expect_success() {
    local name="$1"
    shift
    [ "${STATUS}" -eq 0 ] || fail "${name}" "expected exit 0, got ${STATUS}: ${OUTPUT}"
    local line
    for line in "$@"; do
        grep -qxF "${line}" "${GITHUB_OUTPUT_FILE}" || fail "${name}" "expected '${line}': $(cat "${GITHUB_OUTPUT_FILE}")"
    done
    echo "ok ${name}"
}

expect_failure() {
    local name="$1"
    [ "${STATUS}" -ne 0 ] || fail "${name}" "expected a non-zero exit"
    grep -qF '::error::' <<<"${OUTPUT}" || fail "${name}" "missing ::error:: annotation: ${OUTPUT}"
    echo "ok ${name}"
}

SHA_1='0123456789abcdef0123456789abcdef01234567'
SHA_2='1111111111111111111111111111111111111111'
SHA_3='2222222222222222222222222222222222222222'

# Dispatch: dnr-rulesets is the only package routed to Artifact Keeper.
run_script EVENT_NAME=workflow_dispatch INPUT_PACKAGE=dnr-rulesets
expect_success 'dispatch dnr-rulesets -> ak' \
    'publish_target=ak' \
    'npm_package_name=@adguard/dnr-rulesets' \
    'package=dnr-rulesets' \
    'dry_run=false'

# Dispatch: npm package, pinned ref and dry_run pass through.
run_script EVENT_NAME=workflow_dispatch INPUT_PACKAGE=tsurlfilter INPUT_REF="${SHA_1}" INPUT_DRY_RUN=true
expect_success 'dispatch tsurlfilter with ref and dry_run -> npm' \
    'publish_target=npm' \
    "ref=${SHA_1}" \
    'dry_run=true'

# Dispatch: hyphenated package name maps to its npm name.
run_script EVENT_NAME=workflow_dispatch INPUT_PACKAGE=adguard-api-mv3
expect_success 'dispatch adguard-api-mv3 -> npm' \
    'npm_package_name=@adguard/api-mv3' \
    'publish_target=npm'

# Merged release-bump PR: merge commit is the ref and dnr-rulesets uses AK.
run_script EVENT_NAME=pull_request HEAD_REF=release-bump/dnr-rulesets-v1.2.3 MERGE_SHA="${SHA_2}"
expect_success 'PR dnr-rulesets -> ak' \
    'package=dnr-rulesets' \
    "ref=${SHA_2}" \
    'publish_target=ak' \
    'dry_run=false'

# Merged release-bump PR: hyphenated package name and npm target.
run_script EVENT_NAME=pull_request HEAD_REF=release-bump/adguard-api-mv3-v4.0.0 MERGE_SHA="${SHA_3}"
expect_success 'PR adguard-api-mv3 -> npm' \
    'package=adguard-api-mv3' \
    'npm_package_name=@adguard/api-mv3' \
    'publish_target=npm'

# Failures: non-zero exit and an error annotation; outputs are not checked.
run_script EVENT_NAME=workflow_dispatch INPUT_PACKAGE=unknown-package
expect_failure 'unknown package'

run_script EVENT_NAME=pull_request HEAD_REF=release-bump/tsurlfilter-v1.0.0
expect_failure 'PR without MERGE_SHA'

run_script EVENT_NAME=pull_request HEAD_REF=feature/not-a-release MERGE_SHA="${SHA_1}"
expect_failure 'PR with non-release-bump ref'

run_script EVENT_NAME=push INPUT_PACKAGE=tsurlfilter
expect_failure 'unexpected push event'

echo 'resolve-release-inputs tests passed'
