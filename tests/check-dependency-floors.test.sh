#!/usr/bin/env bash
# Regression tests for scripts/ci/check-dependency-floors.mjs and
# scripts/ci/check-dependency-floor-versions.mjs. The scripts are invoked with
# `node`, the same way the release workflow calls them.
#
# The packages are tiny fake tarballs built here, installed through `--source`,
# and the version lookup talks to a fake npm. Only esbuild and cjs-module-lexer
# are downloaded, once and before the first test. After that, npm runs offline.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT_DIR}/scripts/ci/check-dependency-floors.mjs"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TEMP_DIR}"' EXIT

# The scripts create their temporary folders here, so the last test can look for leftovers
export TMPDIR="${TEMP_DIR}/tmp"
# npm must not install into this folder, which it would do from a subfolder without a `package.json`
mkdir -p "${TMPDIR}/node_modules"

# Without this, the `tar` of macOS adds a hidden `._index.js` next to each file
export COPYFILE_DISABLE=1

export npm_config_cache="${TEMP_DIR}/npm-cache"
ESBUILD="$(sed -n "s/^const ESBUILD = '\(.*\)';$/\1/p" "${SCRIPT}")"
CJS_LEXER="$(sed -n "s/^const CJS_LEXER = '\(.*\)';$/\1/p" "${SCRIPT}")"
mkdir "${TEMP_DIR}/tools"
npm install --prefix "${TEMP_DIR}/tools" --ignore-scripts --no-audit --no-fund --loglevel=error \
    "${ESBUILD}" "${CJS_LEXER}"
export npm_config_offline=true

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
        mkdir -p "$(dirname "${dir}/package/$1")"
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

# expect_output NAME TEXT...
#   Every TEXT must appear in the output of the last case.
expect_output() {
    local name="$1" text
    shift
    for text in "$@"; do
        if ! grep -qF -- "${text}" <<<"${OUTPUT}"; then
            echo "FAIL ${name}: expected the output to contain '${text}'" >&2
            printf '%s\n' "${OUTPUT}" >&2
            exit 1
        fi
    done
    echo "PASS ${name}"
}

# expect_no_output NAME TEXT
#   TEXT must not appear in the output of the last case, in any letter case.
expect_no_output() {
    if grep -qiF -- "$2" <<<"${OUTPUT}"; then
        echo "FAIL $1: expected the output not to contain '$2'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS $1"
}

ADVICE='"Publishing order" in DEPLOYMENT.md describes what to do'
MANIFEST='{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js"}'

# The dependency's released floor and a later build of it that exports more
make_tarball dep-old dep 1.0.0 '{"main":"index.js","exports":{".":"./index.js"}}' index.js 'export const released = 1;'
make_tarball dep-new dep 1.0.0 '{"main":"index.js","exports":{".":"./index.js"}}' \
    index.js 'export const released = 1; export const added = 2;'
OLD_DEP="${TEMP_DIR}/dep-old.tgz"
NEW_DEP="${TEMP_DIR}/dep-new.tgz"

# A consumer that needs `added`, which the old floor does not have. A directory
# can have a name like a file, and top-level await is valid in an ES module.
make_tarball consumer consumer 2.0.0 "${MANIFEST}" \
    index.js "import { added } from '@adguard/dep'; export const value = await added;" \
    lib.js/index.txt ''
CONSUMER="${TEMP_DIR}/consumer.tgz"

run_case 'floor lacks an imported name' 1 'No matching export in "node_modules/@adguard/dep/index.js" for import "added"' \
    "${CONSUMER}" --source "@adguard/dep=${OLD_DEP}"
expect_output 'the log names what is installed' \
    "Installing @adguard/consumer@2.0.0 with its dependency floors: ${OLD_DEP}"
expect_output 'the failure names the file, the floor and the advice' \
    'node_modules/@adguard/consumer/index.js:1:9' '(@adguard/dep@1.0.0)' "${ADVICE}"
run_case 'floor has the imported name' 0 'All 1 JavaScript files of @adguard/consumer can be bundled' \
    "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
expect_no_output 'the bundle is not printed' 'await added'

