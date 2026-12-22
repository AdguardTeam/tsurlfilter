# Committed filter-list fixtures

These files are test inputs. Keep their list headers and bytes unchanged. The
npm package contains only `dist`, so these GPL-licensed files are not in the MIT
package tarball.

The import did not record an upstream commit. The repository revision and
SHA-256 below identify each exact snapshot. The source URL identifies the
upstream file.

| File | Source and URL | Repository revision | License | SHA-256 |
| --- | --- | --- | --- | --- |
| `ag-base.txt` | [AdGuard Base](https://github.com/AdguardTeam/FiltersRegistry/blob/master/filters/filter_2_Base/filter.txt), compiled from AdGuardFilters | `e904649a4947c885f63bd5e1e3b95cc9feb4e18d` | GPL-3.0-only | `a706fcceb34cec72a10d0dc4939f5f32fa68d200bbe5e2389dc744a1a1b8b595` |
| `ubo-filters.txt` | [uBlock filters](https://github.com/uBlockOrigin/uAssets/blob/master/filters/filters.txt) | `61b7cdfccd453c3a60c90fab041743fb886bd9ac` | GPL-3.0-only | `8899ddd89e88999bb5b95023edb706feac0ea336b017d6e9cfb36e8a79775d1d` |

The ordinary corpus uses all of `ubo-filters.txt`, a deterministic 5,000-line
`ag-base.txt` sample, seeded mutants, and padding variants. It never downloads
data. See [test/README.md](../README.md) for commands and triage.
