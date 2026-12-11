#!/bin/bash
# Usage: publish-bridge-set.sh <artifacts-dir> <expected-suffix> <tag>
#
# Publishes the packed DevEx-bridge tarballs to the Artifact Keeper dev
# registry, one `npm publish` per tarball. This is the last check before the
# org AK credential is used, so every invariant is re-verified here even though
# the pack job already validated the set:
#   1. the artifacts directory holds exactly one tarball per bridged package;
#   2. the destination package is derived from the FILENAME, and a name outside
#      BRIDGED_PACKAGES is rejected;
#   3. the embedded manifest name must equal the filename-derived identity, and
#      the version must carry this run's dev suffix;
#   4. `npm publish` runs with --tag <tag>; an E409 (same version already on
#      AK — a re-run of the same workflow run) is a warning and a skip; any
#      other publish error fails the script loudly.
#
# Fail fast on the first bad entry: clear attribution beats a partial publish,
# and the next push republishes all six under a new run number. The script is
# committed non-executable — invoke it as `bash scripts/ci/publish-bridge-set.sh`
# (same as the release path's verify-tarball.sh).

set -euo pipefail

if [ "$#" -ne 3 ]; then
    echo "::error::usage: publish-bridge-set.sh <artifacts-dir> <expected-suffix> <tag>"
    exit 2
fi

ARTIFACTS_DIR="$1"
EXPECTED_SUFFIX="$2"
TAG="$3"

if [ -z "${BRIDGED_PACKAGES:-}" ]; then
    echo "::error::BRIDGED_PACKAGES is not set"
    exit 2
fi

shopt -s nullglob
tarballs=("${ARTIFACTS_DIR}"/*.tgz)
expected_count=$(wc -w <<<"${BRIDGED_PACKAGES}" | tr -d ' ')
if [ "${#tarballs[@]}" -ne "${expected_count}" ]; then
    echo "::error::expected ${expected_count} tarballs in ${ARTIFACTS_DIR}, found ${#tarballs[@]}"
    exit 1
fi

for tarball in "${tarballs[@]}"; do
    # Derive the destination package from the FILENAME (not from the
    # manifest) and reject anything outside BRIDGED_PACKAGES.
    dir_name="$(basename "${tarball}" .tgz)"
    case " ${BRIDGED_PACKAGES} " in
      *" ${dir_name} "*) ;;
      *) echo "::error::${tarball}: '${dir_name}' is not a bridged package"; exit 1 ;;
    esac
    # Immediate pre-publish trust check: the destination package name is
    # derived from the PR-built tarball, so the embedded name must match
    # the expected AK identity and the version must carry this run's
    # suffix before the credential is used. (The pack job already
    # verified the set; this is defense-in-depth right before push.)
    MANIFEST="$(tar -xOf "${tarball}" package/package.json)" || {
        echo "::error::${tarball}: package/package.json is missing"
        exit 1
    }
    PUBLISHED_NAME="$(node -p "JSON.parse(require('node:fs').readFileSync(0, 'utf8')).name" <<<"${MANIFEST}")"
    PUBLISHED_VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync(0, 'utf8')).version" <<<"${MANIFEST}")"
    if [[ "${PUBLISHED_NAME}" != "@adguard/${dir_name}" ]]; then
        echo "::error::${tarball} package name '${PUBLISHED_NAME}' != '@adguard/${dir_name}' — refusing to publish"
        exit 1
    fi
    case "${PUBLISHED_VERSION}" in
        *-dev."${EXPECTED_SUFFIX}") ;;
        *) echo "::error::${tarball} version ${PUBLISHED_VERSION} does not end with -dev.${EXPECTED_SUFFIX}"; exit 1 ;;
    esac
    # Auth comes from NODE_AUTH_TOKEN + the .npmrc written by setup-node,
    # so no explicit --registry here (matches deploy-to-ak-npm.yml). The
    # "./" prefix is load-bearing for relative paths: a bare
    # `artifacts/<name>.tgz` is parsed by npm as a GitHub user/repo spec
    # (run 48299351275 published nothing and died on
    # `git ls-remote ssh://git@github.com/artifacts/...`), while a path
    # argument is packed and uploaded. An absolute directory must not get the
    # prefix — ".//tmp/..." would resolve against the CWD.
    case "${tarball}" in
        /*) publish_path="${tarball}" ;;
        *) publish_path="./${tarball}" ;;
    esac
    if out="$(npm publish "${publish_path}" --access public --tag "${TAG}" 2>&1)"; then
        echo "Published ${tarball} (${PUBLISHED_NAME}@${PUBLISHED_VERSION}, tag ${TAG})"
    elif grep -qE '\bE409\b|409 Conflict|already exists' <<<"${out}"; then
        echo "::warning::${tarball}: already published on AK — same run already built, skipping"
    else
        echo "::error::npm publish failed for ${tarball} (${PUBLISHED_NAME}@${PUBLISHED_VERSION}):"
        printf '%s\n' "${out}"
        exit 1
    fi
done
