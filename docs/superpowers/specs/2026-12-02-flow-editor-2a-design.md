# Flow – Plan 2a: Editor lokal (Design)

Stand: 2026-12-02 · Status: Entwurf zur Freigabe
Basis: `docs/specs/2026-12-02-fend-platform-design.md` (Plattform-Spec), Ledger Plan 1 (Abschnitt „Plan 2 notes“).

## 1. Absicht und Grund

Flow ist der erste Fend-Editor. Er ist **kein Allzweck-Zeichenprogramm**, sondern ein Werkzeug für **klinische Abläufe und Entscheidungswege**: SOPs, Algorithmen, Einarbeitungs-Pfade in Pflege und Gesundheit.

Abgrenzung (Anti-Ziel der Plattform-Spec: „Kopie von draw.io ohne eigenen Nutzen“):
- draw.io lässt alles zu. Abläufe werden schnell unübersichtlich, und Ausrichten kostet viel Zeit.
- Flow ordnet automatisch an, kennt Pflege-Formen und erzeugt einen Aushang für die Station.

Plan 2 ist in drei Pläne geteilt (Entscheidung des Auftraggebers):
- **2a (dieses Dokument):** Editor lokal: Formen, Auto-Layout, Gast-Modus, Export und Aushang.
- **2b:** Cloud-Dokumente, Rollen pro Dokument, Live-Zusammenarbeit (Hocuspocus), Teilen per Link, Durchklick-Modus am Handy.
- **2c:** Status (Entwurf/freigegeben) und Versionen, Text→Diagramm, Gruppen-Einladungen mit Zustimmung (ersetzt M14).

## 2. Ziele (2a)

1. Jede Person öffnet `/de/flow` ohne Account und baut einen Ablauf.
2. Der Ablauf ordnet sich automatisch an. Niemand schiebt Kästchen.
3. Pflege-Formen: Start/Ende, Schritt, Entscheidung (Ja/Nein), zeitkritischer Schritt, Hinweis; Rollen-Spalten; Ampelfarben.
4. Speicherung nur im Browser (mehrere Entwürfe pro Gerät), klar als solche gekennzeichnet.
5. Export: PNG, SVG, PDF, **Aushang-PDF** (A4/A3) und eine Sicherungsdatei (`.fend.json`) zum Wiederherstellen.
6. Das Datenmodell ist schon Yjs, damit 2b nur Synchronisation ergänzt.

## 3. Nicht-Ziele (2a)

- Cloud-Speicherung, Teilen, Live-Zusammenarbeit, Rollen pro Dokument (→ 2b).
- Durchklick-Modus (→ 2b), Status/Versionen und Text→Diagramm (→ 2c).
- Vorlagen-Seiten und Vorlagen-Verwaltung (→ Plan 3).
- Freie Positionierung, Freihand, beliebige Formen, Bilder in Knoten.
- Mobile Bearbeitung (Ansehen auf dem Handy muss lesbar sein, Bearbeiten ist Desktop/Tablet).

## 4. Anti-Ziele

- Daten verlassen den Browser in 2a (außer anonyme Seitenaufruf-Zählung wie bisher).
- Drittanbieter-Requests (CDN, Fonts) – die CSP der Plattform bleibt unverändert streng.
- Ein Ablauf sieht im Aushang anders aus als im Editor.
- Farbe allein trägt Bedeutung (Ausdruck in Schwarzweiß, Farbsehschwäche).

## 5. Rahmenbedingungen

