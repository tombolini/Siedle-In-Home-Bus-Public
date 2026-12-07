# Firmware (ESPHome)

Konfiguration: `firmware/siedle-carrier.yaml` (Trägerplatine `c2` mit ESP32-DevKitC-32E).
Aktuelle Version: **1.0.0** (Anzeige in `firmware/packages/core.yaml`, `project.version`).
Geprüft mit ESPHome 2026.11.0 (ESP-IDF 5.5.6). Mindestversion: ESPHome 2026.11.0.
Funktionen und Update: [release-1.0.md](release-1.0.md).

## Firmware später aktualisieren

Die Firmware besteht aus drei Teilen: `siedle-carrier.yaml`, dem Ordner `packages/` und dem Ordner
`components/siedle_inhome_bus/`. Die Weboberfläche (Dashboard) steckt in `packages/dashboard.js`
und `packages/dashboard.css`, ändert sich also mit einem Austausch von `packages/`.
So wird aktualisiert:

1. `packages/` und `components/siedle_inhome_bus/` im ESPHome-Ordner durch die neuen Versionen ersetzen
   (nicht nur einzelne Dateien mischen).
2. Die eigene `secrets.yaml` und die Einstellungen oben in `siedle-carrier.yaml` (`substitutions`,
   Paketauswahl) behalten.
3. Im ESPHome Device Builder **Install > Wirelessly**. Nie per USB, wenn das DevKitC auf der Platine steckt.

Adressen und Einstellungen bleiben nach einem Update erhalten (liegen im Flash des ESP32).

## Internet und Uhrzeit

Das Gerät braucht kein Internet, nur das Heimnetz:

- Klingel-Erkennung, Türöffner über Bustelefon und Zähler laufen im ESP32 selbst,
  auch ohne WLAN. Ohne Heim-WLAN sind alle vom ESP gesendeten Türöffner-Befehle
  einschließlich `Once`/`Party` nur mit **Door opener via hotspot** erlaubt.
- Home Assistant (API), MQTT, Webseite, OTA: nur im Heimnetz. Die Webseite bringt ihre Oberfläche selbst mit.
- Uhrzeit: Standard-Zeitserver ist `pool.ntp.org` (Internet), zusätzlich bekommt das Gerät die Zeit von Home Assistant.
  Wer keinen Internetzugriff für das Gerät will, trägt in `siedle-carrier.yaml` unter `substitutions:` einen lokalen
  Zeitserver ein, z. B. `ntp_server: fritz.box` (FRITZ!Box: *Heimnetz > Netzwerk > Netzwerkeinstellungen* „FRITZ!Box als
  Zeitserver im Heimnetz bereitstellen“). Auch `timezone` steht dort. Ohne Uhrzeit fehlen nur Zeitstempel und „Rings today“,
  und `Schedule` öffnet nicht.

## Aufbau: Pakete

`siedle-carrier.yaml` enthält nur die Einstellungen und wählt die Pakete aus `firmware/packages/`:

