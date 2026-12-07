# Anleitung: Bestellung bis Inbetriebnahme

Trägerplatine rev c2, ESP32-DevKitC-32E, Siedle In-Home-Bus (Audio). Keine Lötarbeiten, benötigt wird ein Multimeter.

Getestet an zwei Anlagen: bei mir (Bustelefon BTS 850-02, Bus-Netzgerät BNG 650, Baujahr 2013) läuft die Platine seit etwa zwei
Wochen ohne Probleme, ohne Erwärmung und ohne Brownouts, ein zweiter Nachbau läuft an einer anderen Anlage ebenfalls. Keine Gewähr, Aufbau und
Nutzung auf eigene Verantwortung. Keine Haftung für Schäden an Platine, ESP32, Bustelefon, Bus-Netzgerät, Türstation oder
Hausinstallation, soweit gesetzlich zulässig. Diese Anleitung ist vollständig und in der angegebenen Reihenfolge zu beachten,
bei abweichenden Messwerten nicht fortfahren.

## Ablauf

1. Busspannung messen (Schritt 3), danach bestellen ([bestellung.md](bestellung.md)).
2. Platine prüfen und durchmessen (Schritte 1 und 2).
3. Firmware auf das lose DevKitC flashen, in Home Assistant einbinden (Schritte 4 und 5).
4. Platine parallel zum Bustelefon anschließen, Supercap einschrauben, 3,3 V prüfen, DevKitC aufstecken (Schritte 6 bis 9).
5. Erster Start, Adressen lernen, Senden testen (Schritte 10 bis 12).

## Regeln

1. USB und Bus nie gleichzeitig. USB nur bei losem DevKitC (nicht auf der Platine). Auf der Platine nur Update per WLAN (OTA).
2. Supercap: Plus an „+“. Bei Verpolung wird er zerstört. Mit aufgestecktem DevKitC nie ohne Supercap betreiben.
3. Am Bus nur Spannung messen (Multimeter auf V⎓). Strommessung an Ta/Tb schließt den Bus kurz.
4. Sofort abklemmen, wenn das Bustelefon nicht mehr funktioniert, ein Bauteil heiß wird oder J4 über 3,6 V zeigt.

## Benötigt

- 2 bestückte Platinen (JLCPCB, Dateien in `hardware/production/`), ESP32-DevKitC-32E (WROOM), Supercap 1 bis 1,5 F,
  5,5 V oder mehr, mit zwei Drähten (Details: [bestellung.md](bestellung.md))
- Multimeter (V⎓, Ω, Durchgang), kleiner Schlitzschraubendreher für die Schraubklemmen
- Micro-USB-Datenkabel
- ca. 1 m zweiadriger Draht (Klingel- oder Installationsdraht), ggf. zwei Wago-221-Klemmen
- ESPHome ab Version 2026.11.0, entweder als Add-on „ESPHome Device Builder“ in Home Assistant oder eigenständig auf einem
  beliebigen Rechner (Docker oder `pip install esphome`). Home Assistant ist nicht nötig: Die Platine läuft auch mit MQTT
  oder nur mit der eigenen Webseite (Schritt 4, Punkt 3).

## Phase A: Prüfung ohne Spannung

### Schritt 1: Sichtprüfung

Bilder: [Oberseite](img/pcb-top.png), [Unterseite](img/pcb-bottom.png), [3D-Ansicht](img/carrier-3d-persp.jpg),
[Schaltplan](img/schaltplan.png). Lage der Bauteile (Ansicht von oben, Antennenende oben):

![Bauteile](img/bauteile.png)

| Bauteil | Funktion | Lage |
|---|---|---|
| J1 | Schraubklemme Bus: links Tb(−), rechts Ta(+) | links unten |
| J4 | Schraubklemme Supercap: links „+“, rechts „−“ | unten Mitte |
| J2, J3 | Buchsenleisten für das DevKitC, je 19 Kontakte. Pin 1 ist die eckige Buchse oben: J2 Pin 1 = 3V3, J3 Pin 1 = GND | links, rechts |
| U1 | Spannungsregler LM5166 (kleiner Chip mit gelber Fläche) | Mitte rechts |
| L1 | Spule des Reglers (zwei große graue Pads) | Mitte |
| C3 | Elko 220 µF | rechts unten |
| D1, D2 | Dioden am Busanschluss | unten Mitte |
| D3 | Schutzdiode (TVS) | unten Mitte |
| R19 | 0-Ω-Brücke zwischen Supercap und 3V3 | links der Mitte, rechts von J2 Pin 9/10 |
| Q1 bis Q5, R11, R12 | Gyrator, Empfangs- und Sendestufe | links und rechts der Mitte |