# The workflow passes a relative path, and the script runs npm in another directory
cd "${TEMP_DIR}"
run_case 'relative path of the tarball' 0 'can be bundled with its dependency floors' \
    consumer.tgz --source "@adguard/dep=${NEW_DEP}"
cd - > /dev/null

# Ways to import a missing name, in files that no entry point reaches. There are
# more than ten names, because esbuild can limit how many errors it prints.
MANY_NAMES="$(printf 'many%s, ' {1..12})"
make_tarball names names 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0","@adguard/lib":"^1.0.0"},"main":"index.js","sideEffects":false}' \
    index.js 'export const ok = 1;' \
    es/reexport.js "export { fromReexport } from '@adguard/dep';" \
    es/unused.js "import { fromUnused } from '@adguard/dep';" \
    es/module.mjs "import { fromMjs } from '@adguard/dep';" \
    es/many.js "import { ${MANY_NAMES} } from '@adguard/dep';" \
    es/browser.js "import { fromBrowser } from '@adguard/dep'; document.title = self.location.href;" \
    es/throws.js "import { fromThrows } from '@adguard/dep'; throw new Error('must not run');" \
    es/exit.js "import { fromExit } from '@adguard/dep'; process.exit(0);" \
    es/lib.js "import '@adguard/lib';"
make_tarball lib lib 1.0.0 "${MANIFEST}" index.js "import { fromLib } from '@adguard/dep';"
run_case 'missing names in any file fail' 1 \
    "::error::@adguard/names@1.0.0 cannot be bundled with its dependency floors (@adguard/dep@1.0.0, @adguard/lib@1.0.0), see the errors above. ${ADVICE}" \
    "${TEMP_DIR}/names.tgz" --source "@adguard/dep=${OLD_DEP}" --source "@adguard/lib=${TEMP_DIR}/lib.tgz"
expect_output 'names in re-exports, unused imports and .mjs files' \
    'for import "fromReexport"' 'for import "fromUnused"' 'for import "fromMjs"'
expect_output 'all of more than ten names' 'for import "many1"' 'for import "many12"'
expect_output 'names in files that cannot run in Node' \
    'for import "fromBrowser"' 'for import "fromThrows"' 'for import "fromExit"'
expect_output 'a name between two floors' 'node_modules/@adguard/lib/index.js:1:9' 'for import "fromLib"'

# esbuild only warns about this one by default, so it is the only problem here
make_tarball namespace namespace 1.0.0 "${MANIFEST}" \
    index.js "import * as dep from '@adguard/dep'; export const value = dep.missing;"
run_case 'missing name read from import * as fails' 1 'Import "missing" will always be undefined' \
    "${TEMP_DIR}/namespace.tgz" --source "@adguard/dep=${OLD_DEP}"

# Missing files and packages. esbuild reports them before it looks at the names.
make_tarball modules modules 1.0.0 "${MANIFEST}" \
    index.js "import '@adguard/dep/subpath';" \
    dynamic.js "import('@adguard/dep/no-dynamic');" \
    file.js "import './no-file.js';" \
    package.js "import '@adguard/no-package';" \
    internal.js "import '#no-internal';" \
    absolute.js "import '/no-absolute.js';" \
    script.cjs "require('@adguard/dep/no-script');" \
    commonjs.js "import '@adguard/dep/js'; import '@adguard/dep/cjs';"
make_tarball dep-cjs dep 1.0.0 \
    '{"type":"commonjs","exports":{".":"./index.js","./js":"./file.js","./cjs":"./file.cjs"}}' \
    index.js 'const api = { released: 1 }; module.exports = (() => api)();' \
    file.js "require('./no-js-file.js');" \
    file.cjs "require('./no-cjs-file.cjs');"
run_case 'missing modules in any file fail' 1 "${ADVICE}" \
    "${TEMP_DIR}/modules.tgz" --source "@adguard/dep=${TEMP_DIR}/dep-cjs.tgz"
