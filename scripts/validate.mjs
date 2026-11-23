import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

const VALID_TOPICS = new Set([
  'science',
  'technology',
  'education',
  'documentary',
  'entertainment',
  'gaming',
  'news-politics',
  'finance-business',
  'music',
  'sports',
  'lifestyle-vlogs',
  'kids-family',
]);

const VALID_SIGNALS = new Set([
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

const VALID_ACTIONS = new Set(['label', 'dim', 'hide']);
const VALID_KINDS = new Set(['topics', 'signals', 'community']);

const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const HANDLE_RE = /^@[a-zA-Z0-9._-]+$/;

// Neutrality guardrail: catch pejorative or framing words inside editorial notes.
const DISALLOWED_NOTE_PATTERNS = [
  /\btrash\b/i,
  /\bgarbage\b/i,
  /\bslop\b/i,
  /\bscam\b/i,
  /\bfraud\b/i,
  /\bgrifter\b/i,
  /\bevil\b/i,
  /\bbrainrot\b/i,
  /\bbad channel\b/i,
  /\bworthless\b/i,
];

const errors = [];

function fail(msg) {
  errors.push(msg);
}

function assertHttpsUrl(value, context) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    fail(`${context}: expected https:// URL, got ${JSON.stringify(value)}`);
    return;
  }
  try {
    new URL(value);
  } catch {
    fail(`${context}: invalid URL ${value}`);
  }
}

function validateRegistry() {
  const registryPath = path.join(ROOT, 'registry.json');
  if (!fs.existsSync(registryPath)) {
    fail('Missing registry.json');
    return;
  }

  let registry;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  } catch (err) {
    fail(`registry.json invalid JSON: ${err.message}`);
    return;
  }

  if (registry.schemaVersion !== 1) {
    fail(`registry.json schemaVersion must be 1, got ${registry.schemaVersion}`);
  }
  if (typeof registry.updatedAt !== 'string' || Number.isNaN(Date.parse(registry.updatedAt))) {
    fail('registry.json missing valid ISO updatedAt');
  }
  if (!Array.isArray(registry.lists) || registry.lists.length === 0) {
    fail('registry.json lists must be a non-empty array');
    return;
  }

  const seenIds = new Set();
  for (const [idx, item] of registry.lists.entries()) {
    const ctx = `registry.lists[${idx}]`;
    if (typeof item.id !== 'string' || !item.id.trim()) {
      fail(`${ctx}.id missing`);
    } else if (seenIds.has(item.id)) {
      fail(`${ctx}.id duplicate: ${item.id}`);
    } else {
      seenIds.add(item.id);
    }

    if (typeof item.name !== 'string' || !item.name.trim()) fail(`${ctx}.name missing`);
    if (typeof item.description !== 'string' || !item.description.trim()) {
      fail(`${ctx}.description missing`);
    }
    assertHttpsUrl(item.url, `${ctx}.url`);
    if (item.homepage) assertHttpsUrl(item.homepage, `${ctx}.homepage`);
    if (item.submissionUrl) assertHttpsUrl(item.submissionUrl, `${ctx}.submissionUrl`);
    if (item.removalUrl) assertHttpsUrl(item.removalUrl, `${ctx}.removalUrl`);

    if (!VALID_ACTIONS.has(item.defaultAction)) {
      fail(`${ctx}.defaultAction invalid: ${item.defaultAction}`);
    }
    if (!VALID_KINDS.has(item.kind)) {
      fail(`${ctx}.kind invalid: ${item.kind}`);
    }

    // Verify local paths referenced in this repo actually exist on disk
    if (typeof item.url === 'string' && item.url.includes('/zyniotech/noisegate-lists/main/')) {
      const rel = item.url.split('/zyniotech/noisegate-lists/main/')[1];
      if (!fs.existsSync(path.join(ROOT, rel))) {
        fail(`${ctx}.url points to missing local file: ${rel}`);
      }
    }
  }
}

