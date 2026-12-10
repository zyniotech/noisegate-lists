import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const LISTS_DIR = path.join(ROOT, 'lists');

export const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
export const HANDLE_RE = /^@[\p{L}\p{N}._-]{2,100}$/u;
export const MAX_TOPICS_PER_ENTRY = 5;
export const MAX_NOTE_LENGTH = 240;

export const VALID_TOPICS = new Set([
  'science',
  'technology',
  'programming-ai',
  'education',
  'documentary',
  'history',
  'podcasts',
  'news-politics',
  'finance-business',
  'entertainment',
  'movies-tv',
  'comedy',
  'gaming',
  'music',
  'art-design',
  'sports',
  'food-cooking',
  'travel-outdoors',
  'automotive',
  'lifestyle-vlogs',
  'diy-crafts',
  'kids-family',
]);

export const NEGATIVE_CATEGORIES = new Set([
  'ai-synthetic',
  'synthetic-mass-upload',
  'content-farm',
  'reupload-compilation',
]);

const MAINTAINER_PERMISSIONS = new Set(['admin', 'maintain', 'write']);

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

const DISALLOWED_ENTRY_TEXT_PATTERNS = [
  /\b(?:trash|trashy|garbage|slop|slopware|sloppy)\b/i,
  /\b(?:scam|scams|scammer|fraud|fraudster|fraudulent|grift|grifter|grifting)\b/i,
  /\b(?:evil|brainrot|bad channel|worthless|idiot|moron)\b/i,
  /\b(?:betr(?:ü|u)ger|abzocke|schrott|m(?:ü|u)ll|dreck)\b/i,
];

const TARGET_LIST_CONFIG = {
  'community watchlist & disputed claims': {
    id: 'community-warnings',
    file: 'community-warnings.json',
    kind: 'negative',
  },
  'ai slop blocklist': {
    id: 'ai-slop-blocklist',
    file: 'ai-slop-blocklist.json',
    kind: 'negative',
  },
  'verified creators': {
    id: 'verified-creators',
    file: 'verified-creators.json',
    kind: 'verified',
    oppositeFile: 'verified-education.json',
  },
  'verified education & science': {
    id: 'verified-education',
    file: 'verified-education.json',
    kind: 'verified',
    oppositeFile: 'verified-creators.json',
  },
  'channel topics': {
    id: 'open-channel-topics',
    file: 'starter-topics.json',
    kind: 'topics',
  },
};

function cleanFormValue(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /^_no response_$/i.test(trimmed)) return '';
  return trimmed;
}

