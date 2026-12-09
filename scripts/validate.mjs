import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOPICS_PER_ENTRY = 5;

const VALID_TOPICS = new Set([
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

const VALID_SIGNALS = new Set([
  'ypp-partner',
  'ypp-memberships',
  'ypp-super-thanks',
  'ypp-super-chat',
  'ypp-shopping',
  'yt-paid-promotion',
  'yt-synthetic-disclosure',
]);

const VALID_CATEGORIES = new Set([
  'ai-synthetic',
  'synthetic-mass-upload',
  'content-farm',
  'reupload-compilation',
  'verified-independent',
  'disclosure-detected',
  'paid-promotion',
  'ypp-monetized',
  'topic-match',
  'custom',
]);

const VALID_ACTIONS = new Set(['pass', 'label', 'dim', 'hide']);
const VALID_KINDS = new Set(['topics', 'signals', 'community']);
const VALID_TIERS = new Set(['core', 'advanced']);

const ALLOWED_LIST_KEYS = new Set([
  'schemaVersion',
  'listId',
  'name',
  'description',
  'homepage',
  'submissionUrl',
  'removalUrl',
  'license',
  'updatedAt',
  'channels',
  'handles',
]);

const ALLOWED_ENTRY_KEYS = new Set([
  'category',
  'topics',
  'signals',
  'note',
  'evidenceUrl',
  'verifiedAt',
]);

const RESERVED_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'tostring',
  'valueof',
  'hasownproperty',
]);

const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const HANDLE_RE = /^@[\p{L}\p{N}._-]{2,100}$/u;
const VERIFIED_AT_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/;

const DISALLOWED_PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

const DISALLOWED_PLACEHOLDER_SUFFIXES = [
  '.example.com',
  '.example.org',
  '.example.net',
  '.local',
  '.test',
  '.invalid',
];

const DISALLOWED_METADATA_TEXT_PATTERNS = [
  /\b(?:trash|trashy|garbage|slopware|sloppy)\b/i,
  /\b(?:scam|scams|scammer|fraud|fraudster|fraudulent|grift|grifter|grifting)\b/i,
  /\b(?:evil|brainrot|bad channel|worthless|idiot|moron)\b/i,
  /\b(?:betr(?:ü|u)ger|abzocke|schrott|m(?:ü|u)ll|dreck)\b/i,
];

const DISALLOWED_ENTRY_TEXT_PATTERNS = [
  /\b(?:trash|trashy|garbage|slop|slopware|sloppy)\b/i,
  /\b(?:scam|scams|scammer|fraud|fraudster|fraudulent|grift|grifter|grifting)\b/i,
  /\b(?:evil|brainrot|bad channel|worthless|idiot|moron)\b/i,
  /\b(?:betr(?:ü|u)ger|abzocke|schrott|m(?:ü|u)ll|dreck)\b/i,
];

const errors = [];

function fail(msg) {
  errors.push(msg);
}

function assertNonEmptyString(value, context) {
  if (typeof value !== 'string' || !value.trim()) {
    fail(`${context}: expected non-empty string`);
    return false;
  }
  return true;
}

function checkNeutralityText(text, context, { entryLevel = false } = {}) {
  const patterns = entryLevel ? DISALLOWED_ENTRY_TEXT_PATTERNS : DISALLOWED_METADATA_TEXT_PATTERNS;
  for (const pattern of patterns) {
    if (pattern.test(text)) {
      fail(`${context} violates neutrality rule (matched ${pattern}): "${text}"`);
    }
  }
}

function isPlaceholderHostname(hostname) {
  const host = hostname.toLowerCase();
  if (DISALLOWED_PLACEHOLDER_HOSTS.has(host)) return true;
  if (DISALLOWED_PLACEHOLDER_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (!host.includes('.')) return true;
  return false;
}

function assertHttpsUrl(value, context, { rejectPlaceholders = false } = {}) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    fail(`${context}: expected https:// URL, got ${JSON.stringify(value)}`);
    return;
  }
  try {
    const parsed = new URL(value);
    if (!parsed.hostname || parsed.username || parsed.password) {
      fail(`${context}: URL must not include credentials or empty host`);
      return;
    }
    if (rejectPlaceholders && isPlaceholderHostname(parsed.hostname)) {
      fail(`${context}: placeholder or local domain rejected (${parsed.hostname})`);
    }
  } catch {
    fail(`${context}: invalid URL ${value}`);
  }
}