expect_output 'a subpath, a dynamic import, an own file, a package, an internal import and an absolute path' \
    'Could not resolve "@adguard/dep/subpath"' 'Could not resolve "@adguard/dep/no-dynamic"' \
    'Could not resolve "./no-file.js"' 'Could not resolve "@adguard/no-package"' \
    'Could not resolve "#no-internal"' 'Could not resolve "/no-absolute.js"'
expect_output 'a file that a .cjs file or a CommonJS floor requires' \
    'Could not resolve "@adguard/dep/no-script"' \
    'Could not resolve "./no-js-file.js"' 'Could not resolve "./no-cjs-file.cjs"'

# The names of a `.cjs` file. A bundled one can have a line that looks like a
# re-export. The parser cannot read `unreadable.cjs`, but Node still lets an ES
# module import its default.
make_tarball dep-cjs-names dep 1.0.0 \
    '{"exports":{".":"./index.cjs","./no-default":"./no-default.cjs","./unreadable":"./unreadable.cjs"}}' \
    index.cjs "exports.default = 1; exports.own = 1; exports['not-an-identifier'] = 1;
        (() => { module.exports = require('path'); });" \
    no-default.cjs 'exports.own = 1;' \
    unreadable.cjs "switch (1) { case 2: {} /'/.test(''); }"
make_tarball cjs-names cjs-names 1.0.0 "${MANIFEST}" \
    index.js "import dep, { own, 'not-an-identifier' as other } from '@adguard/dep';
        import noDefault from '@adguard/dep/no-default';
        import unreadable from '@adguard/dep/unreadable';
        export const value = [dep, own, other, noDefault, unreadable];"
run_case 'names that a .cjs file has pass' 0 'All 1 JavaScript files' \
    "${TEMP_DIR}/cjs-names.tgz" --source "@adguard/dep=${TEMP_DIR}/dep-cjs-names.tgz"
make_tarball cjs-missing cjs-missing 1.0.0 "${MANIFEST}" \
    index.js "import { own, missing } from '@adguard/dep'; export const value = [own, missing];" \
    unreadable.js "import { missing } from '@adguard/dep/unreadable'; export const value = missing;"
run_case 'missing name of a .cjs file fails' 1 "${ADVICE}" \
    "${TEMP_DIR}/cjs-missing.tgz" --source "@adguard/dep=${TEMP_DIR}/dep-cjs-names.tgz"
expect_output 'the failure names the .cjs file' \
    'No matching export in "node_modules/@adguard/dep/index.cjs" for import "missing"' \
    'No matching export in "node_modules/@adguard/dep/unreadable.cjs" for import "missing"'

# An `exports` target must start with `./`
make_tarball dep-bad-target dep 1.0.0 '{"exports":{".":"index.js"}}' index.js 'export const added = 1;'
run_case 'invalid exports target fails' 1 'Could not resolve "@adguard/dep"' \
    "${CONSUMER}" --source "@adguard/dep=${TEMP_DIR}/dep-bad-target.tgz"

# Nothing of this is a problem of a floor. esbuild would warn about a plain
# `import` of these files, because they are marked as having no side effects.
# `node_modules.js` is a file of the package, and `nodejs` is not JavaScript.
make_tarball valid valid 1.0.0 '{"dependencies":{"@adguard/dep":"^1.0.0"},"main":"index.js","sideEffects":false}' \
    index.js "import { added } from '@adguard/dep'; document.title = added;" \
    throws.js "throw new Error('must not run');" \
    exit.js 'process.exit(0);' \
    other-scope.js "import fs from 'node:fs'; import other from 'not-installed'; import '@other/not-installed'; other(fs);" \
    script.cjs "require('not-installed');" \
    node_modules.js 'export {};' \
    nodejs 'not JavaScript'
run_case 'browser code and other scopes pass' 0 'All 6 JavaScript files' \
    "${TEMP_DIR}/valid.tgz" --source "@adguard/dep=${NEW_DEP}"
expect_no_output 'they pass without a warning' 'warning'

# What this check does not find, in the order of the list in DEPLOYMENT.md
make_tarball other other 1.0.0 '{}' index.js 'export const released = 1;'
make_tarball dep-limits dep 1.0.0 \
    '{"exports":{".":"./index.js","./js":"./cjs/file.cjs.js","./reexport":"./reexport.cjs","./star-js":"./star-js.js",
        "./star-scope":"./star-scope.js","./platform":{"node":"./index.js","default":"./browser.js"}},
        "dependencies":{"@adguard/other":"file:'"${TEMP_DIR}/other.tgz"'"}}' \
    index.js 'export const released = 1;' \
    cjs/package.json '{"type":"commonjs"}' \
    cjs/file.cjs.js 'exports.released = 1;' \
    reexport.cjs "module.exports = require('./cjs/file.cjs.js');" \
    star-js.js "export * from './cjs/file.cjs.js';" \
    star-scope.js "export * from 'not-installed';" \
    browser.js 'export const onlyInBrowsers = 1;'
