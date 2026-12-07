# NoiseGate Open Filter Lists

Public, neutral, source-backed channel directories for the [NoiseGate](https://github.com/zyniotech/noisegate) browser extension.

## Principles

1. **Strict Neutrality**: Entries record observable, verifiable facts (e.g., primary content topic, official synthetic-content disclosures, creator-enabled partner features). Entries must never pass moral judgment, defamation, or quality ranking ("good" vs. "bad").
2. **User Sovereignty**: Lists provide metadata only. Every NoiseGate user decides locally whether to `Pass`, `Label`, `Dim`, or `Hide` any topic, signal, or list.
3. **Verifiable Evidence**: Every `channels` (`UC...`) and `handles` (`@...`) entry requires an `https://` `evidenceUrl` pointing to a public channel page, video disclosure, or primary source.
4. **Zero-Cost Community Infrastructure**: Hosted as static JSON files served via GitHub Raw / jsDelivr CDN with automated PR & Issue validation.

## Repository Layout

- `registry.json`: Public directory manifest discovered by NoiseGate (`schemaVersion: 1`).
- `lists/starter-topics.json`: Channel Topics (`schemaVersion: 2`).
- `lists/trusted-creators.json`: Trusted Independent Creators (`schemaVersion: 2`).
- `lists/human-verified-sources.json`: Human-Verified Authentic Channels, strict manual review (`schemaVersion: 2`).
- `lists/synthetic-disclosures.json`: AI & Synthetic Channels with verified disclosures (`schemaVersion: 2`).
- `lists/ai-channels.json`: AI Content & Automation watchlist (`schemaVersion: 2`).
- `lists/content-farms.json`: Content Farms & Reuploads (`schemaVersion: 2`).
- `lists/sponsored-channels.json`: Sponsored & Paid Promotions (`schemaVersion: 2`).
- `lists/aislist-test-sample.json`: Curated 25-channel test subset from `Override92/AiSList` (`schemaVersion: 1`).
- `.github/ISSUE_TEMPLATE/`: Prefilled forms linked directly from the NoiseGate in-page popover (`channel-entry.yml`, `correction.yml`).
- `scripts/validate.mjs`: Schema, channel ID, evidence URL, and neutrality validator run in GitHub Actions.

## Supported Schema v2 Values

### Topics (`topics`)
`science`, `technology`, `programming-ai`, `education`, `documentary`, `history`, `podcasts`, `news-politics`, `finance-business`, `entertainment`, `movies-tv`, `comedy`, `gaming`, `music`, `art-design`, `sports`, `food-cooking`, `travel-outdoors`, `automotive`, `lifestyle-vlogs`, `diy-crafts`, `kids-family`

### Observable Signals (`signals`)
`ypp-partner`, `ypp-memberships`, `ypp-super-thanks`, `ypp-super-chat`, `ypp-shopping`, `yt-paid-promotion`, `yt-synthetic-disclosure`

## Submitting or Correcting an Entry

Use the in-page **Suggest metadata on GitHub** or **Request correction / removal** buttons inside NoiseGate, or open an issue using one of the structured forms:
- [Submit Channel Entry](https://github.com/zyniotech/noisegate-lists/issues/new?template=channel-entry.yml)
- [Request Correction or Removal](https://github.com/zyniotech/noisegate-lists/issues/new?template=correction.yml)

All contributions to `lists/starter-topics.json` and `lists/synthetic-disclosures.json` in this repository are dedicated to the public domain under **CC0 1.0 Universal**. Third-party test subsets (such as `lists/aislist-test-sample.json`) preserve their upstream license attribution.
