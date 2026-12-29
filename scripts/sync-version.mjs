import fs from 'node:fs';

const refName = (process.env.GITHUB_REF_NAME || '').trim();

if (refName.startsWith('v')) {
  const raw = refName.replace(/^v/i, '');
  const parts = raw.split('.').filter(Boolean);

  if (parts.length >= 3 && parts.every((p) => /^\d+$/.test(p))) {
    const semver = parts.slice(0, 3).join('.');
    const buildVer =
      parts.length >= 4 ? parts.slice(0, 4).join('.') : `${semver}.0`;

    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    pkg.version = semver;
    pkg.displayVersion = buildVer;
    fs.writeFileSync('package.json', `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

    const yml = fs
      .readFileSync('electron-builder.yml', 'utf8')
      .replace(/^buildVersion:\s*".*"/m, `buildVersion: "${buildVer}"`);
    fs.writeFileSync('electron-builder.yml', yml, 'utf8');

    console.log(
      `[sync-version] Tag=${refName} -> package.json version=${semver}, buildVersion=${buildVer}`
    );
  } else {
    console.log(`[sync-version] Ignorando tag no numérico: ${refName}`);
  }
} else {
  console.log('[sync-version] Sin tag v* en GITHUB_REF_NAME; usando versiones actuales.');
}
