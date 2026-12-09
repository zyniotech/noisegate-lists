import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_COOLDOWNS_PATH = path.join(ROOT, 'appeals', 'cooldowns.json');

export const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
export const MIN_ACCOUNT_AGE_DAYS = 30;
export const MAX_OPEN_APPEALS_PER_AUTHOR = 2;
export const MIN_EVIDENCE_URLS = 2;
export const ACCOUNT_COOLDOWN_DAYS = 90;
export const FIRST_REJECTION_COOLDOWN_DAYS = 14;
export const REPEATED_REJECTION_COOLDOWN_DAYS = 90;

export const VALID_TARGET_LISTS = new Set([
  'AI Slop Blocklist',
  'Verified Creators',
  'Verified Education & Science',
]);

const DISALLOWED_EXACT_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

const DISALLOWED_HOST_SUFFIXES = [
  '.example.com',
  '.example.org',
  '.example.net',
  '.local',
  '.test',
  '.invalid',
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function isDisallowedHost(hostname) {
  const host = hostname.toLowerCase();
  if (DISALLOWED_EXACT_HOSTS.has(host)) return true;
  if (DISALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (!host.includes('.')) return true;
  return false;
}

export function normalizeEvidenceUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/[),.;]+$/, '');
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    if (isDisallowedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractUrls(text) {
  if (typeof text !== 'string') return [];
  const matches = text.match(/https:\/\/[^\s<>()]+/g);
  return matches ? matches : [];
}

export function parseIssueFormBody(body) {
  const sections = new Map();
  if (typeof body === 'string' && body.trim()) {
    const normalized = body.replace(/\r\n/g, '\n');
    const regex = /^###\s+(.+?)\s*\n+([\s\S]*?)(?=\n###\s+|(?![\s\S]))/gm;
    let match;
    while ((match = regex.exec(normalized)) !== null) {
      const heading = match[1].trim().toLowerCase();
      const value = match[2].trim();
      sections.set(heading, value);
    }
  }

  const findSection = (needles) => {
    for (const [heading, value] of sections.entries()) {
      if (needles.some((needle) => heading.includes(needle))) {
        return value;
      }
    }
    return '';
  };

  const targetList = findSection(['target directory list', 'target list']).trim();
  const channelSection = findSection(['channel id', 'youtube channel id']);
  const channelMatch = channelSection.match(/UC[a-zA-Z0-9_-]{22}/);
  const channelId = channelMatch ? channelMatch[0] : channelSection.trim();
  const reasonType = findSection(['appeal reason', 'reason']).trim();
  const evidenceSection = findSection(['evidence url']);
  const evidenceUrls = extractUrls(evidenceSection);
  const ownerVerification = findSection(['owner verification']).trim();
  const details = findSection(['factual summary', 'details']).trim();

  return {
    targetList,
    channelId,
    reasonType,
    evidenceUrls,
    ownerVerification,
    details,
  };
}

function parseAccountCooldownUntilMs(entry) {
  if (typeof entry === 'string') {
    const ms = Date.parse(entry);
    return Number.isNaN(ms) ? null : ms;
  }
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    if (typeof entry.cooldownUntil === 'string') {
      const ms = Date.parse(entry.cooldownUntil);
      return Number.isNaN(ms) ? null : ms;
    }
    const base = entry.lastRejectedAt || entry.rejectedAt;
    if (typeof base === 'string') {
      const ms = Date.parse(base);
      return Number.isNaN(ms) ? null : ms + ACCOUNT_COOLDOWN_DAYS * DAY_MS;
    }
  }
  return null;
}

