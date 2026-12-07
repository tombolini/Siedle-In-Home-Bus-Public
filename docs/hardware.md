# Hardware: Aufbau und Entwurfsentscheidungen (Trägerplatine rev c2)

Platine 32 x 75 mm, 2 Lagen, 1,6 mm, nur Oberseite bestückt (SMD plus zwei Schraubklemmen und zwei
Buchsenleisten). Der ESP32 sitzt nicht auf der Platine, sondern ein fertiges **Espressif
ESP32-DevKitC-32E** wird von oben in die Buchsenleisten J2/J3 gesteckt.
Die Bus-Seite stammt vom Projekt [angelnu/esphome `pcb-siedle-bus`](https://github.com/angelnu/esphome/tree/master/devices/pcb-siedle-bus)
(Apache-2.0, siehe `NOTICE`). Hier wurde sie mit Korrekturen für Fertigung bei JLCPCB und für das DevKitC übernommen.

![Oberseite](img/pcb-top.png)

![Schaltplan](img/schaltplan.png)

Der Schaltplan oben ist eine vereinfachte Zeichnung zum Lesen. Das KiCad-Projekt liegt in
`hardware/kicad/siedle-carrier/` (KiCad 9, Schaltplan `.kicad_sch`, Layout `.kicad_pcb`).

## Warum diese Variante

- ESP32-Module (WROOM, C3-MINI) sind bei JLCPCB als "Standard Only" markiert. Mit Modul auf
  der Platine wäre nur die teure Standard-Bestückung möglich (Einrichtung 25,56 $, Schablone
  8,21 $, Halterungen 16,42 $, 1,53 $ pro Bauteilsorte).
- Ohne Modul geht Economic: Einrichtung 8,18 $, Schablone 1,53 $, 3,07 $ pro "Extended"-Bauteilsorte,
  "Basic"-Bauteile ohne Zusatzgebühr. Quelle: [JLCPCB Preisliste](https://jlcpcb.com/help/article/pcb-assembly-price).
- Gleicher ESP32-Chip und gleiche Pins (GPIO16/17/13/14) wie das getestete Original von angelnu,
  die Firmware bleibt gleich (nur 4 MB statt 8 MB Flash).
- Flashen direkt über USB am DevKitC, kein USB-Seriell-Adapter nötig.


## Blöcke im Schaltplan

| Block | Bauteile | Aufgabe |
|---|---|---|
| 1 Busanschluss + Schutz | J1, D1, D3 | Schraubklemme Ta(+)/Tb(−). D1 (M7) lässt nur die richtige Polarität durch, vertauschte Adern schaden nicht. D3 (SMF33A, 33-V-Suppressordiode) begrenzt Spannungsspitzen. |
| 2 Gyrator | Q1, R2, R3, R4, C1, D2 | Entnimmt dem Bus die Versorgung, ohne die Bus-Signale (Telegramme) zu bedämpfen. Übernommen vom Original. |
| 3 Spannungsregler | U1 LM5166, L1, R17/R18, C3 bis C7, C12, C13, R20 bis R22 | Wandelt die Busspannung (laut Messung 28 bis 31 V im Ruhezustand) auf 3,35 V. Unterspannungsabschaltung über R20 bis R22. |
| 4 Supercap | J4, R19 (0-Ω-Brücke) | Schraubklemme für einen separat beschafften Supercap, direkt an 3,3 V. Puffert Stromspitzen. |
| 5 Empfangen | Q2, Q3, R1, R5 bis R9, D4, C11 | Zwei Signale für den ESP32: GPIO16 „CARRIER“ wird High, wenn der Bus unter ca. 16 V fällt (Bus belegt), GPIO17 „RX“ wird High, wenn der Bus unter ca. 5,3 V fällt (Datenbit). D4 klemmt die Basis von Q3 (der Emitter-Basis-Grenzwert des BC807 beträgt 5 V). |
| 6 Senden | Q4, Q5, R11, R12, R15, R16 | GPIO13 „LOAD“ legt R11 (200 Ω) an den Bus („belegt“), GPIO14 „TX“ legt zusätzlich R12 (10 Ω) für jedes 0-Bit an den Bus. |
| 7 DevKitC | J2, J3 | Versorgung über den 3V3-Pin, Pins GPIO16/17/13/14 wie beim Original. |

Pinbelegung zum DevKitC: GPIO16 = J3 Pin 12, GPIO17 = J3 Pin 11, GPIO13 = J2 Pin 15, GPIO14 = J2 Pin 12,
3V3 = J2 Pin 1, GND = J2 Pin 14 sowie J3 Pin 1 und 7.

## Bauteile im Detail

### Regler LM5166 (U1)

- PFM-Betrieb (RT an GND), Spitzenstrom 1,25 A (ILIM an GND), max. 500 mA Ausgang,
  interner Softstart 0,9 ms (SS offen). Werte aus dem [TI-Datenblatt](https://www.ti.com/lit/ds/symlink/lm5166.pdf).
- Ausgang 1,223 V x (1 + 47k/27k) = 3,35 V. Das DevKitC wird über seinen 3V3-Pin versorgt, das ist
  laut Espressif eine zulässige Versorgung ("nur eine Versorgung gleichzeitig").
- Spule Sunlord SWPA6045S220MT: 22 µH, Sättigung 2,2 A, 89 mΩ. Liegt über 1,25 A plus Überschwingen durch die
  Abschaltverzögerung von 80 ns, auch bei 53 V (Klemmspannung von D3).
- Eingang bis 65 V (abs. max. 68 V) statt 28 V beim MP1584.

### Unterspannungsabschaltung (R20, R21, R22)

Der Bus liefert laut Original-README 27 V und für Teilnehmer etwa 15 mA. Ein Schaltregler zieht
konstante Leistung: Will er mehr, als der Bus liefert (beim Laden des Supercaps immer), sinkt die
Busspannung. Ohne Abschaltung läuft der Regler bis zu seiner internen Grenze von ca. 2,5 V weiter
und hält den Bus für die ganze Ladezeit auf wenigen Volt. Das Original mit MP1584 verhält sich genauso.

Mit R20/R21/R22 startet U1 erst bei VIN = 1,22 V x (1 + 220k/22k) = **13,4 V** (Toleranz 12,8 bis 14,0 V)
und schaltet bei 1,144 V x (1 + 220k/25,3k) = **11,1 V** (10,8 bis 11,4 V) ab. Formeln und Beschaltung
(HYS-Transistor schließt R22 unterhalb der Schwelle kurz) nach TI-Datenblatt, Abschnitt 7.3.6.
Zwischen VIN und Bus liegen D1, Gyrator und D2 mit ca. 3 bis 5 V Abfall. Folgen:

- Die Busspannung sinkt durch diese Platine nicht unter ca. 14 bis 16 V. Die Platine zieht beim Laden
  in Paketen nur so viel, wie der Bus oberhalb dieser Spannung hergibt. Bei einem strombegrenzten Bus
  lädt der Supercap dadurch auch schneller, weil die Leistung bei höherer Spannung entnommen wird.
- Voraussetzung: Busspannung im Ruhezustand über ca. 18 V. Die Empfangsstufe des Originals braucht
  ohnehin mehr als 15,9 V (Q2 erkennt darunter "Bus belegt").

### Supercap (an J4)

JLCPCB bestückt keine Supercaps mehr. Die Platine hat deshalb an der Stelle die Schraubklemme J4,
der Supercap wird separat gekauft und eingeschraubt. Bus-Seite, Regler und Firmware sind davon nicht betroffen.

- **Beschaffung:** Supercap ("Goldcap", "Doppelschichtkondensator") **5,5 V, 1 F bis 1,5 F, mit zwei Drähten**
  (radial, stehend oder Münzform mit Lötfahnen/Drähten). Mindestens 5 V Nennspannung, an J4 liegen 3,35 V.
  Die Drähte müssen in eine 5-mm-Schraubklemme passen (bis ca. 1,5 mm² bzw. 1 mm Durchmesser problemlos).
  Beispiele: Eaton PHV-5R4V155-R (1,5 F, 5,4 V, ESR 0,16 Ω, Mouser 504-PHV-5R4V155-R, Farnell 2148512).
  Der niedrige ESR puffert auch die WLAN-Spitzen. Die Drähte haben 11,8 mm Abstand und werden zum
  Einschrauben in J4 (5 mm) zueinander gebogen. Plus/Minus wie am Bauteil markiert.
  Gleichwertig und mit 4,7 mm Drahtabstand direkt passend: Vinatech HY-CAP VEC6R0155QGI (1,5 F, 6 V,
  ESR 145 mΩ), Reichelt Art.-Nr. 195674, 8,99 € (Stand 2026-10-23).
- **Polarität:** Plus an die Klemme mit "+" im Druck (Seite mit dem Dreieck, links), Minus an "-".
  Der Minuspol ist am Bauteil mit einem Streifen oder "−" markiert. **Verpolt wird der Supercap
  zerstört.**
- **Ohne Supercap nicht betreiben.** Er überbrückt die Zeit, in der das WLAN mehr Strom braucht,
  als der Bus liefert.
- Münz-Supercaps haben einen ESR von ca. 10 bis 15 Ω. Sie puffern nur langsame Stromdefizite von
  einigen 10 mA, nicht die WLAN-Sendespitzen. Diese liefern U1 aus C3 und C5 bis C7. Ein Typ mit
  niedrigerem ESR schadet nicht. Das Original nutzte einen vergleichbaren 1-F-Münz-Supercap.
- Ladestrom: Durch den ESR begrenzt sich der Strom selbst auf höchstens (3,35 V − Zellspannung) / ESR.

### Sendewiderstände R11, R12

Die Firmware hält beim Senden R11 (200 Ω) für ein Telegramm (32 Bit x 2 ms = 64 ms) an den Bus,
Q4 schaltet R12 (10 Ω) für jedes 0-Bit dazu. Der Bus ist weich: Mit 200 Ω muss er unter 15,9 V fallen
(sonst erkennen andere Teilnehmer den Start nicht), mit 10 Ω unter 5,3 V. Daraus folgt:

- R11: unter 15,9² / 200 = 1,26 W für 64 ms, auch dauerhaft (Firmware-Fehler) nur knapp über 1 W.
- R12: unter 5,3² / 10 = 2,8 W für höchstens 64 ms. Ein 1-W-2512-Dickschichtwiderstand übersteht das.

## Offene Punkte und Risiken

- **Praxisstand:** Die Bus-Seite ist das am Original getestete Design mit Korrekturen. Regler,
  Unterspannungsabschaltung und Trägerplatine wurden gebaut und am Bus eines BTS 850-02 in Betrieb
  genommen (November 2026); sie funktionierte dort. Das ist ein einzelner Aufbau,
  Langzeitverhalten und andere Anlagen sind nicht geprüft.
- **Busspannung:** Bei der Inbetriebnahme gemessen: 28 bis 31 V im Ruhezustand (schwankend). Liegt sie im Ruhezustand unter ca. 18 V, startet U1 nicht. Deshalb vor der Bestellung messen (siehe Anleitung, Schritt 3).
- **Leerlauftest des Reglers:** D4 (Kathode an 3,3 V, Anode am RX-Signal) lässt im Leerlauf etwa 2 mA vom Bus in die
  3,3-V-Schiene fließen. Der Regler kann diesen Strom nicht aufnehmen, die Schiene steigt ohne Last Richtung 5 V
  (gemessen 4,7 bis 5,3 V). Die 3,3 V lassen sich deshalb nur mit Last prüfen (siehe Anleitung, Schritt 7).
  Den Supercap nie ohne aufgestecktes DevKitC dauerhaft am Bus lassen.
- **Q4/Q5 mit 3,3 V Gate:** IRLML0060 hat V_GS(th) max. 2,5 V, R_DS(on) ist ab 4,5 V spezifiziert, die
  Ausgangskennlinie im Datenblatt beginnt bei 2,8 V. In Reihe mit 10 Ω bzw. 200 Ω reichen einige 100 mΩ.
  Gleiche Reserve wie beim IRLML0030 des Originals (2,3 V).
- **Polarität Supercap:** Wird beim Einschrauben festgelegt, Plus an "+" (siehe oben).
- **Ruhestrom DevKitC:** rote Betriebs-LED mit 2 kΩ (ca. 0,7 mA an 3,3 V). Ob USB-Chip CP2102N und
  Regler AMS1117 bei Versorgung über den 3V3-Pin zusätzlich Strom ziehen, ließ sich aus dem
  Espressif-Schaltplan nicht ablesen.
- **D1/D2 (M7)** sind langsame Dioden statt der schnellen US2MA. Sie führen nur gleichgerichteten
  Busstrom, ein Unterschied wird nicht erwartet.
- **Drehwinkel in der CPL** in der JLCPCB-Vorschau prüfen (siehe oben).
- **Langsamer Anstieg der 3,3 V:** Das DevKitC hängt direkt am Supercap, beim ersten Einschalten steigt
  die Spannung über viele Sekunden. Espressif empfiehlt bei langsamem Anstieg einen Reset-Baustein an EN,
  das DevKitC hat nur das RC-Glied (10 kΩ/1 µF). Falls das DevKitC nach dem Laden (ca. 1 min) nicht im WLAN
  erscheint: einmal den EN-Taster auf dem DevKitC drücken.
- **Lagerbestand (Prüfung 2026-10-23, Final-Audit):** L1 SWPA6045S220MT (C83454) ist bei LCSC nicht mehr
  gelistet, bei JLCPCB als Extended/Economic geführt, Bestand dort nicht abrufbar. Zeigt JLCPCB beim
  Hochladen keinen Bestand: YNR6045-220M (C341068) wählen. D3 SMF33A (C1509585) hatte bei LCSC nur
  20 Stück; falls ausverkauft, gleichwertig ist jede SMF33A (SOD-123FL, unidirektional, 33 V).


## Dateien in diesem Paket

| Pfad | Inhalt |
|---|---|
| `hardware/kicad/siedle-carrier/` | KiCad-9-Projekt (Schaltplan und Layout) |
| `hardware/production/` | Gerber-ZIP, BOM und CPL im JLCPCB-Format (genau die Dateien, mit denen die ersten Platinen gefertigt wurden) |
| `docs/img/` | Schaltplan (vereinfacht), Platinenbilder, 3D-Ansichten |
| `firmware/` | ESPHome-Konfiguration, Anleitung in [firmware.md](firmware.md) |
