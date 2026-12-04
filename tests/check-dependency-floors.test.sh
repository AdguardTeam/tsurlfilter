#!/usr/bin/env bash
# Regression tests for scripts/ci/check-dependency-floors.mjs. Hermetic: the
# dependency and the consumer are tiny fake tarballs built here and the
# dependency floor is installed from a local tarball through `--source`, so
# nothing is fetched from a registry. The script is invoked with `node`, the
# same way the release workflow calls it.
#
# Covers the case the check exists for (a consumer that imports a name its
# dependency floor does not export fails; the same consumer passes once the
# floor has it), the "nothing to check" and usage paths, and that an entry
# point that cannot load for an unrelated reason does not block a release.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT_DIR}/scripts/ci/check-dependency-floors.mjs"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TEMP_DIR}"' EXIT

# make_tarball FILE PACKAGE VERSION MANIFEST_EXTRA [PATH CONTENT]...
#   Writes ${TEMP_DIR}/FILE.tgz with the layout `pnpm pack` produces
#   (everything under a package/ prefix) for the package @adguard/PACKAGE.
#   MANIFEST_EXTRA is JSON merged into the manifest.
make_tarball() {
    local file="$1" package="$2" version="$3" extra="$4"
    shift 4
    local dir="${TEMP_DIR}/build-${file}"
    mkdir -p "${dir}/package"
    node -e '
        const [name, version, extra] = process.argv.slice(1);
        const manifest = { name: `@adguard/${name}`, version, type: "module", ...JSON.parse(extra) };
        process.stdout.write(JSON.stringify(manifest, null, 2));
    ' "${package}" "${version}" "${extra}" > "${dir}/package/package.json"
    while [[ $# -gt 0 ]]; do
        printf '%s\n' "$2" > "${dir}/package/$1"
        shift 2
    done
    tar -czf "${TEMP_DIR}/${file}.tgz" -C "${dir}" package
}

# run_case_env NAME EXPECTED_EXIT EXPECTED_TEXT [ENV=VALUE ...] -- ARGS...
#   EXPECTED_TEXT must appear in the combined output ('' = no requirement).
run_case_env() {
    local name="$1" expected_exit="$2" expected_text="$3"
    shift 3
    local environment=()
    while [[ $# -gt 0 && "$1" != '--' ]]; do
        environment+=("$1")
        shift
    done
    if [[ $# -eq 0 ]]; then
        echo "FAIL ${name}: missing -- before script arguments" >&2
        exit 1
    fi
    shift
    set +e
    if [[ "${#environment[@]}" -eq 0 ]]; then
        OUTPUT="$(node "${SCRIPT}" "$@" 2>&1)"
    else
        OUTPUT="$(env "${environment[@]}" node "${SCRIPT}" "$@" 2>&1)"
    fi
    local code=$?
    set -e
    if [[ "${code}" -ne "${expected_exit}" ]]; then
        echo "FAIL ${name}: expected exit ${expected_exit}, got ${code}" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    if [[ -n "${expected_text}" ]] && ! grep -qF -- "${expected_text}" <<<"${OUTPUT}"; then
        echo "FAIL ${name}: expected the output to contain '${expected_text}'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS ${name}"
}

# run_case NAME EXPECTED_EXIT EXPECTED_TEXT ARGS...
run_case() {
    local name="$1" expected_exit="$2" expected_text="$3"
    shift 3
    run_case_env "${name}" "${expected_exit}" "${expected_text}" -- "$@"
}

# The dependency's released floor and a later build of it that exports more.
DEP_MANIFEST='{"main":"index.js","exports":{".":"./index.js"}}'
make_tarball dep-old dep 1.0.0 "${DEP_MANIFEST}" index.js 'export const released = 1;'
make_tarball dep-new dep 1.0.0 "${DEP_MANIFEST}" index.js 'export const released = 1; export const added = 2;'
OLD_DEP="${TEMP_DIR}/dep-old.tgz"
NEW_DEP="${TEMP_DIR}/dep-new.tgz"

# A consumer that imports `added`, which the old floor does not have.
make_tarball consumer consumer 2.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"exports":{".":{"import":"./index.js"},"./sub":{"import":"./sub.js"},"./umd":"./bundle.umd.js"}}' \
    index.js "import { added } from '@adguard/dep'; export const value = added;" \
    sub.js "export const sub = 1;" \
    bundle.umd.js "module.exports = {};"
CONSUMER="${TEMP_DIR}/consumer.tgz"

run_case 'floor lacks an imported export' 1 "does not provide an export named 'added'" \
    "${CONSUMER}" --source "@adguard/dep=${OLD_DEP}"
run_case 'failure names the floor and the fix' 1 'Release the dependency first' \
    "${CONSUMER}" --source "@adguard/dep=${OLD_DEP}"
run_case 'floor has the imported export' 0 'loads against its dependency floors' \
    "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
# The UMD bundle cannot be imported as an ES module and must not be loaded
if grep -qF 'bundle.umd.js' <<<"${OUTPUT}"; then
    echo 'FAIL UMD entry point was loaded' >&2
    exit 1
fi
echo 'PASS UMD entry point is skipped'

# Resolution failures are classified from Node's structured error code.
make_tarball missing-module missing-module 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}' \
    index.js "import './not-present.js';"
run_case 'missing module error code fails' 1 'ERR_MODULE_NOT_FOUND' \
    "${TEMP_DIR}/missing-module.tgz" --source "@adguard/dep=${NEW_DEP}"

make_tarball missing-cjs-module missing-cjs-module 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}' \
    index.js "import './missing.cjs';" \
    missing.cjs "require('./not-present.cjs');"
run_case 'missing CommonJS module error code fails' 1 'does not load against its dependency floors' \
    "${TEMP_DIR}/missing-cjs-module.tgz" --source "@adguard/dep=${NEW_DEP}"

make_tarball unexported-path unexported-path 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}' \
    index.js "import '@adguard/dep/not-exported';"
run_case 'unexported package path error code fails' 1 'ERR_PACKAGE_PATH_NOT_EXPORTED' \
    "${TEMP_DIR}/unexported-path.tgz" --source "@adguard/dep=${NEW_DEP}"

# An `exports` target that is not a relative path, e.g. `index.js` instead of
# `./index.js`, is a package-resolution failure, not a runtime difference.
make_tarball dep-bad-target dep 1.0.0 \
    '{"main":"index.js","exports":{".":"index.js"}}' index.js 'export const released = 1;'
run_case 'invalid package target error code fails' 1 'ERR_INVALID_PACKAGE_TARGET' \
    "${CONSUMER}" --source "@adguard/dep=${TEMP_DIR}/dep-bad-target.tgz"

# An `exports` target that points at a directory, e.g. `".": "./"`, is
# likewise a module-resolution failure.
make_tarball dep-dir-import dep 1.0.0 \
    '{"main":"index.js","exports":{".":"./"}}' index.js 'export const released = 1;'
run_case 'directory import error code fails' 1 'ERR_UNSUPPORTED_DIR_IMPORT' \
    "${CONSUMER}" --source "@adguard/dep=${TEMP_DIR}/dep-dir-import.tgz"

# Matching Node's wording in an arbitrary runtime error must not turn a warning
# into a floor failure.
make_tarball message-spoof message-spoof 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}' \
    index.js "throw new Error(\"does not provide an export named 'added'\");"
run_case 'error message alone is not a floor failure' 0 '::warning::' \
    "${TEMP_DIR}/message-spoof.tgz" --source "@adguard/dep=${NEW_DEP}"

# A package with no @adguard/* dependency has nothing to check
make_tarball standalone standalone 1.0.0 '{"main":"index.js"}' index.js 'export const x = 1;'
run_case 'no dependencies to check' 0 'nothing to check' "${TEMP_DIR}/standalone.tgz"

# An entry point that cannot load in Node for another reason is a warning only
make_tarball browser-only browser-only 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}' \
    index.js "export const tab = chrome.tabs;"
