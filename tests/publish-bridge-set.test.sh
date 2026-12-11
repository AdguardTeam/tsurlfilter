#!/bin/bash
# Regression tests for scripts/ci/publish-bridge-set.sh.
#
# The script is the last check before the Artifact Keeper credential is used,
# so every failure branch is exercised here against a stub `npm` on PATH: the
# count guard, the filename→identity mapping, the manifest checks, the 409
# skip and the fail-fast publish error. No network, no real npm.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="${SCRIPT_DIR}/../scripts/ci/publish-bridge-set.sh"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TEMP_DIR}"' EXIT

BRIDGED_PACKAGES='agtree tswebextension'
SUFFIX='pr7.42'
VERSION="1.2.3-dev.${SUFFIX}"
TAG='devex'

# Stub npm: reads the desired behavior from $FAKE_MODE — ok | e409 | error —
# and records every publish call to $PUBLISH_LOG.
mkdir -p "${TEMP_DIR}/bin"
cat > "${TEMP_DIR}/bin/npm" <<'MJS'
#!/usr/bin/env node
import fs from 'node:fs';
const log = process.env.PUBLISH_LOG;
fs.appendFileSync(log, `${process.argv.slice(2).join(' ')}\n`);
const mode = process.env.FAKE_MODE || 'ok';
if (mode === 'e409') {
    console.error('npm error code E409');
    console.error('npm error 409 Conflict — PUT ...');
    process.exit(1);
}
if (mode === 'error') {
    console.error('npm error code EPLAYER');
    process.exit(1);
}
process.exit(0);
MJS
chmod +x "${TEMP_DIR}/bin/npm"

# make_artifacts DIR NAMES... — one valid tarball per name, directly in DIR
# (the script receives the directory that contains *.tgz).
make_artifacts() {
    local out="$1"
    shift
    mkdir -p "${out}"
    for name in "$@"; do
        local stage="${TEMP_DIR}/stage-${name}"
        mkdir -p "${stage}/package"
        printf '{"name":"@adguard/%s","version":"%s"}\n' "${name}" "${VERSION}" > "${stage}/package/package.json"
        tar -czf "${out}/${name}.tgz" -C "${stage}" package
        rm -rf "${stage}"
    done
}

# run_case NAME EXPECTED_EXIT EXPECTED_PATTERN ARTIFACTS_DIR [FAKE_MODE]
#   EXPECTED_PATTERN is matched against the combined output ('' = skipped).
run_case() {
    local name="$1" expected_exit="$2" pattern="$3" artifacts="$4" mode="${5:-ok}"
    set +e
    OUTPUT="$(env PATH="${TEMP_DIR}/bin:${PATH}" FAKE_MODE="${mode}" PUBLISH_LOG="${TEMP_DIR}/publish.log" \
        BRIDGED_PACKAGES="${BRIDGED_PACKAGES}" \
        bash "${SCRIPT}" "${artifacts}" "${SUFFIX}" "${TAG}" 2>&1)"
    local code=$?
    set -e
    if [[ "${code}" -ne "${expected_exit}" ]]; then
        echo "FAIL ${name}: expected exit ${expected_exit}, got ${code}" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    if [[ -n "${pattern}" ]] && ! grep -qE "${pattern}" <<<"${OUTPUT}"; then
        echo "FAIL ${name}: output must match '${pattern}'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS ${name}"
}

# 1. Happy path with a RELATIVE artifacts dir, exactly how the workflow passes
# it: one publish per tarball, every call carrying the "./" prefix. A bare
# relative path (artifacts/x.tgz) is parsed by npm as a GitHub user/repo spec
# and `publishes` nothing (run 48299351275). Every call is checked, not just
# the first.
REL_DIR="${TEMP_DIR}/rel"
mkdir -p "${REL_DIR}/artifacts"
make_artifacts "${REL_DIR}/artifacts" agtree tswebextension
: > "${TEMP_DIR}/publish.log"
set +e
OUTPUT="$(cd "${REL_DIR}" && env PATH="${TEMP_DIR}/bin:${PATH}" FAKE_MODE=ok PUBLISH_LOG="${TEMP_DIR}/publish.log" \
    BRIDGED_PACKAGES="${BRIDGED_PACKAGES}" \
    bash "${SCRIPT}" artifacts "${SUFFIX}" "${TAG}" 2>&1)"
code=$?
set -e
if [[ "${code}" -ne 0 ]]; then
    echo "FAIL happy path: expected exit 0, got ${code}" >&2
    printf '%s\n' "${OUTPUT}" >&2
    exit 1