Zu prüfen:

- Buchsenleisten stehen gerade, es fehlt kein Bauteil, nichts sitzt schief.
- Lötstellen von Klemmen und Buchsenleisten (Unterseite) glänzend und rund, keine Lötbrücken.

Bei fehlenden, abgebrochenen oder verbrückten Bauteilen die Platine nicht verwenden.

### Schritt 2: Durchmessen

Platine stromlos: kein Supercap, kein DevKitC, kein Bus. Multimeter auf Widerstand (Ω), bei C und D auf Durchgang.
Die Messspitzen an die Schraubenköpfe halten bzw. vorsichtig in die Buchsen stecken.

![Messpunkte](img/messpunkte.png)

| | Messung | Erwartung |
|---|---|---|
| A | J4 „+“ (rot) gegen J4 „−“ (schwarz), Ω | je nach Messgerät 1,5 bis 80 kΩ, Wert steigt langsam |
| B | J2 Pin 1 = 3V3 (rot) gegen J3 Pin 1 = GND (schwarz), Ω | je nach Messgerät 1,5 bis 80 kΩ, Wert steigt langsam |
| C | J4 „+“ (rot) gegen J2 Pin 1 (schwarz), Durchgang | Durchgang (0-Ω-Brücke R19) |
| D | J1 Tb(−) (rot) gegen J4 „−“ (schwarz), Durchgang | Durchgang (Tb(−) ist Masse) |

An einer gelieferten Platine: A und B je nach Messgerät etwa 1,5 bis 80 kΩ, der Wert steigt langsam (Kondensatoren laden),
C und D 0 Ω. Unter 1 kΩ abbrechen, die Platine nicht verwenden.

An zwei Platinen wurden unterschiedliche Werte gemessen: etwa 2,2 kΩ mit einem Multimeter, das mit höherer Spannung misst
(vermutlich schaltet es die Transistoren Q2 und Q3 durch), und bis etwa 74 kΩ mit einem Gerät mit niedriger Messspannung.
Die Ursache ist eine Vermutung und nicht nachgemessen. Wichtig ist nur: nicht unter 1 kΩ.

### Schritt 3: Busspannung und Polarität

Nur Spannung messen, nie Strom.

1. Multimeter auf Gleichspannung V⎓, Bereich 200 V oder automatisch.
2. An den Klemmen Ta und Tb des Bustelefons messen (Gerät nach Siedle-Montageanleitung abnehmen), Hörer aufgelegt.
   Rote Spitze an Ta, schwarze an Tb.

| Anzeige | Bedeutung |
|---|---|
| 18 V oder mehr, positiv | Ta ist Plus. Referenzanlage: 28 bis 31 V, schwankend |
| negativ | Adern vertauscht beschriftet. Die Ader an der schwarzen Spitze ist Plus und wird später an „Ta(+)“ angeschlossen |
| unter 18 V | Platine nicht verwendbar. Der Regler startet erst ab ca. 13,4 V hinter den Dioden, die Empfangsstufe benötigt über 15,9 V |

## Phase B: Firmware, DevKitC noch lose

### Schritt 4: ESPHome vorbereiten und flashen

1. ESPHome auf 2026.11.0 oder neuer bringen (Device Builder in Home Assistant aktualisieren oder eigenständiges ESPHome
   installieren; ältere Versionen sind nicht getestet).
2. Dateien aus diesem Paket in den ESPHome-Ordner kopieren (in Home Assistant `/config/esphome/`, z. B. über Samba oder
   Studio Code Server; eigenständig ein beliebiger Ordner):

```text
/config/esphome/
├── siedle-carrier.yaml          aus firmware/
├── secrets.yaml                 meist vorhanden, Einträge ergänzen
├── packages/                    ganzer Ordner aus firmware/packages/
└── components/
    └── siedle_inhome_bus/       ganzer Ordner aus firmware/components/
```

