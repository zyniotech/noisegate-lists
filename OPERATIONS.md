# NoiseGate Lists: Operations & Co-Founder Handbuch

Dieses Handbuch beschreibt den Betrieb von `zyniotech/noisegate-lists` fuer Maintainer und Co-Founder: welche Listen existieren, wie neue Kanaele geprueft werden, wie Einsprueche (`Appeals`) ablaufen und wie das Repository auf GitHub abgesichert wird.

---

## 1. Architektur: Die 5 Kern-Listen (+1 Expertenliste)

`registry.json` definiert genau **5 Kern-Listen** (`tier: "core"`) und **1 erweiterte Liste** (`tier: "advanced"`):

1. **`lists/starter-topics.json`** (`id: "open-channel-topics"`, `kind: "topics"`, `defaultAction: "pass"`, `tier: "core"`):
   - Speichert neutrale Inhalts-Themen (`topics`) und `evidenceUrl` pro Kanal.
   - Waechst mit jeder akzeptierten Einreichung fuer `Verified Creators`, `Verified Education & Science` oder `Channel Topics` mit.
   - **Keine statischen Monetarisierungs-Felder** (Sponsoring, YPP, Memberships usw.): Monetarisierung aendert sich pro Video und wird live in der NoiseGate-Extension erkannt.
2. **`lists/verified-education.json`** (`id: "verified-education"`, `kind: "community"`, `defaultAction: "label"`, `tier: "core"`):
   - Rein **unpolitische** MINT-/STEM-, Universitaets-, Museums-, Informatik-, Mathematik-, Sprach- und Handwerks-Bildungskanaele.
   - Jeder Eintrag enthaelt `verifiedAt: "YYYY-MM-DD"`.
3. **`lists/verified-creators.json`** (`id: "verified-creators"`, `kind: "community"`, `defaultAction: "label"`, `tier: "core"`):
   - Authentische, unabhaengige Creator ausserhalb der reinen akademischen/MINT-Lehre (z. B. Tech-Reviews, Dokus, Geschichte, Finanzbildung, Kochen, Engineering-Builds, DIY, Filmanalyse).
   - **Keine Ueberschneidung** mit `verified-education.json`. Jeder Eintrag enthaelt `verifiedAt: "YYYY-MM-DD"`.
4. **`lists/ai-slop-blocklist.json`** (`id: "ai-slop-blocklist"`, `kind: "community"`, `defaultAction: "dim"`, `tier: "core"`):
   - Reserviert fuer eindeutig bestaetigte Massen-KI-Upload-Kanaele ("AI Slop") ohne erkennbaren menschlichen Mehrwert oder redaktionelle Eigenleistung.
   - Kanaele, die KI lediglich als Werkzeug mit echtem Mehrwert einsetzen ("Value-Add AI"), gehoeren **nicht** hierher.
5. **`lists/community-warnings.json`** (`id: "community-warnings"`, `kind: "community"`, `defaultAction: "label"`, `tier: "core"`):
   - Staging-Warteschlange fuer gemeldete AI-Slop-Kandidaten sowie belegte umstrittene Behauptungen (`disputed claims`) waehrend der Pruefung.
6. **Erweitert (`tier: "advanced"`)**: `aislist-blocklist` (externer Verweis auf `Override92/AiSList`, Standardaktion `dim`).

### Warum ÖRR/Staatsmedien, Meinungskanaele und Live-Monetarisierung draussen bleiben