fi
if [[ "$(wc -l < "${TEMP_DIR}/publish.log")" -ne 2 ]]; then
    echo "FAIL happy path: expected 2 npm publish calls, got $(wc -l < "${TEMP_DIR}/publish.log")" >&2
    exit 1
fi
if grep -qv '^publish \./artifacts/' "${TEMP_DIR}/publish.log"; then
    echo "FAIL happy path: every npm call must receive a ./artifacts/... path argument, got:" >&2
    cat "${TEMP_DIR}/publish.log" >&2
    exit 1
fi
echo 'PASS happy path call count and ./ argument form'

# 1b. An absolute artifacts dir passes through without the "./" prefix:
# ".//tmp/..." would resolve against the CWD and publish nothing.
ARTIFACTS="${TEMP_DIR}/absolute"
make_artifacts "${ARTIFACTS}" agtree tswebextension
: > "${TEMP_DIR}/publish.log"
run_case 'absolute artifacts dir' 0 "Published.*agtree" "${ARTIFACTS}"
if [[ "$(wc -l < "${TEMP_DIR}/publish.log")" -ne 2 ]] || ! grep -q "^publish ${ARTIFACTS}/agtree.tgz" "${TEMP_DIR}/publish.log"; then
    echo "FAIL absolute artifacts dir: expected one publish of the absolute path, got:" >&2
    cat "${TEMP_DIR}/publish.log" >&2
    exit 1
fi
echo 'PASS absolute artifacts dir passthrough'

# 2. Wrong tarball count: an extra file must fail before any publish.
ARTIFACTS="${TEMP_DIR}/extra"
make_artifacts "${ARTIFACTS}" agtree tswebextension
touch "${ARTIFACTS}/evil.tgz"
run_case 'wrong tarball count' 1 'expected 2 tarballs' "${ARTIFACTS}"

# 3. A filename outside BRIDGED_PACKAGES (count guard passes; the identity
# check fires before any manifest read).
ARTIFACTS="${TEMP_DIR}/alien"
make_artifacts "${ARTIFACTS}" agtree tswebextension
mv "${ARTIFACTS}/tswebextension.tgz" "${ARTIFACTS}/alien.tgz"
run_case 'filename outside the bridged set' 1 'is not a bridged package' "${ARTIFACTS}"

# 4. Manifest name does not match the filename identity.
ARTIFACTS="${TEMP_DIR}/mismatch"
make_artifacts "${ARTIFACTS}" agtree tswebextension
STAGE="${TEMP_DIR}/stage-swap"
mkdir -p "${STAGE}/package"
printf '{"name":"@adguard/tswebextension","version":"%s"}\n' "${VERSION}" > "${STAGE}/package/package.json"
tar -czf "${ARTIFACTS}/agtree.tgz" -C "${STAGE}" package
run_case 'manifest name mismatch' 1 'refusing to publish' "${ARTIFACTS}"

# 5. Version without this run's suffix.
ARTIFACTS="${TEMP_DIR}/suffix"
make_artifacts "${ARTIFACTS}" agtree tswebextension
STAGE="${TEMP_DIR}/stage-suffix"
mkdir -p "${STAGE}/package"
printf '{"name":"@adguard/agtree","version":"1.2.3-dev.pr7.41"}\n' > "${STAGE}/package/package.json"
tar -czf "${ARTIFACTS}/agtree.tgz" -C "${STAGE}" package
run_case 'wrong suffix' 1 'does not end with' "${ARTIFACTS}"

# 6. A 409 is a skip, not a failure: the loop continues with the next tarball
# and the script exits 0 — an entry AK already has must not block the rest.
: > "${TEMP_DIR}/publish.log"
ARTIFACTS="${TEMP_DIR}/conflict"
make_artifacts "${ARTIFACTS}" agtree tswebextension
run_case '409 skips' 0 'already published on AK' "${ARTIFACTS}" e409
if [[ "$(wc -l < "${TEMP_DIR}/publish.log")" -ne 2 ]]; then
    echo "FAIL 409 skips: expected the loop to attempt both tarballs, got $(wc -l < "${TEMP_DIR}/publish.log") publish calls" >&2
    exit 1
fi
echo 'PASS 409 attempts both tarballs'

# 7. Any other publish error fails loudly.
ARTIFACTS="${TEMP_DIR}/error"
make_artifacts "${ARTIFACTS}" agtree tswebextension
run_case 'publish error fails fast' 1 'npm publish failed' "${ARTIFACTS}" error

echo 'publish-bridge-set tests passed'