- Stack aus Plan 1: Next.js 16.5 App Router, `src/proxy.ts` mit Nonce-CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `connect-src 'self'`, `img-src 'self' data: blob:`), next-intl unter `/de`, shadcn/ui (Zink, Akzent #2563eb, Geist), Hell/Dunkel.
- Nur MIT/Apache/EPL-kompatible Bibliotheken, alles über npm gebündelt, keine kostenpflichtigen „Pro“-Features von React Flow.
- Größe: Abläufe bis ca. 500 Knoten flüssig (Auto-Layout < 1 s bei 500 Knoten).
- Patientendaten verboten: Hinweis beim Anlegen eines Entwurfs und vor jedem Export.
- UI Deutsch (österreichisch, Gender-Doppelpunkt), Code Englisch, TDD (Vitest + Playwright, auch `@prod`-Smoke).

## 6. Ansätze

### 6.1 Datenmodell (gewählt: Yjs überall)
| | A: Yjs-Dokument in allen Modi | B: JSON lokal, Yjs erst in 2b |
|---|---|---|
| Gast → Cloud (2b) | Upload desselben Dokuments | Migration JSON → Yjs |
| Undo/Redo | Yjs UndoManager | eigener Stack |
| Code-Pfade | einer | zwei |
| Aufwand 2a | etwas höher | niedriger |

**Gewählt: A** (Call von Claude, vom Auftraggeber an Claude delegiert). Persistenz lokal mit `y-indexeddb`.

### 6.2 Auto-Layout (gewählt: ELK.js im Web Worker)
| | ELK.js (layered) | dagre |
|---|---|---|
| Rollen-Spalten (Partitionen) | ja | nein |
| Ports (Ja/Nein-Ausgänge fix) | ja | nein |
| Größe | ca. 1,5 MB, im Worker | klein |
| Lizenz | EPL-2.0 | MIT |

**Gewählt: ELK.js**, geladen als Web Worker aus dem eigenen Bundle (`worker-src 'self'` bzw. Default `'self'`), nur auf `/de/flow`.

### 6.3 PDF-Export (gewählt: im Browser)
Im Browser mit jsPDF + svg2pdf.js, Geist eingebettet (Umlaute, ß). Verworfen: Server-PDF mit headless Chromium (RAM auf CX23, Server-Datenfluss in 2a unerwünscht).

### 6.4 Rendering (gewählt: React Flow, Positionen nur aus dem Layout)
React Flow (`@xyflow/react`, MIT) zeichnet Knoten und Kanten. Positionen kommen **nur** aus ELK; Ziehen von Knoten ist aus. Verworfen: eigener SVG-Renderer (mehr Arbeit, schlechtere Bedienung).

## 7. Entscheidungen (wie festgelegt)

### 7.1 Inhalt eines Ablaufs
- Titel, Richtung (oben→unten Standard, links→rechts), optionale Rollen-Spalten (0–6, Name frei, z. B. „Pflege“, „Ärzt:in“, „Labor“).
- Aushang-Kopf: Version (Freitext), gültig ab (Datum), freigegeben von (Freitext), Organisation/Station (Freitext, optional).
- Knotentypen:
  - **Start/Ende** (Kapsel).
  - **Schritt** (Rechteck): Text, optional Rolle.
  - **Entscheidung** (Raute): Frage; genau zwei Ausgänge „Ja“ und „Nein“ (Beschriftung änderbar, z. B. „> 38,5 °C“ / „≤ 38,5 °C“).
  - **Zeitkritisch** (Rechteck mit Uhr-Symbol): Text + Zeitangabe (Freitext, z. B. „≤ 10 min“), sichtbar im Knoten.
  - **Hinweis** (Notiz-Form, gestrichelt): Text; hängt an einem Knoten, ohne Ablauf-Kante.
- Ampelfarbe pro Knoten: keine, Rot, Orange, Gelb, Grün, Blau. Farbe immer zusätzlich als Randmuster oder Kurzlabel, damit der Ausdruck in Schwarzweiß lesbar bleibt.
- Kanten: gerichtet, optional beschriftet; Schleifen (zurück zu einem früheren Schritt) erlaubt.

### 7.2 Bedienung
- Leerer Entwurf startet mit „Start“ → „Schritt“ → „Ende“.
- Knoten wählen → Schaltflächen „Schritt danach“, „Entscheidung danach“, „Verbinden mit …“, „Löschen“. Tastatur: Enter = Schritt danach, Tab = Entscheidung danach, Entf = löschen, Strg+Z/Strg+Umschalt+Z.
- Text direkt im Knoten bearbeiten (Doppelklick oder F2).
- Seitenleiste rechts: Eigenschaften des gewählten Knotens (Typ, Text, Rolle, Farbe, Zeitangabe).
- Layout läuft nach jeder Strukturänderung neu (entprellt), mit sanfter Animation.
- Zoom/Pan, „Alles zeigen“, Minimap ab 50 Knoten.

### 7.3 Speicherung und Gast-Modus
- Jeder Entwurf ist ein Yjs-Dokument in IndexedDB; eine Liste „Entwürfe auf diesem Gerät“ unter `/de/flow` (neu, öffnen, umbenennen, löschen mit Rückfrage).
- URL eines Entwurfs: `/de/flow/lokal/<id>` (id zufällig, nie an den Server gesendet außer als Pfad; die Analytics-Normalisierung ersetzt UUIDs).
- Dauerhafter Hinweis im Editor: „Nur in diesem Browser gespeichert. Sichere wichtige Abläufe als Datei.“
- Angemeldete Nutzer:innen haben in 2a denselben lokalen Modus.
- Start-Seite: Button „Flowchart erstellen“ führt wieder zu `/de/flow` (rückgängig von M10).

### 7.4 Export
- PNG (2× Auflösung), SVG, PDF (Ablauf auf einer Seite, skaliert).
- **Aushang-PDF**: A4 oder A3, hoch oder quer; Kopfzeile mit Titel, Organisation, Version, gültig ab, freigegeben von; Fußzeile mit „Ersetzt keine lokale SOP oder ärztliche Anordnung.“ und Druckdatum. Immer eine Seite (siehe 7.6).
- Sicherungsdatei `.fend.json` (versioniertes Format, Import erzeugt einen neuen Entwurf; ungültige Dateien werden abgelehnt).
- Vor jedem Export: kurzer Hinweis „Keine Patientendaten“ (einmal pro Sitzung bestätigen).

### 7.5 Rollen-Spalten (Entscheidung des Auftraggebers: streng)
- Ein Knoten mit Rolle X steht **immer** in Spalte X, auch wenn Kanten dadurch länger werden oder sich kreuzen.
- Knoten ohne Rolle (auch Start/Ende, Entscheidungen) erben die Spalte ihres ersten Vorgängers; der Start-Knoten ohne Rolle steht in der ersten Spalte.
- Oben→unten: Spalten nebeneinander, Kopfzeile mit Rollennamen oben. Links→rechts: Spalten werden Zeilen, Kopf links.
- Spaltenköpfe und Trennlinien sehen im Editor, in allen Exporten und im Aushang gleich aus.
- Umsetzung (Call von Claude): ELK layered für die Reihenfolge entlang der Flussrichtung, danach eigene Nachbearbeitung, die Knoten quer zur Flussrichtung in ihre Spalte setzt und Kanten neu führt. Budget < 1 s bei 500 Knoten bleibt.
- Ohne Rollen-Spalten (0 Spalten) läuft reines ELK-Layout.

### 7.6 Aushang-Größe (Entscheidung des Auftraggebers: eine Seite)
- Der Aushang ist **immer eine Seite**. Der Ablauf wird auf die Seite skaliert.
- Würde die kleinste Schrift unter 9 pt (gemessen auf dem Papier) fallen: Warnung vor dem Export mit Vorschlag „A3“, „quer“ oder „Ablauf aufteilen“. Export bleibt möglich.

### 7.7 Bearbeitungsregeln (Call von Claude)
- Genau ein Start-Knoten; nicht löschbar. Mehrere Ende-Knoten erlaubt.
- „Schritt danach“ auf einem Knoten mit genau einem Nachfolger fügt **dazwischen** ein. Bei mehreren Nachfolgern (oder bei Entscheidungen) entsteht ein neuer Ast.
- Ein Schritt darf mehrere ausgehende Kanten haben (parallele Wege); sie werden wie normale Äste gezeichnet.
- Löschen eines Knotens mit genau einem Vorgänger und einem Nachfolger verbindet beide neu. Sonst werden seine Kanten entfernt; dabei verwaiste Knoten bleiben und werden markiert.
- Unverbundene Ja/Nein-Ausgänge sind erlaubt und erscheinen als gestrichelter Platzhalter „+ Ja“ / „+ Nein“ (Klick legt einen Schritt an). In Exporten erscheinen Platzhalter nicht; vor dem Export gibt es einen Hinweis „Offene Ausgänge“.
- Jede Bedienaktion ist eine Yjs-Transaktion (ein Undo-Schritt).

### 7.8 Darstellung (Call von Claude)
- Alle Knotenformen werden als **SVG** gezeichnet (React Flow Custom Nodes mit SVG-Inhalt). Dieselben Komponenten erzeugen den Export (SVG → PNG/PDF). Textbearbeitung nutzt ein HTML-Eingabefeld nur während des Editierens.
- Text bricht automatisch um; Knotenbreite fest 220 px (Entscheidung 180 px), Höhe wächst mit dem Text bis max. 8 Zeilen, danach „…“ mit vollem Text in der Seitenleiste. Text wird vor dem Layout gemessen.
- Exporte sind immer hell (auch im Dunkelmodus).

### 7.9 Hinweise (Call von Claude)
- Ein Hinweis hängt an genau einem Knoten, rechts davon (bei links→rechts darunter), mit dünner gepunkteter Linie; ELK reserviert den Platz.
- Wird der Knoten gelöscht, wird der Hinweis mitgelöscht.

## 8. Für den Builder offen

- Konkrete Yjs-Struktur (Maps/Arrays), solange sie 2b-tauglich ist (ein Dokument = ein `Y.Doc`).
- Komponentenschnitt, Dateistruktur unter `apps/web/src/app/[locale]/flow/` und `src/features/flow/`.
- ELK-Optionen (Abstände, Port-Seiten), Animationsdetails, Minimap-Schwelle.
- Wie die CSP für den Worker zu ergänzen ist, falls `default-src 'self'` nicht reicht – ohne `unsafe-eval` in Produktion.
- Messung der 500-Knoten-Grenze (Test-Fixture).

## 9. Risiken

- ELK im Worker unter der Nonce-CSP und `strict-dynamic`: früh im Prod-Build prüfen (`pnpm e2e:prod`).
- Bundle-Größe auf `/de/flow`: ELK, jsPDF und Fonts nur dort laden.
- IndexedDB kann vom Browser geleert werden: Hinweis und Sicherungsdatei sind Pflicht.
- Plan-1-Notiz: `notFound()` in `[locale]`-Seiten liefert ohne JS eine leere Seite → ungültige Entwurfs-IDs zeigen eine eigene „Entwurf nicht gefunden“-Seite statt `notFound()`.
