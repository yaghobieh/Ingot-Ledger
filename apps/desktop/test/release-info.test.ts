import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script
import { DOWNLOADS, downloadManifest, installerNames, releaseInfo } from '../scripts/release-info.mjs';

describe('release info', () => {
  it('a plain version is on the stable channel, a pre-release on beta', () => {
    expect(releaseInfo('v1.0.0')).toMatchObject({ version: '1.0.0', tag: 'v1.0.0', channel: 'stable', feed: `${DOWNLOADS}/channels/stable` });
    expect(releaseInfo('1.2.3-beta.4')).toMatchObject({ version: '1.2.3-beta.4', tag: 'v1.2.3-beta.4', channel: 'beta', feed: `${DOWNLOADS}/channels/beta` });
  });
  it('refuses anything that is not a version (a tag name is untrusted input in the workflow)', () => {
    for (const bad of ['', 'latest', 'v1.0', '1.0.0; rm -rf /', 'v1.0.0 beta', '../1.0.0', undefined]) expect(() => releaseInfo(bad)).toThrow('not a version');
  });
  it('names the installers like electron-builder.yml artifactName, with no spaces', () => {
    const n = installerNames('1.0.0');
    expect(n.mac).toEqual(['Ingot-Ledger-1.0.0-mac-arm64.dmg', 'Ingot-Ledger-1.0.0-mac-x64.dmg', 'Ingot-Ledger-1.0.0-mac-arm64.zip', 'Ingot-Ledger-1.0.0-mac-x64.zip']);
    expect(n.win).toEqual(['Ingot-Ledger-1.0.0-win-x64.exe']);
    for (const f of [...n.mac, ...n.win, ...n.feeds]) expect(f).not.toMatch(/\s/);
  });
  it('the download manifest lists every installer under the release folder, unpublished until a release is out', () => {
    const m = downloadManifest('v1.0.0');
    expect(m).toMatchObject({ version: '1.0.0', channel: 'stable', published: false });
    expect(m.files.map((f: any) => `${f.platform}-${f.arch}-${f.kind}`)).toEqual(['mac-arm64-dmg', 'mac-x64-dmg', 'mac-arm64-zip', 'mac-x64-zip', 'win-x64-nsis']);
    for (const f of m.files) {
      expect(f.url).toBe(`${DOWNLOADS}/v1.0.0/${f.name}`);
      expect(f.sha256).toBeNull();
    }
    expect(downloadManifest('1.0.0', { published: true }).published).toBe(true);
  });
});