run_case 'unrelated load failure only warns' 0 '::warning::' \
    "${TEMP_DIR}/browser-only.tgz" --source "@adguard/dep=${NEW_DEP}"

# The release step only accepts plain floors: a range it cannot read is an error
make_tarball odd-range odd-range 1.0.0 '{"dependencies":{"@adguard/dep":">=1.0.0 <2"},"main":"index.js"}' index.js 'export {};'
run_case 'unreadable range is an error' 1 'Unexpected dependency range' \
    "${TEMP_DIR}/odd-range.tgz" --source "@adguard/dep=${NEW_DEP}"

make_tarball tilde-range tilde-range 1.0.0 \
    '{"dependencies":{"@adguard/dep":"~1.0.0"},"main":"index.js"}' index.js 'export {};'
run_case 'tilde floor is accepted' 0 'loads against its dependency floors' \
    "${TEMP_DIR}/tilde-range.tgz" --source "@adguard/dep=${NEW_DEP}"

make_tarball prerelease-range prerelease-range 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0-alpha.0"},"main":"index.js"}' index.js 'export {};'
run_case 'prerelease floor is accepted' 0 'loads against its dependency floors' \
    "${TEMP_DIR}/prerelease-range.tgz" --source "@adguard/dep=${NEW_DEP}"