- **Kein ÖRR / keine Staatsmedien in den Verified-Kernlisten**: Oeffentlich-rechtliche und staatliche Sender (z. B. `@tagesschau`, `@ZDFheute`, `@BBCNews`, `@DWDocumentary`, `@PBS`, `@arte`, `@Quarks`, `@NDRDoku`, `@NPR`, `@Reuters`, `@AP`, `@Vox`) werden bewusst **nicht** in `verified-creators.json` oder `verified-education.json` aufgenommen, damit die Kernlisten frei von politischer oder institutioneller Gewichtung bleiben.
- **Keine politischen/kontroversen Meinungskanaele in `verified-education.json`**: Kanaele mit starkem Meinungsfokus oder Tagespolitik (z. B. `@lexfridman`, `@SabineHossenfelder`, `@MrWissen2go`, `@Simplicissimus`) bleiben ausserhalb der unpolitischen Bildungs- und Creator-Listen.
- **Keine statische Monetarisierung**: YPP-Partnerstatus, Super Thanks, Memberships und bezahlte Produktplatzierungen werden von der Extension direkt im YouTube-DOM geprueft, nicht statisch in JSON-Dateien gepflegt.
- **Rechtlicher Schutz (keine `scam` / `fake-news` Kategorien)**: `scam` und `fake-news` existieren ausschliesslich lokal in der Extension des Nutzers und sind in `scripts/validate.mjs` fuer oeffentliche Listen gesperrt, um Verleumdungs- und Abmahnrisiken zu vermeiden.

---

## 2. SOP: Neue Einreichungen (`channel-entry.yml`) -> Staging -> AI Slop Blocklist + Topic-Sync

1. **Issue pruefen** (aus `.github/ISSUE_TEMPLATE/channel-entry.yml`):
   - Ist eine gueltige kanonische 24-stellige `UC...`-ID angegeben (`UC` + 22 Zeichen)?
   - Gibt es mindestens eine echte oeffentliche `https://`-Evidence-URL (keine Platzhalter wie `example.com`)?
   - Sind `topics` als gueltige Slugs eingetragen?
   - Ist die Beschreibung (`note`) streng sachlich und neutral (keine Beleidigungen, kein "Betrug"/"Schrott"-Framing)?
2. **Erstaufnahme in `lists/community-warnings.json` (Staging)**:
   - Alle neu gemeldeten negativen oder unklaren Kanaele (z. B. mutmasslicher AI Slop oder umstrittene Behauptungen) kommen zuerst in `lists/community-warnings.json`, **nicht** direkt in `lists/ai-slop-blocklist.json`.
   - Passende Kategorie waehlen: `ai-synthetic`, `synthetic-mass-upload`, `content-farm` oder `reupload-compilation`.
3. **Zweitpruefung und Promotion in `lists/ai-slop-blocklist.json`**:
   - Pruefe mindestens 3 aktuelle Videos des Kanals:
     - Massenhafte, nahezu identische oder vollautomatisierte Uploads?
     - Synthetische Stimme/Visuals ohne erkennbare menschliche Recherche oder Eigenleistung?
   - Wenn zweifelsfrei bestaetigt:
     - Eintrag aus `lists/community-warnings.json` entfernen.
     - Eintrag in `lists/ai-slop-blocklist.json` unter `channels["UC..."]` hinzufuegen (`evidenceUrl` auf konkretes Video oder Kanal setzen, neutrale `note`).
4. **Topic-Sync in `lists/starter-topics.json`**:
   - Bei jeder akzeptierten Aufnahme in `verified-creators.json`, `verified-education.json` oder `Channel Topics` muessen die `topics` und `evidenceUrl` des Kanals ebenfalls in `lists/starter-topics.json` unter `channels["UC..."]` eingetragen bzw. aktualisiert werden.
   - Niemals statische Monetarisierungs-Signale in `starter-topics.json` speichern.

---

## 3. SOP: Verifizierung `Verified Creators` vs. `Verified Education & Science`

1. **Provenienz-Check (Pflicht vor Aufnahme)**:
   - Wer betreibt den Kanal? Echte Person, Universitaet, Forschungseinrichtung, Museum oder nachvollziehbare Redaktion?
   - Keine Reupload-Farmen, keine anonymen KI-Massenkanaele, keine belegte wiederkehrende Desinformation.
   - Ueber mehrere Videos hinweg authentische Produktion pruefen.
