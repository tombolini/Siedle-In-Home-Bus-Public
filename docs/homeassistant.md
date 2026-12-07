# Nutzung in Home Assistant

Die Entity-IDs unten gelten, wenn das Gerät so heißt wie in `siedle-carrier.yaml` voreingestellt (`name: siedle-bus`,
`friendly_name: Siedle Bus`). Andere Namen ergeben andere IDs: sie stehen unter *Einstellungen > Geräte & Dienste >
ESPHome > Siedle Bus* oder in den Entwicklerwerkzeugen unter *Zustände*. Alle Entities und ihre Bedeutung:
[firmware.md](firmware.md), Abschnitt „Entities“.

## Entities

| Entity | Zweck |
|---|---|
| `button.siedle_bus_door_opener` | Türöffner. Sendet nur, wenn *Door opener enabled* an ist, höchstens alle 3 s |
| `switch.siedle_bus_door_opener_enabled` | Sperre für alles, was den Türöffner sendet (Button, Schloss, Aktionen, Automatik). Erst einschalten, wenn die Adressen stimmen (Anleitung, Schritt 11) |
| `lock.siedle_bus_entrance_lock` | Schloss. `lock.unlock` und `lock.open` senden denselben Türöffner. Zeigt 5 s lang „Unlocked“, solange der Türsummer läuft, sonst „Locked“ (spiegelt den Summer, es gibt keine Türrückmeldung) |
| `binary_sensor.siedle_bus_doorbell` | 1 s an nach jedem Klingel-Telegramm der Türstation an das eigene Bustelefon |
| `event.siedle_bus_doorbell_ring` | Ein Ereignis pro Klingeln (Typ `door`, oder `other` bei anderer Quelle). Wiederholte Telegramme innerhalb von 5 s zählen als ein Klingeln |
| `select.siedle_bus_auto_open` | Automatisches Öffnen beim Klingeln: `Off`, `Once`, `Party`, `Schedule` |
| `sensor.siedle_bus_last_activity` | Letzte Aktivität lesbar mit Zeit, jede Änderung steht im Logbuch |
| `sensor.siedle_bus_last_opener_result` | Rückmeldung zum Türöffner: deaktiviert, Warteschlange, gesendet, zu schnell, Bus belegt, abgebrochen |

„Gesendet“ heißt nur, dass der ESP32 ein Telegramm auf den Bus gegeben hat. Es gibt keinen Türkontakt, die Firmware
kann also nicht bestätigen, dass die Tür wirklich aufgegangen ist.

## Aktionen

Neben den Entities stellt die Firmware drei Aktionen bereit (Entwicklerwerkzeuge > Aktionen):

```yaml
# Tür öffnen, gleiche Prüfungen wie der Button
action: esphome.siedle_bus_open_door

# Tür öffnen mit Grund (Text, max. 47 Byte). Der Grund steht in "Last activity" (damit im Logbuch),
# im Verlauf der Webseite, im ESPHome-Log und im MQTT-Payload. Leerer Grund = wie open_door.
action: esphome.siedle_bus_open_door_with_reason
data:
  reason: "Paketdienst"

# Beliebiges Telegramm (Werte dezimal, 0x0C = 12). Türöffner-Telegramme werden bei gesperrtem Türöffner abgelehnt.
action: esphome.siedle_bus_send_telegram
```

Beispiel: Skript mit Grund.

```yaml
alias: Tür öffnen für Paketdienst
sequence:
  - action: esphome.siedle_bus_open_door_with_reason
    data:
      reason: "Paketdienst"
```

## Benachrichtigung beim Klingeln

Eines der beiden Beispiele verwenden. Entity-IDs ggf. anpassen.

Bei jedem Klingel-Telegramm:

```yaml
alias: Klingel
triggers:
  - trigger: state
    entity_id: binary_sensor.siedle_bus_doorbell
    to: "on"
actions:
  - action: persistent_notification.create
    data:
      title: Eingang
      message: Es hat an der Haustür geklingelt.
mode: single
```

