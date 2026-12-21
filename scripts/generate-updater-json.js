import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const projectRoot = process.cwd();
const nsisDir = path.join(projectRoot, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
const pkgPath = path.join(projectRoot, 'package.json');
const tauriConfPath = path.join(projectRoot, 'src-tauri', 'tauri.conf.json');
const outputPath = path.join(projectRoot, 'src-tauri', 'target', 'release', 'latest.json');

function compareSemver(a, b) {
  const clean = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

try {
  if (!fs.existsSync(nsisDir)) {
    console.error('[updater-json] ERROR: No nsis bundle directory found.');
    process.exit(1);
  }

  let version = '';
  let pkgUpdatePolicy = {};
  if (fs.existsSync(tauriConfPath)) {
    const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
    version = String(tauriConf.version || '').trim();
  }
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (!version) {
      version = String(pkg.version || '').trim();
    }
    if (pkg.updatePolicy && typeof pkg.updatePolicy === 'object') {
      pkgUpdatePolicy = pkg.updatePolicy;
    }
  }
  if (!version) {
    console.error('[updater-json] ERROR: Could not determine release version from tauri.conf.json or package.json.');
    process.exit(1);
  }

  const files = fs.readdirSync(nsisDir);
  const expectedSigSuffix = `_${version}_x64-setup.exe.sig`;
  const sigFile = files.find((f) => f.endsWith(expectedSigSuffix));

  if (!sigFile) {
    console.error(`[updater-json] ERROR: No signature file matching *${expectedSigSuffix} found in bundle/nsis.`);
    process.exit(1);
  }

  const sigContent = fs.readFileSync(path.join(nsisDir, sigFile), 'utf8').trim();
  if (!sigContent) {
    console.error(`[updater-json] ERROR: Signature file ${sigFile} is empty.`);
    process.exit(1);
  }

  const rawInstallerFile = sigFile.replace(/\.sig$/, '');
  const gitHubReleaseFile = rawInstallerFile.replace(/\s+/g, '.');

  const envRequiredFlag = String(process.env.REQUIRED_UPDATE || '').trim().toLowerCase() === 'true';
  const rawMinRequired = envRequiredFlag
    ? version
    : String(process.env.MIN_REQUIRED_VERSION || pkgUpdatePolicy.minRequiredVersion || '').trim();
  const minRequiredVersion = rawMinRequired ? rawMinRequired.replace(/^v/i, '') : null;
  const isRequired = Boolean(
    envRequiredFlag || (minRequiredVersion && compareSemver(version, minRequiredVersion) <= 0)
  );
  const rawReason = String(process.env.REQUIRED_UPDATE_REASON || pkgUpdatePolicy.reason || '').trim();
  const requiredReason = rawReason || null;

  const tag = process.env.GITHUB_REF_NAME || `v${version}`;
  const releaseTag = process.env.RELEASE_TAG || tag;

  let notes = process.env.RELEASE_NOTES || '';
  if (!notes) {
    const changelogFile = path.join(projectRoot, 'CHANGELOG.md');
    if (fs.existsSync(changelogFile)) {
      const changelogRaw = fs.readFileSync(changelogFile, 'utf8');
      const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sectionMatch = changelogRaw.match(
        new RegExp(`^## \\[${escapedVersion}\\][^\\n]*\\r?\\n([\\s\\S]*?)(?=\\r?\\n---|\\r?\\n## \\[|(?![\\s\\S]))`, 'm')
      );
      if (sectionMatch && sectionMatch[1]) {
        notes = sectionMatch[1].replace(/\r?\n---\s*$/, '').trim();
      }
    }
  }

  if (!notes) {
    try {
      const allTags = execFileSync('git', ['tag', '--sort=-creatordate'], { encoding: 'utf8' })
        .split('\n')
        .map((t) => t.trim())
        .filter(Boolean);
      const prevTag = allTags.find((t) => t !== tag);
      if (prevTag) {
        const log = execFileSync('git', ['log', `${prevTag}..${tag}`, '--no-merges', '--pretty=format:- %s (%h)'], {
          encoding: 'utf8',
        }).trim();
        if (log) {
          notes = log;
        }
      } else {
        const log = execFileSync('git', ['log', '-n', '5', '--no-merges', '--pretty=format:- %s (%h)'], {
          encoding: 'utf8',
        }).trim();
        if (log) {
          notes = log;
        }
      }
    } catch {
      // Fallback if git is not available or shallow clone
    }
  }

  if (!notes) {
    notes = `GTFO Companion App Release ${tag}`;
  }

  const manifest = {
    version: version,
    required: isRequired,
    min_required_version: minRequiredVersion,
    required_reason: requiredReason,
    notes: notes,
    pub_date: new Date().toISOString(),
    platforms: {
      'windows-x86_64': {
        signature: sigContent,
        url: `https://github.com/pschilly/gtfo-companion-app/releases/download/${releaseTag}/${gitHubReleaseFile}`,
      },
    },
  };

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`[updater-json] Successfully generated ${outputPath} for version ${version} (${gitHubReleaseFile})`);
} catch (err) {
  console.error('[updater-json] ERROR:', err.message);
  process.exit(1);
}
