import type { LedgerData } from './model.js';

/** Sample data shown until the app reads the records from ingot-server (IDEA-1418). The screens label it as sample data. */
export const SAMPLE: LedgerData = {
  sample: true,
  org: 'acme',
  chainOk: true,
  changes: [
    {
      id: 'c412', title: 'Add pagination to loans API', repo: 'acme/shop', pr: 412, prState: 'merged', model: 'Blaze', agent: 'Ingot IDE agent 0.1', source: 'IDE agent',
      status: 'sealed', askedBy: 'dana@acme.com', promptHash: 'sha256 18ab…90ef', filesUsed: 3, reviewed: true, fullRecord: true,
      approvals: [{ label: 'Review tray', who: 'dana@acme.com' }, { label: 'Ingot Review', who: 'omer@acme.com' }],
      tests: '7 of 7 passed', commit: '3f9c2ab', licenseCheck: 'No matches',
      timeline: [
        { text: 'Asked in chat', at: '10:02' }, { text: 'Read 3 files, ran tests, edited 3 files', at: '10:03' }, { text: 'License and snippet check passed', at: '10:05' },
        { text: 'Accepted line by line, committed', at: '10:06' }, { text: 'Approved and merged · record sealed', at: '10:41' },
      ],
      ageDays: 1,
    },
    {
      id: 'c77', title: 'Fix failing tests in sum.mjs', repo: 'acme/billing', pr: 77, prState: 'merged', model: 'Blaze Fast', agent: 'Zaprex 1.0', source: 'Zaprex',
      status: 'sealed', askedBy: 'omer@acme.com', promptHash: 'sha256 7c21…a4d8', filesUsed: 2, reviewed: true, fullRecord: true,
      approvals: [{ label: 'Review tray', who: 'omer@acme.com' }, { label: 'Ingot Review', who: 'dana@acme.com' }],
      tests: '12 of 12 passed', commit: '9be0d41', licenseCheck: 'No matches',
      timeline: [
        { text: 'Started from Zaprex', at: '14:10' }, { text: 'Read 2 files, ran tests, edited 1 file', at: '14:12' }, { text: 'License and snippet check passed', at: '14:13' },
        { text: 'Approved and merged · record sealed', at: '14:30' },
      ],
      ageDays: 3,
    },
    {
      id: 'c418', title: 'CSV export for reports', repo: 'acme/shop', pr: 418, prState: 'open', model: 'Blaze', agent: 'Ingot IDE agent 0.1', source: 'IDE agent',
      status: 'license_match', askedBy: 'dana@acme.com', promptHash: 'sha256 44f0…1b9c', filesUsed: 4, reviewed: true, fullRecord: true,
      approvals: [{ label: 'Review tray', who: 'dana@acme.com' }],
      tests: '5 of 5 passed', commit: 'a71c5e0', licenseCheck: '1 match, GPL-3.0',
      timeline: [
        { text: 'Asked in chat', at: '09:12' }, { text: 'Read 4 files, edited 2 files', at: '09:14' }, { text: 'License check found a 92% match with GPL-3.0 code', at: '09:16' },
        { text: 'Accepted line by line, committed', at: '09:20' },
      ],
      ageDays: 10,
    },
    {
      id: 'c80', title: 'Upgrade lodash', repo: 'acme/billing', pr: 80, prState: 'open', agent: 'Security autofix', source: 'Security autofix',
      status: 'awaiting_review', filesUsed: 1, reviewed: false, fullRecord: false, approvals: [], licenseCheck: 'Not checked yet',
      timeline: [{ text: 'Opened by the security autofix', at: '08:00' }],
      ageDays: 2,
    },
  ],
  findings: [
    { id: 'f1', title: 'CSV export helper', repo: 'acme/shop', path: 'src/export/csv.ts', changeId: 'c418', pr: 418, license: 'GPL-3.0', match: 92, state: 'open' },
    { id: 'f2', title: 'Date range parser', repo: 'acme/billing', path: 'lib/dates.ts', changeId: 'c77', pr: 75, license: 'LGPL-2.1', match: 81, state: 'open' },
    { id: 'f3', title: 'Retry wrapper', repo: 'acme/shop', path: 'src/net/retry.ts', changeId: 'c412', pr: 402, license: 'MPL-2.0', match: 74, state: 'open' },
    { id: 'f4', title: 'Slug helper', repo: 'acme/shop', path: 'src/text/slug.ts', changeId: 'c412', pr: 399, license: 'MPL-2.0', match: 71, state: 'accepted' },
    { id: 'f5', title: 'Table printer', repo: 'acme/billing', path: 'lib/table.ts', changeId: 'c77', pr: 70, license: 'GPL-2.0', match: 88, state: 'rewritten' },
  ],
  report: { repo: 'acme/shop', release: '2.4', period: 'Nov 5 to Dec 5, 2026', signedBy: 'acme', integrity: 'b7e1…4c2d', components: 214 },
};
