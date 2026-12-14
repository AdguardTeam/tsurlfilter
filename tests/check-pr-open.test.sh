#!/usr/bin/env bash
# Regression tests for scripts/ci/check-pr-open.mjs. Hermetic: the GitHub API
# is simulated by a local HTTP server (no network), and the gate output goes
# to temp files. The script is invoked with `node`, the same way the workflows
# call it. Covers the exit-code contract (0 open / 10 closed|merged / 1
# undetermined / 2 usage) and the gate output emitted to the output file.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT_DIR}/scripts/ci/check-pr-open.mjs"
TEMP_DIR="$(mktemp -d)"

REPLY_FILE="${TEMP_DIR}/reply"
PORT_FILE="${TEMP_DIR}/port"
OUTPUT_FILE="${TEMP_DIR}/output"
GITHUB_OUTPUT_FILE="${TEMP_DIR}/github_output"
: > "${REPLY_FILE}"

# Fake GitHub API: `ok <state>` replies 200 {"state": ...}; `status <code>`
# replies that status (a 200 with a non-JSON body exercises the parse failure;
# a 200 whose body dies mid-stream exercises the body-read retry).
# The reply file is a queue, one line per request: the first request consumes
# the first line and later requests repeat the last consumed line, so a
# single-line reply stays sticky while `status 503` followed by `ok open`
# exercises the retry path.
cat > "${TEMP_DIR}/api-server.mjs" <<'MJS'
import http from 'node:http';
import fs from 'node:fs';

const { REPLY_FILE, PORT_FILE } = process.env;
let lastLine = 'status 500';
const server = http.createServer((req, res) => {
    const queue = fs.readFileSync(REPLY_FILE, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    if (queue.length > 0) {
        lastLine = queue.shift();
        fs.writeFileSync(REPLY_FILE, queue.join('\n'));
    }
    const line = lastLine;
    if (line.startsWith('ok ')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ state: line.slice(3) }));
        return;
    }
    if (line === 'ratelimited') {
        // GitHub signals rate limits with HTTP 403 plus rate-limit headers.
        res.writeHead(403, {
            'Content-Type': 'application/json',
            'x-ratelimit-remaining': '0',
            'retry-after': '1',
        });
        res.end('{"message":"rate limit exceeded"}');
        return;
    }
    if (line === 'bodydrop') {
        // 200 + headers, then the socket dies mid-body: the fetch itself
        // succeeds but response.json() rejects — the body-read retry path.
        // Destroy inside the write callback: destroying in the same tick
        // drops the queued headers, fetch itself rejects, and the case would
        // silently exercise the fetch retry instead of the body read.
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.write('{"state":"op', () => res.socket.destroy());
        return;
    }
    const code = Number(line.replace('status ', ''));
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(code === 200 ? 'this is not json' : '{"message":"gone"}');
});
server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(PORT_FILE, String(server.address().port));
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
MJS

env REPLY_FILE="${REPLY_FILE}" PORT_FILE="${PORT_FILE}" node "${TEMP_DIR}/api-server.mjs" &
SERVER_PID=$!
DROP_SERVER_PID=''
STALL_SERVER_PID=''
trap 'rm -rf "${TEMP_DIR}"; kill "${SERVER_PID}" "${DROP_SERVER_PID}" "${STALL_SERVER_PID}" 2>/dev/null || true' EXIT

# Wait for the server to report its port.
i=0
while [[ ! -s "${PORT_FILE}" && "${i}" -lt 50 ]]; do
    sleep 0.1
    i=$((i + 1))
done
PORT="$(cat "${PORT_FILE}")"
PR_URL="http://127.0.0.1:${PORT}/repos/owner/repo/pulls/42"
TOKEN="test-token"

set_reply() { printf '%s\n' "$1" > "${REPLY_FILE}"; }

# run_case NAME EXPECTED_EXIT EXPECTED_LINE [ARGS...]
#   EXPECTED_LINE is the single line the output file must contain ('' = unchanged).
run_case() {
    local name="$1" expected_exit="$2" expected_line="$3"
    shift 3
    : > "${OUTPUT_FILE}"
    set +e
    OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" node "${SCRIPT}" "$@" 2>&1)"
    local code=$?
    set -e
    if [[ "${code}" -ne "${expected_exit}" ]]; then
        echo "FAIL ${name}: expected exit ${expected_exit}, got ${code}" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    if [[ "$(cat "${OUTPUT_FILE}")" != "${expected_line}" ]]; then
        echo "FAIL ${name}: expected output '${expected_line}', got '$(cat "${OUTPUT_FILE}")'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS ${name}"
}