Pro Klingeln einmal (nutzt die Entprellung der Firmware) und nur für die eigene Türstation:

```yaml
alias: Klingel (Ereignis)
triggers:
  - trigger: state
    entity_id: event.siedle_bus_doorbell_ring
    not_from: [unknown, unavailable]
conditions:
  - condition: template
    value_template: "{{ trigger.to_state is not none and trigger.to_state.attributes.get('event_type') == 'door' }}"
actions:
  - action: notify.notify
    data:
      message: Es hat an der Haustür geklingelt
mode: single
```

### Fertige Blaupause mit Handy-Knöpfen

`docs/homeassistant/blueprints/siedle-doorbell.yaml` ist eine Automations-Blaupause: Benachrichtigung mit den Knöpfen
„Tür öffnen“ und „Treppenhauslicht“, optionalen Ruhezeiten und mehreren Empfängern. Datei nach
`/config/blueprints/automation/siedle/siedle-doorbell.yaml` kopieren, dann unter *Einstellungen > Automatisierungen & Szenen >
Blaupausen* eine Automation daraus anlegen: Klingelereignis (`event.siedle_bus_doorbell_ring`), Türöffner-Taste und
Treppenhauslicht-Taste auswählen und unter „Benachrichtigungsaktionen“ das Handy bzw. eine Gruppe. Die Standardvorlagen
beibehalten, damit die Knöpfe mitgesendet werden. Ohne eigene Automation sendet die Blaupause nichts.
Hat die Anlage kein Treppenhauslicht, ist für die Licht-Taste irgendeine Taste zu wählen (die Firmware-Taste *Light* gibt es nur mit `light.yaml`).

## Dashboard-Karte

`docs/homeassistant/siedle-card.yaml` ist eine fertige Karte aus Bordmitteln (kein HACS): Dashboard bearbeiten >
Karte hinzufügen > Manuell, Inhalt einfügen. Sie zeigt Türöffner, Sperre, letzte Anfrage, Automatik und das Logbuch der
letzten Aktivitäten. Entity-IDs ggf. anpassen.

Beispiel *Last activity*:

```text
18.11. 18:35:23 - Unlock sent - ESP32, reason: Parcel service
18.11. 18:33:35 - Unlock requested - your handset
18.11. 18:33:07 - Doorbell rang - entrance
```

## Automatisches Öffnen

`select.siedle_bus_auto_open` öffnet die Tür 2 s nach dem Klingeln der eigenen Türstation (nicht bei `other`).

| Modus | Verhalten |
|---|---|
| Off | Nie (Standard) |
| Once | Beim nächsten Klingeln einmal öffnen, danach `Off`. Ohne Klingeln nach *Once mode timeout* (Standard 30 min) wieder `Off` |
| Party | Bei jedem Klingeln öffnen, nach *Party mode duration* (Standard 4 Stunden) wieder `Off` |
| Schedule | Bei jedem Klingeln im Zeitfenster *Auto open from* bis *Auto open until* (Standard 08:00 bis 18:00, auch über Mitternacht). Nie ohne gültige Uhrzeit |

Nur aktiv, wenn *Door opener enabled* an ist. `Once` und `Party` stehen nach einem Neustart wieder auf `Off`. Jedes
Öffnen erscheint als Ereignis *Door opened* mit Typ `auto`.

## Ohne Heim-WLAN

Siehe [anleitung.md, Notfall-WLAN](anleitung.md#notfall-wlan-fallback-hotspot): Hotspot „Siedle Bus Fallback“, Webseite `http://192.168.4.1`.

## MQTT statt oder zusätzlich zur API

Siehe [firmware.md](firmware.md), Abschnitt „MQTT“: Topics unter `siedle-bus/…`, Befehle z. B. `siedle-bus/cmd/door_open`.
Jeder mit Schreibrecht auf `siedle-bus/cmd/#` kann die Tür öffnen, solange die Sperre aus ist: Mosquitto nur mit Passwort betreiben.