2. **Strikte Trennung ohne Overlap**:
   - **`lists/verified-education.json`**: Rein unpolitische MINT/STEM, Universitaeten (`@MIT`, `@stanford`, `@harvard`, `@YaleCourses`), Museen (`@BritishMuseum`), Forschungsorganisationen (`@NASA`, `@CERN`), Informatik/CS (`@cs50`, `@Computerphile`, `@Fireship`), Mathematik (`@3blue1brown`, `@numberphile`, `@mathologer`), Kunst-/Musiktheorie-Lehre (`@ProkoTV`, `@adamneely`, `@NahreSol`).
   - **`lists/verified-creators.json`**: Authentische unabhaengige Creator ausserhalb reiner Grundlagen-/Institutionenlehre, z. B. Tech-Tests (`@mkbhd`, `@LinusTechTips`, `@GamersNexus`), Dokus/Geschichte (`@LEMMiNO`, `@Wendoverproductions`, `@HistoryMatters`, `@FallofCivilizations`), Engineering/Maker (`@MarkRober`, `@StuffMadeHere`, `@AdamSavageTested`), Finanzen/Kochen/Film (`@ThePlainBagel`, `@JKenjiLopezAlt`, `@EveryFrameAPainting`).
   - **Regel**: Ein Kanal darf **niemals** in beiden Listen gleichzeitig stehen. Im Zweifel fuer eine klare Hauptliste entscheiden.
3. **Unpolitisch-Regel**:
   - Sobald ein Kanal ueberwiegend Tagespolitik, parteipolitische Kommentare oder oeffentlich-rechtliche Nachrichtensendungen publiziert, gehoert er in **keine** der beiden Verified-Listen.
4. **Pflichtfelder setzen**:
   - `category: "verified-independent"`
   - `topics`: 1 bis 5 gueltige Topic-Slugs
   - `note`: Neutrale Kurzbeschreibung mit `@Handle: ...`
   - `evidenceUrl`: `https://www.youtube.com/channel/UC...`
   - `verifiedAt`: Pruefdatum im Format `"YYYY-MM-DD"`
   - Danach `topics`, `note` und `evidenceUrl` auch in `lists/starter-topics.json` uebernehmen.

---

## 4. SOP: Einsprueche (`appeal.yml`) & Bot-Guard (`appeal-guard`)

Einsprueche koennen ueber `.github/ISSUE_TEMPLATE/appeal.yml` gegen `AI Slop Blocklist`, `Verified Creators` oder `Verified Education & Science` gestellt werden.

### Was der Bot (`.github/workflows/appeal-guard.yml` -> `scripts/check-appeal.mjs`) automatisch prueft

Sobald ein Issue mit Label `appeal` geoeffnet, bearbeitet oder gelabelt wird, prueft der Bot:

1. **Account-Alter >= 30 Tage**:
   - Ist der GitHub-Account juenger als 30 Tage, setzt der Bot das Label `low-trust-account`, kommentiert die Ablehnung und schliesst das Issue.
2. **Offene Appeals pro Autor (max. 2)**:
   - Hat derselbe Account bereits mehr als 2 offene `appeal`-Issues, wird der neue Appeal automatisch abgelehnt (`appeal-rejected-auto`) und geschlossen.
3. **Kanonische `UC...`-ID + mindestens 2 gueltige `https://`-Links**:
   - Gueltiges Format `UC` + 22 Zeichen.
   - Mindestens 2 verschiedene `https://`-Evidence-URLs (Platzhalter wie `example.com` oder `localhost` werden abgelehnt).
   - Bei fehlenden Links/ID setzt der Bot `needs-evidence` und bittet um Bearbeitung des Issues.
4. **Gestaffelter Cooldown ueber `appeals/cooldowns.json`**:
   - **Account-Cooldown (90 Tage)**: Derselbe GitHub-Account darf denselben Kanal nach einer Ablehnung 90 Tage lang nicht erneut anfechten (`accountCooldowns`).
   - **Kanal-Cooldown (14 Tage -> 90 Tage)**:
     - Nach der **1. Ablehnung** (`rejections: 1`): **14 Tage** Sperre fuer alle weiteren Accounts.
     - Ab **2 oder mehr Ablehnungen** (`rejections >= 2`): **90 Tage** Sperre fuer alle Accounts.