export function isDisallowedHost(hostname) {
  const host = hostname.toLowerCase();
  if (DISALLOWED_EXACT_HOSTS.has(host)) return true;
  if (DISALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (!host.includes('.')) return true;
  return false;
}

export function normalizeEvidenceUrl(raw) {
  const cleaned = cleanFormValue(raw).replace(/[),.;]+$/, '');
  if (!cleaned.startsWith('https://')) return null;
  try {
    const parsed = new URL(cleaned);
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    if (isDisallowedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeHandle(raw) {
  const cleaned = cleanFormValue(raw).replace(/\s+/g, '');
  if (!cleaned) return '';
  const withAt = cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
  return HANDLE_RE.test(withAt) ? withAt : '';
}

export function parseTopics(raw) {
  const cleaned = cleanFormValue(raw);
  if (!cleaned) return { valid: [], invalid: [] };
  const tokens = cleaned
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const valid = [];
  const invalid = [];
  const seen = new Set();
  for (const token of tokens) {
    if (VALID_TOPICS.has(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        valid.push(token);
      }
    } else {
      invalid.push(token);
    }
  }
  return {
    valid: valid.slice(0, MAX_TOPICS_PER_ENTRY),
    invalid,
    exceededMax: valid.length > MAX_TOPICS_PER_ENTRY,
  };
}

export function hasNeutralityViolation(text) {
  return DISALLOWED_ENTRY_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}

export function parseEntryIssueBody(body) {
  const sections = new Map();
  if (typeof body === 'string' && body.trim()) {
    const normalized = body.replace(/\r\n/g, '\n');
    const regex = /^###\s+(.+?)\s*\n+([\s\S]*?)(?=\n###\s+|(?![\s\S]))/gm;
    let match;
    while ((match = regex.exec(normalized)) !== null) {
      sections.set(match[1].trim().toLowerCase(), match[2].trim());
    }
  }

  const findSection = (needles) => {
    for (const [heading, value] of sections.entries()) {
      if (needles.some((needle) => heading.includes(needle))) {
        return cleanFormValue(value);
      }
    }
    return '';
  };

  const targetList = findSection(['target directory list', 'target list']);
  const category = findSection(['category slug', 'category']).toLowerCase();
  const channelSection = findSection(['canonical youtube channel id', 'channel id']);
  const channelMatch = channelSection.match(/UC[a-zA-Z0-9_-]{22}/);
  const channelId = channelMatch ? channelMatch[0] : channelSection;
  const channelHandle = normalizeHandle(findSection(['youtube handle', 'handle']));
  const channelName = findSection(['channel display name', 'display name']).replace(/\s+/g, ' ');
  const topicsRaw = findSection(['neutral topics', 'topics']);
  const evidenceRaw = findSection(['public evidence url', 'evidence url']);
  const urlMatch = evidenceRaw.match(/https:\/\/[^\s<>()]+/);
  const evidenceUrlRaw = urlMatch ? urlMatch[0] : evidenceRaw;
  const noteRaw = findSection(['neutral factual note', 'factual note', 'note']).replace(/\s+/g, ' ');

  return {
    targetList,
    category,
    channelId,
    channelHandle,
    channelName,
    topicsRaw,
    evidenceUrlRaw,
    noteRaw,
  };
}

export function buildNeutralNote({
  kind,
  isBlocklist = false,
  category,
  channelId,
  channelHandle,
  channelName,
  topics,
  noteRaw,
}) {
  if (noteRaw) {
    return noteRaw.trim();
  }

  const label =
    channelName && channelHandle
      ? `${channelName} (${channelHandle})`
      : channelName || channelHandle || channelId;

  let generated;
  if (kind === 'negative') {
    const prefix =
      category === 'content-farm'
        ? 'content-farm'
        : category === 'reupload-compilation'
          ? 'reupload-compilation'
          : category === 'synthetic-mass-upload'
            ? 'synthetic-mass-upload'
            : 'AI-synthetic';
    generated = isBlocklist
      ? `Confirmed ${prefix} channel ${label} added after maintainer review.`
      : `Reported ${prefix} candidate ${label} queued for secondary community review.`;
  } else if (kind === 'verified') {
    if (channelHandle && channelName) {
      generated = `${channelHandle} (${channelName}): Verified independent channel.`;
    } else if (channelHandle) {
      generated = `${channelHandle}: Verified independent channel.`;
    } else {
      generated = `${channelName || channelId}: Verified independent channel.`;
    }
  } else {
    generated = `${label}: ${topics.join(', ')}.`;
  }

  if (generated.length > MAX_NOTE_LENGTH) {
    generated = `${generated.slice(0, MAX_NOTE_LENGTH - 3).trimEnd()}...`;
  }
  return generated;
}

export function resolveNegativeCategory({ formCategory, labels = [] }) {
  for (const label of labels) {
    const lower = String(label).trim().toLowerCase();
    if (NEGATIVE_CATEGORIES.has(lower)) {
      return lower;
    }
  }
  if (NEGATIVE_CATEGORIES.has(formCategory)) {
    return formCategory;
  }
  return 'ai-synthetic';
}

export function stringifyCompactChannelsList(data) {
  const lines = ['{'];
  const keys = Object.keys(data);
  keys.forEach((key, idx) => {
    const comma = idx < keys.length - 1 ? ',' : '';
    if (key === 'channels' && data.channels && typeof data.channels === 'object') {
      lines.push('  "channels": {');
      const channelEntries = Object.entries(data.channels);
      channelEntries.forEach(([cid, entry], cIdx) => {
        const cComma = cIdx < channelEntries.length - 1 ? ',' : '';
        lines.push(`    ${JSON.stringify(cid)}:${JSON.stringify(entry)}${cComma}`);
      });
      lines.push(`  }${comma}`);
    } else {
      const serialized = JSON.stringify(data[key], null, 2)
        .split('\n')
        .map((line, lineIdx) => (lineIdx === 0 ? line : `  ${line}`))
        .join('\n');
      lines.push(`  ${JSON.stringify(key)}: ${serialized}${comma}`);
    }
  });
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

export function applyEntryToLists({
  parsed,
  labels = [],
  listsDir = LISTS_DIR,
  now = new Date(),
}) {
  const errors = [];
  const targetKey = parsed.targetList.trim().toLowerCase();
  const target = TARGET_LIST_CONFIG[targetKey];
  if (!target) {
    errors.push(
      `Invalid or missing Target Directory List "${parsed.targetList}". Expected one of: Community Watchlist & Disputed Claims, AI Slop Blocklist, Verified Creators, Verified Education & Science, Channel Topics.`
    );
  }

  if (!CHANNEL_ID_RE.test(parsed.channelId)) {
    errors.push(`Invalid canonical YouTube Channel ID "${parsed.channelId}". Expected UC + 22 chars.`);
  }

  const evidenceUrl = normalizeEvidenceUrl(parsed.evidenceUrlRaw);
  if (!evidenceUrl) {
    errors.push(
      `Invalid or placeholder Public Evidence URL "${parsed.evidenceUrlRaw}". Must be a public https:// URL.`
    );
  }

  const topicsInfo = parseTopics(parsed.topicsRaw);
  if (topicsInfo.invalid.length > 0) {
    errors.push(`Unknown topic slug(s): ${topicsInfo.invalid.join(', ')}.`);
  }
  if (topicsInfo.exceededMax) {
    errors.push(`Too many topics (maximum allowed: ${MAX_TOPICS_PER_ENTRY}).`);
  }

  if (target && (target.kind === 'verified' || target.kind === 'topics') && topicsInfo.valid.length === 0) {
    errors.push(`Target list "${parsed.targetList}" requires at least 1 valid topic slug.`);
  }

  if (parsed.noteRaw) {
    if (parsed.noteRaw.length > MAX_NOTE_LENGTH) {
      errors.push(`Note exceeds ${MAX_NOTE_LENGTH} characters (${parsed.noteRaw.length}).`);
    }
    if (hasNeutralityViolation(parsed.noteRaw)) {
      errors.push('Note violates the repository neutrality rule (disallowed wording).');
    }
  }

  const category =
    target?.kind === 'negative'
      ? resolveNegativeCategory({ formCategory: parsed.category, labels })
      : target?.kind === 'verified'
        ? 'verified-independent'
        : undefined;

  const note = target
    ? buildNeutralNote({
        kind: target.kind,
        isBlocklist: target.id === 'ai-slop-blocklist',
        category,
        channelId: parsed.channelId,
        channelHandle: parsed.channelHandle,
        channelName: parsed.channelName,
        topics: topicsInfo.valid,
        noteRaw: parsed.noteRaw,
      })
    : '';

  if (!parsed.noteRaw && note && (note.length > MAX_NOTE_LENGTH || hasNeutralityViolation(note))) {
    errors.push('Generated note violates neutrality or length rules (check channel name/handle).');
  }

  if (errors.length > 0) {
    return { ok: false, errors, updatedFiles: [] };
  }

  const targetPath = path.join(listsDir, target.file);
  const targetData = JSON.parse(fs.readFileSync(targetPath, 'utf8'));

  if (target.oppositeFile) {
    const oppositePath = path.join(listsDir, target.oppositeFile);
    const oppositeData = JSON.parse(fs.readFileSync(oppositePath, 'utf8'));
    if (oppositeData.channels && Object.hasOwn(oppositeData.channels, parsed.channelId)) {
      return {
        ok: false,
        errors: [
          `Channel ${parsed.channelId} already exists in lists/${target.oppositeFile}. Verified Creators and Verified Education & Science must not overlap.`,
        ],
        updatedFiles: [],
      };
    }
  }

  const isoNow = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const verifiedDate = isoNow.slice(0, 10);
  const updatedFiles = [];

  if (!targetData.channels || typeof targetData.channels !== 'object') {
    targetData.channels = {};
  }

  if (target.kind === 'topics') {
    const existing = targetData.channels[parsed.channelId] || {};
    const mergedTopics = Array.from(
      new Set([...(Array.isArray(existing.topics) ? existing.topics : []), ...topicsInfo.valid])
    ).slice(0, MAX_TOPICS_PER_ENTRY);
    targetData.channels[parsed.channelId] = {
      topics: mergedTopics,
      note,
      evidenceUrl,
    };
    targetData.updatedAt = isoNow;
    fs.writeFileSync(targetPath, stringifyCompactChannelsList(targetData), 'utf8');
    updatedFiles.push(`lists/${target.file}`);
    return { ok: true, errors: [], updatedFiles, channelId: parsed.channelId, listId: target.id };
  }

  const entry = {
    category,
  };
  if (topicsInfo.valid.length > 0) {
    entry.topics = topicsInfo.valid;
  }
  entry.note = note;
  entry.evidenceUrl = evidenceUrl;
  if (target.kind === 'verified') {
    entry.verifiedAt = verifiedDate;
  }

  targetData.channels[parsed.channelId] = entry;
  targetData.updatedAt = isoNow;
  fs.writeFileSync(targetPath, `${JSON.stringify(targetData, null, 2)}\n`, 'utf8');
  updatedFiles.push(`lists/${target.file}`);

  if (target.kind === 'verified' && topicsInfo.valid.length > 0) {
    const topicsPath = path.join(listsDir, 'starter-topics.json');
    const topicsData = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
    if (!topicsData.channels || typeof topicsData.channels !== 'object') {
      topicsData.channels = {};
    }
    const existingTopic = topicsData.channels[parsed.channelId] || {};
    const mergedTopics = Array.from(
      new Set([...(Array.isArray(existingTopic.topics) ? existingTopic.topics : []), ...topicsInfo.valid])
    ).slice(0, MAX_TOPICS_PER_ENTRY);
    topicsData.channels[parsed.channelId] = {
      topics: mergedTopics,
      note,
      evidenceUrl,
    };
    topicsData.updatedAt = isoNow;
    fs.writeFileSync(topicsPath, stringifyCompactChannelsList(topicsData), 'utf8');
    updatedFiles.push('lists/starter-topics.json');
  }

  if (target.id === 'ai-slop-blocklist') {
    const warningsPath = path.join(listsDir, 'community-warnings.json');
    if (fs.existsSync(warningsPath)) {
      const warningsData = JSON.parse(fs.readFileSync(warningsPath, 'utf8'));
      if (warningsData.channels && Object.hasOwn(warningsData.channels, parsed.channelId)) {
        delete warningsData.channels[parsed.channelId];
        warningsData.updatedAt = isoNow;
        fs.writeFileSync(warningsPath, `${JSON.stringify(warningsData, null, 2)}\n`, 'utf8');
        updatedFiles.push('lists/community-warnings.json');
      }
    }
  }

  return { ok: true, errors: [], updatedFiles, channelId: parsed.channelId, listId: target.id };
}

async function githubRequest(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'noisegate-lists-entry-processor',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const bodyText = await res.text();
    throw new Error(`GitHub API ${res.status} for ${url}: ${bodyText}`);
  }
  return res.status === 204 ? null : res.json();
}

async function runGithubAction() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath || !fs.existsSync(eventPath)) {
    throw new Error('GITHUB_EVENT_PATH is missing or does not exist.');
  }

  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const issue = event.issue;
  const sender = event.sender?.login || '';
  if (!issue || issue.pull_request) {
    console.log('Not an issue payload; skipping.');
    return;
  }

  if (event.action !== 'closed' || issue.state_reason !== 'completed') {
    console.log(`Issue action=${event.action}, state_reason=${issue.state_reason}; skipping.`);
    return;
  }

  const labels = Array.isArray(issue.labels) ? issue.labels.map((l) => l.name) : [];
  if (labels.some((l) => l.toLowerCase() === 'appeal')) {
    console.log('Appeal issues are handled separately; skipping.');
    return;
  }

  const isEntryIssue =
    labels.some((l) => l.toLowerCase() === 'entry-submission') ||
    (typeof issue.title === 'string' && issue.title.trim().startsWith('[Entry]'));
  if (!isEntryIssue) {
    console.log('Issue is not an entry-submission; skipping.');
    return;
  }

  const token = process.env.GITHUB_TOKEN || '';
  const repo = process.env.GITHUB_REPOSITORY || '';
  if (!token || !repo || !sender) {
    throw new Error('Missing GITHUB_TOKEN, GITHUB_REPOSITORY, or sender login.');
  }

  const issueApiBase = `https://api.github.com/repos/${repo}/issues/${issue.number}`;
  const permInfo = await githubRequest(
    `https://api.github.com/repos/${repo}/collaborators/${encodeURIComponent(sender)}/permission`,
    token
  );
  const permission = permInfo?.permission || 'none';
  if (!MAINTAINER_PERMISSIONS.has(permission)) {
    console.log(`Sender @${sender} has permission "${permission}" (maintainer required); skipping.`);
    await githubRequest(`${issueApiBase}/comments`, token, {
      method: 'POST',
      body: JSON.stringify({
        body: `Entry auto-merge skipped: only repository maintainers can approve submissions by closing an issue as completed (closed by @${sender} with permission \`${permission}\`).`,
      }),
    });
    return;
  }

  const parsed = parseEntryIssueBody(issue.body || '');
  const result = applyEntryToLists({ parsed, labels });
  console.log(JSON.stringify(result, null, 2));

  if (!result.ok) {
    await githubRequest(`${issueApiBase}/comments`, token, {
      method: 'POST',
      body: JSON.stringify({
        body: [
          'Automated entry processor could not add this submission:',
          ...result.errors.map((e) => `- ${e}`),
          '',
          'Fix the issue fields and reopen + close as completed to retry.',
        ].join('\n'),
      }),
    });
    return;
  }

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `applied=true\nchannel_id=${result.channelId}\nupdated_files=${result.updatedFiles.join(', ')}\n`
    );
  }
}

