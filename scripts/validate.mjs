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
  'scam',
  'fake-news',
  'verified-independent',
  'disclosure-detected',
  'paid-promotion',
  'ypp-monetized',
  'topic-match',
  'custom',
]);

const VALID_ACTIONS = new Set(['pass', 'label', 'dim', 'hide']);
const VALID_KINDS = new Set(['topics', 'signals', 'community']);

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

const DISALLOWED_TEXT_PATTERNS = [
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

function checkNeutralityText(text, context) {
  for (const pattern of DISALLOWED_TEXT_PATTERNS) {
    if (pattern.test(text)) {
      fail(`${context} violates neutrality rule (matched ${pattern}): "${text}"`);
    }
  }
}

function assertHttpsUrl(value, context) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    fail(`${context}: expected https:// URL, got ${JSON.stringify(value)}`);
    return;
  }
  try {
    const parsed = new URL(value);
    if (!parsed.hostname || parsed.username || parsed.password) {
      fail(`${context}: URL must not include credentials or empty host`);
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

    assertHttpsUrl(entry.evidenceUrl, `${ctx}.evidenceUrl`);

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
        checkNeutralityText(entry.note, `${ctx}.note`);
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

const localRegistryEntries = validateRegistry();
validateListsDir(localRegistryEntries);

if (errors.length > 0) {
  console.error('\nValidation failed:');
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}

console.log('\nAll NoiseGate filter lists and registry checks passed.');
