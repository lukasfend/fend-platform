# Datenschutz

> **Platzhalter – Text folgt.** Der Betreiber ersetzt diesen Text vor dem Start durch die vollständige Datenschutzerklärung. Die Abschnitte zu Cookies und Statistik beschreiben schon jetzt, was die Plattform tatsächlich tut.

## Verantwortlicher

Angaben folgen.

## Hosting

Fend läuft auf Servern in der EU. Die Seiten laden keine Inhalte von fremden Servern: keine externen Schriften, keine Skripte von Drittanbietern, keine Tracking-Dienste.

## Cookies

Fend setzt genau ein Cookie, und nur nach der Anmeldung: das Sitzungs-Cookie `better-auth.session_token` (über HTTPS mit dem Präfix `__Secure-`). Es hält Sie angemeldet, ist für Skripte nicht lesbar (`HttpOnly`), wird nur verschlüsselt übertragen (`Secure`) und nicht an fremde Seiten gesendet (`SameSite=Lax`). Es läuft etwa 7 Tage nach der letzten Nutzung ab und wird beim Abmelden gelöscht.

Die Wahl des Farbmodus (hell, dunkel, System) speichert Ihr Browser lokal (`localStorage`). Sie verlässt Ihr Gerät nicht.

## Login und Sitzung

Zum Anmelden senden wir Ihnen einen Login-Link per E-Mail. In der Datenbank liegt nur eine Prüfsumme (Hash) des Links, nie der Link selbst. Der Link ist 15 Minuten gültig.

Nach der Anmeldung legt Fend eine Sitzung an. Gespeichert werden nur:

- die Kennung Ihres Kontos,
- eine zufällige Sitzungs-Kennung (Token); dieselbe Kennung steht, signiert, im Sitzungs-Cookie,
- der Ablaufzeitpunkt,
- der Zeitpunkt des Anlegens und der letzten Änderung.

Nicht gespeichert werden Ihre IP-Adresse und die Kennung Ihres Browsers (User-Agent). Die IP-Adresse wird nur kurz im Arbeitsspeicher verwendet, um zu viele Anmeldeversuche zu bremsen. Beim Abmelden wird die Sitzung gelöscht.

## Statistik ohne Cookies

Wir zählen Seitenaufrufe, um Fend zu verbessern. Die Zählung läuft ohne Cookies und ohne fremde Dienste, direkt auf unserem Server. Gespeichert werden nur Tages-Summen:

- Seitenaufrufe pro Tag und Seite (Adresse ohne Suchparameter; Einladungscodes und IDs werden entfernt),
- die Geräteklasse (Smartphone, Tablet, Desktop),
- die Domain der verweisenden Seite (zum Beispiel `example.org`, nie die vollständige Adresse),
- Ladezeiten der Seiten (Web Vitals: LCP, INP, CLS, TTFB) als Tages-Verteilung.

Nicht gespeichert werden: Cookies oder andere Kennungen, IP-Adressen und die Kennung Ihres Browsers (User-Agent). Einzelne Besuche lassen sich deshalb keiner Person zuordnen.

Wenn Ihr Browser „Do Not Track“ oder „Global Privacy Control“ meldet, sendet die Seite gar keine Statistik, und der Server zählt nichts.

Um Missbrauch zu bremsen, zählt der Server höchstens 60 Meldungen pro Minute und IP-Adresse. Dafür hält er die IP-Adresse etwa eine Minute im Arbeitsspeicher. Gespeichert wird sie nicht.

## Fehlerprotokoll

Tritt auf dem Server ein Fehler auf, speichern wir die Seite (ohne Suchparameter), die Art des Fehlers und die Fehlermeldung. E-Mail-Adressen und lange Kennungen (zum Beispiel Anmelde-Links) werden vor dem Speichern aus der Meldung entfernt.

## Speicherdauer

- Fehlerprotokolle: 30 Tage.
- Statistiken (Tages-Summen): 25 Monate.

## Ihre Rechte

Text folgt.
