# IDEA-1443 PDF of the signed report

Reports, then Download PDF writes two files into the folder you pick: the signed report (`<repo>-report-<date>.json`) and its PDF (`<repo>-report-<date>.pdf`). The PDF is never written alone: it repeats the signed report for people, and the JSON is what `verifyReport` checks. The PDF shows the body hash, key id and signature, so a printed copy can be compared with the file.

What the PDF holds: the repository, release and period; the chain head and how many records it covers; the counts (open license flags say "not checked" when the license check did not run, never 0); the SHA-256 of each exported file; the signature; a plain statement of what the signature means (not changed after signing, not who signed it); and the table of records, with "not AI-made" on the ones without an Ingot agent marker (IDEA-1441).

A broken record chain writes nothing, as for the signed report.

`packages/core/src/pdf.ts` has no dependencies: A4 pages of text in the base fonts every PDF reader has. The screenshot below is page 1 of a real file made by `reportPdf`, drawn with a PDF reader (poppler); the file also passes `qpdf --check`.

![Page 1 of the report PDF](report-page-1.png)