function parseChannelCooldownUntilMs(record) {
  if (!record || typeof record !== 'object') return null;
  const rejections = Number.isInteger(record.rejections) ? record.rejections : 0;
  if (rejections <= 0) return null;

  const requiredDays =
    rejections >= 2 ? REPEATED_REJECTION_COOLDOWN_DAYS : FIRST_REJECTION_COOLDOWN_DAYS;

  let untilMs = null;
  if (typeof record.cooldownUntil === 'string') {
    const parsed = Date.parse(record.cooldownUntil);
    if (!Number.isNaN(parsed)) untilMs = parsed;
  }
  if (untilMs === null && typeof record.lastRejectedAt === 'string') {
    const base = Date.parse(record.lastRejectedAt);
    if (!Number.isNaN(base)) {
      untilMs = base + requiredDays * DAY_MS;
    }
  }
  return untilMs;
}

export function evaluateAppeal({
  author,
  accountAgeDays = null,
  openAppealCount = null,
  targetList = '',
  channelId = '',
  evidenceUrls = [],
  labels = [],
  cooldowns = { schemaVersion: 1, channels: {} },
  now = new Date(),
}) {
  const failures = [];
  const labelSet = new Set(labels.map((l) => String(l).toLowerCase()));
  const hasOverrideCooldown = labelSet.has('override-cooldown');

  if (typeof accountAgeDays === 'number' && accountAgeDays < MIN_ACCOUNT_AGE_DAYS) {
    failures.push({
      code: 'low-trust-account',
      message: `GitHub account age is ${Math.floor(accountAgeDays)} days (minimum required: ${MIN_ACCOUNT_AGE_DAYS} days).`,
    });
  }

  if (typeof openAppealCount === 'number' && openAppealCount > MAX_OPEN_APPEALS_PER_AUTHOR) {
    failures.push({
      code: 'open-appeal-cap',
      message: `Author @${author} has ${openAppealCount} open appeal issues (maximum allowed: ${MAX_OPEN_APPEALS_PER_AUTHOR}).`,
    });
  }

  if (targetList && !VALID_TARGET_LISTS.has(targetList)) {
    failures.push({
      code: 'invalid-target-list',
      message: `Target list "${targetList}" is not appealable via appeal.yml.`,
    });
  }

  const trimmedChannelId = typeof channelId === 'string' ? channelId.trim() : '';
  if (!CHANNEL_ID_RE.test(trimmedChannelId)) {
    failures.push({
      code: 'invalid-channel-id',
      message: `Invalid canonical YouTube Channel ID "${trimmedChannelId}". Expected UC followed by 22 characters.`,
    });
  }

  const validUrls = new Set();
  const rejectedUrls = [];
  for (const rawUrl of evidenceUrls) {
    const normalized = normalizeEvidenceUrl(rawUrl);
    if (normalized) {
      validUrls.add(normalized);
    } else if (typeof rawUrl === 'string' && rawUrl.trim()) {
      rejectedUrls.push(rawUrl.trim());
    }
  }

  if (validUrls.size < MIN_EVIDENCE_URLS) {
    const rejectedInfo =
      rejectedUrls.length > 0 ? ` Rejected URLs: ${rejectedUrls.join(', ')}.` : '';
    failures.push({
      code: 'insufficient-evidence',
      message: `At least ${MIN_EVIDENCE_URLS} distinct valid https:// evidence URLs are required (found ${validUrls.size}).${rejectedInfo}`,
    });
  }

  const nowMs = now.getTime();
  if (!hasOverrideCooldown && CHANNEL_ID_RE.test(trimmedChannelId)) {
    const channelRecord = cooldowns?.channels?.[trimmedChannelId];
    if (channelRecord && typeof channelRecord === 'object') {
      const accountMap = channelRecord.accountCooldowns;
      if (accountMap && typeof accountMap === 'object' && typeof author === 'string') {
        const lowerAuthor = author.toLowerCase();
        for (const [acctKey, acctVal] of Object.entries(accountMap)) {
          if (acctKey.toLowerCase() === lowerAuthor) {
            const acctUntilMs = parseAccountCooldownUntilMs(acctVal);
            if (acctUntilMs !== null && acctUntilMs > nowMs) {
              failures.push({
                code: 'account-cooldown',
                message: `Account @${author} is in a ${ACCOUNT_COOLDOWN_DAYS}-day cooldown for ${trimmedChannelId} until ${new Date(acctUntilMs).toISOString()}.`,
              });
            }
            break;
          }
        }
      }

      const channelUntilMs = parseChannelCooldownUntilMs(channelRecord);
      if (channelUntilMs !== null && channelUntilMs > nowMs) {
        const rejections = Number(channelRecord.rejections || 0);
        const windowDays =
          rejections >= 2 ? REPEATED_REJECTION_COOLDOWN_DAYS : FIRST_REJECTION_COOLDOWN_DAYS;
        failures.push({
          code: 'channel-cooldown',
          message: `Channel ${trimmedChannelId} is in a staggered ${windowDays}-day cooldown (rejections: ${rejections}) until ${new Date(channelUntilMs).toISOString()}.`,
        });
      }
    }
  }

  return {
    ok: failures.length === 0,
    hasOverrideCooldown,
    channelId: trimmedChannelId,
    validEvidenceUrls: Array.from(validUrls),
    failures,
  };
}