make_tarball limits limits 1.0.0 '{"dependencies":{"@adguard/dep":"^1.0.0"},"exports":"./no-file.js"}' \
    js.js "import { missing } from '@adguard/dep/js'; export const value = missing;" \
    reexport.js "import { missing } from '@adguard/dep/reexport'; export const value = missing;" \
    star-js.js "import { missing } from '@adguard/dep/star-js'; export const value = missing;" \
    star-scope.js "import { missing } from '@adguard/dep/star-scope'; export const value = missing;" \
    platform.js "import { onlyInBrowsers } from '@adguard/dep/platform'; export const value = onlyInBrowsers;" \
    default.js "import dep from '@adguard/dep/js'; export const value = dep.missing;" \
    dynamic.js "const { missing } = await import('@adguard/dep'); export const value = missing;" \
    require.cjs "exports.value = require('@adguard/dep').missing;" \
    namespace.js "import * as dep from '@adguard/dep'; const { missing } = dep; export const value = missing;" \
    resolve.js "export const value = import.meta.resolve('@adguard/dep/no-file');" \
    no-extension.js "import './js';" \
    undeclared.js "import '@adguard/other';" \
    types.d.ts "import type { Missing } from '@adguard/dep'; export type Value = Missing;"
run_case 'known limits' 0 'All 12 JavaScript files' "${TEMP_DIR}/limits.tgz" --source "@adguard/dep=${TEMP_DIR}/dep-limits.tgz"

# It fails for these two, although they work in Node
make_tarball typeof typeof 1.0.0 "${MANIFEST}" \
    index.js "import * as dep from '@adguard/dep'; export const value = typeof dep.missing;"
run_case 'known false alarm: code that looks for a name' 1 'Import "missing" will always be undefined' \
    "${TEMP_DIR}/typeof.tgz" --source "@adguard/dep=${OLD_DEP}"
make_tarball sloppy sloppy 1.0.0 "${MANIFEST}" index.cjs 'var name; delete name;'
run_case 'known false alarm: code that an ES module does not allow' 1 'Delete of a bare identifier cannot be used' \
    "${TEMP_DIR}/sloppy.tgz" --source "@adguard/dep=${OLD_DEP}"

make_tarball no-files no-files 1.0.0 \
    '{"dependencies":{"@adguard/dep":"^1.0.0","inner":"1.0.0"},"bundleDependencies":["inner"]}' \
    README.md 'No code' \
    node_modules/inner/package.json '{"name":"inner","version":"1.0.0"}' \
    node_modules/inner/index.js 'export {};'
run_case 'package without its own JavaScript file fails' 1 '@adguard/no-files has no JavaScript file to check' \
    "${TEMP_DIR}/no-files.tgz" --source "@adguard/dep=${NEW_DEP}"

# Its output ends a second after the process, so without a timer Node would exit first
printf '#!/usr/bin/env bash\nsleep 1 &\nexit 1\n' > "${TEMP_DIR}/broken-esbuild"
chmod +x "${TEMP_DIR}/broken-esbuild"
run_case_env 'broken esbuild fails' 1 '::error::esbuild itself did not work: The service was stopped' \
    "ESBUILD_BINARY_PATH=${TEMP_DIR}/broken-esbuild" -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
