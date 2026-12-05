# IDEA-1421: SBOM export

`packages/core/src/sbom.ts`: CycloneDX 1.5 and SPDX 2.3, both JSON, from a list of components.

- Pure and reproducible: the caller passes the time and the document id; components are sorted, and two exports of the same state are byte-identical.
- Licenses are normalised to SPDX ids. A missing license is left out of CycloneDX and written as `NOASSERTION` in SPDX. `unlicensed()` counts them.
- Duplicate package URLs merge into one component; a hash or change link on either copy is kept.
- Each component can carry the id of the AI-made change that added it (`ingot-ledger:change` property in CycloneDX, a comment in SPDX), which links the SBOM to the ledger record.
- `exportSbom(format, input)` returns the file text; `SBOM_FORMATS` lists the file names for the Reports screen.

## Not done
- Reading the components from a lock file or from the repo. The caller supplies them (IDEA-1420 capture points).
- Validating against the official JSON schemas. The tests check the required fields and the SPDX id and relationship rules; a schema check needs the schema files and is a follow-up.
- The Download buttons in the app stay disabled until the capture and signed report are wired.