3. Anbindung: Die Standardkonfiguration nutzt nur die ESPHome-Integration (native API). Das Gerät
   erscheint in Home Assistant automatisch, ein MQTT-Broker und `mqtt_*`-Einträge sind nicht erforderlich. MQTT ist
   optional (z. B. für Node-RED bei vorhandenem Broker):

   | Gewünscht | `siedle-carrier.yaml`, Abschnitt `packages:` |
   |---|---|
   | nur ESPHome-Integration (Standard) | `homeassistant:` aktiv, `mqtt:` auskommentiert |
   | nur MQTT | `homeassistant:` auskommentieren, `mqtt:` aktivieren, `mqtt_*` in den Secrets setzen |
   | beides | beide aktiv, zusätzlich `mqtt_discovery: "false"` (sonst alle Entities doppelt) |
   | ohne Home Assistant und ohne MQTT | `homeassistant:` und `mqtt:` auskommentiert, Bedienung nur über die Webseite |

   MQTT-Topics: [firmware.md](firmware.md), Abschnitt „MQTT“.

   Die Webseite (`webserver:`) ist ebenfalls ein Paket: Wer sie nicht braucht, kommentiert die Zeile aus, Home Assistant und
   MQTT laufen unverändert weiter. Mit `webserver_auth:` (und `web_username`/`web_password` in den Secrets) wird sie mit einem
   Passwort geschützt. Einzelheiten: [firmware.md, Abschnitt Webserver](firmware.md#webserver-paket-webserveryaml).
4. Im Device Builder oben rechts „Secrets“ öffnen und ergänzen (Vorlage: `firmware/secrets.yaml.example`).
   Vorhandene Einträge gleichen Namens werden weiterverwendet.

```yaml
wifi_ssid: "Name-des-WLAN"
wifi_password: "WLAN-Passwort"
api_encryption_key: "..."        # erzeugen: openssl rand -base64 32
ota_password: "ein-langes-passwort"
fallback_ap_password: "mind-8-zeichen"   # Passwort des Notfall-WLAN, frei wählbar
# nur mit MQTT:
mqtt_broker: "IP-des-Mosquitto-Servers"
mqtt_username: "siedle"
mqtt_password: "..."
```

5. Auf der Karte „siedle-bus“ im Menü „Validate“ wählen (eigenständig: `esphome config siedle-carrier.yaml`). Es dürfen keine Fehler erscheinen. Eine Warnung zur
   Standard-Authentifizierung des Webservers (`basic`) ist erwartet.
6. DevKitC-32E per Micro-USB-Kabel anschließen, „Install“ wählen: „Plug into this computer“ (Chrome oder Edge, Home
   Assistant über HTTPS geöffnet) oder „Plug into the computer running ESPHome Device Builder“ (USB am Home-Assistant-Server). Eigenständig:
   `esphome run siedle-carrier.yaml`.
   Der erste Build dauert mehrere Minuten.

Erwartetes Log: Start, nach ca. 30 s „Charge delay finished, enabling WiFi“, danach WLAN-Verbindung. Die Wartezeit ist
beabsichtigt (der Supercap soll sich zuerst laden) und gilt auch am USB.

Fehlerfälle:

- „Failed to connect“: BOOT gedrückt halten, kurz EN drücken, BOOT loslassen, erneut installieren.
- Kein Gerät sichtbar: anderes Kabel (viele sind reine Ladekabel). Unter Windows ggf. den CP210x-Treiber von Silicon Labs installieren.

### Schritt 5: Einbinden in Home Assistant

Ohne Home Assistant diesen Schritt überspringen und nur Punkt 4 (Webseite) und 6 ausführen. Mit MQTT siehe [firmware.md](firmware.md), Abschnitt „MQTT“.

1. DevKitC bleibt am USB. Unter „Einstellungen > Geräte & Dienste“ erscheint „Siedle Bus“. Konfigurieren, `api_encryption_key`
   aus den Secrets eingeben. (Mit nur MQTT erscheint das Gerät in der MQTT-Integration.)
2. Entitäten prüfen: *Doorbell*, *Doorbell ring*, *Door opener*, *Door opener enabled*, *Auto open*, *Entrance lock*,
   Diagnose-Zähler. Einige Diagnose-Entitäten (z. B. *Learn addresses*, *Last bus telegram*) sind in Home Assistant
   standardmäßig deaktiviert und lassen sich in den Entitäts-Einstellungen aktivieren. Auf der Geräte-Webseite sind sie immer sichtbar.
3. *Door opener enabled* ausschalten, bis die Adressen (Schritt 11) stimmen.
4. Webseite prüfen: `http://siedle-bus.local` oder die IP-Adresse des Geräts. Die Seite ist deutsch und ohne Anmeldung
   erreichbar (jeder im Heimnetz kann sie bedienen). Optional gibt es ein Passwort oder den Betrieb ganz ohne Webseite,
   siehe [firmware.md, Webserver](firmware.md#webserver-paket-webserveryaml).
5. Optional: Notfall-WLAN testen, siehe [Notfall-WLAN](#notfall-wlan-fallback-hotspot).
6. USB abziehen.

Am losen DevKitC sind unsinnige Werte in *Last bus telegram* und steigende *Bus receive errors* normal (die Bus-Eingänge
GPIO16/17 sind offen). Es wird nur ein DevKitC geflasht, das zweite dient als Reserve. Für ein zweites Bustelefon vorher
in der YAML `name` und `friendly_name` ändern, sonst kollidieren beide Geräte in Home Assistant.

## Phase C: Montage am Bus

### Schritt 6: Busleitung an J1

Die Platine liegt parallel zum Bustelefon an denselben zwei Adern: Ta an die rechte Klemme „Ta(+)“, Tb an die linke „Tb(−)“.

1. Montageort: nahe am Bustelefon, in einer Kunststoffdose (eine Metalldose schirmt das WLAN ab).
2. Wenn bekannt, die Sicherung des Bus-Netzgeräts ausschalten. Der Bus führt Kleinspannung, Ta und Tb dürfen sich nicht berühren.
3. Zweiadrigen Draht verwenden, Enden ca. 6 mm abisolieren.
4. An J1: die Plus-Ader (Schritt 3) an Ta(+), die andere an Tb(−). Schrauben festziehen, an jedem Draht ziehen.
5. Die anderen Enden zusammen mit den vorhandenen Adern an Ta und Tb des Bustelefons klemmen. Passt kein zweiter Draht
   in die Siedle-Klemme, je Ader eine Wago-221 verwenden.

Noch kein DevKitC aufstecken und keinen Supercap einschrauben. Bei vertauschtem Anschluss sperrt D1, die Platine erhält
keinen Strom und kann umgeklemmt werden.

### Schritt 7: Supercap in J4

1. Bus ist getrennt (Netzgerät aus oder Ta-Ader an J1 gelöst).
2. Minuspol am Supercap: Streifen mit „−“ auf der Hülle.
3. Plus-Draht in die linke Klemme „+“ (Dreieck darüber), Minus-Draht in die rechte Klemme „−“.
4. Schrauben festziehen, an jedem Draht ziehen. Die Drähte dürfen keine anderen Bauteile berühren.
5. Polarität kontrollieren (Foto), bevor es weitergeht.

### Schritt 8: Vortest 3,3 V (ohne DevKitC, Supercap als Last)

Ohne Last ist der Test nicht aussagekräftig: Die Diode D4 speist im Leerlauf ca. 2 mA vom Bus in die 3,3-V-Schiene, der
Regler kann diesen Strom nicht aufnehmen, die Spannung steigt Richtung 5 V (gemessen 4,7 bis 5,3 V). Das ist kein Defekt.

1. Multimeter auf V⎓, Bereich 20 V. Rot an „+“ von J4, schwarz an „−“.
2. Bus anschließen. J4 steigt während des Ladens und bleibt bei ca. 3,3 bis 3,45 V stehen. Das kann etwas dauern.
3. Zur Kontrolle an J1 messen: ungefähr die Busspannung aus Schritt 3.
4. Bus trennen. Den Supercap nicht länger ohne DevKitC am Bus lassen (Spannung kriecht Richtung 5 V).

| J4 | Maßnahme |
|---|---|
| 3,25 bis 3,45 V | Regler in Ordnung, weiter |
| über 3,6 V | Bus sofort trennen, kein DevKitC aufstecken (ESP32 verträgt max. 3,6 V) |
| 0 V | Ta/Tb vertauscht oder Busspannung zu niedrig |
| 0 bis 3,2 V | Bus trennen, länger warten. Steigt die Spannung nicht: Platine nicht weiter betreiben |

### Schritt 9: DevKitC aufstecken

1. Bus getrennt, kein USB-Kabel.
2. Das Modul mit der Antenne zeigt nach oben zur Aufschrift „DevKitC antenna end“, die USB-Buchse zu den Schraubklemmen.
3. Kontrolle am Aufdruck des DevKitC: 3V3 oben links an der eckigen Buchse von J2, GND oben rechts an der eckigen Buchse von J3.
4. Alle 19 Stifte je Seite sitzen in einer Buchse, keiner steht über. Gleichmäßig eindrücken.

Bei um 180° verdrehtem DevKitC liegen 3,3 V an falschen Pins. Vor dem Einschalten zweimal prüfen.

## Phase D: Inbetriebnahme

### Schritt 10: Erster Start

1. Bus anschließen. Die rote LED am DevKitC bleibt bei Versorgung über den 3V3-Pin normalerweise aus (sie zeigt die USB-/5-V-Versorgung an).
2. J4 steigt beim Laden des Supercaps bis ca. 3,3 V.
3. Nach ca. 30 s schaltet das WLAN ein, „Siedle Bus“ wird in Home Assistant online.
4. Ist das Gerät nach ca. 1 Minute nicht im WLAN: einmal EN am DevKitC drücken. Beim ersten Einschalten steigen die 3,3 V
   über den Supercap nur langsam, und das DevKitC hat keinen Reset-Baustein für diesen Fall.
5. Die ersten Minuten beobachten. Bauteile dürfen handwarm werden, nicht heiß.
6. Test: an der Haustür klingeln lassen. Das Bustelefon muss klingeln, Sprechen und Türöffner am Hörer müssen wie zuvor funktionieren.

Sofort abklemmen bei: Bustelefon klingelt nicht mehr oder verhält sich anders, Bauteil heiß oder Geruch, J4 über 3,6 V.

Diagnose: *Brownout resets* (Neustarts durch zu niedrige Versorgung) darf im Betrieb nicht steigen. Beim absichtlichen
Abklemmen kann ein Brownout entstehen; danach den Zähler mit *Reset brownout counter* löschen und beobachten.

### Schritt 11: Adressen und Klingel

Die Startadressen (0x02 Türstation, 0x08 Bustelefon) sind Beispielwerte aus dem Originalprojekt. Andere Anlagen können
andere Adressen haben. Die Firmware lernt sie ohne erneutes Flashen.

1. Schalter *Learn addresses* einschalten (Home Assistant oder Webseite).
2. Innerhalb von 2 Minuten an der eigenen Haustür klingeln.
3. Der Schalter geht selbst aus, *Door station address* und *Handset address* zeigen die gelernten Werte (bleiben nach Neustarts erhalten).
4. Erneut klingeln: *Doorbell* ist 1 s an, *Doorbell ring* meldet ein Ereignis vom Typ `door`.

Bleibt *Doorbell* trotz Klingeln aus, obwohl *Last bus telegram* sich ändert: Manche Anlagen klingeln mit einem anderen Befehl
als `0x09` (eine Anlage von 2022 sendet `0x31`). Dann einmal klingeln, in *Last bus telegram* den Wert hinter `cmd` ablesen
(auf der Webseite unter „Diagnose“, Zeile unter der Tabelle) und in *Ring command* (Webseite: „Klingel-Befehl“, Abschnitt
„Busadressen“) **dezimal** eintragen (`0x09` = 9, `0x31` = 49). Danach noch einmal klingeln.
Mehr dazu: [firmware.md, Adressen](firmware.md#adressen).

In Mehrfamilienhäusern kann in den 2 Minuten ein Nachbar klingeln und dessen Adresse gelernt werden. Kontrolle über den Sensor *Last bus telegram*:

1. An der Haustür klingeln. Anzeige z. B. `ring 0x02 -> 0x08 (cmd 0x09 …)`: erste Zahl = Türstation, zweite = Bustelefon.
2. Am Bustelefon den Türöffner drücken: erwartet `door_open 0x08 -> 0x02` (umgekehrte Richtung). Das bestätigt beide Werte.
3. Bei Abweichung die Werte in *Door station address* und *Handset address* eintragen (dezimal, 0x0C = 12).

### Schritt 12: Senden testen

1. *Test ring wohnung* ist standardmäßig deaktiviert. Aktivieren und auslösen: Das eigene Bustelefon klingelt (Senden geprüft, ohne dass eine Tür öffnet).
2. *Door opener enabled* einschalten, *Door opener* auslösen (jemand an der Tür): Der Türsummer geht.
3. *Light* schaltet das Treppenhauslicht, nur mit eingebundenem Paket `light.yaml` und wenn die Anlage dies unterstützt.
4. 24 Stunden beobachten: *Brownout resets* bleibt 0, *Bus send errors* und *Bus receive errors* bleiben klein.

## Nutzung in Home Assistant

Beispiele: [homeassistant.md](homeassistant.md). Übersicht:

- Türöffnen: Button *Door opener* (`button.siedle_bus_door_opener`) oder Schloss *Entrance lock*
  (`lock.siedle_bus_entrance_lock`, Aktion `lock.unlock` oder `lock.open`). Gesendet wird nur bei aktivem *Door opener enabled*, höchstens alle 3 s.
- Türöffnen mit Grund: Aktion `esphome.siedle_bus_open_door_with_reason` mit `reason: "Paketdienst"`. Der Grund erscheint in
  *Last activity* (damit im Logbuch), im Verlauf der Webseite und im Log.
- Klingel: *Doorbell ring* (Event, Typ `door`) je Klingeln, *Doorbell* ist 1 s lang an.
- Automatisches Öffnen: *Auto open* mit `Off`, `Once`, `Party`, `Schedule`. Erst verwenden, wenn der Türöffner zuverlässig funktioniert.

## Notfall-WLAN (Fallback-Hotspot)

Erreicht das Gerät sein Heim-WLAN 2 Minuten lang nicht (nach dem Start oder später), öffnet es ein eigenes WLAN:

| | |
|---|---|
| Name | „Siedle Bus Fallback“ (Gerätename + „Fallback“) |
| Passwort | Wert von `fallback_ap_password` in `secrets.yaml` (mindestens 8 Zeichen, frei wählbar, kein Standardwert) |
| Webseite | `http://192.168.4.1` (öffnet sich am Handy meist selbst als Anmeldefenster) |

Die Webseite zeigt alle Werte und lässt sich bedienen. Türöffnen über den Hotspot ist gesperrt, solange der Schalter
*Door opener via hotspot* aus ist (Standard). Neue WLAN-Daten werden unter `http://192.168.4.1/wifi` eingetragen (Link auch auf der
Webseite unter „Notfall-WLAN“). Das Gerät versucht alle 30 s, das Heim-WLAN zu erreichen, und schließt den Hotspot bei Erfolg.
Das Haustelefon arbeitet unabhängig von der Platine.

Test: DevKitC an ein USB-Netzteil außerhalb der WLAN-Reichweite (oder WLAN kurz abschalten). Nach ca. 2,5 min
(30 s Ladeverzögerung plus 2 min) erscheint das WLAN.

## Updates

Immer per OTA, siehe [firmware.md](firmware.md), Abschnitt „Firmware später aktualisieren“. Funktioniert OTA nicht mehr:
Bus trennen, DevKitC von der Platine abziehen, dann per USB flashen.

## Fehlersuche

| Symptom | Ursache | Maßnahme |
|---|---|---|
| J4 bleibt bei 0 V | Ta/Tb vertauscht, Schraube lose, Busspannung zu niedrig | Umklemmen, Zugprobe an den Drähten, an J1 messen |
| J4 über 3,6 V | Reglerfehler, oder Leerlauf mit Supercap (Schritt 8) | Bus sofort trennen, DevKitC abziehen |
| Gerät in Home Assistant nicht online | Langsamer Anstieg der 3,3 V beim ersten Start, Ladeverzögerung (30 s, nach Brownout 60 s), WLAN zu schwach | Nach ca. 1 min EN am DevKitC drücken. Nach 2 min ohne WLAN öffnet sich der [Notfall-WLAN-Zugang](#notfall-wlan-fallback-hotspot) |
| *Brownout resets* steigt | Bus liefert zu wenig Strom | Nicht weiter betreiben, Busspannung prüfen |
| *Last bus telegram* ändert sich beim Klingeln nicht | Empfang gestört | ESPHome-Log beim Klingeln mitschneiden, *Bus receive errors* beobachten |
| Telegramm kommt an, *Doorbell* bleibt aus | Adressen falsch oder anderer Klingel-Befehl | Schritt 11 wiederholen. Geht stattdessen *Other ring* an, stimmt nur die Türstations-Adresse nicht. Steht in *Last bus telegram* beim Klingeln ein anderer Befehl als `0x09`: *Ring command* anpassen (Schritt 11) |
| Türöffner tut nichts | Sperre aus, Adressen falsch | *Door opener enabled* prüfen, Log zeigt „Door opener is disabled“; mind. 3 s zwischen zwei Öffnungen; *Bus send errors* prüfen |
| Bustelefon klingelt nicht mehr | Platine belastet den Bus | Sofort abklemmen |
| Flashen schlägt fehl | Ladekabel, Treiber, Boot-Modus | Datenkabel, CP210x-Treiber, BOOT halten und EN drücken |
