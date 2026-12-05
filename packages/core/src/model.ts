/** The shapes the screens show. They follow the provenance record of ingot-server (IDEA-1418) but are display-ready. */
export type Tone = 'ok' | 'warn' | 'bad' | 'idle';

export type ChangeStatus = 'sealed' | 'license_match' | 'awaiting_review';

export const CHANGE_STATUS: Record<ChangeStatus, { label: string; tone: Tone }> = {
  sealed: { label: 'Sealed', tone: 'ok' },
  license_match: { label: 'License match', tone: 'warn' },
  awaiting_review: { label: 'Awaiting review', tone: 'idle' },
};

export interface LedgerChange {
  id: string;
  title: string;
  repo: string;
  /** Pull request number, when the change went through one. */
  pr?: number;
  prState?: 'open' | 'merged' | 'closed';
  /** The model that wrote it; absent for changes made by a tool that is not a model (a security autofix). */
  model?: string;
  agent: string;
  /** What started it: "IDE agent", "Zaprex", "Security autofix". */
  source: string;
  status: ChangeStatus;
  askedBy?: string;
  /** SHA-256 of the prompt, shortened for display. The prompt itself is never stored. */
  promptHash?: string;
  filesUsed: number;
  /** A person reviewed it. */
  reviewed: boolean;
  /** Every field of the record is filled in. */
  fullRecord: boolean;
  approvals: { label: string; who: string }[];
  tests?: string;
  commit?: string;
  licenseCheck: string;
  /** `at` is a fixed UTC text; `iso` (records of the account) lets the screens show the time in the person's own time zone and language. */
  timeline: { text: string; at: string; iso?: string }[];
  /** Days before the sample's "today"; the overview filters on it. */
  ageDays: number;
}

export type FindingState = 'open' | 'accepted' | 'rewritten';

export interface LicenseFinding {
  id: string;
  title: string;
  repo: string;
  path: string;
  /** The change the code came from. */
  changeId: string;
  pr?: number;
  license: string;
  /** Share of the snippet that matches the open-source code, 0 to 100. */
  match: number;
  /** Why it was flagged, for findings of the account ("declared in the file header"). When set, the screens show it instead of a match percentage. */
  source?: string;
  state: FindingState;
  /** The change id as the server knows it (real data), what a decision on the finding is sent with. */
  checkId?: string;
  /** Who last set the state, when (ISO) and why. Absent while the finding is as reported. */
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/**
 * The optional `licenseFindings` block of a signed report (version 1 of the block, IDEA-1501): how many changes were license-checked, the open,
 * accepted and rewritten counts, and the findings with who decided, when and why. Additive: reports without it are valid and read the same.
 */
export interface LicenseFindingsBlock {
  v: 1;
  checked: number;
  total: number;
  open: number;
  accepted: number;
  rewritten: number;
  items: { changeId: string; path: string; license: string; state: FindingState; decidedBy?: string; decidedAt?: string; note?: string }[];
  /** True when there are more findings than `items` holds (the counts are still of all of them). */
  truncated?: true;
}

export interface ReportScope {
  repo: string;
  release: string;
  period: string;
  signedBy: string;
  /** Shortened hash of the last record of the chain. */
  integrity: string;
  components: number;
}

/** What the account's plan gets from Ledger (IDEA-1450), as ingot-server answers it. Bronze is `preview`, Silver `lite`, Gold `full`, Platinum `team`. */
export type LedgerTier = 'preview' | 'lite' | 'full' | 'team' | 'enterprise';
export type LedgerFeature = 'record' | 'sbom' | 'licenseCheck' | 'signedReport' | 'pdf' | 'teamChain' | 'adminView' | 'ownKey' | 'auditExport';
export interface LedgerEntitlementsInfo extends Record<LedgerFeature, boolean> {
  tier: LedgerTier;
  /** The plan's name: Bronze, Silver, Gold, Platinum or Enterprise. */
  label: string;
}

export interface LedgerData {
  /** What the plan includes (real accounts only). Absent: the screens do not limit anything (the sample, older servers). */
  entitlements?: LedgerEntitlementsInfo;
  /** The data is the built-in sample, not records of the account. The screens say so. */
  sample?: boolean;
  org: string;
  /** The repositories the records belong to (real data only). */
  repos?: string[];
  /** The report scope of each repository (real data only). */
  reports?: Record<string, ReportScope>;
  /** False unless the license check ran over EVERY change: the screens then show "—" (or the count with how many were checked) instead of "0 flags". Absent means checked (the sample). */
  licenseChecked?: boolean;
  /** How many changes have a license check (real data only). */
  licenseCoverage?: { checked: number; total: number };
  /** The hash chain of the repo checks out. */
  chainOk: boolean;
  /** The repositories whose hash chain does not check out (set only when there are some), so the screens can name them. */
  brokenRepos?: string[];
  /** Reviewed changes left out of the AI changes because they carry no Ingot agent marker (real data only). */
  unmarkedReviews?: number;
  changes: LedgerChange[];
  findings: LicenseFinding[];
  report: ReportScope;
}
