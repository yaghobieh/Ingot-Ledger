# IDEA-1419: License and snippet check

`packages/core/src/license.ts`: pure functions, no I/O, safe to run in the app or a worker.

- `normalizeLicense`, `licenseFamily`, `policyFor`: map "GPLv3" or "Apache 2.0" to an SPDX id, classify it (permissive, weak, strong or network copyleft, unknown) and give the policy action of the Licenses screen. An unknown license needs a legal look; it never passes as allowed.
- `detectHeaderLicense`: reads `SPDX-License-Identifier:` from the first 20 lines.
- `fingerprints`, `buildIndex`, `matchSnippet`: winnowed token fingerprints (8-token shingles, window 4). Comments and spacing are ignored, so a reformatted copy still matches. Renamed identifiers do not match; this is a documented limit.
- `checkFiles`, `worstAction`: check the files of a change; the worst action wins (blocks release over needs legal over allowed).

## Limits
- The reference index is whatever the caller builds. Shipping a real corpus is separate work.
- It finds copies, not ideas. A match is a flag for a person, not a legal finding.

## Tests
`packages/core/test/license.test.ts`: names, families, policy, header, reformatted GPL copy flagged, unrelated code not flagged, partial match, permissive match, worst action.
