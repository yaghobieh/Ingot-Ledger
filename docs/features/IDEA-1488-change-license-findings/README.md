# IDEA-1488 A change shows its own license findings

The Licenses screen links each finding to its change, but the change page only said "License check: Checked, findings open". The change page now has a "License findings" list: file, license, why it was flagged ("declared in the file header", or a match percentage for matched code), and the state (Open with "Blocks release" or "Needs legal note", Accepted, Rewritten). A change without findings shows no empty list; its "License check" line still says "Not checked" or "Checked, no restrictive license declared".

Screenshot: `change.png` (data built by `buildLedgerData` from records and license checks of the shape ingot-server answers).