function runSelfTests() {
  const tmpDir = fs.mkdtempSync(path.join(ROOT, '.tmp-entry-test-'));
  try {
    const mkList = (file, listId, name, extra = {}) => {
      const payload = {
        schemaVersion: 2,
        listId,
        name,
        description: 'Test list',
        homepage: 'https://github.com/zyniotech/noisegate-lists',
        license: 'CC0-1.0',
        updatedAt: '2026-12-09T00:00:00Z',
        channels: {},
        ...extra,
      };
      fs.writeFileSync(path.join(tmpDir, file), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    };

    mkList('community-warnings.json', 'community-warnings', 'Community Watchlist & Disputed Claims');
    mkList('ai-slop-blocklist.json', 'ai-slop-blocklist', 'AI Slop Blocklist');
    mkList('verified-creators.json', 'verified-creators', 'Verified Creators');
    mkList('verified-education.json', 'verified-education', 'Verified Education & Science');
    mkList('starter-topics.json', 'open-channel-topics', 'Channel Topics', { handles: {} });

    // 1. Parse issue form with _No response_
    const parsedWarning = parseEntryIssueBody([
      '### Target Directory List',
      '',
      'Community Watchlist & Disputed Claims',
      '',
      '### Category Slug (optional)',
      '',
      '_No response_',
      '',
      '### Canonical YouTube Channel ID (UC...)',
      '',
      'UCJa14zeVf8p6clixTOIOVyQ',
      '',
      '### YouTube Handle (@..., optional)',
      '',
      '@jakkuh_t',
      '',
      '### Channel Display Name',
      '',
      'jakkuh',
      '',
      '### Neutral Topics (comma-separated slugs, strongly recommended)',
      '',
      'diy-crafts',
      '',
      '### Public Evidence URL (https://)',
      '',
      'https://www.youtube.com/channel/UCJa14zeVf8p6clixTOIOVyQ',
      '',
      '### Neutral Factual Note (optional, max 240 chars)',
      '',
      '_No response_',
    ].join('\n'));

    const res1 = applyEntryToLists({
      parsed: parsedWarning,
      listsDir: tmpDir,
      now: new Date('2026-12-10T18:00:00Z'),
    });
    assert.equal(res1.ok, true, 'Community warning entry should succeed');
    assert.deepEqual(res1.updatedFiles, ['lists/community-warnings.json']);
    const warningsJson = JSON.parse(fs.readFileSync(path.join(tmpDir, 'community-warnings.json'), 'utf8'));
    assert.equal(warningsJson.channels.UCJa14zeVf8p6clixTOIOVyQ.category, 'ai-synthetic');
    assert.deepEqual(warningsJson.channels.UCJa14zeVf8p6clixTOIOVyQ.topics, ['diy-crafts']);

    // 2. Verified Creator syncs to starter-topics.json
    const parsedVerified = parseEntryIssueBody([
      '### Target Directory List',
      'Verified Creators',
      '### Canonical YouTube Channel ID (UC...)',
      'UC6107grRI4m0o2-emgoDnAA',
      '### YouTube Handle (@..., optional)',
      '@smartereveryday',
      '### Channel Display Name',
      'SmarterEveryDay',
      '### Neutral Topics (comma-separated slugs, strongly recommended)',
      'science, technology',
      '### Public Evidence URL (https://)',
      'https://www.youtube.com/channel/UC6107grRI4m0o2-emgoDnAA',
      '### Neutral Factual Note (optional, max 240 chars)',
      '@smartereveryday: Engineering and physics experiments.',
    ].join('\n'));

    const res2 = applyEntryToLists({
      parsed: parsedVerified,
      listsDir: tmpDir,
      now: new Date('2026-12-10T18:00:00Z'),
    });
    assert.equal(res2.ok, true);
    assert.deepEqual(res2.updatedFiles, ['lists/verified-creators.json', 'lists/starter-topics.json']);
    const vcJson = JSON.parse(fs.readFileSync(path.join(tmpDir, 'verified-creators.json'), 'utf8'));
    assert.equal(vcJson.channels['UC6107grRI4m0o2-emgoDnAA'].verifiedAt, '2026-12-10');
    const topicsRawText = fs.readFileSync(path.join(tmpDir, 'starter-topics.json'), 'utf8');
    assert.ok(topicsRawText.includes('    "UC6107grRI4m0o2-emgoDnAA":{'), 'starter-topics should keep compact per-line format');

    // 3. Verified overlap rejected
    const overlapParsed = { ...parsedVerified, targetList: 'Verified Education & Science' };
    const res3 = applyEntryToLists({ parsed: overlapParsed, listsDir: tmpDir });
    assert.equal(res3.ok, false);
    assert.ok(res3.errors[0].includes('must not overlap'));

    // 4. Placeholder URL and neutrality violation rejected
    const badParsed = {
      ...parsedWarning,
      evidenceUrlRaw: 'https://example.com/test',
      noteRaw: 'This channel is total trash and a scam',
    };
    const res4 = applyEntryToLists({ parsed: badParsed, listsDir: tmpDir });
    assert.equal(res4.ok, false);
    assert.equal(res4.errors.length, 2);

    // 5. Promotion to AI Slop Blocklist removes from community-warnings.json
    const promoteParsed = {
      ...parsedWarning,
      targetList: 'AI Slop Blocklist',
      category: 'synthetic-mass-upload',
    };
    const res5 = applyEntryToLists({ parsed: promoteParsed, listsDir: tmpDir });
    assert.equal(res5.ok, true);
    assert.deepEqual(res5.updatedFiles, ['lists/ai-slop-blocklist.json', 'lists/community-warnings.json']);
    const warningsAfter = JSON.parse(fs.readFileSync(path.join(tmpDir, 'community-warnings.json'), 'utf8'));
    assert.equal(warningsAfter.channels.UCJa14zeVf8p6clixTOIOVyQ, undefined);

    console.log('All process-entry self-tests passed.');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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