async function githubRequest(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'noisegate-lists-appeal-guard',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const bodyText = await res.text();
    throw new Error(`GitHub API ${res.status} for ${url}: ${bodyText}`);
  }
  return res.status === 204 ? null : res.json();
}

function buildComment(result) {
  if (result.ok) {
    const overrideNote = result.hasOverrideCooldown
      ? '\n- Maintainer override active (`override-cooldown` label detected).'
      : '';
    return [
      'Automated appeal-guard checks passed:',
      `- Canonical Channel ID: \`${result.channelId}\``,
      `- Valid distinct evidence URLs: ${result.validEvidenceUrls.length}${overrideNote}`,
      '',
      'This appeal is ready for human maintainer review.',
    ].join('\n');
  }

  const lines = [
    'Automated appeal-guard rejected or paused this appeal:',
    ...result.failures.map((f) => `- [${f.code}] ${f.message}`),
    '',
    'If this issue only requires updated evidence or a valid UC... Channel ID, edit the issue description to re-run checks. Cooldowns can only be bypassed by maintainers via the `override-cooldown` label.',
  ];
  return lines.join('\n');
}

async function runGithubAction() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath || !fs.existsSync(eventPath)) {
    throw new Error('GITHUB_EVENT_PATH is missing or does not exist.');
  }

  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const issue = event.issue;
  if (!issue) {
    console.log('No issue payload found; skipping.');
    return;
  }

  const author = issue.user?.login || '';
  const labels = Array.isArray(issue.labels) ? issue.labels.map((l) => l.name) : [];
  if (!labels.some((l) => l.toLowerCase() === 'appeal')) {
    console.log('Issue does not carry the "appeal" label; skipping.');
    return;
  }

  const parsedForm = parseIssueFormBody(issue.body || '');
  const cooldownsPath = process.env.APPEAL_COOLDOWNS_PATH || DEFAULT_COOLDOWNS_PATH;
  const cooldowns = fs.existsSync(cooldownsPath)
    ? JSON.parse(fs.readFileSync(cooldownsPath, 'utf8'))
    : { schemaVersion: 1, channels: {} };

  const token = process.env.GITHUB_TOKEN || '';
  const repo = process.env.GITHUB_REPOSITORY || '';
  let accountAgeDays = null;
  let openAppealCount = null;

  if (token && repo && author) {
    const userInfo = await githubRequest(`https://api.github.com/users/${encodeURIComponent(author)}`, token);
    if (userInfo?.created_at) {
      accountAgeDays = (Date.now() - Date.parse(userInfo.created_at)) / DAY_MS;
    }

    const openIssues = await githubRequest(
      `https://api.github.com/repos/${repo}/issues?state=open&labels=appeal&creator=${encodeURIComponent(author)}&per_page=10`,
      token
    );
    if (Array.isArray(openIssues)) {
      const otherOpen = openIssues.filter((i) => !i.pull_request && i.number !== issue.number);
      openAppealCount = otherOpen.length + (issue.state === 'open' ? 1 : 0);
    }
  }

  const result = evaluateAppeal({
    author,
    accountAgeDays,
    openAppealCount,
    targetList: parsedForm.targetList,
    channelId: parsedForm.channelId,
    evidenceUrls: parsedForm.evidenceUrls,
    labels,
    cooldowns,
  });

  console.log(JSON.stringify(result, null, 2));

  if (token && repo) {
    const issueApiBase = `https://api.github.com/repos/${repo}/issues/${issue.number}`;
    const commentBody = buildComment(result);
    await githubRequest(`${issueApiBase}/comments`, token, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody }),
    });

    const codes = new Set(result.failures.map((f) => f.code));
    if (codes.has('low-trust-account')) {
      await githubRequest(`${issueApiBase}/labels`, token, {
        method: 'POST',
        body: JSON.stringify({ labels: ['low-trust-account'] }),
      });
      await githubRequest(issueApiBase, token, {
        method: 'PATCH',
        body: JSON.stringify({ state: 'closed', state_reason: 'not_planned' }),
      });
    } else if (
      codes.has('open-appeal-cap') ||
      codes.has('account-cooldown') ||
      codes.has('channel-cooldown')
    ) {
      await githubRequest(`${issueApiBase}/labels`, token, {
        method: 'POST',
        body: JSON.stringify({ labels: ['appeal-rejected-auto'] }),
      });
      await githubRequest(issueApiBase, token, {
        method: 'PATCH',
        body: JSON.stringify({ state: 'closed', state_reason: 'not_planned' }),
      });
    } else if (!result.ok) {
      await githubRequest(`${issueApiBase}/labels`, token, {
        method: 'POST',
        body: JSON.stringify({ labels: ['needs-evidence'] }),
      });
    }
  }
}

