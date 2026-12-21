FROM docker.io/adguard/node-ssh:22.23--1 AS base
SHELL ["/bin/bash", "-lc"]

WORKDIR /tsurlfilter

# pnpm's store-dir config expressed as the env var pnpm actually consumes
# (pnpm_config_store_dir). The per-RUN `pnpm config set store-dir /pnpm-store`
# below is redundant with this but kept as belt-and-suspenders so the store
# always lands on the /pnpm-store cache mount regardless of pnpm's env parsing.
ENV pnpm_config_store_dir=/pnpm-store
# Disable Nx daemon in Docker: each RUN step is a fresh process, and the daemon
# socket from a previous stage would cause Nx to hang for 120 s before failing.
ENV NX_DAEMON=false
# Treat in-image installs as CI: pnpm then defaults to --frozen-lockfile, so
# smoke fixtures reuse the root lockfile instead of re-resolving on CI egress.
ENV CI=true

# ============================================================================
# Stage: deps
# Cached until package.json/pnpm-lock.yaml changes
# ============================================================================
FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml ./

# Copy all package.json files needed for workspace resolution
COPY package.json ./
COPY packages/logger/package.json ./packages/logger/
COPY packages/css-tokenizer/package.json ./packages/css-tokenizer/
COPY packages/agtree/package.json ./packages/agtree/
COPY packages/tsurlfilter/package.json ./packages/tsurlfilter/
COPY packages/tswebextension/package.json ./packages/tswebextension/
COPY packages/dnr-converter/package.json ./packages/dnr-converter/
COPY packages/dnr-rulesets/package.json ./packages/dnr-rulesets/
COPY packages/adguard-api/package.json ./packages/adguard-api/
COPY packages/adguard-api-mv3/package.json ./packages/adguard-api-mv3/
COPY packages/eslint-plugin-logger-context/package.json ./packages/eslint-plugin-logger-context/
COPY packages/examples/adguard-api/package.json ./packages/examples/adguard-api/
COPY packages/examples/adguard-api-mv3/package.json ./packages/examples/adguard-api-mv3/
COPY packages/examples/tswebextension-mv2/package.json ./packages/examples/tswebextension-mv2/
COPY packages/examples/tswebextension-mv3/package.json ./packages/examples/tswebextension-mv3/

# --ignore-scripts is safe here: the dependency build scripts are limited to
# optional binary checks (see allowBuilds in pnpm-workspace.yaml). The flag also
# skips lifecycle scripts (husky prepare, etc.) which are unnecessary inside
# Docker and would otherwise require a full git history.
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    pnpm install --frozen-lockfile --ignore-scripts

# ============================================================================
# Stage: source-base
# Root-level configs and scripts (rarely change). Used as the foundation for
# both the per-level source stages below and the utility `source` stage.
# ============================================================================
FROM deps AS source-base

# NOTE: This list must be kept in sync manually. If you add a new root-level
# config file (e.g. .prettierrc, turbo.json, tsconfig.base.json), add it here
# as well — otherwise the build may silently use wrong or missing configs.
COPY nx.json lerna.json vitest.config.ts .eslintignore ./
COPY scripts/ ./scripts/

# ============================================================================
# Stage: source
# Full source copy for utility stages that need all files
# (update-*, dnr-rulesets-auto-build).
# The main test/build chain uses per-level source stages below instead.
# ============================================================================
FROM source-base AS source

COPY packages/ ./packages/

