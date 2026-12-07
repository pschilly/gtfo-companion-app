import fs from 'node:fs';
import path from 'node:path';

const isDryRun = process.argv.includes('--dry-run');
const projectRoot = process.cwd();
const latestJsonPath = path.join(projectRoot, 'src-tauri', 'target', 'release', 'latest.json');
const pkgPath = path.join(projectRoot, 'package.json');
const changelogPath = path.join(projectRoot, 'CHANGELOG.md');

function readPackageMeta() {
  if (!fs.existsSync(pkgPath)) {
    return { version: '0.0.0', updatePolicy: {} };
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  return {
    version: String(pkg.version || '0.0.0').trim(),
    updatePolicy: pkg.updatePolicy && typeof pkg.updatePolicy === 'object' ? pkg.updatePolicy : {},
  };
}

function readChangelogNotes(version) {
  if (!fs.existsSync(changelogPath)) {
    return '';
  }
  const changelogRaw = fs.readFileSync(changelogPath, 'utf8');
  const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionMatch = changelogRaw.match(
    new RegExp(
      `^## \\[${escapedVersion}\\][^\\n]*\\r?\\n([\\s\\S]*?)(?=\\r?\\n---|\\r?\\n## \\[|(?![\\s\\S]))`,
      'm'
    )
  );
  if (sectionMatch && sectionMatch[1]) {
    return sectionMatch[1].replace(/\r?\n---\s*$/, '').trim();
  }
  return '';
}

function truncateDescription(text, releaseUrl) {
  const clean = (text || '').trim();
  if (!clean) {
    return `A new GTFO Companion App release is now available.\n\n[View release notes](${releaseUrl})`;
  }
  if (clean.length <= 3500) {
    return clean;
  }
  const clipped = clean.slice(0, 3400).replace(/\s+\S*$/, '');
  return `${clipped}...\n\n[Read full changelog on GitHub](${releaseUrl})`;
}

async function main() {
  const webhookUrl = (process.env.DISCORD_TESTERS_WEBHOOK_URL || '').trim();
  if (!webhookUrl && !isDryRun) {
    console.log('[discord-notify] DISCORD_TESTERS_WEBHOOK_URL not configured; skipping notification.');
    return;
  }

  const pkgMeta = readPackageMeta();
  const pkgVersion = pkgMeta.version;
  let version = pkgVersion;
  let notes = '';
  let pubDate = new Date().toISOString();
  let installerUrl = '';
  let isRequired =
    String(process.env.REQUIRED_UPDATE || '').trim().toLowerCase() === 'true' ||
    Boolean(
      pkgMeta.updatePolicy?.minRequiredVersion &&
        String(pkgMeta.updatePolicy.minRequiredVersion).trim().replace(/^v/i, '') ===
          version.replace(/^v/i, '')
    );
  let requiredReason = String(
    process.env.REQUIRED_UPDATE_REASON || pkgMeta.updatePolicy?.reason || ''
  ).trim();

  if (fs.existsSync(latestJsonPath)) {
    try {
      const latest = JSON.parse(fs.readFileSync(latestJsonPath, 'utf8'));
      const latestVersion = String(latest.version || '').trim();
      if (!pkgVersion || pkgVersion === '0.0.0' || latestVersion === pkgVersion) {
        if (latestVersion) version = latestVersion;
        if (latest.notes) notes = String(latest.notes).trim();
        if (latest.pub_date) pubDate = String(latest.pub_date).trim();
        if (typeof latest.required === 'boolean') {
          isRequired = isRequired || latest.required;
        }
        if (
          latest.min_required_version &&
          String(latest.min_required_version).trim().replace(/^v/i, '') ===
            version.replace(/^v/i, '')
        ) {
          isRequired = true;
        }
        if (!requiredReason && latest.required_reason) {
          requiredReason = String(latest.required_reason).trim();
        }
        const winUrl = latest?.platforms?.['windows-x86_64']?.url;
        if (winUrl) installerUrl = String(winUrl).trim();
      }
    } catch (err) {
      console.warn('[discord-notify] Unable to parse latest.json, falling back to package metadata:', err.message);
    }
  }

  if (!notes) {
    notes = readChangelogNotes(version);
  }

  const repo = (process.env.GITHUB_REPOSITORY || 'pschilly/gtfo-companion-app').trim();
  const tag = (process.env.GITHUB_REF_NAME || `v${version}`).trim();
  const logoUrl = (
    process.env.CDN_LOGO_URL || 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
  ).trim();
  const roleId = (process.env.DISCORD_TESTERS_ROLE_ID || '').trim().replace(/\D/g, '');
  const releaseUrl = `https://github.com/${repo}/releases/tag/${tag}`;

  const fields = [];
  if (isRequired) {
    fields.push({
      name: 'Required Update',
      value:
        requiredReason ||
        'This release is required to continue using the GTFO Companion App.',
      inline: false,
    });
  }

  fields.push({
    name: 'How to Update',
    value:
      'Already installed? Open the GTFO Companion App to update automatically, or click **Settings → Check for Updates**.',
    inline: false,
  });

  if (installerUrl) {
    fields.push({
      name: 'Windows Installer',
      value: `[Download NSIS Setup (.exe)](${installerUrl})`,
      inline: true,
    });
  }

  fields.push({
    name: 'GitHub Release',
    value: `[View Release ${tag}](${releaseUrl})`,
    inline: true,
  });

  const payload = {
    username: 'GTFO Companion Release',
    avatar_url: logoUrl,
    ...(roleId
      ? {
          content: isRequired
            ? `<@&${roleId}> **REQUIRED UPDATE:** **GTFO Companion App v${version}** is live and required to continue using the app!`
            : `<@&${roleId}> New **GTFO Companion App v${version}** build is live and ready for testing!`,
          allowed_mentions: { roles: [roleId] },
        }
      : {
          allowed_mentions: { parse: [] },
        }),
    embeds: [
      {
        author: {
          name: 'GLOBAL TASK FORCE OVERLORD',
          icon_url: logoUrl,
        },
        title: isRequired
          ? `REQUIRED UPDATE: GTFO Companion App v${version}`
          : `GTFO Companion App v${version} Ready for Install`,
        url: releaseUrl,
        color: isRequired ? 0xef4444 : 0xf59e0b,
        thumbnail: {
          url: logoUrl,
        },
        description: truncateDescription(notes, releaseUrl),
        fields,
        footer: {
          text: 'GTFO Companion App • Automated Release Pipeline',
          icon_url: logoUrl,
        },
        timestamp: pubDate,
      },
    ],
  };

  if (isDryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error(
      `[discord-notify] Discord webhook returned HTTP ${response.status} ${response.statusText}: ${errText}`
    );
    process.exit(1);
  }

  console.log(
    `[discord-notify] Release notification sent to Discord testers channel for ${tag} (HTTP ${response.status}).`
  );
}

main().catch((err) => {
  console.error('[discord-notify] Unexpected error:', err);
  process.exit(1);
});