expect_no_output 'broken esbuild does not blame a dependency' "${ADVICE}"

# A package with no @adguard/* dependency has nothing to check
make_tarball standalone standalone 1.0.0 '{"main":"index.js"}' index.js 'export const x = 1;'
run_case 'no dependencies to check' 0 '@adguard/standalone has no @adguard/* dependencies; nothing to check' \
    "${TEMP_DIR}/standalone.tgz"
expect_no_output 'nothing is installed then' 'Installing'

# The release step only accepts plain floors: a range it cannot read is an error
for range in '>=1.0.0' '^1.0.0 || ^2.0.0' '1.x'; do
    make_tarball odd-range odd-range 1.0.0 "{\"dependencies\":{\"@adguard/dep\":\"${range}\"}}" index.js 'export {};'
    run_case "unreadable range ${range} is an error" 1 "Unexpected dependency range @adguard/dep@${range} in" \
        "${TEMP_DIR}/odd-range.tgz" --source "@adguard/dep=${NEW_DEP}"
done

make_tarball peer peer 1.0.0 '{"peerDependencies":{"@adguard/dep":"~1.0.0"},"main":"index.js"}' index.js 'export {};'
run_case 'tilde floor of a peer dependency is accepted' 0 'can be bundled with its dependency floors' \
    "${TEMP_DIR}/peer.tgz" --source "@adguard/dep=${NEW_DEP}"

# `--source` replaces the version, so the floors themselves are checked directly
FLOORS="$(node --input-type=module -e '
    const { getFloors } = await import(process.argv[1]);
    console.log(JSON.stringify(getFloors({ name: "@adguard/self", dependencies: {
        "@adguard/a": "^10.20.30-alpha.40", "@adguard/b": "~2.0.1", "@adguard/c": "3.0.0", "@adguard/self": "^4.0.0", other: "*",
    }, peerDependencies: { "@adguard/b": "^2.0.1", "@adguard/c": "3.0.1" } }, ["dependencies", "peerDependencies"])));
' "${ROOT_DIR}/scripts/ci/dependency-floors-lib.mjs")"
if [[ "${FLOORS}" != '[["@adguard/a","10.20.30-alpha.40"],["@adguard/b","2.0.1"],["@adguard/c","3.0.0"],["@adguard/c","3.0.1"]]' ]]; then
    echo "FAIL floors of the ranges: got ${FLOORS}" >&2
    exit 1
fi
echo 'PASS floors of the ranges'

# A fake npm that counts its calls. FAKE_NPM_BEHAVIOR selects what it does:
#   fail-once  prints FAKE_NPM_ERROR and fails, then runs the real npm
#   fail       always prints FAKE_NPM_ERROR and fails
#   slow       takes a second, then prints FAKE_NPM_ERROR and fails
#   hang       does not finish in time
#   view       answers `npm view <spec> version`: knows every version but 9.9.9,
#              and fails with E500 for 8.8.8
#   view-once  prints FAKE_NPM_ERROR and fails, then knows every version
#   silent     succeeds, but prints only an empty line
REAL_NPM="$(command -v npm)"
FAKE_NPM="${TEMP_DIR}/fake-npm"
FAKE_NPM_COUNT_FILE="${TEMP_DIR}/fake-npm-count"
cat > "${FAKE_NPM}" <<'EOF'
#!/usr/bin/env bash
count="$(($(cat "${FAKE_NPM_COUNT_FILE}") + 1))"
echo "${count}" > "${FAKE_NPM_COUNT_FILE}"
case "${FAKE_NPM_BEHAVIOR}" in
    fail-once)
        if [[ "${count}" -gt 1 ]]; then
            exec "${REAL_NPM}" "$@"
        fi
        ;;
    slow) sleep 1 ;;
    hang) exec sleep 3 ;;
    view | view-once)
        # npm prints nothing for a field that does not exist
        if [[ "$1 $3" != 'view version' ]]; then
            exit 0
        fi
        if [[ "${FAKE_NPM_BEHAVIOR}" == 'view' && "$2" != *@9.9.9 ]] \
            || [[ "${FAKE_NPM_BEHAVIOR}" == 'view-once' && "${count}" -gt 1 ]]; then
            if [[ "$2" == *@8.8.8 ]]; then
                echo 'npm error code E500' >&2
                exit 1
            fi
            echo "${2##*@}"
            exit 0
        fi
        ;;
    silent)
        echo
        exit 0
        ;;