function resolveLocalRepoPathFromUrl(url) {
  const markers = [
    '/zyniotech/noisegate-lists/main/',
    '/gh/zyniotech/noisegate-lists@main/',
  ];
  for (const marker of markers) {
    if (url.includes(marker)) {
      const rel = url.split(marker)[1];
      if (rel) {
        const resolved = path.resolve(ROOT, rel);
        if (!resolved.startsWith(ROOT + path.sep)) {
          return { invalidTraversal: true, rel };
        }
        return { invalidTraversal: false, rel, resolved };
      }
    }
  }
  return null;
}

function validateRegistry() {
  const registryPath = path.join(ROOT, 'registry.json');
  if (!fs.existsSync(registryPath)) {
    fail('Missing registry.json');
    return new Map();
  }

  let registry;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  } catch (err) {
    fail(`registry.json invalid JSON: ${err.message}`);
    return new Map();
  }

  if (registry.schemaVersion !== 1) {
    fail(`registry.json schemaVersion must be 1, got ${registry.schemaVersion}`);
  }
  if (typeof registry.updatedAt !== 'string' || Number.isNaN(Date.parse(registry.updatedAt))) {
    fail('registry.json missing valid ISO updatedAt');
  }
  if (!Array.isArray(registry.lists) || registry.lists.length === 0) {
    fail('registry.json lists must be a non-empty array');
    return new Map();
  }

  const seenIds = new Set();
  const seenUrls = new Set();
  const localRegistryEntries = new Map();

  for (const [idx, item] of registry.lists.entries()) {
    const ctx = `registry.lists[${idx}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail(`${ctx}: item must be an object`);
      continue;
    }

    if (assertNonEmptyString(item.id, `${ctx}.id`)) {
      if (RESERVED_KEYS.has(item.id.toLowerCase())) {
        fail(`${ctx}.id cannot use reserved key "${item.id}"`);
      } else if (seenIds.has(item.id)) {
        fail(`${ctx}.id duplicate: ${item.id}`);
      } else {
        seenIds.add(item.id);
      }
    }

    if (assertNonEmptyString(item.name, `${ctx}.name`)) {
      checkNeutralityText(item.name, `${ctx}.name`);
    }
    if (assertNonEmptyString(item.description, `${ctx}.description`)) {
      checkNeutralityText(item.description, `${ctx}.description`);
    }
    assertNonEmptyString(item.maintainer, `${ctx}.maintainer`);

    assertHttpsUrl(item.url, `${ctx}.url`);
    if (typeof item.url === 'string') {
      if (seenUrls.has(item.url)) {
        fail(`${ctx}.url duplicate: ${item.url}`);
      } else {
        seenUrls.add(item.url);
      }
    }

    if ('homepage' in item) assertHttpsUrl(item.homepage, `${ctx}.homepage`);
    if ('submissionUrl' in item) assertHttpsUrl(item.submissionUrl, `${ctx}.submissionUrl`);
    if ('removalUrl' in item) assertHttpsUrl(item.removalUrl, `${ctx}.removalUrl`);

    if (!VALID_ACTIONS.has(item.defaultAction)) {
      fail(`${ctx}.defaultAction invalid: ${item.defaultAction}`);
    } else if (item.defaultAction === 'pass' && item.kind !== 'topics') {
      fail(`${ctx}.defaultAction "pass" is only allowed for kind: "topics" lists`);
    }
    if (!VALID_KINDS.has(item.kind)) {
      fail(`${ctx}.kind invalid: ${item.kind}`);
    }
    if ('tier' in item && !VALID_TIERS.has(item.tier)) {
      fail(`${ctx}.tier invalid: ${item.tier} (expected "core" or "advanced")`);
    }

    if (typeof item.url === 'string') {
      const localTarget = resolveLocalRepoPathFromUrl(item.url);
      if (localTarget) {
        if (localTarget.invalidTraversal) {
          fail(`${ctx}.url path traversal rejected: ${localTarget.rel}`);
        } else if (!fs.existsSync(localTarget.resolved)) {
          fail(`${ctx}.url points to missing local file: ${localTarget.rel}`);
        } else if (typeof item.id === 'string') {
          localRegistryEntries.set(path.normalize(localTarget.resolved), item.id);
        }
      }
    }
  }

  return localRegistryEntries;
}

function validateEntryMap(map, mapName, fileLabel, schemaVersion) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    fail(`${fileLabel}.${mapName}: expected object map`);
    return 0;
  }

  let count = 0;
  const seenLowerKeys = new Set();

  for (const [key, entry] of Object.entries(map)) {
    count++;
    const ctx = `${fileLabel}.${mapName}["${key}"]`;

    if (RESERVED_KEYS.has(key.toLowerCase())) {
      fail(`${ctx}: reserved property key rejected`);
      continue;
    }

    if (mapName === 'channels') {
      if (!CHANNEL_ID_RE.test(key)) {
        fail(`${ctx}: invalid channel ID (must match UC + 22 chars)`);
      }
    } else if (mapName === 'handles') {
      if (!HANDLE_RE.test(key)) {
        fail(`${ctx}: invalid handle "${key}"`);
      }
      const lower = key.toLowerCase();
      if (seenLowerKeys.has(lower)) {
        fail(`${ctx}: case-insensitive duplicate handle "${key}"`);
      } else {
        seenLowerKeys.add(lower);
      }
    }

    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      fail(`${ctx}: entry must be a plain object`);
      continue;
    }

    for (const k of Object.keys(entry)) {
      if (!ALLOWED_ENTRY_KEYS.has(k)) {
        fail(`${ctx}: unknown property "${k}"`);
      }
    }

    assertHttpsUrl(entry.evidenceUrl, `${ctx}.evidenceUrl`, { rejectPlaceholders: true });

    if (entry.verifiedAt !== undefined) {
      if (
        typeof entry.verifiedAt !== 'string' ||
        !VERIFIED_AT_RE.test(entry.verifiedAt) ||
        Number.isNaN(Date.parse(entry.verifiedAt))
      ) {
        fail(`${ctx}.verifiedAt must be a valid YYYY-MM-DD or ISO date string`);
      }
    }

    if (entry.category !== undefined && !VALID_CATEGORIES.has(entry.category)) {
      fail(`${ctx}.category invalid: ${entry.category}`);
    }

    if (entry.topics !== undefined) {
      if (!Array.isArray(entry.topics)) {
        fail(`${ctx}.topics must be an array`);
      } else {
        if (entry.topics.length > MAX_TOPICS_PER_ENTRY) {
          fail(`${ctx}.topics exceeds ${MAX_TOPICS_PER_ENTRY} topics`);
        }
        const seenTopics = new Set();
        for (const t of entry.topics) {
          if (!VALID_TOPICS.has(t)) {
            fail(`${ctx}.topics contains unknown topic: ${t}`);
          } else if (seenTopics.has(t)) {
            fail(`${ctx}.topics contains duplicate topic: ${t}`);
          } else {
            seenTopics.add(t);
          }
        }
      }
    }

    if (entry.signals !== undefined) {
      if (!Array.isArray(entry.signals)) {
        fail(`${ctx}.signals must be an array`);
      } else {
        const seenSignals = new Set();
        for (const s of entry.signals) {
          if (!VALID_SIGNALS.has(s)) {
            fail(`${ctx}.signals contains unknown signal: ${s}`);
          } else if (seenSignals.has(s)) {
            fail(`${ctx}.signals contains duplicate signal: ${s}`);
          } else {
            seenSignals.add(s);
          }
        }
      }
    }

    const hasTopics = Array.isArray(entry.topics) && entry.topics.length > 0;
    const hasSignals = Array.isArray(entry.signals) && entry.signals.length > 0;
    const hasCategory = entry.category !== undefined;

    if (schemaVersion === 2) {
      if (!hasTopics && !hasSignals && !hasCategory) {
        fail(`${ctx}: v2 entry must include at least one topic, signal, or category`);
      }
    } else if (!entry.category) {
      fail(`${ctx}: v1 entry requires category`);
    }

    if (entry.note !== undefined) {
      if (typeof entry.note !== 'string' || !entry.note.trim()) {
        fail(`${ctx}.note must be a non-empty string when provided`);
      } else {
        if (entry.note.length > 240) {
          fail(`${ctx}.note exceeds 240 characters (${entry.note.length})`);
        }
        checkNeutralityText(entry.note, `${ctx}.note`, { entryLevel: true });
      }
    }
  }
  return count;
}

function validateListsDir(localRegistryEntries) {
  const listsDir = path.join(ROOT, 'lists');
  if (!fs.existsSync(listsDir)) {
    fail('Missing lists/ directory');
    return;
  }

  const files = fs.readdirSync(listsDir).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) {
    fail('No .json files found in lists/');
    return;
  }

  const seenListIds = new Set();

  for (const file of files) {
    const filePath = path.join(listsDir, file);
    const label = `lists/${file}`;
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) {
      fail(`${label}: exceeds max size of ${MAX_FILE_BYTES} bytes`);
      continue;
    }

    let data;
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      fail(`${label}: invalid JSON (${err.message})`);
      continue;
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      fail(`${label}: root JSON must be an object`);
      continue;
    }

    for (const k of Object.keys(data)) {
      if (!ALLOWED_LIST_KEYS.has(k)) {
        fail(`${label}: unknown top-level key "${k}"`);
      }
    }

    if (data.schemaVersion !== 1 && data.schemaVersion !== 2) {
      fail(`${label}.schemaVersion must be 1 or 2, got ${data.schemaVersion}`);
    }

    if (assertNonEmptyString(data.listId, `${label}.listId`)) {
      if (RESERVED_KEYS.has(data.listId.toLowerCase())) {
        fail(`${label}.listId uses reserved key "${data.listId}"`);
      } else if (seenListIds.has(data.listId)) {
        fail(`${label}.listId duplicates another list file: ${data.listId}`);
      } else {
        seenListIds.add(data.listId);
      }

      const expectedId = localRegistryEntries.get(path.normalize(filePath));
      if (!expectedId) {
        fail(`${label}: file is not referenced in registry.json`);
      } else if (expectedId !== data.listId) {
        fail(`${label}: registry id "${expectedId}" does not match listId "${data.listId}"`);
      }
    }

    if (assertNonEmptyString(data.name, `${label}.name`)) {
      checkNeutralityText(data.name, `${label}.name`);
    }
    if ('description' in data && assertNonEmptyString(data.description, `${label}.description`)) {
      checkNeutralityText(data.description, `${label}.description`);
    }
    if ('homepage' in data) assertHttpsUrl(data.homepage, `${label}.homepage`);
    if ('submissionUrl' in data) assertHttpsUrl(data.submissionUrl, `${label}.submissionUrl`);
    if ('removalUrl' in data) assertHttpsUrl(data.removalUrl, `${label}.removalUrl`);
    assertNonEmptyString(data.license, `${label}.license`);

    if (typeof data.updatedAt !== 'string' || Number.isNaN(Date.parse(data.updatedAt))) {
      fail(`${label}.updatedAt missing or invalid ISO date`);
    }

    if (data.channels === undefined && data.handles === undefined) {
      fail(`${label}: must define at least "channels" or "handles"`);
    }

    const chCount =
      data.channels !== undefined
        ? validateEntryMap(data.channels, 'channels', label, data.schemaVersion)
        : 0;
    const hCount =
      data.handles !== undefined
        ? validateEntryMap(data.handles, 'handles', label, data.schemaVersion)
        : 0;
    console.log(`OK ${label}: v${data.schemaVersion} (${chCount} channels, ${hCount} handles)`);
  }
}

function validateAppealsCooldowns() {
  const cooldownsPath = path.join(ROOT, 'appeals', 'cooldowns.json');
  const label = 'appeals/cooldowns.json';
  if (!fs.existsSync(cooldownsPath)) {
    fail(`Missing ${label}`);
    return;
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(cooldownsPath, 'utf8'));
  } catch (err) {
    fail(`${label}: invalid JSON (${err.message})`);
    return;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    fail(`${label}: root JSON must be an object`);
    return;
  }

  const allowedRootKeys = new Set(['schemaVersion', 'updatedAt', 'channels']);
  for (const k of Object.keys(data)) {
    if (!allowedRootKeys.has(k)) {
      fail(`${label}: unknown top-level key "${k}"`);
    }
  }

  if (data.schemaVersion !== 1) {
    fail(`${label}.schemaVersion must be 1, got ${data.schemaVersion}`);
  }
  if (typeof data.updatedAt !== 'string' || Number.isNaN(Date.parse(data.updatedAt))) {
    fail(`${label}.updatedAt missing or invalid ISO date`);
  }
  if (!data.channels || typeof data.channels !== 'object' || Array.isArray(data.channels)) {
    fail(`${label}.channels must be an object map`);
    return;
  }

  const allowedRecordKeys = new Set([
    'rejections',
    'lastRejectedAt',
    'cooldownUntil',
    'accountCooldowns',
    'note',
  ]);

  let count = 0;
  for (const [channelId, record] of Object.entries(data.channels)) {
    count++;
    const ctx = `${label}.channels["${channelId}"]`;
    if (RESERVED_KEYS.has(channelId.toLowerCase())) {
      fail(`${ctx}: reserved property key rejected`);
      continue;
    }
    if (!CHANNEL_ID_RE.test(channelId)) {
      fail(`${ctx}: invalid channel ID (must match UC + 22 chars)`);
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      fail(`${ctx}: record must be an object`);
      continue;
    }
    for (const k of Object.keys(record)) {
      if (!allowedRecordKeys.has(k)) {
        fail(`${ctx}: unknown property "${k}"`);
      }
    }
    if (!Number.isInteger(record.rejections) || record.rejections < 0) {
      fail(`${ctx}.rejections must be a non-negative integer`);
    }
    if (record.lastRejectedAt !== undefined) {
      if (typeof record.lastRejectedAt !== 'string' || Number.isNaN(Date.parse(record.lastRejectedAt))) {
        fail(`${ctx}.lastRejectedAt must be a valid ISO date`);
      }
    } else if (Number.isInteger(record.rejections) && record.rejections > 0) {
      fail(`${ctx}.lastRejectedAt is required when rejections > 0`);
    }
    if (record.cooldownUntil !== undefined) {
      if (typeof record.cooldownUntil !== 'string' || Number.isNaN(Date.parse(record.cooldownUntil))) {
        fail(`${ctx}.cooldownUntil must be a valid ISO date`);
      }
    }
    if (record.accountCooldowns !== undefined) {
      if (!record.accountCooldowns || typeof record.accountCooldowns !== 'object' || Array.isArray(record.accountCooldowns)) {
        fail(`${ctx}.accountCooldowns must be an object map`);
      } else {
        for (const [login, val] of Object.entries(record.accountCooldowns)) {
          if (RESERVED_KEYS.has(login.toLowerCase()) || !login.trim()) {
            fail(`${ctx}.accountCooldowns["${login}"]: invalid account key`);
            continue;
          }
          if (typeof val === 'string') {
            if (Number.isNaN(Date.parse(val))) {
              fail(`${ctx}.accountCooldowns["${login}"]: invalid ISO date`);
            }
          } else if (val && typeof val === 'object' && !Array.isArray(val)) {
            if (typeof val.cooldownUntil !== 'string' || Number.isNaN(Date.parse(val.cooldownUntil))) {
              fail(`${ctx}.accountCooldowns["${login}"].cooldownUntil must be a valid ISO date`);
            }
            if (val.lastRejectedAt !== undefined && (typeof val.lastRejectedAt !== 'string' || Number.isNaN(Date.parse(val.lastRejectedAt)))) {
              fail(`${ctx}.accountCooldowns["${login}"].lastRejectedAt must be a valid ISO date`);
            }
          } else {
            fail(`${ctx}.accountCooldowns["${login}"]: expected ISO date string or cooldown object`);
          }
        }
      }
    }
    if (record.note !== undefined) {
      if (typeof record.note !== 'string' || !record.note.trim()) {
        fail(`${ctx}.note must be a non-empty string`);
      } else {
        if (record.note.length > 240) {
          fail(`${ctx}.note exceeds 240 characters`);
        }
        checkNeutralityText(record.note, `${ctx}.note`, { entryLevel: true });
      }
    }
  }

  console.log(`OK ${label}: v${data.schemaVersion} (${count} channels)`);
}

const localRegistryEntries = validateRegistry();
validateListsDir(localRegistryEntries);
validateAppealsCooldowns();

if (errors.length > 0) {
  console.error('\nValidation failed:');
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}

console.log('\nAll NoiseGate filter lists and registry checks passed.');
