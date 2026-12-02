# Deployment auf Hetzner mit Coolify

Stand: 2026-12-02. Zielgruppe: Betreiber von fend.software.

**Warnung:** Führe die Schritte in dieser Reihenfolge aus. Ohne Schritt 5 (Mail) kann sich niemand anmelden.

## 1. Server bestellen

1. Bestelle in der Hetzner Cloud Console einen Server: CX23 oder der nächste verfügbare Plan mit mindestens 4 GB RAM.
2. Wähle den Standort Falkenstein oder Nürnberg.
3. Wähle Ubuntu LTS als Image.
4. Hinterlege nur einen SSH-Schlüssel. Deaktiviere Passwort-Login.
5. Lege eine Hetzner-Firewall an:
   - Port 22 nur für deine eigene IP-Adresse.
   - Port 80 und 443 für alle.
   - Alle anderen Ports gesperrt. Wichtig: Port 3000 der App darf nie öffentlich sein (siehe Schritt 9). Auch Port 8000 (Coolify-Oberfläche) bleibt gesperrt.

## 2. Grundschutz

1. Aktiviere automatische Sicherheits-Updates:
   ```bash
   apt-get update && apt-get install -y unattended-upgrades && dpkg-reconfigure -plow unattended-upgrades
   ```
2. Lege 4 GB Swap an. Grund: Der Next.js-Build braucht neben Coolify und PostgreSQL viel Arbeitsspeicher.
   ```bash
   fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
   ```

## 3. Coolify und Datenbank

1. Installiere Coolify nach der offiziellen Anleitung auf coolify.io.
2. Öffne die Coolify-Oberfläche über einen SSH-Tunnel. Grund: Die Firewall lässt nur die Ports 22, 80 und 443 durch; Port 8000 bleibt zu.
   ```bash
   ssh -L 8000:localhost:8000 root@<server-ip>
   ```
   Lass die SSH-Sitzung offen. Öffne dann auf deinem Rechner `http://localhost:8000`. Lege beim ersten Aufruf sofort das Admin-Konto an.
3. Optional, später: Gib Coolify eine eigene Subdomain mit HTTPS (z. B. `coolify.fend.software`, in den Coolify-Einstellungen als Domain der Instanz). Dann brauchst du den Tunnel nicht mehr. Port 8000 bleibt trotzdem in der Firewall gesperrt.
4. Lege in Coolify eine Ressource „PostgreSQL 17“ an.
5. Lass die Option „Publicly accessible“ ausgeschaltet.
6. Notiere die interne Verbindungs-URL. Sie ist der Wert für `DATABASE_URL`.

## 4. Backups

1. Lege in der Hetzner Console einen Object-Storage-Bucket `fend-backups` an (Standort EU).
2. Erstelle S3-Zugangsdaten für diesen Bucket.
3. Trage den Bucket in Coolify unter „S3 Storages“ ein.
4. Aktiviere in der PostgreSQL-Ressource „Scheduled Backups“: täglich 03:00, 14 Backups behalten, Ziel `fend-backups`.

**Warnung:** Die Datenbank speichert Sitzungs-Tokens im Klartext (Better Auth hat keine Hash-Option). Ein Token allein ist kein gültiger Cookie: Der Cookie ist mit `BETTER_AUTH_SECRET` signiert.
1. Lege `BETTER_AUTH_SECRET` nie in den Bucket `fend-backups` und nie in ein anderes Backup der Datenbank.
2. Verdacht auf ein geleaktes Backup und Secret: Erzeuge ein neues Secret (`openssl rand -hex 32`), trage es in Coolify ein und deploye neu. Alle Sitzungen sind dann ungültig. Alle Nutzer:innen melden sich neu an.

## 5. E-Mail-Versand

1. Wähle einen EU-Anbieter für Transaktions-Mails mit SMTP-Zugang und einer Gratis- oder Günstig-Stufe.
2. Notiere Name und Monatspreis hier: `__________`
3. Lege beim Anbieter die Absender-Domain `fend.software` an.
4. Trage die DNS-Einträge des Anbieters ein:
   - SPF (TXT-Eintrag)
   - DKIM (TXT- oder CNAME-Eintrag)
   - DMARC: `_dmarc.fend.software` TXT `v=DMARC1; p=quarantine; rua=mailto:<deine-adresse>`
5. Verwende Port 587 (STARTTLS) oder 465 (TLS). Die App erzwingt TLS in Produktion.
6. Sende eine Test-Mail an mail-tester.com. Ziel: mindestens 9 von 10 Punkten.