esac
echo "${FAKE_NPM_ERROR}" >&2
echo "fake npm arguments: $*" >&2
exit 1
EOF
chmod +x "${FAKE_NPM}"

# run_npm_case NAME EXPECTED_EXIT EXPECTED_TEXT EXPECTED_CALLS BEHAVIOR ERROR [ENV=VALUE ...] -- ARGS...
#   Runs the script with the fake npm, which has to be called EXPECTED_CALLS
#   times ('' = no requirement).
run_npm_case() {
    local name="$1" expected_exit="$2" expected_text="$3" expected_calls="$4" behavior="$5" error="$6"
    shift 6
    echo 0 > "${FAKE_NPM_COUNT_FILE}"
    run_case_env "${name}" "${expected_exit}" "${expected_text}" \
        "DEPENDENCY_FLOORS_NPM=${FAKE_NPM}" \
        "REAL_NPM=${REAL_NPM}" \
        "FAKE_NPM_COUNT_FILE=${FAKE_NPM_COUNT_FILE}" \
        "FAKE_NPM_BEHAVIOR=${behavior}" \
        "FAKE_NPM_ERROR=${error}" \
        'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
        "$@"
    local calls
    calls="$(cat "${FAKE_NPM_COUNT_FILE}")"
    if [[ -n "${expected_calls}" && "${calls}" != "${expected_calls}" ]]; then
        echo "FAIL ${name}: expected ${expected_calls} npm calls, got ${calls}" >&2
        exit 1
    fi
}

# The second attempt runs the real npm, which installs the local tarballs
run_npm_case 'transient install failure is retried' 0 'attempt 1/3 failed with ECONNRESET; retrying in 0 s' 2 \
    fail-once 'npm ERR! code ECONNRESET' -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
run_npm_case 'npm 10 transient error prefix is retried' 0 'attempt 1/3 failed with EPIPE; retrying in 0 s' 2 \
    fail-once 'npm error code EPIPE' -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
for code in E404 ETARGET ERESOLVE; do
    run_npm_case "permanent install failure ${code} is not retried" 1 "npm ERR! code ${code}" 1 \
        fail "npm ERR! code ${code}" -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"
done
run_npm_case 'npm installs the exact floor and runs no script' 1 \
    'install --no-audit --no-fund --ignore-scripts --loglevel=error @adguard/dep@1.0.0 ' 1 \
    fail 'npm ERR! code E404' -- "${CONSUMER}"
expect_output 'the failure names the package' \
    '::error::npm install failed for @adguard/consumer with its dependency floors:'
# The first attempt uses one second of the time, so the second one cannot finish
run_npm_case 'npm install timeout bounds all retries' 1 'ETIMEDOUT' '' \
    slow 'npm error code E500' 'DEPENDENCY_FLOORS_INSTALL_TIMEOUT_MS=1500' \
    -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"

run_case_env 'negative timeout override uses the default' 0 'can be bundled with its dependency floors' \
    'DEPENDENCY_FLOORS_INSTALL_TIMEOUT_MS=-1' -- "${CONSUMER}" --source "@adguard/dep=${NEW_DEP}"

run_case 'missing tarball' 1 "::error::Tarball not found: ${TEMP_DIR}/absent.tgz" "${TEMP_DIR}/absent.tgz"
printf 'not a tarball' > "${TEMP_DIR}/broken.tgz"
run_case 'broken tarball' 1 'broken.tgz: cannot extract package/package.json (Command failed: tar' "${TEMP_DIR}/broken.tgz"
make_tarball invalid-json invalid-json 1.0.0 '{}' package.json '{'
run_case 'manifest is not JSON' 1 'invalid-json.tgz: package/package.json is not valid JSON (Expected property name' \
    "${TEMP_DIR}/invalid-json.tgz"
