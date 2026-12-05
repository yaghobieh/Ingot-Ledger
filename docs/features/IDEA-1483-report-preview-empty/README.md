# IDEA-1483 Report preview matches the report, Reports empty state

- The Include switches for change records, license findings and proof of integrity only changed the preview: a signed report always holds them. For real data they are now locked on and say "Always in a signed report"; only the SBOM is a choice. The sample keeps working switches (it is a preview).
- With no repository the preview said "0 repositories" and "integrity several chains". It now says "No repository yet" with "—" for the integrity, and the Scope shows "None yet". Several repositories still say "several chains".
- The preview line no longer reads "signed by not signed yet": it says "not signed yet" until the report is signed at download.

Screenshots: `reports-real.png` (data of a real local run, see IDEA-1474), `reports-empty.png`.
