// electron-builder afterPack hook for macOS (IDEA-1401). Reads env vars only; never prints a secret value.
//
// No CSC_NAME: ad-hoc sign with "-" (no hardened runtime), as before: no Developer ID, not notarized.
// CSC_NAME set (for example "Developer ID Application: Name (TEAMID)"): sign with it, hardened runtime, entitlements.
//   Notarize (and staple) only when a complete credential set is present: the App Store Connect API key
//   (APPLE_API_KEY path to the .p8, APPLE_API_KEY_ID, APPLE_API_ISSUER), else the Apple ID set
//   (APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID). A partial set is reported and skipped.
// Why no electron-builder signing: mac.identity stays null in electron-builder.yml, and this hook owns every codesign call.
// Why this hook: electron-builder renames the executable and edits Info.plist, which breaks Electron's own signature.
const { execFileSync } = require('node:child_process');
const { join, resolve } = require('node:path');

const API_KEY_VARS = ['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'];
const APPLE_ID_VARS = ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'];
const set = (env, key) => typeof env[key] === 'string' && env[key].trim() !== '';

/** Which path an env selects: { identity, notarize: 'api-key' | 'apple-id' | null, warnings: string[] }. Names only in warnings. */
function macSigningPlan(env = {}) {
  const identity = set(env, 'CSC_NAME') ? env.CSC_NAME.trim() : null;
  const signed = identity !== null && identity !== '-';
  const apiKey = API_KEY_VARS.every((key) => set(env, key));
  const appleId = APPLE_ID_VARS.every((key) => set(env, key));
  const warnings = [];
  if (identity === '-') warnings.push('CSC_NAME=- is ad-hoc signing; notarization needs a Developer ID identity.');
  let notarize = null;
  if (signed) {
    notarize = apiKey ? 'api-key' : appleId ? 'apple-id' : null;
    if (!notarize && [...API_KEY_VARS, ...APPLE_ID_VARS].some((key) => set(env, key))) {
      const missing = (apiKey ? APPLE_ID_VARS : API_KEY_VARS).filter((key) => !set(env, key));
      warnings.push(`Notarization skipped: incomplete credentials (missing ${missing.join(', ')}).`);
    }
  }
  return { identity, signed, notarize, warnings };
}

function notarizeArgs(plan, env) {
  if (plan.notarize === 'api-key') return ['--key', env.APPLE_API_KEY, '--key-id', env.APPLE_API_KEY_ID, '--issuer', env.APPLE_API_ISSUER];
  return ['--apple-id', env.APPLE_ID, '--password', env.APPLE_APP_SPECIFIC_PASSWORD, '--team-id', env.APPLE_TEAM_ID];
}

module.exports = async function macSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.platform !== 'darwin') throw new Error('macOS packages can only be signed on macOS');
  const env = process.env;
  const plan = macSigningPlan(env);
  for (const warning of plan.warnings) console.warn(`mac-sign: ${warning}`);
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  if (!plan.signed) {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    return;
  }
  const entitlements = resolve(__dirname, '..', 'build', 'entitlements.mac.plist');
  execFileSync('codesign', ['--force', '--deep', '--sign', plan.identity, '--options', 'runtime', '--entitlements', entitlements, '--timestamp', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  if (!plan.notarize) return;
  const zip = join(context.appOutDir, '.notarize-upload.zip');
  execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip], { stdio: 'inherit' });
  try {
    execFileSync('xcrun', ['notarytool', 'submit', zip, ...notarizeArgs(plan, env), '--wait'], { stdio: 'inherit' });
  } finally {
    execFileSync('rm', ['-f', zip]);
  }
  execFileSync('xcrun', ['stapler', 'staple', app], { stdio: 'inherit' });
};
module.exports.macSigningPlan = macSigningPlan;