function validateEntryMap(map, mapName, fileLabel, schemaVersion) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    fail(`${fileLabel}.${mapName}: expected object map`);
    return 0;
  }

  let count = 0;
  for (const [key, entry] of Object.entries(map)) {
    count++;
    const ctx = `${fileLabel}.${mapName}["${key}"]`;
    if (mapName === 'channels' && !CHANNEL_ID_RE.test(key)) {
      fail(`${ctx}: invalid channel ID (must match UC + 22 chars)`);
    }
    if (mapName === 'handles' && !HANDLE_RE.test(key)) {
      fail(`${ctx}: invalid handle (must start with @)`);
    }
    if (!entry || typeof entry !== 'object') {
      fail(`${ctx}: entry must be an object`);
      continue;
    }

    assertHttpsUrl(entry.evidenceUrl, `${ctx}.evidenceUrl`);

    if (entry.category !== undefined && !VALID_CATEGORIES.has(entry.category)) {
      fail(`${ctx}.category invalid: ${entry.category}`);
    }

    if (entry.topics !== undefined) {
      if (!Array.isArray(entry.topics)) {
        fail(`${ctx}.topics must be an array`);
      } else {
        for (const t of entry.topics) {
          if (!VALID_TOPICS.has(t)) fail(`${ctx}.topics contains unknown topic: ${t}`);
        }
      }
    }

    if (entry.signals !== undefined) {
      if (!Array.isArray(entry.signals)) {
        fail(`${ctx}.signals must be an array`);
      } else {
        for (const s of entry.signals) {
          if (!VALID_SIGNALS.has(s)) fail(`${ctx}.signals contains unknown signal: ${s}`);
        }
      }
    }

    if (schemaVersion === 2) {
      const hasTopics = Array.isArray(entry.topics) && entry.topics.length > 0;
      const hasSignals = Array.isArray(entry.signals) && entry.signals.length > 0;
      const hasCategory = entry.category !== undefined;
      if (!hasTopics && !hasSignals && !hasCategory) {
        fail(`${ctx}: v2 entry must include at least one topic, signal, or category`);
      }
    } else if (!entry.category) {
      fail(`${ctx}: v1 entry requires category`);
    }

    if (entry.note !== undefined) {
      if (typeof entry.note !== 'string') {
        fail(`${ctx}.note must be a string`);
      } else {
        if (entry.note.length > 240) {
          fail(`${ctx}.note exceeds 240 characters (${entry.note.length})`);
        }
        for (const pattern of DISALLOWED_NOTE_PATTERNS) {
          if (pattern.test(entry.note)) {
            fail(`${ctx}.note violates neutrality rule (matched ${pattern}): "${entry.note}"`);
          }
        }
      }
    }
  }
  return count;
}

function validateListsDir() {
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

  for (const file of files) {
    const filePath = path.join(listsDir, file);
    const label = `lists/${file}`;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      fail(`${label}: invalid JSON (${err.message})`);
      continue;
    }

    if (data.schemaVersion !== 1 && data.schemaVersion !== 2) {
      fail(`${label}.schemaVersion must be 1 or 2, got ${data.schemaVersion}`);
    }
    if (typeof data.listId !== 'string' || !data.listId.trim()) fail(`${label}.listId missing`);
    if (typeof data.name !== 'string' || !data.name.trim()) fail(`${label}.name missing`);
    if (typeof data.license !== 'string' || !data.license.trim()) fail(`${label}.license missing`);
    if (typeof data.updatedAt !== 'string' || Number.isNaN(Date.parse(data.updatedAt))) {
      fail(`${label}.updatedAt missing or invalid ISO date`);
    }

    const chCount = validateEntryMap(data.channels, 'channels', label, data.schemaVersion);
    const hCount = validateEntryMap(data.handles, 'handles', label, data.schemaVersion);
    console.log(`OK ${label}: v${data.schemaVersion} (${chCount} channels, ${hCount} handles)`);
  }
}

validateRegistry();
validateListsDir();

if (errors.length > 0) {
  console.error('\nValidation failed:');
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}

console.log('\nAll NoiseGate filter lists and registry checks passed.');