# ===========================================================================
# Build layers following the dependency hierarchy.
# Source is copied just-in-time before each build step so that a change in a
# higher-level package (e.g. tswebextension) does not invalidate the Docker
# layer cache for lower-level packages (e.g. logger, agtree, tsurlfilter).
#
# Dependency tree (see README.md for full details):
#   source-leaf-packages:      logger + css-tokenizer + eslint-plugin (leaf packages, no workspace deps)
#   source-with-agtree:        agtree (depends on css-tokenizer)
#   source-with-tsurlfilter:   tsurlfilter (depends on agtree, css-tokenizer)
#   source-with-dnr-converter: dnr-converter (depends on agtree, logger, tsurlfilter [dev])
#   source-with-tswebextension: tswebextension (depends on tsurlfilter, dnr-converter, agtree, logger)
#
# Stages that need packages outside this chain (e.g. dnr-rulesets, adguard-api)
# add their own COPY statements directly after FROM.
# NOTE: If a package gains a new workspace dependency, update the corresponding
# COPY blocks in the affected test/build stages manually.
# ============================================================================

FROM source-base AS source-leaf-packages
COPY packages/logger/ ./packages/logger/
COPY packages/css-tokenizer/ ./packages/css-tokenizer/
COPY packages/eslint-plugin-logger-context/ ./packages/eslint-plugin-logger-context/

FROM source-leaf-packages AS built-css-tokenizer-and-logger
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    npx lerna run build --stream --scope @adguard/logger --scope @adguard/css-tokenizer

FROM built-css-tokenizer-and-logger AS source-with-agtree
COPY packages/agtree/ ./packages/agtree/

FROM source-with-agtree AS built-agtree
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    npx lerna run build --stream --scope @adguard/agtree

FROM built-agtree AS source-with-tsurlfilter
COPY packages/tsurlfilter/ ./packages/tsurlfilter/

FROM source-with-tsurlfilter AS built-tsurlfilter
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    npx lerna run build --stream --scope @adguard/tsurlfilter

FROM built-tsurlfilter AS source-with-dnr-converter
COPY packages/dnr-converter/ ./packages/dnr-converter/

FROM source-with-dnr-converter AS built-dnr-converter
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    npx lerna run build --stream --scope @adguard/dnr-converter

FROM built-dnr-converter AS source-with-tswebextension
COPY packages/tswebextension/ ./packages/tswebextension/

FROM source-with-tswebextension AS built-tswebextension
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    npx lerna run build --stream --scope @adguard/tswebextension

# ============================================================================
# Test stages
#
# TEST_RUN_ID is written to /out/ so each CI run produces a distinct output
# layer and does not reuse stale reports from BuildKit cache.
# ============================================================================

# ============================================================================
# Stage: test-logger
# Runs test:prod (lint + smoke + test:ci) for @adguard/logger
# ============================================================================
FROM built-css-tokenizer-and-logger AS test-logger

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/logger && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/logger; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-logger-output
COPY --from=test-logger /out/ /

# ============================================================================
# Stage: test-css-tokenizer
# Runs test:prod (lint + smoke + test:ci) for @adguard/css-tokenizer
# ============================================================================
FROM built-css-tokenizer-and-logger AS test-css-tokenizer

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/css-tokenizer && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/css-tokenizer; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-css-tokenizer-output
COPY --from=test-css-tokenizer /out/ /

# ============================================================================
# Stage: test-eslint-plugin-logger-context
# Runs test:prod (lint) for @adguard/eslint-plugin-logger-context
# ============================================================================
FROM built-css-tokenizer-and-logger AS test-eslint-plugin-logger-context

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/eslint-plugin-logger-context && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/eslint-plugin-logger-context eslint-plugin-logger-context; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-eslint-plugin-logger-context-output
COPY --from=test-eslint-plugin-logger-context /out/ /

# ============================================================================
# Stage: test-agtree
# Runs test:prod (lint + smoke + test:ci) for @adguard/agtree
# ============================================================================
FROM built-agtree AS test-agtree

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/agtree && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/agtree; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-agtree-output
COPY --from=test-agtree /out/ /

# ============================================================================
# Stage: test-tsurlfilter
# Runs test:prod (lint + smoke + test:ci) for @adguard/tsurlfilter
# ============================================================================
FROM built-tsurlfilter AS test-tsurlfilter

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/tsurlfilter && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/tsurlfilter; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-tsurlfilter-output
COPY --from=test-tsurlfilter /out/ /

