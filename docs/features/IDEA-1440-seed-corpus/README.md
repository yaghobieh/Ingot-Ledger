# IDEA-1440: seed reference corpus for the license check

`packages/core/src/corpus.ts`: `SEED_CORPUS` (8 snippets) and `seedIndex()`, so the check of IDEA-1419 demonstrably flags something.

## What it is, and is not
- Every snippet was written for Ledger and is MIT like this repository. **None is copied from a third-party project**, so nothing here carries anyone else's license obligations.
- The `license` of an entry is the label the check treats the snippet as: it stands for "code someone published under this license". Permissive labels (MIT, Apache-2.0, BSD-3-Clause) show the check reporting without blocking. Copyleft labels (GPL-3.0-only, AGPL-3.0-only, LGPL-2.1-only, MPL-2.0) show the policy: GPL and AGPL block a release, LGPL and MPL need legal.
- It is **not** a real open-source corpus. A real one is built from real code and is separate work. Until then the app has no corpus to check against, and the Licenses screen says the check has not run.

## Try it
```ts
import { checkFiles, seedIndex, worstAction } from '@ingot-ledger/core';
const results = checkFiles([{ path: 'src/text.ts', code }], seedIndex());
worstAction(results); // 'blocks_release' when the code is a copy of a GPL-labelled fixture
```

## What the tests show
A pasted copy (re-indented onto fewer lines, new comments) of each entry is flagged as its own source, license and action at 90% or more. Different code that does the same job is not flagged: the check finds copies, not ideas. No entry is mistaken for another. A change that mixes clean code and a copied GPL-labelled file reports the file and blocks the release. A copied permissive file is reported and does not block.