for content in null '"text"'; do
    make_tarball no-object no-object 1.0.0 '{}' package.json "${content}"
    run_case "manifest is ${content}" 1 'no-object.tgz: package/package.json is not a JSON object' "${TEMP_DIR}/no-object.tgz"
done

FLOORS_USAGE='::error::usage: check-dependency-floors.mjs <tarball> [--source <name>=<spec>]...'
run_case 'no arguments' 2 "${FLOORS_USAGE}"
run_case 'two tarballs' 2 "${FLOORS_USAGE}" "${CONSUMER}" "${CONSUMER}"
run_case '--source without a value' 2 "${FLOORS_USAGE}" "${CONSUMER}" --source
run_case '--source without a spec' 2 "${FLOORS_USAGE}" "${CONSUMER}" --source '@adguard/dep'
run_case '--source without a name' 2 "${FLOORS_USAGE}" "${CONSUMER}" --source "=${NEW_DEP}"

# The lookup of the floor versions on npm
SCRIPT="${ROOT_DIR}/scripts/ci/check-dependency-floor-versions.mjs"
make_tarball versions versions 1.0.0 \
    '{"dependencies":{"@adguard/a":"^1.0.0","other":"9.9.9"},"peerDependencies":{"@adguard/b":"2.0.0"},"devDependencies":{"@adguard/c":"~1.2.3"}}'
make_tarball missing-version missing-version 1.0.0 \
    '{"dependencies":{"@adguard/a":"^9.9.9","@adguard/b":"^1.0.0"}}'
make_tarball many-problems many-problems 1.0.0 \
    '{"dependencies":{"@adguard/a":"^9.9.9","@adguard/b":"^8.8.8","@adguard/c":"^9.9.9","@adguard/d":"^8.8.8"}}'
make_tarball missing-dev-version missing-dev-version 1.0.0 '{"devDependencies":{"@adguard/c":"^9.9.9"}}'
E404='npm error code E404'

run_npm_case 'floor versions on npm' 0 'All 3 @adguard/* dependency floors exist on npm' 3 \
    view "${E404}" -- "${TEMP_DIR}/versions.tgz"
run_npm_case 'missing floor version fails' 1 '::error::Not on npm: @adguard/a@9.9.9. Release the dependency first' 2 \
    view "${E404}" -- "${TEMP_DIR}/missing-version.tgz"
run_npm_case 'every problem is reported at once' 1 \
    '::error::Not on npm: @adguard/a@9.9.9, @adguard/c@9.9.9. Release the dependency first, or fix the injected version. Could not be checked on npm: @adguard/b@8.8.8, @adguard/d@8.8.8. See the npm error above.' 8 \
    view "${E404}" -- "${TEMP_DIR}/many-problems.tgz"
run_npm_case 'missing floor version of a devDependency fails' 1 '::error::Not on npm: @adguard/c@9.9.9.' 1 \
    view "${E404}" -- "${TEMP_DIR}/missing-dev-version.tgz"
run_npm_case 'empty answer means a missing version' 1 '::error::Not on npm: @adguard/c@9.9.9.' 1 \
    silent '' -- "${TEMP_DIR}/missing-dev-version.tgz"
run_npm_case 'registry error is not a missing version' 1 '::error::Could not be checked on npm: @adguard/c@9.9.9.' 3 \
    fail 'npm error code E500' -- "${TEMP_DIR}/missing-dev-version.tgz"
for code in E429 E503 ERR_SOCKET_TIMEOUT; do
    run_npm_case "lookup failure ${code} is retried" 0 "attempt 1/3 failed with ${code}; retrying in 0 s" 2 \
        view-once "npm error code ${code}" -- "${TEMP_DIR}/missing-dev-version.tgz"
done
run_npm_case 'lookup failure without a code is retried' 0 'attempt 1/3 failed with an unknown error; retrying in 0 s' 2 \
    view-once 'Segmentation fault' -- "${TEMP_DIR}/missing-dev-version.tgz"
