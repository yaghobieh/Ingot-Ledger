# IDEA-1467 Record times in the person's own zone and language

The timeline of a change showed a fixed text like "12-04 10:00": UTC, no year, no zone, English order. Records now keep their full time (`iso`) and the change screen shows it with `Intl.DateTimeFormat` in the person's time zone and the app's language (English, Spanish, Hebrew), for example "Dec 4, 2026, 10:00 AM". A time that cannot be read is shown as it came. The built-in sample keeps its short texts.

Tests: `packages/core/test/ledger-data-gaps.test.ts`, `packages/ui/test/i18n.test.tsx`.
