import { fileURLToPath } from 'node:url';

// Version, channel, file names and update feed URLs of a release. Used by the release workflow and tested.
export const DOWNLOADS = 'https://downloads.ingotide.com/ledger';

const SEMVER = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/;

/** `v1.0.0` or `1.0.0` → `{ version, tag, channel }`. A pre-release version (1.0.0-beta.1) is on the beta channel. */
export function releaseInfo(raw) {
  const version = String(raw ?? '').replace(/^v/, '');
  if (!SEMVER.test(version)) throw new Error(`not a version: ${raw}`);
  const channel = version.includes('-') ? 'beta' : 'stable';
  return { version, tag: `v${version}`, channel, feed: `${DOWNLOADS}/channels/${channel}`, folder: `${DOWNLOADS}/${`v${version}`}` };
}

/** The installers one release produces (artifactName in electron-builder.yml). */
export function installerNames(version) {
  const p = `Ingot-Ledger-${version}`;
  return {
    mac: [`${p}-mac-arm64.dmg`, `${p}-mac-x64.dmg`, `${p}-mac-arm64.zip`, `${p}-mac-x64.zip`],
    win: [`${p}-win-x64.exe`],
    feeds: ['latest-mac.yml', 'latest.yml'],
  };
}

/**
 * IDEA-1401: the download manifest the /download card reads. Every file a release will publish, with its URL under the
 * release folder. `published` stays false until the release is actually published, so the card links to nothing before then.
 */
export function downloadManifest(raw, { published = false } = {}) {
  const i = releaseInfo(raw);
  const n = installerNames(i.version);
  const entry = (platform, arch, kind, name) => ({ platform, arch, kind, name, url: `${i.folder}/${name}`, sha256: null });
  return {
    version: i.version,
    channel: i.channel,
    published,
    files: [
      ...n.mac.map((name) => entry('mac', name.includes('-arm64.') ? 'arm64' : 'x64', name.endsWith('.zip') ? 'zip' : 'dmg', name)),
      ...n.win.map((name) => entry('win', 'x64', 'nsis', name)),
    ],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = releaseInfo(process.argv[2]);
  const out = process.argv[3];
  if (out === 'json') console.log(JSON.stringify({ ...i, names: installerNames(i.version) }, null, 2));
  else if (out === 'manifest') console.log(JSON.stringify(downloadManifest(process.argv[2]), null, 2));
  else console.log(`version=${i.version}\ntag=${i.tag}\nchannel=${i.channel}\nfeed=${i.feed}`);
}
