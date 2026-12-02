# Fend – Plattform-Design

Stand: 2026-12-02 · Status: Entwurf zur Freigabe
UI-Entwürfe: https://claude.ai/artifact/AQmhvrTYnqHjczrM7bixHp

## 1. Absicht und Grund

Fend ist eine Web-Plattform mit mehreren öffentlichen Tools unter einem Account.
Zielgruppe sind alle Menschen. Einige Tools richten sich speziell an Pflege und Gesundheit.

Gründe:
- Ein Account für alle Tools. Später läuft auch die Abrechnung darüber.
- Jedes Tool und jede Vorlage soll über Google gefunden werden.
- Später: GmbH-Gründung, Tarife für Privatpersonen und Firmen.
- Datenschutz, EU-Data-Residency und planbare Kosten sind Pflicht.

## 2. Ziele

1. Plattform-Basis: Account, Einladungen, Gruppen, Teilen, Startseite.
2. Tool 1 „Flow“: Flowchart- und Diagramm-Editor mit Live-Zusammenarbeit.
3. Öffentliche Vorlagen-Seiten für Google, Schwerpunkt Pflege und Gesundheit.
4. Tool 2 „Shot“: Screenshot-Tool mit Desktop-App (Phase 3).
5. Betriebskosten: höchstens 35 € pro Monat, Ziel 15–20 €. Domain nicht enthalten.

## 3. Nicht-Ziele (vorerst)

- Bezahlung und Tarife. Die Datenstruktur muss sie später erlauben.
- Werbung. Fend zeigt keine Werbung.
- Tool „Plan“ (Dienstplan-Kalender). Kommt nach Shot.
- Mobile Apps.
- Freihand-Zeichnen im Editor.

## 4. Anti-Ziele (das wäre ein Fehlschlag)

- Daten liegen bei einem US-Anbieter oder verlassen die EU.
- Kosten steigen ohne Vorwarnung über das Budget.
- Tracking-Cookies oder ein Cookie-Banner werden nötig.
- Der Editor ist nur eine Kopie von draw.io ohne eigenen Nutzen.

## 5. Rahmenbedingungen

- Sprache und Framework: TypeScript, Next.js (App Router).
- Hosting nur bei EU-Firmen.
- Entwickler ist eine Person, berufsbegleitend (Schichtdienst, Studium). Wartung muss wenig Zeit brauchen.
- Domain: fend.software (vorhanden). Marke „Fend“ ist ein Arbeitsname.
- Rechtlich: DSGVO, österreichisches Recht (Impressum, Datenschutzerklärung).

## 6. Ansätze (Hosting)

| | A: Vercel + Hetzner | B: Nur Hetzner + Bunny |
|---|---|---|
| Kosten Phase 1 | ca. 13 €/Monat | ca. 15 €/Monat |
| Kosten kommerziell | ca. 31 €/Monat | ca. 15–20 €/Monat |
| DSGVO-Garantie | schwach (US-Firma im Datenweg) | stark (nur EU-Firmen) |
| WebSockets für Live | nicht auf Vercel möglich | möglich |
| Datenbank | muss offen im Internet stehen | intern |
| Wartung | wenig | ca. 1 Stunde pro Monat |

**Gewählt: B.** Grund: Das Profil „EU-Hosting + DSGVO-Garantie“ hält nur so ohne Ausnahme. Live-Zusammenarbeit braucht ohnehin einen eigenen Server.
Verworfen: Managed-EU-PaaS (z. B. Scalingo). Grund: teurer, stärkere Bindung.

Preise recherchiert im Dez. 2026, netto. Vor Bestellung erneut prüfen.

## 7. Entscheidungen des Auftraggebers

### 7.1 Produkt
- Profil des Editors: (A) EU-Hosting + DSGVO-Garantie und (B) Vorlagen für Gesundheit und Pflege.
- Reihenfolge: Plattform-Basis → Flow → Shot → Plan.
- Live-Zusammenarbeit im Editor ab Start (mehrere Personen gleichzeitig, mit Cursorn).
- Phase 1 „Invite-Only“ mit **Gast-Modus**:
  - Jeder kann den Editor ohne Account nutzen. Speicherung nur im Browser. Export erlaubt.
  - Cloud-Speicherung, Teilen und Live-Zusammenarbeit nur für eingeladene Accounts.
- Shot wird eine eigene Desktop-App (Windows, macOS) mit Hotkey-Upload.
- **Patientendaten sind verboten.** Verbot in den Nutzungsbedingungen. Hinweis im Editor beim Anlegen und Teilen. Keine Art.-9-Maßnahmen nötig.
- **Sprache:** Start nur auf Deutsch. Mehrsprachigkeit (i18n-Routing, hreflang) ist ab Tag 1 technisch eingebaut. Englisch kommt später.
- **Einladungen in Phase 1:** Der Betreiber lädt ein. Jeder eingeladene Nutzer hat ein Kontingent (Standard: 3 Einladungen, im Admin-Bereich änderbar).
- **Vorlagen:** Der Betreiber (DGKP) erstellt und prüft sie fachlich über einen **Admin-Bereich** ohne Code. Nutzer veröffentlichen keine Vorlagen. Jede Pflege-Vorlage zeigt den Hinweis „Ersetzt keine lokale SOP oder ärztliche Anordnung“.

### 7.2 Technik
- Hosting: 1 Hetzner-Cloud-Server (CX23 o. ä.) mit Coolify. Darauf Next.js-App, PostgreSQL, Sync-Server.
- Dateien und Backups: Hetzner Object Storage.
- CDN: Bunny (statische Dateien, später Screenshots).
- Editor-Basis: React Flow (xyflow, MIT).
- Live-Sync: Yjs mit Hocuspocus-Server, selbst gehostet.

