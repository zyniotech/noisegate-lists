# NoiseGate Open Filter Lists

Public, neutral, source-backed channel directories for the [NoiseGate](https://github.com/zyniotech/noisegate) browser extension.

## Principles

1. **Strict Neutrality**: Entries record observable, verifiable facts (e.g., primary content topics, creator provenance, or automated mass uploads). Public lists never store `scam` or `fake-news` labels (those remain local-only in the browser extension) and never include insults or speculation.
2. **User Sovereignty**: Lists provide metadata only. Every NoiseGate user decides locally whether to `Pass`, `Label`, `Dim`, or `Hide` any topic or list.
3. **Verifiable Evidence**: Every `channels` (`UC...`) and `handles` (`@...`) entry requires an `https://` `evidenceUrl` pointing to a public channel page, video, or primary source (placeholder domains such as `example.com` are rejected).
4. **Static vs. Live Separation**: Monetization signals (YPP, memberships, paid promotions) are evaluated live in the browser extension rather than stored statically. State and public broadcasters are excluded from the verified creator and education core lists.
5. **Zero-Cost Community Infrastructure**: Hosted as static JSON files served via GitHub Raw / jsDelivr CDN with automated PR, schema, and appeal-guard validation.

## Repository Layout

- `registry.json`: Public directory manifest (`schemaVersion: 1`) listing the **5 core lists** (`tier: "core"`) plus `aislist-blocklist` (`tier: "advanced"`).
- `lists/starter-topics.json`: Channel Topics (`open-channel-topics`, `schemaVersion: 2`).
- `lists/verified-creators.json`: Verified Creators (`verified-creators`, `schemaVersion: 2`, includes `verifiedAt`).
- `lists/verified-education.json`: Verified Education & Science (`verified-education`, `schemaVersion: 2`, non-political STEM/university/museum/craft channels, includes `verifiedAt`).
- `lists/ai-slop-blocklist.json`: AI Slop Blocklist (`ai-slop-blocklist`, `schemaVersion: 2`, confirmed automated mass AI uploads without human value-add).
- `lists/community-warnings.json`: Community Watchlist & Disputed Claims (`community-warnings`, `schemaVersion: 2`, staging queue for candidates and disputed claims).
- `appeals/cooldowns.json`: Per-channel (`UC...`) and per-account appeal cooldown state.
- `.github/ISSUE_TEMPLATE/`: Structured issue forms (`channel-entry.yml`, `appeal.yml`, `correction.yml`).
- `scripts/validate.mjs`: Validates `registry.json`, `lists/*.json`, `appeals/cooldowns.json`, canonical IDs, evidence URLs, and neutrality rules.
- `scripts/check-appeal.mjs`: Automated appeal-guard evaluation and `--self-test` suite.
- `OPERATIONS.md`: German Co-Founder & Maintainer handbook (SOPs, appeal cooldown workflow, GitHub Branch Protection checklist).

## Supported Schema v2 Values

### Topics (`topics`)
`science`, `technology`, `programming-ai`, `education`, `documentary`, `history`, `podcasts`, `news-politics`, `finance-business`, `entertainment`, `movies-tv`, `comedy`, `gaming`, `music`, `art-design`, `sports`, `food-cooking`, `travel-outdoors`, `automotive`, `lifestyle-vlogs`, `diy-crafts`, `kids-family`

### Observable Signals (`signals`)
`ypp-partner`, `ypp-memberships`, `ypp-super-thanks`, `ypp-super-chat`, `ypp-shopping`, `yt-paid-promotion`, `yt-synthetic-disclosure`

## Submitting, Correcting, or Appealing an Entry

- [Submit Channel Entry](https://github.com/zyniotech/noisegate-lists/issues/new?template=channel-entry.yml)
- [Appeal List Entry or Listing](https://github.com/zyniotech/noisegate-lists/issues/new?template=appeal.yml)
- [Request Correction or Removal](https://github.com/zyniotech/noisegate-lists/issues/new?template=correction.yml)

## Local Verification

```bash
node scripts/validate.mjs
node scripts/check-appeal.mjs --self-test
```

All contributions in this repository are dedicated to the public domain under **CC0 1.0 Universal**.