# expect_output_contains PATTERN NAME
#   The captured OUTPUT of the last run_case must match the pattern.
expect_output_contains() {
    if ! grep -q "$1" <<<"${OUTPUT}"; then
        echo "FAIL $2: output must match '$1'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS $2"
}

# expect_output_missing PATTERN NAME
#   The captured OUTPUT of the last run_case must NOT match the pattern.
expect_output_missing() {
    if grep -q "$1" <<<"${OUTPUT}"; then
        echo "FAIL $2: output must not match '$1'" >&2
        printf '%s\n' "${OUTPUT}" >&2
        exit 1
    fi
    echo "PASS $2"
}

set_reply 'ok open'
run_case 'open'          0 'open=true'  "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"

set_reply 'ok closed'
run_case 'closed'        10 'open=false' "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
CLOSED_OUTPUT="${OUTPUT}"

set_reply 'ok merged'
run_case 'merged'        10 'open=false' "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"

set_reply 'ok unknown-state'
run_case 'unknown state' 1 ''            "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"

# A 5xx is transient: the script retries twice (2s + 4s backoff), warns on
# each attempt, and fails with the exhausted attempt count.
set_reply 'status 500'
run_case 'http 500'      1 ''            "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_contains 'attempt 3/3' 'http 500 exhausted attempt count'
expect_output_contains 'retrying in 2000ms' 'http 500 backoff visibility'

# A retryable failure followed by success must return the gate result: the
# first response is 503, the retry after the 2s backoff gets `ok open`.
set_reply $'status 503\nok open'
run_case 'retry then open' 0 'open=true' "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_contains 'attempt 1/3' 'retry then open visibility'

# A 4xx is not transient: no retry, fail immediately.
set_reply 'status 404'
run_case 'http 404'      1 ''            "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_missing 'retrying' 'http 404 fail-fast'

# A rate-limited 403 carries rate-limit headers and is transient: retry once,
# then recover (AG-63600: the gate died on GitHub API hiccups twice).
set_reply 'ratelimited
ok open'
run_case 'rate-limited 403 then open' 0 'open=true' "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_contains 'retrying' 'rate-limited 403 retry visibility'

# A bare 403 without rate-limit headers is a real authorization failure:
# fail fast, no retry.
set_reply 'status 403'
run_case 'http 403 bare' 1 ''            "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_missing 'retrying' 'http 403 bare fail-fast'

# A socket that is accepted and immediately destroyed is the undici
# UND_ERR_SOCKET class: the network-error branch must retry, with the delays
# shrunk via the env override so the case stays fast. A live listener that
# destroys sockets is used instead of a closed port — a just-released port can
# be rebound by another process on a shared runner and turn this case flaky.
cat > "${TEMP_DIR}/drop-server.mjs" <<'MJS'
import http from 'node:http';
import fs from 'node:fs';

const { PORT_FILE } = process.env;
const server = http.createServer((req, res) => { req.socket.destroy(); });
server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(PORT_FILE, String(server.address().port));
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
MJS

# A separate port file, and a hard failure when the server never reports one:
# reusing the API server's file (or an empty port) would point the request at
# the wrong endpoint or at port 80, and the case would pass without ever
# exercising the UND_ERR_SOCKET retry path.
DROP_PORT_FILE="${TEMP_DIR}/drop-port"
env PORT_FILE="${DROP_PORT_FILE}" node "${TEMP_DIR}/drop-server.mjs" &
DROP_SERVER_PID=$!
i=0
while [[ ! -s "${DROP_PORT_FILE}" && "${i}" -lt 50 ]]; do
    sleep 0.1
    i=$((i + 1))
done
if [[ ! -s "${DROP_PORT_FILE}" ]]; then
    echo 'FAIL dropped socket: drop server did not report a port' >&2
    exit 1
fi
DROP_PORT="$(cat "${DROP_PORT_FILE}")"
set +e
OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" CHECK_PR_OPEN_RETRY_BASE_DELAY_MS=1 CHECK_PR_OPEN_REQUEST_TIMEOUT_MS=500 \
    node "${SCRIPT}" "http://127.0.0.1:${DROP_PORT}/repos/owner/repo/pulls/42" "${TOKEN}" "${OUTPUT_FILE}" 2>&1)"
network_code=$?
set -e
if [[ "${network_code}" -ne 1 ]]; then
    echo "FAIL dropped socket: expected exit 1, got ${network_code}" >&2
    printf '%s\n' "${OUTPUT}" >&2
    exit 1
fi
expect_output_contains 'attempt 3/3' 'dropped socket exhausts retries'
expect_output_contains 'retrying in 1ms' 'dropped socket retry visibility'