### 7.3 Aussehen
- Basis: shadcn/ui, neutrales Zink-Grau, Schrift Geist.
- Akzentfarbe: Blau #2563eb. Nur für wichtige Aktionen und Markierungen.
- Logo: Knoten-Monogramm (Entwurf 2): ein „f“ aus Flowchart-Knoten im abgerundeten Quadrat.
- Hell- und Dunkelmodus ab Start.

## 8. Vorschläge von Claude (vom Auftraggeber bestätigt mit „passt“)

- **Login:** Better Auth, selbst gehostet in PostgreSQL. Kein Clerk/Auth0.
- **Bezahlung später:** Merchant of Record (Paddle oder Lemon Squeezy) für EU-Umsatzsteuer. Alternative: Mollie.
- **URLs:** Unterordner statt Subdomains, mit Sprach-Präfix:
  - `fend.software/de` – Startseite
  - `fend.software/de/flow` – Editor
  - `fend.software/de/vorlagen/<slug>` – Vorlagen-Seiten (später `/en/templates/<slug>`)
  - `fend.software/de/shot` – Screenshot-Tool und Download
  - `fend.software/de/konto` – Account, Gruppen, später Tarif
  - `fend.software/admin` – Admin-Bereich (Vorlagen, Einladungen, Nutzer)
- **Code:** Ein Monorepo. Jedes Tool ist ein eigener Bereich. Login, Teilen und Gruppen sind gemeinsam.
- **Gruppen und Teilen** sind Plattform-Funktionen, nicht pro Tool.
- **E-Mail:** EU-Anbieter für Einladungen und Login-Links.
- **Tool-Icons:** Jedes Tool bekommt ein eigenes Icon im Stil des Logos.
- **Regel:** Keine anbieter-exklusiven Dienste (z. B. Vercel Blob, KV). Ein Umzug bleibt einfach.

## 8a. Entscheidungen von Claude nach der Builder-Prüfung (zur Kontrolle)

- **Phasen:**
  - Phase 1 (Invite-Only): Plattform-Basis, Admin-Bereich, Flow mit Live-Zusammenarbeit, Gast-Modus, erste Vorlagen-Seiten öffentlich.
  - Phase 2 (öffentlich): Registrierung für alle, Tarife und Bezahlung, GmbH.
  - Phase 3: Shot mit Desktop-App. Danach Plan.
  - Dieser Plan deckt nur Phase 1 ab.
- **Gruppen = Arbeitsbereiche (Workspaces).** Jeder Nutzer hat einen persönlichen Arbeitsbereich. Gruppen sind weitere Arbeitsbereiche mit Mitgliedern. Dokumente gehören einem Arbeitsbereich, nicht einer Person. Tarife hängen später am Arbeitsbereich. Grund: Firmen-Tarife ohne Umbau des Datenmodells.
- **Rollen:** Besitzer, Bearbeiter, Betrachter (pro Arbeitsbereich und pro Dokument).
- **Teilen:** Ansehen per Link geht auch ohne Account. Bearbeiten und Live-Zusammenarbeit nur mit Account.
- **Größe beim Start:** ca. 20–50 eingeladene Nutzer, höchstens 10 gleichzeitig im Editor, Diagramme bis ca. 500 Knoten. Server-Last überwachen. Bei Bedarf Sync-Server auf eigenen Server verschieben.
- **Schriften selbst hosten** (Geist über `next/font/local`). Kein Laden von Google Fonts.

## 8b. Admin-Cockpit (Ergänzung vom 2026-12-02)

- Entscheidung des Auftraggebers: Es gibt immer ein Admin-Interface mit vielen Infos über System, Metriken, Nutzer, Analytics und Performance.
- Bauweise: selbst gebaut im Admin-Bereich, keine Zusatz-Tools.
- Zeitpunkt: in Plan 1.
- Datenschutz: keine Cookies, keine IP-Adressen, keine User-Agents gespeichert. Nur Tages-Summen pro Seite. „Do Not Track“ und „Global Privacy Control“ werden respektiert.
- Aufbewahrung: Fehler 30 Tage, Statistiken 25 Monate.

## 9. Risiken

- Hetzner-Sparpläne waren 2026 zeitweise nicht bestellbar. Verfügbarkeit vor Start prüfen.
- Ein einzelner Server ist ein Ausfallpunkt. Tägliche Backups in den Object Storage sind Pflicht. Wiederherstellung einmal testen.
- Öffentliche Screenshot-Links (Shot) können missbraucht werden (Spam, illegale Inhalte, Traffic-Kosten). Limits und Meldefunktion sind nötig.
- Desktop-App braucht Code-Signing: Apple 99 $/Jahr, Windows-Kosten noch offen. Liegt außerhalb der 35 €.
- Dienstpläne (Tool Plan) für Arbeitgeber brauchen einen Auftragsverarbeitungsvertrag (AVV).
- Gast-Modus: Daten im Browser können verloren gehen. Die UI muss das klar sagen.

## 10. Offen für den Builder

- Konkrete Ordnerstruktur, Paket-Manager, Test-Setup.
- Datenmodell im Detail (muss Accounts, Gruppen, Dokumente, Freigaben, später Tarife abbilden).
- Auswahl des EU-E-Mail-Anbieters.
- Formen und Funktionen des Editors im Detail (Formen-Set, Export-Formate PNG/SVG/PDF).
- Auswahl und Anzahl der ersten Vorlagen.
- Monitoring und Fehler-Logging (EU-gehostet oder selbst gehostet).