## 6. App anlegen

1. Lege in Coolify eine neue Anwendung aus dem GitHub-Repository `lukasfend/fend-platform` an.
2. Build Pack: Dockerfile.
3. Base Directory: `/`. Dockerfile Location: `apps/web/Dockerfile`.
4. Port: 3000. Health Check Path: `/api/health`.
5. Domain: `https://fend.software`.
6. Setze diese Umgebungsvariablen:

| Variable | Wert |
|---|---|
| `DATABASE_URL` | interne URL aus Schritt 3 |
| `BETTER_AUTH_URL` | `https://fend.software` (muss mit https beginnen) |
| `BETTER_AUTH_SECRET` | Ergebnis von `openssl rand -hex 32` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | vom Mail-Anbieter |
| `MAIL_FROM` | `Fend <login@fend.software>` |
| `APP_VERSION` | optional, z. B. Git-Commit (Anzeige im Admin-Cockpit); auch als Build-Argument möglich |
| `COOLIFY_URL` | optional, `https://…` deiner Coolify-Oberfläche (Link im Admin-Cockpit) |

**Warnung:** Ein falscher Wert lässt die App mit Fehler 500 antworten. Der Health Check schlägt dann fehl. Coolify behält in diesem Fall die alte Version.

## 7. DNS

1. Setze einen `A`-Eintrag für `fend.software` auf die IPv4-Adresse des Servers.
2. Setze einen `AAAA`-Eintrag auf die IPv6-Adresse.
3. Starte das Deployment in Coolify. Coolify holt das TLS-Zertifikat automatisch.

## 8. Ersten Admin anlegen

1. Öffne in Coolify das Terminal des App-Containers.
2. Führe aus:
   ```bash
   ADMIN_EMAIL=deine@adresse.at node scripts/admin-bootstrap.mjs
   ```
3. Melde dich auf `https://fend.software/de/anmelden` mit dieser Adresse an.

## 9. Prüfungen nach dem ersten Deployment

1. Öffne `https://fend.software/api/health`. Erwartet: `{"status":"ok","db":"ok"}`.
2. **Rate-Limit-Prüfung:** Die App liest die Client-IP aus `X-Real-Ip`. Traefik muss diesen Header überschreiben.
   ```bash
   for i in $(seq 1 10); do curl -s -o /dev/null -w "%{http_code}\n" -H "X-Real-Ip: 1.2.3.$i" -H "Content-Type: application/json" -d '{"email":"test@example.com"}' https://fend.software/api/auth/sign-in/magic-link; done
   ```
   Erwartet: Mindestens eine der 10 Anfragen liefert `429`. Wenn alle `200` liefern, akzeptiert der Server gefälschte IPs. Dann stoppe und prüfe die Traefik-Konfiguration.
3. Prüfe im App-Log: Die Meldung „Rate limiting could not determine a client IP“ darf nicht erscheinen.
4. **Hinweis:** Wenn später ein CDN (z. B. Bunny) vor der App steht, muss diese Prüfung neu gemacht werden.

## 10. Wiederherstellungs-Test

1. Lade das neueste Backup aus `fend-backups` herunter.
2. Spiele es in eine temporäre Datenbank ein (lokal oder als zweite Coolify-Ressource).
3. Starte das App-Image mit `DATABASE_URL` auf diese Datenbank.
4. Prüfe `/api/health`. Erwartet: `200`.
5. Trage das Datum hier ein: `__________`
6. Wiederhole den Test alle 6 Monate.

## 11. Kosten-Prüfung

Trage die Netto-Monatspreise ein. Die Summe muss unter 35 € liegen.

| Posten | €/Monat |
|---|---|
| Server (CX23 o. ä.) | |
| IPv4-Adresse | |
| Object Storage | |
| Mail-Anbieter | |
| **Summe** | |

## Lokaler Image-Test (optional)

Coolify baut aus dem Git-Repository. `pnpm docker:check` baut das Image genauso aus dem letzten Commit (`git archive HEAD`); nicht eingecheckte Dateien fallen dabei auf. Zusätzliche Argumente gehen an `docker build`, z. B. `pnpm docker:check --network host`.

Einfacher Build aus dem Arbeitsverzeichnis:

```bash
docker build -f apps/web/Dockerfile -t fend-web .
```

Hinter einem TLS-prüfenden Proxy braucht der Build das CA-Zertifikat als Secret:

```bash
docker build --network host --secret id=ca,src=/pfad/zu/ca.crt -f apps/web/Dockerfile -t fend-web .
```