# A 200 whose body dies mid-stream is transient too: the fetch succeeds but
# response.json() rejects with the undici "terminated" error (the body read is
# covered by the same retry as the fetch, AG-63600 review). The retry then
# reads a good reply, so the gate still passes.
set_reply $'bodydrop\nok open'
run_case 'body drop then open' 0 'open=true' "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_contains 'retrying' 'body drop retry visibility'

# A stalled response is the TimeoutError class: the headers arrive after the
# request timeout, so the first fetch aborts. The stall server delays only its
# first response; the retry then reads a fast good reply, pinning that the
# timeout branch of isTransientError actually retries (its own port file, like
# the drop server, so a stale read cannot point the case elsewhere).
cat > "${TEMP_DIR}/stall-server.mjs" <<'MJS'
import http from 'node:http';
import fs from 'node:fs';

const { PORT_FILE } = process.env;
let first = true;
const server = http.createServer((req, res) => {
    const respond = () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ state: 'open' }));
    };
    if (first) {
        first = false;
        setTimeout(respond, 2000);
        return;
    }
    respond();
});
server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(PORT_FILE, String(server.address().port));
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
MJS

STALL_PORT_FILE="${TEMP_DIR}/stall-port"
env PORT_FILE="${STALL_PORT_FILE}" node "${TEMP_DIR}/stall-server.mjs" &
STALL_SERVER_PID=$!
i=0
while [[ ! -s "${STALL_PORT_FILE}" && "${i}" -lt 50 ]]; do
    sleep 0.1
    i=$((i + 1))
done
if [[ ! -s "${STALL_PORT_FILE}" ]]; then
    echo 'FAIL stalled response: stall server did not report a port' >&2
    exit 1
fi
STALL_PORT="$(cat "${STALL_PORT_FILE}")"
: > "${OUTPUT_FILE}"
set +e
OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" CHECK_PR_OPEN_RETRY_BASE_DELAY_MS=1 CHECK_PR_OPEN_REQUEST_TIMEOUT_MS=500 \
    node "${SCRIPT}" "http://127.0.0.1:${STALL_PORT}/repos/owner/repo/pulls/42" "${TOKEN}" "${OUTPUT_FILE}" 2>&1)"
stall_code=$?
set -e
if [[ "${stall_code}" -ne 0 ]] || [[ "$(cat "${OUTPUT_FILE}")" != 'open=true' ]]; then
    echo "FAIL stalled response: expected exit 0 with open=true, got ${stall_code} and '$(cat "${OUTPUT_FILE}")'" >&2
    printf '%s\n' "${OUTPUT}" >&2
    exit 1
fi
expect_output_contains 'attempt 1/3' 'stalled response retries after the timeout'

# A complete but malformed JSON body is not transient: fail fast, no retry.
set_reply 'status 200'
run_case 'non-json 200'  1 ''            "${PR_URL}" "${TOKEN}" "${OUTPUT_FILE}"
expect_output_missing 'retrying' 'non-json 200 fail-fast'

# A closed/merged PR emits a warning annotation on stdout (workflow commands
# are parsed from stdout only).
if ! grep -q '::warning::' <<<"${CLOSED_OUTPUT}"; then
    echo 'FAIL closed case: expected ::warning:: annotation on stdout' >&2
    exit 1
fi
echo 'PASS warning annotation'

# Third argument omitted: the gate line goes to ${GITHUB_OUTPUT}.
set_reply 'ok open'
: > "${GITHUB_OUTPUT_FILE}"
set +e
DEFAULT_OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" node "${SCRIPT}" "${PR_URL}" "${TOKEN}" 2>&1)"
default_code=$?
set -e
if [[ "${default_code}" -ne 0 ]] || [[ "$(cat "${GITHUB_OUTPUT_FILE}")" != 'open=true' ]]; then
    echo "FAIL default GITHUB_OUTPUT: exit=${default_code} output='$(cat "${GITHUB_OUTPUT_FILE}")'" >&2
    printf '%s\n' "${DEFAULT_OUTPUT}" >&2
    exit 1
fi
echo 'PASS default GITHUB_OUTPUT'

# Usage error: missing required positionals.
set +e
USAGE_OUTPUT="$(env GITHUB_OUTPUT="${GITHUB_OUTPUT_FILE}" node "${SCRIPT}" 2>&1)"
usage_code=$?
set -e
if [[ "${usage_code}" -ne 2 ]] || ! grep -q '::error::usage:' <<<"${USAGE_OUTPUT}"; then
    echo "FAIL usage error: exit=${usage_code}" >&2
    printf '%s\n' "${USAGE_OUTPUT}" >&2
    exit 1
fi
echo 'PASS usage error'

echo 'check-pr-open tests passed'