# The default delays and the default time budget, with a clock that only moves when the script waits
echo 0 > "${FAKE_NPM_COUNT_FILE}"
OUTPUT="$(env "DEPENDENCY_FLOORS_NPM=${FAKE_NPM}" "FAKE_NPM_COUNT_FILE=${FAKE_NPM_COUNT_FILE}" \
    'FAKE_NPM_BEHAVIOR=fail' 'FAKE_NPM_ERROR=npm error code E429' node --input-type=module -e '
        let now = 0;
        Date.now = () => now;
        Atomics.wait = (array, index, value, delay) => { now += delay; };
        const { runNpmWithRetry } = await import(process.argv[1]);
        runNpmWithRetry(["view"]);
    ' "${ROOT_DIR}/scripts/ci/dependency-floors-lib.mjs" 2>&1)"
expect_output 'the default delays grow and fit in the default time budget' \
    'attempt 1/3 failed with E429; retrying in 10 s' 'attempt 2/3 failed with E429; retrying in 20 s'
# After a wait of 2 seconds, the next one of 4 seconds does not fit in the budget
run_npm_case 'the script waits before the next attempt' 1 'attempt 1/3 failed with E429; retrying in 2 s' 2 \
    fail 'npm error code E429' 'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=2000' 'DEPENDENCY_FLOORS_NPM_TIMEOUT_MS=5000' \
    -- "${TEMP_DIR}/missing-dev-version.tgz"
run_npm_case 'a delay over the time budget ends the retries' 1 'npm error code E503' 1 \
    fail 'npm error code E503' 'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=10000' 'DEPENDENCY_FLOORS_NPM_TIMEOUT_MS=9000' \
    -- "${TEMP_DIR}/missing-dev-version.tgz"
run_npm_case 'lookup timeout is not a missing version' 1 '::error::Could not be checked on npm: @adguard/c@9.9.9.' '' \
    hang '' 'DEPENDENCY_FLOORS_NPM_TIMEOUT_MS=1000' -- "${TEMP_DIR}/missing-dev-version.tgz"
run_npm_case 'no time left is a timeout, too' 1 'ETIMEDOUT' '' \
    hang '' 'DEPENDENCY_FLOORS_NPM_TIMEOUT_MS=0' -- "${TEMP_DIR}/missing-dev-version.tgz"
run_case_env 'missing npm is not a missing version' 1 '::error::Could not be checked on npm: @adguard/c@9.9.9.' \
    "DEPENDENCY_FLOORS_NPM=${TEMP_DIR}/no-such-npm" 'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    -- "${TEMP_DIR}/missing-dev-version.tgz"
expect_output 'the log says that npm is missing' 'attempt 1/3 failed with ENOENT' 'no-such-npm ENOENT'

# The real npm against a port that refuses connections. Its own retries wait 10
# and 60 seconds, which would leave no time for the retries of the script.
run_case_env 'unreachable registry is retried by the script' 1 'npm view attempt 2/3 failed with ECONNREFUSED; retrying' \
    'npm_config_offline=false' \
    'npm_config_registry=http://127.0.0.1:9/' \
    'DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS=0' \
    -- "${TEMP_DIR}/missing-dev-version.tgz"

run_case 'version lookup: unreadable range is an error' 1 'Unexpected dependency range' "${TEMP_DIR}/odd-range.tgz"
run_case 'version lookup: missing tarball' 1 'Tarball not found' "${TEMP_DIR}/absent.tgz"
VERSIONS_USAGE='::error::usage: check-dependency-floor-versions.mjs <tarball>'
run_case 'version lookup: no arguments' 2 "${VERSIONS_USAGE}"
run_case 'version lookup: two tarballs' 2 "${VERSIONS_USAGE}" "${CONSUMER}" "${CONSUMER}"

LEFTOVERS="$(find "${TMPDIR}" -maxdepth 1 -name 'dependency-floors-*')"
if [[ -n "${LEFTOVERS}" ]]; then
    echo "FAIL temporary folders are removed: found ${LEFTOVERS}" >&2
    exit 1
fi
echo 'PASS temporary folders are removed'

echo 'All check-dependency-floors tests passed'
