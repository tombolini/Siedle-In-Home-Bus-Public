# Siedle In-Home-Bus Interface für Home Assistant

> **Dieses Repository ist abgeschlossen** (keine Issues, keine Pull Requests, kein Support). Weitergabe wie besehen („as is“), ohne Gewähr, Aufbau und Nutzung auf eigene Gefahr, keine Haftung für Schäden. Die [Anleitung](docs/anleitung.md) ist vollständig zu beachten. Forken und darauf aufbauen ist ausdrücklich erlaubt.

## Bitte vorab lesen

Das hier ist ein privates Bastelprojekt. Ich komme aus der Softwareentwicklung, Elektronik ist nicht mein Fachgebiet. Die
Bus-Schaltung baut auf dem Projekt von [angelnu](https://github.com/angelnu/esphome/tree/master/devices/pcb-siedle-bus) auf. Das Projekt war auch ein Test, wie weit man mit KI beim
Platinendesign kommt (Schaltplan, Layout, Firmware, Dokumentation). Der Test war erfolgreich: Die Platine läuft an zwei Anlagen.
Alles ist mit KI-Unterstützung entstanden und von mir in der Praxis geprüft worden. Deshalb in aller Ehrlichkeit:

- **Ich gebe es so weiter, wie es ist („as is“), ohne Gewähr.** Es gibt keinen Support, keine Garantie für Funktion, Eignung oder
  Sicherheit und keine Zusagen für Updates. Siehe Haftungsausschluss der Lizenz (Apache-2.0, Abschnitte 7 und 8).
- **Dieses Repository ist abgeschlossen:** keine Issues, keine Pull Requests, keine Diskussionen, kein Support. Ich möchte das
  nicht betreuen, bitte habt dafür Verständnis.
- **Forken und darauf aufbauen ist ausdrücklich erlaubt**, auch für eigene Änderungen und Weiterentwicklungen (Apache-2.0:
  `LICENSE` und `NOTICE` behalten, Änderungen kenntlich machen). Forkt das Repository und arbeitet im eigenen Fork weiter.
- **Keine Haftung für Schäden**, insbesondere nicht an Platine, ESP32, Bustelefon, Bus-Netzgerät, Türstation oder der übrigen
  Hausinstallation, und nicht für Folgeschäden, soweit gesetzlich zulässig. Der Anschluss an den Bus erfolgt auf eigene Gefahr.
- **Bitte die Anleitung ([docs/anleitung.md](docs/anleitung.md)) vollständig und in der angegebenen Reihenfolge befolgen**, vor
  allem die Regeln (nie USB und Bus gleichzeitig, am Bus nur Spannung messen, Supercap polrichtig) und alle Messungen vor
  dem Anschluss. Bei abweichenden Messwerten nicht weitermachen. Die Anleitung kann Fehler enthalten und sichert keine Funktion
  an anderen Anlagen zu. Eingriffe in eine gemeinschaftlich genutzte Anlage (Miete, Eigentümergemeinschaft) vorher abstimmen.
- Das Projekt greift in die Haustechnik ein und kann eine Tür öffnen: Wer Zugriff auf die Webseite, Home Assistant oder MQTT hat,
  kann den Türöffner auslösen (Sperrschalter **Door opener enabled**, optionales Webseiten-Passwort, siehe
  [docs/firmware.md](docs/firmware.md)).
- Unabhängiges Hobbyprojekt, keine Verbindung zum Hersteller. Siedle ist eine Marke ihres Inhabers.

## Wie gut ist das getestet?

Ich nenne das **Testtiefe 2**: zwei unabhängige Aufbauten an zwei verschiedenen Anlagen.

- **Bei mir** läuft die Platine seit etwa zwei Wochen (Stand Anfang Dezember 2026) ohne Probleme am Bus: keine Erwärmung,
  keine Auffälligkeiten, keine Brownouts (Unterspannungs-Neustarts). Meine Anlage: Bustelefon BTS 850-02, Bus-Netzgerät BNG 650,
  Baujahr 2013.
- **Ein zweiter Nachbau** läuft an einer anderen Anlage (Baujahr 2022: Netzgerät BNG 650-0, Außenstation Siedle Vario,
  Innenstationen AIB 150-01) ebenfalls problemlos. Dort klingelt die Türstation mit einem anderen Befehl (`0x31` statt `0x09`),
  der Türöffner ging auf Anhieb. In dieser Version lässt sich der Klingel-Befehl einstellen, siehe
  [docs/firmware.md](docs/firmware.md) (experimentell).
- Das ist mehr als nichts, aber kein Langzeit- oder Serientest. Ob es an deiner Anlage genauso läuft, kann ich nicht zusichern.
  Messwerte und Telegramme können abweichen, deshalb die Messungen in der Anleitung.

## Bestellung: Stand und Verfügbarkeit

Die Platinen habe ich am **23.10.2026** bei JLCPCB bestellt. Preise, Bauteilnummern und Lagerbestände in
[docs/bestellung.md](docs/bestellung.md) beziehen sich auf diesen Zeitpunkt (Stand Oktober 2026). Einzelne Teile können inzwischen
teurer, anders lieferbar oder nicht mehr verfügbar sein (schon damals war der Bestand mancher Bauteile gering). Maßgeblich ist, was
JLCPCB nach dem Hochladen der Dateien anzeigt. Gibt es ein Bauteil nicht mehr, muss ein passender Ersatz gesucht werden, ich pflege
die Bestellung nicht weiter.

## Überblick: Was die Platine kann

- **Klingel erkennen:** Das Klingeln der eigenen Türstation erscheint als Sensor, Ereignis und Zähler (Klingeln heute und gesamt,
  letztes Klingeln). Bei Anlagen, die mit einem anderen Befehl klingeln, lässt sich der Klingel-Befehl ohne Neu-Flashen einstellen.
- **Türöffner:** Als Taste in Home Assistant, über MQTT oder auf der Webseite, mit Sperrschalter und 3-Sekunden-Grenze.
  Öffnet auch das Bustelefon, wird das als Ereignis mit Quelle erfasst (experimentell).
- **Automatisch öffnen:** Nach dem Klingeln, wahlweise einmal, im Party-Modus für einige Stunden oder nach Zeitplan.
- **Treppenhauslicht** (optional, wenn die Anlage es unterstützt).
- **Verlauf und Diagnose:** Die letzten 96 Aktivitäten, Zähler, Bus-Telegramme, Unterspannungs-Neustarts, WLAN-Signal.
- **Adressen lernen:** Türstation und Bustelefon werden aus dem ersten Klingeln oder Türöffnen gelernt, ohne Neu-Flashen.
- **Stromversorgung aus dem Bus:** kein Netzteil, ein Supercap puffert die WLAN-Spitzen.
- **Alles lokal:** Keine Cloud. Die Uhrzeit kommt per NTP: Der Standard `pool.ntp.org` braucht Internet, ein lokaler Zeitserver (z. B. die FRITZ!Box) lässt sich einstellen, siehe [docs/firmware.md](docs/firmware.md).
- **Notfall-Hotspot:** Fällt das Heim-WLAN aus, öffnet das Gerät nach 2 Minuten einen eigenen Hotspot mit der Webseite (experimentell).
- **Updates per WLAN** (ESPHome OTA).

Nicht möglich: Sprechen/Audio und das Stummschalten des Bustelefons.

## Betriebsarten: Home Assistant, MQTT, Webseite

Die Firmware besteht aus Paketen, die in `firmware/siedle-carrier.yaml` unter `packages:` mit `#` ein- oder ausgeschaltet werden.
Das Bus-Paket `core.yaml` ist immer aktiv (Klingel-Erkennung, Türöffner, Automatik, Zähler laufen im ESP32 selbst).

| Ziel | Einstellung in `siedle-carrier.yaml` |
|---|---|
| Home Assistant über die ESPHome-Integration (Standard) | `homeassistant:` aktiv, `mqtt:` auskommentiert |
| Nur MQTT (z. B. Mosquitto, Node-RED) | `homeassistant:` auskommentieren, `mqtt:` aktivieren, `mqtt_*` in `secrets.yaml` |
| Home Assistant und MQTT zusammen | beide aktiv, zusätzlich `mqtt_discovery: "false"` (sonst alle Entities doppelt) |
| **Webseite abschalten** | `webserver:` mit `#` auskommentieren. Home Assistant, MQTT, Türöffner, Automatik und Zähler laufen unverändert, es entfällt nur die Webseite (auch im Notfall-Hotspot). Das WLAN-Einrichtungsportal des Hotspots bleibt konfiguriert |
| Webseite mit Passwort | `webserver:` und `webserver_auth:` aktiv, `web_username` und `web_password` in `secrets.yaml` (HTTP Digest Auth, kein HTTPS) |
| Webseite ohne Passwort (Standard) | `webserver:` aktiv. Jeder im Heimnetz kann sie bedienen, auch den Türöffner |

Ohne Home Assistant und ohne MQTT bleibt die Webseite die einzige Bedienung; ohne alle drei gibt es keine Bedienoberfläche
mehr. Weitere Pakete: `lock.yaml` (Schloss-Entity), `light.yaml` (Treppenhauslicht, standardmäßig aus). Einzelheiten und
Entity-Liste: [docs/firmware.md](docs/firmware.md).

## So geht es weiter

1. Bus-Spannung messen, bevor etwas bestellt wird, danach bestellen: [docs/anleitung.md](docs/anleitung.md) (Schritt 3),
   [docs/bestellung.md](docs/bestellung.md).
2. Platine prüfen und durchmessen (Schritte 1 und 2 der Anleitung), Firmware flashen, einbinden, anschließen, in Betrieb nehmen
   (Schritte 4 bis 12).
3. Tiefer einsteigen: [docs/firmware.md](docs/firmware.md) (Pakete, Entities, MQTT, Webseite),
   [docs/hardware.md](docs/hardware.md) (Schaltung und Entwurfsentscheidungen), [docs/homeassistant.md](docs/homeassistant.md).

## Aufbau

- Trägerplatine rev c2, 32 x 75 mm, bei JLCPCB im Economic-Verfahren bestückbar (keine Lötarbeiten)
- ESP32-DevKitC-32E (WROOM), separat zu kaufen, gesteckt in die Buchsenleisten J2/J3, Flashen per USB am DevKitC
- Supercap 5,5 V oder mehr, 1 bis 1,5 F, separat zu kaufen, in Schraubklemme J4 (puffert WLAN-Stromspitzen)
- Spannungsregler LM5166 (3 bis 65 V) mit Unterspannungsabschaltung
- Optional: Gehäuse zum 3D-Druck (STL und 3MF, 37,2 x 130 x 29 mm)
- Firmware: deutsche Geräte-Webseite (optional mit Passwort oder ganz abschaltbar), Notfall-Hotspot, automatisches Türöffnen (Einmal, Party, Zeitplan), Verlauf

Getestet an zwei Anlagen (siehe „Wie gut ist das getestet?“). Andere Anlagen können sich unterscheiden (Adressen, Klingel-Befehl,
Messwerte), siehe Anleitung.

## Dokumentation

| Datei | Inhalt |
|---|---|
| [docs/anleitung.md](docs/anleitung.md) | Anleitung in 12 Schritten: Bestellung, Messungen, Firmware, Anbindung (Home Assistant, MQTT oder nur Webseite), Inbetriebnahme, Fehlersuche |
| [docs/bestellung.md](docs/bestellung.md) | JLCPCB-Bestellung, Ersatzteile, Kosten, separat zu kaufende Teile |
| [docs/hardware.md](docs/hardware.md) | Schaltung, Entwurfsentscheidungen, Risiken |
| [docs/firmware.md](docs/firmware.md) | Firmware, Pakete, Entities, MQTT, Updates |
| [docs/homeassistant.md](docs/homeassistant.md) | Nutzung in Home Assistant: Türöffner, Aktionen, Automationen |
| [hardware/enclosure/README.md](hardware/enclosure/README.md) | Gehäuse zum 3D-Druck (optional): Maße, Druckeinstellungen und Zusammenbau |

## Dateien

```text
README.md, README.en.md        Übersicht
LICENSE, NOTICE                Apache-2.0, Herkunft (angelnu)
docs/                          Dokumentation, Dashboard-Karte, Benachrichtigungs-Blaupause, Bilder
hardware/kicad/siedle-carrier/ KiCad-9-Projekt (Schaltplan, Layout)
hardware/production/           Gerber-ZIP, BOM, CPL für JLCPCB
hardware/enclosure/            Gehäuse (STL, 3MF, OpenSCAD-Quelle), optional
firmware/siedle-carrier.yaml   ESPHome-Konfiguration
firmware/secrets.yaml.example  Vorlage für Zugangsdaten
firmware/packages/             Firmware-Pakete inkl. Weboberfläche
firmware/components/           ESPHome-Komponente für den Bus
```

## Firmware aktualisieren

`siedle-carrier.yaml` enthält nur Einstellungen, der Code liegt in `packages/` und `components/siedle_inhome_bus/`.
Ein Update ersetzt diese beiden Ordner, `secrets.yaml` und die Einstellungen in `siedle-carrier.yaml` bleiben erhalten,
Installation per OTA (siehe [docs/firmware.md](docs/firmware.md)).

## Firmware 1.0.0

Benötigt ESPHome 2026.11.0 oder neuer. Was dazugehört, steht in den [Release Notes](docs/release-1.0.md).

## Forken und weiterentwickeln

Dieses Repository wird nicht als offenes Projekt betrieben. Wer es verbessern, an eine andere Anlage anpassen oder
Änderungen veröffentlichen möchte, forkt es und arbeitet im eigenen Fork. Lizenz: Apache-2.0 (`LICENSE`). Die
Herkunft der Bus-Schaltung und der Komponente ([angelnu](https://github.com/angelnu/esphome/tree/master/devices/pcb-siedle-bus)) steht in `NOTICE` und muss erhalten bleiben. Die Dateien in
`hardware/` und `firmware/` sind vollständig, um Platine und Firmware selbst nachzubauen und zu ändern.
