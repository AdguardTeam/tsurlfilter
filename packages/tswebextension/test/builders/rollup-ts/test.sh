#!/bin/bash

set -euo pipefail

echo "Testing bundling with rollup-ts"

# install other deps
pnpm install --ignore-scripts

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
# The css-hits-counter smoke bundle is currently ~40 KB unminified (41066
# bytes against the 42000-byte limit), so the headroom is narrow: raise the
# limit only when a genuine size increase lands, never to silence a regression.
# This branch keeps the CSS hits counter lifecycle (pause/resume and the
# deferred full scan) and the ExtendedCss marker cache on top of the code that
# master keeps after the probe collector rollback, so the bundle is larger than
# on master. This measures the tree-shaken smoke bundle as a proxy for the
# shipped content script, so growth confined to a shared chunk that tree-shaking
# drops from this bundle is not caught here. The guard must fail loudly: a
# missing file or a failed `stat` used to leave the size empty, the comparison
# errored out, and the script reported success.
max_size=42000
filename="dist/css-hits-counter.js"
package_dist="node_modules/@adguard/tswebextension/dist"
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

# check that the prebuilt ExtendedCss script asset is shipped
# The asset is injected by the background before the rule strings, so it must
# exist in `dist`, install the engine under the key the injected apply function
# reads, and stay small enough to inject into every frame with ExtCSS rules.
# Current payload: ~56 KB minified with the bundled engine. Raise this only
# when a genuine engine or helper growth lands, never to silence a regression.
extcss_asset="$package_dist/extcss-inject.js"
max_extcss_size=70000
if [ ! -f "$extcss_asset" ]; then
    echo "Shipped ExtendedCss script asset is missing: $extcss_asset"
    echo "Testing bundling with rollup-ts ended with error"
    exit 1
fi
if ! grep -q "__adguardExtCssEngine" "$extcss_asset"; then
    echo "Shipped ExtendedCss script asset does not install the engine global"
    echo "Testing bundling with rollup-ts ended with error"
    exit 1
fi
# The asset is stamped with the package version and the background rejects an
# asset built by another version, so a stale copy in a consumer extension is
# reported instead of silently running an older engine.
extcss_version=$(node -p "require('./node_modules/@adguard/tswebextension/package.json').version")
if ! grep -q "$extcss_version" "$extcss_asset"; then
    echo "Shipped ExtendedCss script asset is not stamped with the package version $extcss_version"
    echo "Testing bundling with rollup-ts ended with error"
    exit 1
fi
node check-extcss-asset.mjs "$extcss_asset" "$extcss_version"
extcss_size=$(wc -c < "$extcss_asset" | tr -d ' ')
if [ "$extcss_size" -gt $max_extcss_size ]; then
    echo "Shipped ExtendedCss script asset is more than $max_extcss_size bytes with size $extcss_size"
    echo "Testing bundling with rollup-ts ended with error"
    exit 1
else
    echo "Shipped ExtendedCss script asset is less than or equal to $max_extcss_size bytes with size $extcss_size"
fi

echo "Testing bundling with rollup-ts ended successfully"