function runSelfTests() {
  const now = new Date('2026-12-09T18:00:00Z');
  const validId = 'UCYO_jab_esuFRV4b17AJtAw';
  const baseUrls = [
    'https://www.youtube.com/watch?v=aircAruvnKk',
    'https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw',
  ];

  // 1. Valid appeal passes
  const passRes = evaluateAppeal({
    author: 'trusted_user',
    accountAgeDays: 120,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: { schemaVersion: 1, channels: {} },
    now,
  });
  assert.equal(passRes.ok, true, 'Valid appeal should pass');

  // 2. Account < 30 days rejected as low-trust-account
  const youngRes = evaluateAppeal({
    author: 'new_bot',
    accountAgeDays: 12,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    now,
  });
  assert.equal(youngRes.ok, false);
  assert.ok(youngRes.failures.some((f) => f.code === 'low-trust-account'));

  // 3. Open appeal cap (> 2 open appeal issues)
  const capRes = evaluateAppeal({
    author: 'spammer',
    accountAgeDays: 200,
    openAppealCount: 3,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    now,
  });
  assert.equal(capRes.ok, false);
  assert.ok(capRes.failures.some((f) => f.code === 'open-appeal-cap'));

  // 4. Invalid channel ID and placeholder/duplicate evidence URLs
  const badEvidenceRes = evaluateAppeal({
    author: 'trusted_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'Verified Creators',
    channelId: 'not-a-uc-id',
    evidenceUrls: [
      'https://example.com/fake-proof',
      'https://www.youtube.com/watch?v=aircAruvnKk',
      'https://www.youtube.com/watch?v=aircAruvnKk',
    ],
    labels: ['appeal'],
    now,
  });
  assert.equal(badEvidenceRes.ok, false);
  assert.ok(badEvidenceRes.failures.some((f) => f.code === 'invalid-channel-id'));
  assert.ok(badEvidenceRes.failures.some((f) => f.code === 'insufficient-evidence'));

  // 5. Same account 90-day cooldown
  const acctCooldowns = {
    schemaVersion: 1,
    channels: {
      [validId]: {
        rejections: 1,
        lastRejectedAt: '2026-11-15T00:00:00Z',
        cooldownUntil: '2026-11-29T00:00:00Z',
        accountCooldowns: {
          repeat_user: '2027-02-13T00:00:00Z',
        },
      },
    },
  };
  const acctBlocked = evaluateAppeal({
    author: 'repeat_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: acctCooldowns,
    now,
  });
  assert.equal(acctBlocked.ok, false);
  assert.ok(acctBlocked.failures.some((f) => f.code === 'account-cooldown'));
  assert.ok(!acctBlocked.failures.some((f) => f.code === 'channel-cooldown'));

  // 6. Staggered channel cooldown: 14 days after 1st rejection -> 90 days after >= 2 rejections
  const firstRejectionCooldowns = {
    schemaVersion: 1,
    channels: {
      [validId]: {
        rejections: 1,
        lastRejectedAt: '2026-12-01T00:00:00Z',
        accountCooldowns: {},
      },
    },
  };
  const day8Blocked = evaluateAppeal({
    author: 'other_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: firstRejectionCooldowns,
    now,
  });
  assert.equal(day8Blocked.ok, false);
  assert.ok(day8Blocked.failures.some((f) => f.code === 'channel-cooldown'));

  const day16Allowed = evaluateAppeal({
    author: 'other_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: firstRejectionCooldowns,
    now: new Date('2026-12-17T00:00:00Z'),
  });
  assert.equal(day16Allowed.ok, true, '1st rejection 14-day cooldown should expire after 14 days');

  const secondRejectionCooldowns = {
    schemaVersion: 1,
    channels: {
      [validId]: {
        rejections: 2,
        lastRejectedAt: '2026-12-01T00:00:00Z',
        accountCooldowns: {},
      },
    },
  };
  const day30StillBlocked = evaluateAppeal({
    author: 'other_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: secondRejectionCooldowns,
    now: new Date('2026-12-31T00:00:00Z'),
  });
  assert.equal(day30StillBlocked.ok, false);
  assert.ok(day30StillBlocked.failures.some((f) => f.code === 'channel-cooldown'));

  const day91Allowed = evaluateAppeal({
    author: 'other_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal'],
    cooldowns: secondRejectionCooldowns,
    now: new Date('2027-03-02T00:00:00Z'),
  });
  assert.equal(day91Allowed.ok, true, '2nd rejection 90-day cooldown should expire after 90 days');

  // 7. Maintainer override-cooldown label bypasses cooldowns
  const overrideRes = evaluateAppeal({
    author: 'repeat_user',
    accountAgeDays: 90,
    openAppealCount: 1,
    targetList: 'AI Slop Blocklist',
    channelId: validId,
    evidenceUrls: baseUrls,
    labels: ['appeal', 'override-cooldown'],
    cooldowns: acctCooldowns,
    now,
  });
  assert.equal(overrideRes.ok, true, 'override-cooldown should bypass cooldown checks');

  // 8. Issue form markdown parser
  const parsed = parseIssueFormBody([
    '### Target Directory List',
    '',
    'Verified Education & Science',
    '',
    '### Canonical YouTube Channel ID (UC...)',
    '',
    'UCYO_jab_esuFRV4b17AJtAw',
    '',
    '### Appeal Reason',
    '',
    'Owner verified + channel remediated',
    '',
    '### Evidence URLs (minimum 2 distinct https:// links)',
    '',
    'https://www.youtube.com/watch?v=aircAruvnKk',
    'https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw',
  ].join('\n'));
  assert.equal(parsed.targetList, 'Verified Education & Science');
  assert.equal(parsed.channelId, 'UCYO_jab_esuFRV4b17AJtAw');
  assert.equal(parsed.evidenceUrls.length, 2);

  console.log('All appeal-guard self-tests passed.');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  if (process.argv.includes('--self-test')) {
    runSelfTests();
  } else {
    runGithubAction().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  }
}