# A transient npm failure is retried, then the real npm performs the hermetic
# local install on the second attempt.
REAL_NPM="$(command -v npm)"
RETRY_NPM_DIR="${TEMP_DIR}/retry-npm"
RETRY_STATE_FILE="${TEMP_DIR}/retry-count"
mkdir -p "${RETRY_NPM_DIR}"
cat > "${RETRY_NPM_DIR}/npm" <<'EOF'
#!/usr/bin/env bash
count=0
if [[ -f "${RETRY_STATE_FILE}" ]]; then
    count="$(cat "${RETRY_STATE_FILE}")"
fi
count=$((count + 1))
printf '%s\n' "${count}" > "${RETRY_STATE_FILE}"
if [[ "${count}" -eq 1 ]]; then
    echo "${NPM_ERROR_PREFIX:-npm ERR!} code ${RETRY_ERROR_CODE:-ECONNRESET}" >&2
    exit 1
fi
exec "${REAL_NPM}" "$@"
EOF
chmod +x "${RETRY_NPM_DIR}/npm"
run_case_env 'transient install failure is retried' 0 'attempt 1/3 failed; retrying' \
    "PATH=${RETRY_NPM_DIR}:$PATH" \
    "REAL_NPM=${REAL_NPM}" \
    "RETRY_STATE_FILE=${RETRY_STATE_FILE}" \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=3' \
    'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
if [[ "$(cat "${RETRY_STATE_FILE}")" != '2' ]]; then
    echo 'FAIL npm retry did not make exactly two attempts' >&2
    exit 1
fi
echo 'PASS npm retry attempt count'

printf '0\n' > "${RETRY_STATE_FILE}"
run_case_env 'npm 10 transient error prefix is retried' 0 'attempt 1/3 failed; retrying' \
    "PATH=${RETRY_NPM_DIR}:$PATH" \
    "REAL_NPM=${REAL_NPM}" \
    "RETRY_STATE_FILE=${RETRY_STATE_FILE}" \
    'NPM_ERROR_PREFIX=npm error' \
    'RETRY_ERROR_CODE=EPIPE' \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=3' \
    'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
if [[ "$(cat "${RETRY_STATE_FILE}")" != '2' ]]; then
    echo 'FAIL broken pipe did not make exactly two attempts' >&2
    exit 1
fi
echo 'PASS broken pipe retry attempt count'