### Was Maintainer beim Bearbeiten eines Appeals tun

- **Appeal berechtigt (z. B. False Positive oder verifizierte Kanal-Bereinigung)**:
  - Bei `"Owner verified + channel remediated"` pruefen, ob der Kanalinhaber den vereinbarten Issue-Code temporaer in seiner YouTube-Kanalbeschreibung ("Ueber diesen Kanal") eingetragen hat.
  - Eintrag per PR aus der Blocklist entfernen (oder aus Verified entfernen, falls Regelverstoss belegt).
  - Issue mit Begruendung schliessen.
- **Appeal abgelehnt**:
  - `appeals/cooldowns.json` im Repo aktualisieren (`rejections` erhoehen, `lastRejectedAt`, `cooldownUntil` und `accountCooldowns["<github-login>"]` auf +90 Tage setzen):
    ```json
    "UCxxxxxxxxxxxxxxxxxxxxxx": {
      "rejections": 1,
      "lastRejectedAt": "2026-12-09T18:00:00Z",
      "cooldownUntil": "2026-12-23T18:00:00Z",
      "accountCooldowns": {
        "exampleuser": "2027-03-09T18:00:00Z"
      }
    }
    ```
    (Bei `rejections >= 2` entsprechend `cooldownUntil` auf +90 Tage ab `lastRejectedAt` setzen.)
  - Issue mit sachlicher Begruendung und Verweis auf die geprueften Belege schliessen.
- **Ausnahme / Cooldown manuell uebergehen**:
  - Wenn ein echter Sonderfall oder eine frisch verifizierte Inhaber-Bereinigung vorliegt, Label **`override-cooldown`** am Issue setzen. Der Bot ueberspringt dann bei diesem Issue die Cooldown-Pruefung.

---

## 5. GitHub-Setup-Checkliste & lokale Befehle

### Einmalige Einrichtung auf GitHub

1. **Branch Protection fuer `main` aktivieren** (`Settings -> Branches -> Add branch protection rule`):
   - Branch name pattern: `main`
   - `Require a pull request before merging` aktivieren.
   - `Require status checks to pass before merging` aktivieren.
   - Status check **`validate`** (aus `.github/workflows/validate-lists.yml`) als Pflichtcheck auswaehlen.
2. **Co-Founder einladen** (`Settings -> Collaborators -> Add people`):
   - Rolle **`Maintain`** (oder `Write`) zuweisen, damit PRs geprueft, Labels wie `override-cooldown` gesetzt und Listen gepflegt werden koennen.
3. **Labels anlegen (optional fuer saubere Farben)**:
   - `appeal`, `override-cooldown`, `low-trust-account`, `appeal-rejected-auto`, `needs-evidence`, `entry-submission`, `correction`.

- **Issue auf GitHub schließen (`Close as completed`) = Auto-Merge auf `main`:**
  - Sobald ein Maintainer (`admin`, `maintain` oder `write`) ein `entry-submission`-Issue auf GitHub als **Completed** schließt, läuft automatisch [`.github/workflows/process-entry.yml`](.github/workflows/process-entry.yml) (`scripts/process-entry.mjs`), prüft Berechtigung + `scripts/validate.mjs`, trägt den Kanal in die gewählte Liste (inkl. `starter-topics.json`-Sync bei Verified-Listen) ein und pusht direkt auf `main`.
  - Bei **Close as not planned** (Ablehnung) passiert nichts.
  - Wichtig: Auf `main` darf keine Branch-Protection-Regel „Require a pull request before merging“ den `github-actions[bot]`-Push blockieren.

### Exakte lokale Befehle vor jedem Commit

```powershell
node scripts/validate.mjs
node scripts/check-appeal.mjs --self-test
node scripts/process-entry.mjs --self-test
git status
git add .
git commit -m "Update filter lists and verify schemas"
git push
```