# ============================================================================
# Stage: test-dnr-converter
# Runs lint + smoke + test:ci for @adguard/dnr-converter
# ============================================================================
FROM built-tsurlfilter AS test-dnr-converter

COPY packages/dnr-converter/ ./packages/dnr-converter/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/dnr-converter; \
    BUILD_EXIT=$?; \
    if [ $BUILD_EXIT -ne 0 ]; then \
      echo $BUILD_EXIT > /out/exit-code.txt; \
      exit 0; \
    fi; \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/dnr-converter && pnpm lint && pnpm test:smoke && pnpm test:ci'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/dnr-converter; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-dnr-converter-output
COPY --from=test-dnr-converter /out/ /

# ============================================================================
# Stage: test-tswebextension
# Runs test:prod (lint + smoke + test:ci) for @adguard/tswebextension,
# then the Firefox-only e2e specs (test:e2e:firefox).
# ============================================================================
FROM built-tswebextension AS test-tswebextension

# Install both browsers and system dependencies used by the package test projects.
# Playwright downloads can hit a transient DNS failure and already retry
# internally across mirrors; the outer bounded loop covers the install step as
# a whole (AG-63600). set -e keeps a failed cd fatal, and the attempt counter
# is logged on every attempt so the retry count is visible on success too.
RUN set -e; cd packages/tswebextension && \
    installed=0; \
    for i in 1 2 3; do \
      echo "playwright install attempt ${i}/3"; \
      if npx playwright install --with-deps chromium firefox; then installed=1; break; fi; \
      if [ "${i}" -lt 3 ]; then \
        echo "playwright install attempt ${i}/3 failed, retrying in $((i * 10))s"; \
        sleep $((i * 10)); \
      fi; \
    done; \
    if [ "$installed" -ne 1 ]; then \
      echo "playwright install failed after 3 attempts"; \
      exit 1; \
    fi; \
    apt-get install -y --no-install-recommends libegl1 libegl-mesa0 libgl1-mesa-dri && \
    rm -rf /var/lib/apt/lists/*
# Firefox's headless Linux WebGL tests use Mesa's surfaceless EGL backend.
ENV MOZ_WEBGL_FORCE_EGL=1

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/tswebextension && GITHUB_ACTIONS=true GITHUB_STEP_SUMMARY=/out/.github-step-summary pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/tswebextension; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

# Firefox-only e2e: runs the serialized MV2 ExtCSS code string in real Gecko.
# The test:prod exit code takes precedence; write the Firefox code only when
# test:prod succeeded and Firefox failed.
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    EXISTING_EXIT_CODE=$(cat /out/exit-code.txt 2>/dev/null || echo 0); \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/tswebextension && pnpm test:e2e:firefox'; \
    FIREFOX_EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/tswebextension; \
    if [ "${EXISTING_EXIT_CODE}" = "0" ] && [ ${FIREFOX_EXIT_CODE} -ne 0 ]; then \
      echo ${FIREFOX_EXIT_CODE} > /out/exit-code.txt; \
    fi; \
    exit 0

FROM scratch AS test-tswebextension-output
COPY --from=test-tswebextension /out/ /

# ============================================================================
# Stage: test-dnr-rulesets
# Runs test:prod (lint + smoke + test:ci) for @adguard/dnr-rulesets
# ============================================================================
FROM built-tsurlfilter AS test-dnr-rulesets

COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/
COPY packages/dnr-converter/ ./packages/dnr-converter/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/dnr-rulesets; \
    BUILD_EXIT=$?; \
    if [ $BUILD_EXIT -ne 0 ]; then \
      echo $BUILD_EXIT > /out/exit-code.txt; \
      exit 0; \
    fi; \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      # Run assets validation last to prevent JUnit XML report missing
      # if the validation fails.
      # DNR_RULESETS_CI_TEST=true makes the ruleset-ID check non-fatal in
      # test CI, so newly added rulesets (e.g. filter 25) don't break the
      # pipeline before the baseline validator-data.json is updated on
      # master. The metadata-key check has no CI-test downgrade and still
      # throws, so this stage can still fail on metadata drift.
      'cd packages/dnr-rulesets && pnpm test:prod && DNR_RULESETS_CI_TEST=true pnpm validate:assets'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/dnr-rulesets; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-dnr-rulesets-output
COPY --from=test-dnr-rulesets /out/ /

# ============================================================================
# Stage: test-examples
# Builds and lints all four example packages
# No JUnit XML output (no vitest)
# ============================================================================
FROM built-tswebextension AS test-examples

COPY packages/adguard-api/ ./packages/adguard-api/
COPY packages/adguard-api-mv3/ ./packages/adguard-api-mv3/
COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/
COPY packages/dnr-converter/ ./packages/dnr-converter/
COPY packages/examples/ ./packages/examples/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    ( \
      npx lerna run build --scope @adguard/api --scope @adguard/api-mv3 && \
      npx lerna run build --scope tswebextension-mv2 --include-dependencies && \
      npx lerna run lint --scope tswebextension-mv2 && \
      npx lerna run build --scope tswebextension-mv3 --include-dependencies && \
      npx lerna run lint --scope tswebextension-mv3 && \
      npx lerna run build --scope adguard-api-example --include-dependencies && \
      npx lerna run lint --scope adguard-api-example && \
      npx lerna run build --scope adguard-api-mv3-example --include-dependencies && \
      npx lerna run lint --scope adguard-api-mv3-example \
    ); \
    EXIT_CODE=$?; \
    if [ ${EXIT_CODE} -eq 0 ]; then \
      mkdir -p /out/artifacts && \
      cp packages/examples/adguard-api/build/extension.zip /out/artifacts/examples-adguard-api-extension.zip && \
      cp packages/examples/adguard-api-mv3/build/extension.zip /out/artifacts/examples-adguard-api-mv3-extension.zip; \
    fi; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-examples-output
COPY --from=test-examples /out/ /

# ============================================================================
# Stage: test-adguard-api-mv3
# Builds @adguard/api-mv3, runs test:prod (lint + test:ci) for @adguard/api-mv3
# ============================================================================
FROM built-tswebextension AS test-adguard-api-mv3

COPY packages/adguard-api-mv3/ ./packages/adguard-api-mv3/
COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/
COPY packages/dnr-converter/ ./packages/dnr-converter/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/api-mv3; \
    BUILD_EXIT=$?; \
    if [ $BUILD_EXIT -ne 0 ]; then \
      echo $BUILD_EXIT > /out/exit-code.txt; \
      exit 0; \
    fi; \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/adguard-api-mv3 && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/adguard-api-mv3; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-adguard-api-mv3-output
COPY --from=test-adguard-api-mv3 /out/ /

# ============================================================================
# Stage: test-adguard-api
# Runs test:prod (lint) for @adguard/api
# ============================================================================
FROM built-tswebextension AS test-adguard-api

COPY packages/adguard-api/ ./packages/adguard-api/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/tests-reports && \
    echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    set +e; \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c \
      'cd packages/adguard-api && pnpm test:prod'; \
    EXIT_CODE=$?; \
    bash ./scripts/ci/copy-test-reports.sh packages/adguard-api adguard-api; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS test-adguard-api-output
COPY --from=test-adguard-api /out/ /

# ============================================================================
# Stage: build-logger
# Builds @adguard/logger and packs .tgz
# ============================================================================
FROM built-css-tokenizer-and-logger AS build-logger

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/logger && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv logger.tgz /out/artifacts/

FROM scratch AS build-logger-output
COPY --from=build-logger /out/ /

# ============================================================================
# Stage: build-css-tokenizer
# Builds @adguard/css-tokenizer and packs .tgz
# ============================================================================
FROM built-css-tokenizer-and-logger AS build-css-tokenizer

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/css-tokenizer && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv css-tokenizer.tgz /out/artifacts/

FROM scratch AS build-css-tokenizer-output
COPY --from=build-css-tokenizer /out/ /

# ============================================================================
# Stage: build-agtree
# Builds @adguard/agtree and packs .tgz
# ============================================================================
FROM built-agtree AS build-agtree

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/agtree && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv agtree.tgz /out/artifacts/

FROM scratch AS build-agtree-output
COPY --from=build-agtree /out/ /

# ============================================================================
# Stage: build-dnr-converter
# Builds @adguard/dnr-converter and packs .tgz
# ============================================================================
FROM built-dnr-converter AS build-dnr-converter

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/dnr-converter && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv dnr-converter.tgz /out/artifacts/

FROM scratch AS build-dnr-converter-output
COPY --from=build-dnr-converter /out/ /

# ============================================================================
# Stage: build-tsurlfilter
# Builds @adguard/tsurlfilter and packs .tgz
# ============================================================================
FROM built-tsurlfilter AS build-tsurlfilter

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/tsurlfilter && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv tsurlfilter.tgz /out/artifacts/

FROM scratch AS build-tsurlfilter-output
COPY --from=build-tsurlfilter /out/ /

# ============================================================================
# Stage: build-tswebextension
# Builds @adguard/tswebextension and packs .tgz
# ============================================================================
FROM built-tswebextension AS build-tswebextension

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cd packages/tswebextension && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv tswebextension.tgz /out/artifacts/

FROM scratch AS build-tswebextension-output
COPY --from=build-tswebextension /out/ /

# ============================================================================
# Stage: build-dnr-rulesets
# Builds @adguard/dnr-rulesets, validates rulesets, and packs .tgz
# ============================================================================
# This stage is shared with the release pipeline
# (_publish-release-monorepo.yml builds build-<package>-output), so it stays
# strict: a released ruleset set must always match tasks/validator-data.json,
# and an upstream ruleset change must fail the release build until the
# snapshot is updated. The DevEx bridge does not use this stage: it builds
# dnr-rulesets with the pinned dev-pack policy inside its own
# build-bridge-packages stage (AG-63600/AG-63601).
FROM built-tsurlfilter AS build-dnr-rulesets

COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/
COPY packages/dnr-converter/ ./packages/dnr-converter/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/dnr-rulesets && \
    cd packages/dnr-rulesets && \
    pnpm validate:assets && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv dnr-rulesets.tgz /out/artifacts/

FROM scratch AS build-dnr-rulesets-output
COPY --from=build-dnr-rulesets /out/ /

# ============================================================================
# Stage: build-bridge-packages
# Builds and packs the six DevEx-bridge packages in ONE stage (AG-63601). The
# dependency chain is already built by the built-tswebextension ancestry, so
# this stage only adds dnr-rulesets, validates its assets, and packs the six
# tarballs. It replaces the six per-package build-<pkg> images the bridge used
# to fan out over; those stay for release/other consumers.
# ============================================================================
FROM built-tswebextension AS build-bridge-packages

# dnr-converter source is already present (built-tswebextension ->
# built-dnr-converter -> source-with-dnr-converter), so only dnr-rulesets is
# missing. Do NOT recopy dnr-converter: a second COPY would only invalidate the
# cache without adding anything.
COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/

# Deliberately unused: the shared docker-build composite always passes
# TEST_RUN_ID, and an unused ARG does not change the cache key. Do NOT write
# /out/.test-run-id here — unlike a test stage, this stage has no report output,
# and the host-side version stamp already busts the layers that matter.
ARG TEST_RUN_ID

# Version stamping (set-dev-version + the PR-suffix step) happens on the host
# BEFORE this build, so `pnpm pack` already sees final versions and every
# workspace:^ rewrite resolves to the same run suffix for all six tarballs.
# Everything is built here, once:
#   1. dnr-rulesets (the only package whose dist this ancestry does not have),
#      with DNR_FILTER_KNOWN_ONLY=true — the explicit dev-pack policy
#      (AG-63600/AG-63601): the tarballs follow the checked-in
#      validator-data.json snapshot instead of the live FiltersRegistry
#      catalog. A PR that adds a new filter therefore gets dev tarballs
#      without it until the snapshot lands on master — the accepted trade-off
#      for dev artifacts. The pin covers filter MEMBERSHIP only: rule
#      contents are still fetched from the live registry;
#   2. its assets validation with DNR_RULESETS_CI_TEST=true, so the ID-drift
#      check logs a [WARNING] instead of failing; validate.ts returns after
#      that check, so a metadata-key drift simultaneous with an ID drift goes
#      unvalidated in the dev tarballs. With unchanged IDs the metadata-key
#      check still throws and fails this stage — the dev pack cannot ship a
#      metadata-only drift, and upstream metadata changes block the bridge
#      until the checked-in snapshot is updated (the release stage behaves
#      the same way, strict);
#   3. the six tarballs. The package list is read from
#      scripts/ci/bridged-packages.json (copied by source-base) — there is no
#      second hard-coded list here. Pack order does not matter: the manifests
#      are already stamped, so each workspace:^ rewrite resolves identically.
# versions/*.json are written host-side by scripts/ci/verify-bridge-pack-output.mjs
# into the same --output dest, next to artifacts/.
RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out/artifacts && \
    DNR_FILTER_KNOWN_ONLY=true npx lerna run build --scope @adguard/dnr-rulesets && \
    (cd packages/dnr-rulesets && DNR_RULESETS_CI_TEST=true pnpm validate:assets) && \
    for pkg in $(node -e "process.stdout.write(require('./scripts/ci/bridged-packages.json').join(' '))"); do \
      (cd "packages/${pkg}" && pnpm pack --out "/out/artifacts/${pkg}.tgz") || exit 1; \
    done

FROM scratch AS build-bridge-packages-output
COPY --from=build-bridge-packages /out/ /

# ============================================================================
# Stage: build-eslint-plugin-logger-context
# Builds @adguard/eslint-plugin-logger-context and packs .tgz
# ============================================================================
FROM built-css-tokenizer-and-logger AS build-eslint-plugin-logger-context

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/eslint-plugin-logger-context && \
    npx lerna run lint --scope @adguard/eslint-plugin-logger-context && \
    cd packages/eslint-plugin-logger-context && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv eslint-plugin-logger-context.tgz /out/artifacts/

FROM scratch AS build-eslint-plugin-logger-context-output
COPY --from=build-eslint-plugin-logger-context /out/ /

# ============================================================================
# Stage: build-adguard-api
# Builds @adguard/api, the example extension, and packs .tgz
# ============================================================================
FROM built-tswebextension AS build-adguard-api

COPY packages/adguard-api/ ./packages/adguard-api/
COPY packages/examples/adguard-api/ ./packages/examples/adguard-api/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/api && \
    npx lerna run lint --scope @adguard/api && \
    npx lerna run build --scope adguard-api-example --include-dependencies && \
    cd packages/adguard-api && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv adguard-api.tgz /out/artifacts/ && \
    cp /tsurlfilter/packages/examples/adguard-api/build/extension.zip /out/artifacts/

FROM scratch AS build-adguard-api-output
COPY --from=build-adguard-api /out/ /

# ============================================================================
# Stage: build-adguard-api-mv3
# Builds @adguard/api-mv3, runs test:ci, builds example, and packs .tgz
# ============================================================================
FROM built-tswebextension AS build-adguard-api-mv3

COPY packages/adguard-api-mv3/ ./packages/adguard-api-mv3/
COPY packages/dnr-rulesets/ ./packages/dnr-rulesets/
COPY packages/dnr-converter/ ./packages/dnr-converter/
COPY packages/examples/adguard-api-mv3/ ./packages/examples/adguard-api-mv3/

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    npx lerna run build --scope @adguard/api-mv3 && \
    npx lerna run lint --scope @adguard/api-mv3 && \
    npx lerna run test:ci --scope @adguard/api-mv3 && \
    npx lerna run build --scope @adguard/dnr-rulesets && \
    cd packages/examples/adguard-api-mv3 && \
    pnpm install --ignore-scripts && \
    pnpm run build && \
    cd /tsurlfilter/packages/adguard-api-mv3 && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv adguard-api-mv3.tgz /out/artifacts/ && \
    cp /tsurlfilter/packages/examples/adguard-api-mv3/build/extension.zip /out/artifacts/

FROM scratch AS build-adguard-api-mv3-output
COPY --from=build-adguard-api-mv3 /out/ /

# ============================================================================
# Stage: dnr-rulesets-auto-build
# Builds, tests, and packs @adguard/dnr-rulesets with the version injected by CI
# ============================================================================
FROM source AS dnr-rulesets-auto-build

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    DNR_FILTER_KNOWN_ONLY=true npx lerna run build --scope @adguard/dnr-rulesets --include-dependencies && \
    npx lerna run test --scope @adguard/dnr-rulesets && \
    cd packages/dnr-rulesets && \
    pnpm tgz && \
    mkdir -p /out/artifacts && \
    mv dnr-rulesets.tgz /out/artifacts/

FROM scratch AS dnr-rulesets-auto-build-output
COPY --from=dnr-rulesets-auto-build /out/ /

# ============================================================================
# Stage: update-companiesdb
# Runs the companiesdb update for @adguard/tswebextension
# Exit code 0 = changes detected, 1 = no meaningful changes
# ============================================================================
FROM source AS update-companiesdb

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    touch /tmp/.pre-update-marker && \
    mkdir -p /out/modified && \
    set +e; \
    pnpm --filter @adguard/tswebextension update:companiesdb; \
    EXIT_CODE=$?; \
    if [ ${EXIT_CODE} -eq 0 ]; then \
      find . -newer /tmp/.pre-update-marker -type f \
        -not -path './.git/*' \
        -not -path './node_modules/*' \
        -not -path './**/node_modules/*' \
        -not -path './**/dist/*' \
        | sed 's|^\./||' | while IFS= read -r f; do \
          mkdir -p "/out/modified/$(dirname "$f")"; \
          cp "$f" "/out/modified/$f"; \
        done; \
    fi; \
    echo ${EXIT_CODE} > /out/exit-code.txt; \
    exit 0

FROM scratch AS update-companiesdb-output
COPY --from=update-companiesdb /out/ /

# ============================================================================
# Stage: dnr-converter-update-docs-mv3
# Regenerates dnr-converter examples docs and fails the build if the generated
# README.md differs from the committed version (i.e. docs are stale).
# ============================================================================
FROM source AS dnr-converter-update-docs-mv3

ARG TEST_RUN_ID

RUN --mount=type=cache,target=/pnpm-store,id=tsurlfilter-pnpm \
    pnpm config set store-dir /pnpm-store && \
    mkdir -p /out && echo "${TEST_RUN_ID}" > /out/.test-run-id && \
    cp packages/dnr-converter/src/examples/README.md /tmp/dnr-converter-examples.md && \
    bash ./scripts/ci/timeout-wrapper.sh 600s sh -c '\
      pnpm install --ignore-scripts && \
      npx lerna run build,docs:examples --scope @adguard/dnr-converter --include-dependencies \
    ' && \
    if ! cmp -s /tmp/dnr-converter-examples.md packages/dnr-converter/src/examples/README.md; then \
      echo ""; \
      echo "============================================"; \
      echo "Examples docs are stale."; \
      echo "Run: pnpm --filter @adguard/dnr-converter docs:examples"; \
      echo "Then commit the updated README.md."; \
      echo "============================================"; \
      exit 1; \
    fi

FROM scratch AS dnr-converter-update-docs-mv3-output
COPY --from=dnr-converter-update-docs-mv3 /out/ /

