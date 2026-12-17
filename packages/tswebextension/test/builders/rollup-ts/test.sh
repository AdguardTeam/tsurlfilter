#!/bin/bash

set -euo pipefail

echo "Testing bundling with rollup-ts"

# install other deps
pnpm install --ignore-scripts --lockfile=false

# pack @adguard/tswebextension
curr_path="test/builders/rollup-ts"
tswebextension="tswebextension.tgz"

(cd ../../.. && pnpm pack --out "$curr_path/$tswebextension")

# unzip to @adguard/tswebextension to node_modules
tswebextension_nm="node_modules/@adguard/tswebextension"
mkdir -p $tswebextension_nm
tar -xzf $tswebextension --strip-components=1 -C $tswebextension_nm

{
    # try
    # bundle with rollup
    pnpm build &&
    echo "Test successfully built."
} || {
    # catch
    echo "Test build ended with error"
    # clean up on error
    rm $tswebextension
    exit 1
}

# check css hits counter size
# The css-hits-counter smoke bundle is currently ~26 KB unminified (26840
# bytes against the 30000-byte limit), so the headroom is narrow: raise the
# limit only when a genuine size increase lands, never to silence a regression.
# This measures the tree-shaken smoke bundle as a proxy for the shipped content
# script, so growth confined to a shared chunk that tree-shaking drops from
# this bundle is not caught here. The guard must fail loudly: a missing file or
# a failed `stat` used to leave the size empty, the comparison errored out, and
# the script reported success.
max_size=30000
filename="dist/css-hits-counter.js"
if [ ! -f "$filename" ]; then
    echo "\"$filename\" is missing"
    rm $tswebextension
    exit 1
fi
# Portable file-size query: GNU stat (Linux/Docker) needs `-c %s`, BSD stat
# (macOS) needs `-f %z`.
filesize=$(stat -c %s "$filename" 2>/dev/null || stat -f%z "$filename" 2>/dev/null || true)
if [ -z "$filesize" ]; then
    echo "Cannot read the size of \"$filename\""
    rm $tswebextension
    exit 1
fi
if [ "$filesize" -gt $max_size ]; then
    echo "\"$filename\" is more than $max_size bytes with size $filesize"
    echo "Testing bundling with rollup-ts ended with error"
    # clean up
    rm $tswebextension
    exit 1
else
   echo "$filename is less than or equal to $max_size bytes with size $filesize"
fi

rm $tswebextension

echo "Testing bundling with rollup-ts ended successfully"