| Paket | Inhalt | Standard |
|---|---|---|
| `core.yaml` | Bus, Klingel, Türöffner, Automatik-Öffnen, Zähler, WLAN, OTA, Uhrzeit (NTP) | immer |
| `homeassistant.yaml` | Native ESPHome-API zu Home Assistant, Aktionen `send_telegram`, `open_door` und `open_door_with_reason` | an |
| `mqtt.yaml` | MQTT-Broker (Mosquitto), Home-Assistant-MQTT-Discovery, Befehls-Topics | aus |
| `lock.yaml` | Schloss-Entity **Entrance lock** (spiegelt den Türsummer) | an |
| `light.yaml` | Button **Light** für das Treppenhauslicht (`0x2C`), nur wenn die Anlage eines hat | aus |
| `webserver.yaml` | Webseite `http://siedle-bus.local` mit allen Entities, auch im Notfall-Hotspot. Kann entfallen, siehe [Webserver](#webserver-paket-webserveryaml) | an |
| `webserver_auth.yaml` | Passwort für die Webseite (HTTP Digest Auth), nur zusammen mit `webserver.yaml` | aus |

Ein- und Ausschalten: in `siedle-carrier.yaml` unter `packages:` die Zeile mit `#` aus- oder
einkommentieren. API und MQTT gehen einzeln oder gleichzeitig.

## Erstes Flashen

1. In den ESPHome-Konfigurationsordner kopieren (Home Assistant: `/config/esphome/`):
   `siedle-carrier.yaml`, den Ordner `packages/` und den Ordner `components/`.
2. Einträge aus `secrets.yaml.example` in `secrets.yaml` übernehmen und ausfüllen (siehe Tabelle unten).
3. DevKitC **nicht** auf der Trägerplatine, nur per USB am Rechner: `esphome run siedle-carrier.yaml`.
   Am USB startet WLAN ebenfalls erst nach 30 s.
4. DevKitC abziehen, auf die Trägerplatine stecken, Bus anschließen. Ab jetzt nur noch OTA.
   Nie USB einstecken, solange das DevKitC auf der angeschlossenen Trägerplatine steckt.

## secrets.yaml

Vorlage: `firmware/secrets.yaml.example`. Diese Einträge werden gebraucht:

| Eintrag | Bedeutung | Pflicht |
|---|---|---|
| `wifi_ssid`, `wifi_password` | das Heim-WLAN | ja |
| `api_encryption_key` | Schlüssel für die Verbindung zu Home Assistant, erzeugen mit `openssl rand -base64 32` | ja (Paket `homeassistant.yaml`) |
| `ota_password` | Passwort für Updates über WLAN | ja |
| `fallback_ap_password` | Passwort des Notfall-WLAN „Siedle Bus Fallback“, mindestens 8 Zeichen, frei wählbar | ja |
| `web_username`, `web_password` | Anmeldung an der Webseite | nur mit Paket `webserver_auth.yaml` (optional) |
| `mqtt_broker`, `mqtt_username`, `mqtt_password` | Mosquitto-Adresse (Hostname oder IP) und Zugangsdaten | nur mit Paket `mqtt.yaml` (optional, nicht nötig für die ESPHome-Integration) |

## Adressen

Die Startwerte in den `substitutions` (`door_addr: 0x02`, `client_1_addr: 0x08`) sind Beispielwerte
aus dem Original. Die Adressen lassen sich zur Laufzeit lernen oder eintragen, ohne neu zu flashen.
Sie bleiben nach Neustarts erhalten.

**Lernen:**

1. Schalter **Learn addresses** einschalten.
2. Innerhalb von 2 Minuten an der eigenen Haustür klingeln oder am BTS 850-02 den Türöffner drücken.
3. Das erste Klingel- (`0x09`) oder Türöffner-Telegramm (`0x0C`) setzt **Door station address** und
   **Handset address**, der Schalter geht von selbst aus. Ohne Telegramm geht er nach 2 min aus.

Vorsicht im Mehrfamilienhaus: Klingelt in diesen 2 Minuten zufällig ein Nachbar, werden dessen
Adressen gelernt. Danach einmal klingeln und prüfen, dass **Doorbell** angeht.

**Von Hand:** Sensor **Last bus telegram** zeigt z. B. `ring 0x02 -> 0x08 (cmd 0x09, raw …)`.
Beim Klingeln ist die erste Zahl die Türstation, die zweite das eigene Bustelefon. Werte (dezimal) in
**Door station address** und **Handset address** eintragen.

**Anderer Klingel-Befehl:** Bei einer Anlage von 2022 (Netzgerät BNG 650-0, Außenstation Siedle Vario,
Innenstationen AIB 150-01) sendet die Türstation beim Klingeln den Befehl `0x31` statt `0x09`. Der Türöffner
(`0x0C`) funktionierte dort unverändert. Der Klingel-Befehl lässt sich ohne Neu-Flashen einstellen:

1. Klingelt jemand und **Doorbell** bleibt aus, einmal an der Tür klingeln.
2. Den Befehl im Sensor **Last bus telegram** ablesen (auf der Webseite unter **Diagnose** in der Zeile unter der
   Tabelle; in Home Assistant standardmäßig deaktiviert und in den Entitäts-Einstellungen aktivierbar), z. B.
   `unknown 0x10 -> 0x0C (cmd 0x31, raw 58B21420)`. Der Befehl steht hinter `cmd`.
3. Bei **Ring command** (Webseite: **Klingel-Befehl** unter **Busadressen**) den Wert **dezimal** eintragen:
   `0x09` = 9 (Standard), `0x31` = 49. Die Webseite zeigt den Wert daneben auch in hex.
4. Einmal klingeln und prüfen, dass **Doorbell** angeht.

Der Wert bleibt nach Neustart und Update erhalten und gilt für Klingel-Erkennung, Adresslernen und **Test ring**.
`cmd_ring` in den `substitutions` ist nur noch der Startwert beim ersten Start; ein später dort geänderter Wert
wirkt nicht mehr, sobald ein Wert gespeichert ist. Die Einstellung ist experimentell. Im Telegramm-Log heißt `0x31` weiterhin `unknown`. Ein gleichzeitiges Erkennen mehrerer
Befehle oder automatisches Lernen des Befehls ist nicht eingebaut. Dieselbe Anlage hat
zwei Klingeltaster an einer Türstation: gleicher Befehl, gleiche Quelladresse, verschiedene Zieladressen
(Rohtelegramme `58B21420` und `58D21420`). Die Firmware wertet nur das Klingeln an die eigene Handset-Adresse
als **Doorbell**; das Klingeln an die andere Adresse zählt als **Neighbour ring** (standardmäßig deaktiviert).

Alle Telegramme stehen zusätzlich im ESPHome-Log (`dump: true`), mit Namen der bekannten Befehle.
Unbekannte Befehle sammelt [collected-commands.md](collected-commands.md).

## Entities

| Entity | Art | Zweck |
|---|---|---|
| Doorbell | binary_sensor | 1 s an nach jedem Klingel-Telegramm der Türstation an das eigene Bustelefon |
| Other ring | binary_sensor | Wie Doorbell, aber von einer anderen Quelle an das eigene Bustelefon (zweite Türstation, evtl. Internruf; nicht verifiziert) |
| Doorbell ring | event (doorbell), Typen `door`, `other` | Ein Ereignis pro Klingeln. Wiederholte Telegramme innerhalb von 5 s zählen als ein Klingeln |
| Neighbour ring | event (standardmäßig deaktiviert) | Klingeln an einem anderen Bustelefon im Haus. Eigene 5-s-Entprellung pro Ziel |
| Last neighbour ring | Text (standardmäßig deaktiviert) | Ziel- und Absenderadresse des letzten Nachbar-Klingelns, z. B. `0x0A (10) from 0x02` |
| Door opened | event, Typen `remote`, `auto`, `handset`, `other_handset` | Tür wurde geöffnet: aus HA/MQTT, automatisch, über das eigene Bustelefon, über ein anderes Bustelefon |
| Door opener | button | Türöffner. Sendet nur, wenn **Door opener enabled** an ist, höchstens alle 3 s |
| Light | button, nur mit Paket `light.yaml` (standardmäßig nicht eingebunden) | Treppenhauslicht (`0x2C`) |
| Auto open | select `Off`, `Once`, `Party`, `Schedule` | Automatisches Öffnen beim Klingeln, siehe unten |
| Rings today, Rings total, Door opens total | Zähler | Rings total und Door opens total bleiben über Neustarts erhalten |
| Last ring, Last door open | Zeitstempel | Brauchen Zeit vom NTP-Server |
| Ring pattern | Text | Alle Klingel-Telegramme eines Klingelns mit Zeitabstand, vor der Entprellung, z. B. `door: 3 x, at 0 ms, 180 ms, 1630 ms`. Ein Muster endet nach 3 s Ruhe. Dient dazu herauszufinden, ob die Türstation pro Druck ein Telegramm sendet oder wiederholt (Grundlage für einen späteren Klingel-Code) |
| Last activity | Text | Neueste Aktivität mit Datum und lokaler Uhrzeit (`18.11. 09:58:00 - …`), bei Türöffnung mit Grund `…, reason: Paket`. Jede Änderung steht im HA-Logbuch. Die Webseite zeigt die letzten 5 und den Verlauf (96 Einträge) |
| Last opener result | Text | Sichtbare Rückmeldung: deaktiviert, Warteschlange, gesendet, zu schnell, Bus belegt, abgebrochen |
| Bus telegram log | Text (Diagnose) | RX und abgeschlossene TX mit Uhrzeit und Hex-Adressen, neueste zuerst; ganze Einträge bis max. 250 Zeichen |
| Ring history | Text (Diagnose, standardmäßig deaktiviert) | Die letzten 5 Klingeln (bleiben über Neustart und Update erhalten), z. B. `23.10. 18:02 door, 23.10. 12:40 other` |
| Door opener via hotspot | switch (Konfiguration) | Erlaubt den Türöffner der Webseite, wenn das Gerät nur über den Notfall-Hotspot erreichbar ist. Standard aus |
| Door opener enabled | switch (Konfiguration) | Sperre für alles, was den Türöffner sendet (HA, MQTT, Automatik). Bleibt nach Neustart erhalten |
| Learn addresses | switch (Konfiguration) | Adressen lernen, siehe oben |
| Door station address, Handset address | number (Konfiguration) | Busadressen, 0 bis 31 |
| Ring command | number (Konfiguration, standardmäßig deaktiviert) | Befehlsnummer des Klingel-Telegramms, 0 bis 63, dezimal. Standard 9 (`0x09`); bei Anlagen, die anders klingeln, siehe „Anderer Klingel-Befehl“ |
| Party mode duration | number (Konfiguration) | Stunden, Standard 4 |
| Once mode timeout | number (Konfiguration) | Minuten, Standard 30 |
| Auto open from, Auto open until | Uhrzeit (Konfiguration) | Zeitfenster für `Schedule`, Standard 08:00 bis 18:00 |
| Test ring wohnung | button (Konfiguration, standardmäßig deaktiviert) | Lässt das eigene Bustelefon klingeln, zum Testen des Sendens |
| Restart | button (Konfiguration) | Neustart ohne Ladeverzögerung |
| Status | binary_sensor | Verbindung zu Home Assistant bzw. zum MQTT-Broker |
| Last bus telegram | Text (Diagnose) | Letztes empfangenes Telegramm mit Befehlsname |
| Bus telegrams received / sent | Zähler (Diagnose) | Seit dem letzten Neustart |
| Bus receive errors | Zähler (Diagnose) | Abgebrochene Telegramme: Empfang begonnen, Träger vor dem letzten Bit weg, plus verworfene Telegramme bei voller Empfangswarteschlange. Störimpulse zählen nicht mit (siehe Bus noise pulses) |
| Bus noise pulses | Zähler (Diagnose, standardmäßig deaktiviert) | Trägerimpulse kürzer als ein halbes Bit (1 ms): Störung, kein Telegramm. |
| Bus telegrams unusual frame | Zähler (Diagnose) | Telegramme mit unerwarteten Rahmenbits (siehe collected-commands) |
| Bus send errors | Zähler (Diagnose) | Nicht gesendet: Bus 5 s belegt, Warteschlange voll oder Senden gesperrt (OTA) |
| Brownout resets | Zähler (Diagnose) | Neustarts wegen zu niedriger Versorgungsspannung, über Neustarts hinweg gespeichert |
| Reset reason, Uptime, WiFi signal, IP address, ESPHome version | Diagnose | Alle 5 min. Reset reason, IP address, ESPHome version standardmäßig deaktiviert |

In Home Assistant sind standardmäßig deaktiviert (auf der Webseite weiter sichtbar):
Auto open armed, Other ring, Clock valid, WiFi connected, API connected, Opener result code,
Firmware version, Fallback WiFi SSID, Last bus telegram, Bus telegram log, Ring pattern, Ring history,
Free heap, Minimum free heap, Clock sync age, alle Bus-Zähler außer Brownout resets, Reset brownout
counter, Learn addresses, Door station address, Handset address, Ring command, Door opener via hotspot.
Die Wochentage und das zweite Zeitfenster sind Konfiguration statt Steuerelement.
**Auto open remaining** ist intern (gleiche Information wie Auto open expires).
"Standardmäßig deaktiviert" gilt in HA nur für neu angelegte Entities; bestehende bleiben aktiv,
bis man sie in HA deaktiviert.

## Automatisches Öffnen

**Auto open** öffnet die Tür nach einem Klingeln der eigenen Türstation (nicht bei `other`),
2 s nach dem Klingeln.

| Modus | Verhalten |
|---|---|
| Off | Nie (Standard) |
| Once | Beim nächsten Klingeln einmal öffnen, danach `Off`. Ohne Klingeln nach **Once mode timeout** wieder `Off` |
| Party | Bei jedem Klingeln öffnen, nach **Party mode duration** wieder `Off` |
| Schedule | Bei jedem Klingeln innerhalb **Auto open from** bis **Auto open until**. Über Mitternacht geht (z. B. 22:00 bis 06:00). Gleiche Zeiten bedeuten: nie |

Sicherheit:

- Gilt nur, wenn **Door opener enabled** an ist. Ausschalten bricht auch ein laufendes Öffnen ab.
- `Once` und `Party` überleben keinen Neustart, das Gerät startet dann mit `Off`. `Schedule` bleibt.
- `Schedule` öffnet nie ohne gültige Uhrzeit (NTP nicht erreichbar).
- Zwischen zwei Türöffner-Telegrammen liegen immer mindestens 3 s.
- Jedes Öffnen erscheint als Ereignis **Door opened** mit Typ `auto`.

## Home Assistant (Paket `homeassistant.yaml`)

Einbindung wie gewohnt über die ESPHome-Integration. Aktionen:

- `esphome.siedle_bus_open_door`: Tür öffnen, gleiche Prüfungen wie der Button.
- `esphome.siedle_bus_open_door_with_reason` (`reason`: Text, max. 47 Byte): wie `open_door`, der
  Grund steht im ESPHome-Log, in **Last activity** (damit im HA-Logbuch), im Verlauf der Webseite
  und im MQTT-Payload `door_opened` (`"reason"`). Leerer Grund = wie `open_door`. Beispiel:
  `action: esphome.siedle_bus_open_door_with_reason` mit `data: {reason: "Paketdienst"}`.
- `esphome.siedle_bus_send_telegram` (Werte dezimal, `0x0C` = 12): beliebiges Telegramm, zum
  Ausprobieren neuer Befehle. Türöffner-Telegramme werden bei gesperrtem Türöffner abgelehnt.

Das Gerät startet nicht mehr neu, wenn Home Assistant 15 min nicht verbunden ist (`reboot_timeout: 0s`).
Klingel-Erkennung, Zähler und Automatik laufen ohne Home Assistant weiter.

## MQTT (Paket `mqtt.yaml`)

**Optional.** Für Home Assistant genügt die ESPHome-Integration (Paket `homeassistant.yaml`, Standard), MQTT ist dafür nicht nötig. Dieses Paket ist für Mosquitto oder jeden anderen MQTT-Broker, falls ohnehin einer betrieben wird. In `secrets.yaml`: `mqtt_broker` (Hostname oder IP),
`mqtt_username`, `mqtt_password`. Bei Mosquitto als Home-Assistant-Add-on: Broker ist die IP des
Home-Assistant-Servers, Benutzer am besten ein eigener Home-Assistant-Benutzer oder ein Eintrag unter
`logins` in der Add-on-Konfiguration. Port 1883 (Substitution `mqtt_port`), ohne TLS.

**Home-Assistant-Discovery** ist an: Alle Entities erscheinen automatisch in der MQTT-Integration als
Gerät **Siedle Bus**, mit Verfügbarkeit über `siedle-bus/status`.

**Nur MQTT:** in `siedle-carrier.yaml` `homeassistant:` auskommentieren, `mqtt:` einkommentieren.

**API und MQTT gleichzeitig:** beide Zeilen aktiv und `mqtt_discovery: "false"` setzen, sonst sind alle
Entities in Home Assistant doppelt da (einmal ESPHome, einmal MQTT). Die Topics unten gibt es trotzdem,
z. B. für Node-RED.

Topics (Präfix `siedle-bus`, Substitution `mqtt_prefix`):

| Topic | Richtung | Inhalt |
|---|---|---|
| `siedle-bus/status` | vom Gerät, retained | `online` / `offline` (Last Will) |
| `siedle-bus/ring` | vom Gerät | `{"type":"door","source":2,"today":3,"total":41}` pro Klingeln (nach Entprellung) |
| `siedle-bus/ring_pattern` | vom Gerät | `{"type":"door","count":3,"offsets_ms":[0,180,1630]}` nach jedem Klingeln |
| `siedle-bus/neighbour_ring` | vom Gerät | `{"destination":10,"source":2}` bei Klingeln an einem anderen Bustelefon |
| `siedle-bus/door_opened` | vom Gerät | `{"by":"auto"}`, Werte wie das Event **Door opened** |
| `siedle-bus/telegram` | vom Gerät | Jedes Telegramm, empfangen und gesendet: `{"dir":"rx","cmd":9,"name":"ring","dst":8,"dst_bus":8,"src":2,"src_bus":8,"raw":"…","frame_ok":true}` |
| `siedle-bus/log` | vom Gerät | Nur Warnungen und Fehler |
| `siedle-bus/<typ>/<name>/state` | vom Gerät | Zustand jeder Entity (ESPHome-Standard), z. B. `siedle-bus/binary_sensor/doorbell/state` |
| `siedle-bus/cmd/door_open` | zum Gerät | Beliebiger Inhalt: Tür öffnen (Sperre und 3-s-Grenze gelten) |
| `siedle-bus/cmd/light` | zum Gerät | Beliebiger Inhalt: Licht |
| `siedle-bus/cmd/auto_open` | zum Gerät | `Off`, `Once`, `Party` oder `Schedule` |
| `siedle-bus/cmd/send` | zum Gerät | `{"command":12,"destination":2,"source":8}`, Werte auch als `"0x0C"`. Türöffner nur bei freigegebener Sperre |
| `siedle-bus/<typ>/<name>/command` | zum Gerät | ESPHome-Standard, z. B. `siedle-bus/button/door_opener/command` mit `PRESS` |

Test mit Mosquitto: `mosquitto_sub -h <broker> -u <user> -P <pass> -t 'siedle-bus/#' -v`

Sicherheit: Jeder mit Schreibrecht auf `siedle-bus/cmd/#` kann die Tür öffnen, solange die Sperre
aus ist. Mosquitto daher nur mit Passwort betreiben (`allow_anonymous false`).

## Webserver (Paket `webserver.yaml`)

Es gibt drei Betriebsarten:

| Betriebsart | Einstellung in `siedle-carrier.yaml` |
|---|---|
| Ohne Webseite | Zeile `webserver:` mit `#` auskommentieren (und `webserver_auth:`, falls aktiv). Home Assistant (API), MQTT, Türöffner und Zähler laufen unverändert. Es entfällt nur die Webseite, auch im Notfall-Hotspot; das WLAN-Portal `/wifi` bleibt |
| Mit Webseite, ohne Passwort (Standard) | `webserver:` aktiv, `webserver_auth:` auskommentiert |
| Mit Webseite und Passwort | `webserver:` und `webserver_auth:` aktiv, `web_username` und `web_password` in `secrets.yaml` |

Ohne Passwort öffnet `http://siedle-bus.local` oder die IP-Adresse die deutsche Geräte-Webseite ohne
Anmeldung (Standard). Jeder mit Netzwerkzugang kann sie bedienen.
Sie zeigt Türöffner, Aktivitäten, Automatik und aufklappbare Einstellungen. Kein Live-Log
auf der Seite (`log: false`); das Log gibt es im ESPHome Device Builder. JS/CSS und Favicon
stecken in der Firmware, ohne Internetabruf. Darstellung und WLAN-Balken berechnet der Browser.
Der lange Verlauf wird auf Anforderung gelesen. Das Notfall-WLAN-Passwort steht in der eigenen ESPHome-Konfiguration. Normale Web-OTA-Uploads sind
abgeschaltet; Updates erfolgen über kennwortgeschütztes natives ESPHome OTA.

### Passwort für die Webseite (Paket `webserver_auth.yaml`)

Optional, nur zusammen mit `webserver.yaml`. In `secrets.yaml` eintragen:

```yaml
web_username: "siedle"
web_password: "ein-langes-passwort"
```

In `siedle-carrier.yaml` die Zeile `webserver_auth:` einkommentieren und neu installieren. Beim Öffnen der
Webseite zeigt der Browser seinen eigenen Anmeldedialog (HTTP Digest Auth), kein gestaltetes Formular.
Die Prüfung gilt für die gesamte Webseite einschließlich Verlauf, Statusdaten, Live-Aktualisierung und
Türöffner, auch im Notfall-Hotspot (dort zusätzlich zum WLAN-Passwort). Die Umleitung der
Handy-Verbindungsprüfungen (`/generate_204` u. a.) läuft über denselben geschützten Handler, die
Handys bekommen dann eine Anmeldeaufforderung statt der Umleitung (experimentell). Die ESPHome-API
zu Home Assistant, MQTT und OTA haben eigene Schlüssel und sind nicht betroffen.

`type: digest` steht ausdrücklich im Paket, weil ESPHome ab 2027.1.0 den Standard von `basic` auf `digest`
umstellt. Digest sendet das Passwort nicht über das Netz. Mit `type: basic` geht es zurück zu Basic Auth, das
Passwort wird dann nur Base64-kodiert bei jeder Anfrage mitgesendet. Wer das Paket nicht benutzen will, trägt
den Block direkt in der eigenen Geräte-YAML ein (ESPHome führt beide zusammen):

```yaml
web_server:
  auth:
    type: digest
    username: !secret web_username
    password: !secret web_password
```

Grenzen: Die Verbindung bleibt unverschlüsseltes HTTP. Die ESP32-Umsetzung von ESPHome prüft Digest ohne
Nonce-Speicher (laut Quellcode ohne Schutz gegen Wiederholung abgefangener Anfragen). Es schützt vor
zufälligen Zugriffen im Heimnetz, nicht vor einem Angreifer, der den Netzverkehr mitliest. Passkeys
(WebAuthn) brauchen HTTPS und gehen nur über einen vorgeschalteten Reverse Proxy mit Anmeldung
(z. B. Authelia oder Authentik), nicht auf dem ESP.

Das Passwort ist experimentell, vor allem mit der Live-Aktualisierung der Webseite in verschiedenen Browsern.

### Türöffner über den Notfall-Hotspot

Fällt das Heim-WLAN aus, öffnet das Gerät nach 2 min den Hotspot „Siedle Bus Fallback“:

1. Mit dem Hotspot verbinden (Passwort `fallback_ap_password`).
2. Das Handy öffnet meist von selbst das Fenster „Im Netzwerk anmelden“ mit der Webseite. Sonst
   `http://192.168.4.1` öffnen: dieselbe Webseite wie sonst, ohne zusätzliche Anmeldung.
3. **Door opener** drücken.

Das Öffnen über den Hotspot ist nur erlaubt, wenn der Konfigurationsschalter **Door opener via hotspot**
an ist (Standard: aus, in Home Assistant oder auf der Webseite einschaltbar, bleibt nach Neustart erhalten).
Die Sperre **Door opener enabled** und die 3-s-Grenze gelten zusätzlich. Wer die Tür so öffnen will,
braucht also das Hotspot-Passwort. WLAN-Name und Adresse stehen auf der Webseite unter
**Notfall-WLAN**. Das Passwort steht unter `fallback_ap_password` in der eigenen `secrets.yaml`.

Automatisches Fenster: Der Hotspot ist ein Captive Portal (alle DNS-Namen zeigen auf 192.168.4.1).
Die Verbindungsprüfungen der Handys (`/generate_204`, `/hotspot-detect.html`, `/connecttest.txt` u. a.)
leitet die Firmware auf `/` um, deshalb zeigt das Anmeldefenster die Webseite.

Neue WLAN-Daten eintragen: Die WLAN-Einrichtung des Captive Portals erreicht man über jede andere
Adresse, z. B. `http://192.168.4.1/wifi` (auf der Webseite unter **Notfall-WLAN** verlinkt). Dort
gespeicherte WLAN-Daten haben danach Vorrang vor `secrets.yaml`. (Experimentell, vor allem im Anmeldefenster von iOS.)

## Stromversorgung aus dem Bus

Der Bus liefert nur wenig Strom (nicht gemessen). Die Firmware hält den Verbrauch klein:

- WLAN ist beim Start aus (`enable_on_boot: false`) und wird erst nach 30 s eingeschaltet, wenn der
  Supercap geladen ist. Nach einem Brownout-Reset 60 s. Nach OTA oder Neustart aus Home Assistant
  sofort, weil der Supercap dann noch geladen ist.
- CPU mit 80 MHz statt 240 MHz.
- WLAN im Stromsparmodus `light`.
- Diagnose-Sensoren nur alle 5 min, Zähler nur bei Änderung, MQTT-Keepalive 60 s statt 15 s,
  MQTT-Log nur Warnungen. Einstellungen werden höchstens alle 5 min in den Flash geschrieben.
- Während OTA sendet die Firmware keine Bus-Telegramme, Automatik-Öffnen wird abgebrochen.
  OTA selbst braucht viel Strom (WLAN dauerhaft aktiv). Ob der Supercap das abfängt, ist ungetestet.
  Steigt nach einem OTA **Brownout resets**, ist die Versorgung zu prüfen.

**Woran man ein Versorgungsproblem erkennt**, ohne Messgerät: Steigt **Brownout resets** an oder zeigt
**Reset reason** "Brownout", reicht der Strom aus dem Bus nicht. Dann nicht weiter betreiben.

Falls das Heim-WLAN 2 min nicht erreichbar ist, öffnet das Gerät den Zugangspunkt
"Siedle Bus Fallback" (Passwort `fallback_ap_password`), über den man im Browser neue WLAN-Daten
eintragen kann. Währenddessen versucht es alle 30 s weiter, das Heim-WLAN zu erreichen, und schließt den
Zugangspunkt, sobald das klappt (ESPHome-Standardverhalten auf dem ESP32, geprüft im Quelltext von
ESPHome 2026.10.0). Ein offener Zugangspunkt braucht mehr Strom als der Stromsparbetrieb im Heim-WLAN.
Ob der Bus das dauerhaft liefert, ist ungetestet: nach einem WLAN-Ausfall auf **Brownout resets** achten.

## Was nicht geht

- Den Klingelton des Bustelefons stummschalten: Das Bustelefon klingelt direkt auf das Bus-Telegramm.
- Sprechen/Audio: Die Platine hat keinen Audioteil.
- Etagenruf (Taster an ERT): läuft am BTS 850-02 direkt, ob dabei ein Bus-Telegramm entsteht, ist
  unbekannt. Falls ja, erscheint es in **Last bus telegram** und kann dann eingebaut werden.
- Internruf zwischen Bustelefonen: Befehl unbekannt. Zum Ausprobieren `send_telegram` bzw.
  `siedle-bus/cmd/send`.

## Änderungen an der Komponente `siedle_inhome_bus` gegenüber angelnu

| Problem im Original | Folge | Korrektur |
|---|---|---|
| Der Bit-Timer läuft im Interrupt (`ESP_TIMER_ISR`). Das wurde nur per `-D`-Compilerflag eingeschaltet. ESP-IDF selbst wird damit nicht neu gebaut (geprüft: `CONFIG_ESP_TIMER_SUPPORTS_ISR_DISPATCH_METHOD` fehlte in der sdkconfig). | Mit dem ESP-IDF-Framework, das ESPHome inzwischen standardmäßig verwendet, lehnt `esp_timer_create` den Timer ab. Der Rückgabewert wurde nicht geprüft, der Bus wäre mit ungültigem Timer betrieben worden. | Option über `sdkconfig` gesetzt, Rückgabewert geprüft, bei Fehler Komponente als fehlerhaft markiert |
| Nach einem abgebrochenen Empfang wurde der Timer nicht gestoppt | Folgende Telegramme wurden mit falscher Bit-Phase abgetastet | Timer wird beim Abbruch gestoppt |
| Empfangene Telegramme wurden im Interrupt in eine `std::queue` geschrieben (Speicher-Anforderung im Interrupt, Timer läuft auf dem anderen CPU-Kern) | Mögliche Abstürze oder verlorene Telegramme | Ringpuffer ohne Speicher-Anforderung, atomare Indizes, Spinlock für Zustandswechsel |
| Senden bei belegtem Bus | Telegramm wurde verworfen (nur Log-Fehler) | Warten, bis der Bus 20 ms frei ist, nach 5 s verwerfen und zählen |
| Erstes gesendetes Bit las einen alten Zähler | Zufällig richtig, weil Bit 0 und Bit 31 beide 0 sind | Bit 31 explizit |
| Klingel-Sensor verglich das ganze Telegramm inkl. Rahmenbits | Telegramme mit abweichenden Rahmenbits (siehe collected-commands) wurden nicht erkannt | Vergleich nur über Befehl, Ziel und Quelle |
| TX- und Last-Ausgang wurden mit normaler Priorität initialisiert | Ausgänge später als nötig definiert aus | Initialisierung als Erstes (Priorität `HARDWARE`), auf der Platine zusätzlich 10-kΩ-Pulldowns |
| `std::format` | Unnötig großer Code | `snprintf` |

Neu: Trigger `on_message` (jedes empfangene Telegramm) und `on_sent` (Telegramm aus der
Warteschlange geht auf den Bus), jeweils mit den Variablen `command`, `destination`, `source`, `raw`.
`send_message(command, destination, source)` für Lambdas, `set_send_enabled(bool)` (Senden sperren,
z. B. während OTA), `is_bus_busy()`, `publish_mqtt(subtopic, payload)` (tut ohne MQTT nichts),
`SiedleInhomeBusMessage::command_name(cmd)` für lesbare Befehlsnamen, Zähler für Diagnose, Optionen
`send_guard_time` (Standard 20 ms), `send_timeout` (Standard 5 s) und `mqtt_telegrams` (Standard an:
jedes Telegramm als JSON auf `<prefix>/telegram`, nur wenn MQTT konfiguriert ist).
Die Plattformen `binary_sensor` und `button` der Komponente gibt es weiter, die Konfiguration nutzt
stattdessen Template-Entities mit den Laufzeit-Adressen.

Experimentell.

### Zeitserver ohne zentrale DNS-Abhängigkeit

Unter `substitutions` kann `ntp_server` die numerische IP eines eigenen lokalen NTP-Servers enthalten.
Dessen Verfügbarkeit muss vor Ort geprüft werden. Eine numerische Adresse benötigt für den Zeitabgleich keine Namensauflösung.
Die Weitergabevorlage enthält keine IP eines bestimmten Heimnetzes.
