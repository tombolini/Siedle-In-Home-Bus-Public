# Firmware 1.0.0

Benötigt ESPHome 2026.11.0 oder neuer.

## Funktionen

- Weboberfläche mit Verlauf, Diagnose und Einstellungen, dazu Hinweise bei Unterspannung (Brownout) und Home-Assistant-Ausfall.
- Verlauf mit Quelle und Zeit von Türöffnungen und Klingeln; aufeinanderfolgende Öffnen-Befehle werden zusammengefasst.
- Webseite abschaltbar: Das Paket `webserver` auskommentieren, Home Assistant, MQTT, Türöffner und Zähler laufen weiter.
- Optionales Passwort für die Webseite (experimentell): `packages/webserver_auth.yaml` einbinden, `web_username` und
  `web_password` in `secrets.yaml` setzen. Details: [firmware.md](firmware.md#webserver-paket-webserveryaml).
- Einstellbarer **Klingel-Befehl** (experimentell, Anzeige „Klingel-Befehl“): 0 bis 63, dezimal, bleibt nach einem Neustart
  erhalten, Standard 9 (`0x09`). Für Anlagen, deren Türstation anders klingelt (z. B. `0x31`): einmal klingeln, `cmd 0x..` im
  letzten Bustelegramm ablesen, eintragen. Siehe [firmware.md](firmware.md#adressen).

## Zeitserver und DNS

`ntp_server` unter `substitutions` anpassen. Eine numerische Adresse eines lokalen Zeitservers kommt ohne DNS aus; der
Standard `pool.ntp.org` braucht DNS und Internet. MQTT mit Hostnamen braucht ebenfalls Namensauflösung. API und Webseite
sind per IP-Adresse ohne DNS erreichbar.

## Update

Geräte-YAML und `secrets.yaml` behalten. `firmware/packages/` und `firmware/components/siedle_inhome_bus/` ersetzen, mit
ESPHome 2026.11.0 oder neuer prüfen, kompilieren und per OTA installieren.