# A deterministic npm failure must not be repeated.
DETERMINISTIC_NPM_DIR="${TEMP_DIR}/deterministic-npm"
DETERMINISTIC_STATE_FILE="${TEMP_DIR}/deterministic-count"
mkdir -p "${DETERMINISTIC_NPM_DIR}"
cat > "${DETERMINISTIC_NPM_DIR}/npm" <<'EOF'
#!/usr/bin/env bash
count=0
if [[ -f "${DETERMINISTIC_STATE_FILE}" ]]; then
    count="$(cat "${DETERMINISTIC_STATE_FILE}")"
fi
printf '%s\n' "$((count + 1))" > "${DETERMINISTIC_STATE_FILE}"
echo 'npm ERR! code E404' >&2
exit 1
EOF
chmod +x "${DETERMINISTIC_NPM_DIR}/npm"
run_case_env 'deterministic install failure is not retried' 1 'npm ERR! code E404' \
    "PATH=${DETERMINISTIC_NPM_DIR}:$PATH" \
    "DETERMINISTIC_STATE_FILE=${DETERMINISTIC_STATE_FILE}" \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=3' \
    'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
if [[ "$(cat "${DETERMINISTIC_STATE_FILE}")" != '1' ]]; then
    echo 'FAIL deterministic npm failure was retried' >&2
    exit 1
fi
echo 'PASS deterministic npm attempt count'

TIMEOUT_NPM_DIR="${TEMP_DIR}/timeout-npm"
TIMEOUT_STATE_FILE="${TEMP_DIR}/timeout-count"
mkdir -p "${TIMEOUT_NPM_DIR}"
cat > "${TIMEOUT_NPM_DIR}/npm" <<'EOF'
#!/usr/bin/env bash
count=0
if [[ -f "${TIMEOUT_STATE_FILE}" ]]; then
    count="$(cat "${TIMEOUT_STATE_FILE}")"
fi
printf '%s\n' "$((count + 1))" > "${TIMEOUT_STATE_FILE}"
exec sleep 2
EOF
chmod +x "${TIMEOUT_NPM_DIR}/npm"
run_case_env 'npm install timeout bounds all retries' 1 'ETIMEDOUT' \
    "PATH=${TIMEOUT_NPM_DIR}:$PATH" \
    "TIMEOUT_STATE_FILE=${TIMEOUT_STATE_FILE}" \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=3' \
    'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    'DEPENDENCY_FLOORS_INSTALL_TIMEOUT_MS=500' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
if [[ ! -f "${TIMEOUT_STATE_FILE}" ]]; then
    echo 'FAIL npm install timeout did not invoke the fake npm executable' >&2
    printf '%s\n' "${OUTPUT}" >&2
    exit 1
fi
if [[ "$(cat "${TIMEOUT_STATE_FILE}")" -ge 3 ]]; then
    echo 'FAIL npm install retries exceeded the shared timeout budget' >&2
    exit 1
fi
echo 'PASS npm install shared timeout attempt count'

run_case_env 'negative timeout overrides use defaults' 0 'loads against its dependency floors' \
    'DEPENDENCY_FLOORS_INSTALL_TIMEOUT_MS=-1' \
    'DEPENDENCY_FLOORS_ENTRY_TIMEOUT_MS=-1' \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=1' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"

TIMEOUT_NODE="${TEMP_DIR}/timeout-node"
cat > "${TIMEOUT_NODE}" <<'EOF'
#!/usr/bin/env bash
exec sleep 2
EOF
chmod +x "${TIMEOUT_NODE}"
run_case_env 'entry-point runner timeout fails closed' 1 'Entry-point check failed' \
    "DEPENDENCY_FLOORS_NODE=${TIMEOUT_NODE}" \
    'DEPENDENCY_FLOORS_ENTRY_TIMEOUT_MS=50' \
    'DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS=1' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"

run_case 'missing tarball' 1 'Tarball not found' "${TEMP_DIR}/absent.tgz"
run_case 'no arguments' 2 'usage:'
run_case 'malformed --source' 2 'usage:' "${CONSUMER}" --source nonsense

echo 'All check-dependency-floors tests passed'
