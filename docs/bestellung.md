# Bestellung

Gilt für Revision c2. Ich habe am 23.10.2026 bestellt, Preise und Lagerbestände beziehen sich auf diesen Zeitpunkt (Stand Oktober
2026). Einzelne Teile können inzwischen teurer, anders lieferbar oder nicht mehr verfügbar sein. Preise sind Schätzungen, maßgeblich
ist der Preis, den JLCPCB nach dem Hochladen anzeigt. Zur Schaltung: [hardware.md](hardware.md).

## Bestellumfang

| Posten | Menge | Bezugsquelle | Preis ca. |
|---|---|---|---|
| Trägerplatine c2, bestückt (Economic-Bestückung, nur Oberseite) | 2 (Mindestmenge Bestückung) | JLCPCB | 65 bis 100 € gesamt inkl. Versand und Einfuhrumsatzsteuer |
| ESP32-DevKitC-32E (Espressif, WROOM-Modul, Stiftleisten angelötet) | 1, besser 2 (Reserve) | z. B. Reichelt, Mouser, Elektor | 9 bis 15 € je Stück |
| Supercap 5,5 V oder mehr, 1 bis 1,5 F, zwei Drähte | 1, besser 2 | z. B. Reichelt | 2 bis 9 € |
| Micro-USB-Datenkabel | 1 | | |
| Zweiadriger Klingel- oder Installationsdraht, 0,5 bis 1 mm² | ca. 1 m | | |

JLCPCB bestückt im günstigen Economic-Verfahren weder ESP32-Module noch Supercaps. Das DevKitC wird deshalb in die
Buchsenleisten J2/J3 gesteckt, der Supercap in die Schraubklemme J4 geschraubt. Es muss nichts gelötet werden.

### Supercap

Doppelschichtkondensator („Goldcap“), mindestens 5,5 V, 1 bis 1,5 F, zwei Drähte. An J4 liegen 3,35 V.

- Vinatech HY-CAP VEC6R0155QGI (1,5 F, 6 V, ESR 145 mΩ), Reichelt Art.-Nr. 195674. Drahtabstand 4,7 mm, passt direkt in J4.
- Eaton PHV-5R4V155-R (1,5 F, 5,4 V, ESR 0,16 Ω). Drahtabstand 11,8 mm, die Drähte müssen zum Einschrauben zusammengebogen werden.
- Niedriger ESR ist günstig, weil er auch WLAN-Stromspitzen puffert. Münz-Supercaps (ESR ca. 10 Ω) funktionieren, puffern aber nur langsame Defizite.

### DevKitC

Nur ESP32-DevKitC-32E mit WROOM-Modul. WROVER-Varianten belegen GPIO16/17, die für den Bus benötigt werden.

## Ablauf bei JLCPCB

Dateien in `hardware/production/`: `siedle-carrier-gerbers.zip`, `siedle-carrier-bom-jlcpcb.csv`, `siedle-carrier-cpl-jlcpcb.csv`.

1. Auf [jlcpcb.com](https://jlcpcb.com) „Order now“, `siedle-carrier-gerbers.zip` hochladen. Voreinstellungen beibehalten
   (2 Lagen, 1,6 mm, HASL). Menge Leiterplatten: 5 (unabhängig von der Bestückungsmenge).
2. „PCB Assembly“ aktivieren: Typ Economic, Seite Top, Menge 2.
3. BOM und CPL hochladen.
4. Bauteilliste prüfen: Alle 25 Zeilen müssen gefunden werden und Lagerbestand haben. Bei fehlenden Teilen nicht selbst
   ersetzen, sondern Ersatzteile (unten) oder den JLCPCB-Support nutzen.
5. Platzierungsvorschau prüfen (spätere Korrektur ist nicht möglich):
   - D1 bis D4: Kathodenstrich auf der Seite von Pad 1 (Strich im Druck)
   - C3: Pluspol auf der Seite mit „+“ im Druck
   - U1: Punkt (Pin 1) an der markierten Ecke
   - Q1 bis Q5: Gehäuse wie im Druck (ein Pin auf der einen, zwei auf der anderen Seite)
   - J1 und J4: Pin 1 links, Drahteinführungen zeigen zur unteren Platinenkante
   Die Drehwinkel in der CPL stammen aus KiCad. JLCPCB verwendet für manche Bauformen andere Nullstellungen, das ist in der
   Vorschau sichtbar und dort korrigierbar. Bei Rückfragen von JLCPCB zu J1/J4: Pin 1 (GND bei J1, Supercap-Plus bei J4)
   liegt links, die Drahteinführung zeigt nach unten.
6. Versand wählen, Bestellung prüfen, bezahlen. Bei Warenwert bis 150 € erhebt JLCPCB die Einfuhrumsatzsteuer an der
   Kasse (laut JLCPCB-Hilfeseite zur EU-Umsatzsteuer, Stand Oktober 2026).

## Ersatzteile

| Ref | Ersatz (LCSC) | Hinweis |
|---|---|---|
| Q1, Q4, Q5 | Nexperia PMV37ENEAR (C553095) | gleiche Pinbelegung (1 G, 2 S, 3 D), bevorzugt falls lieferbar |
| C3 | Lelon VEJ221M1VTR-0810 (C164065) | 220 µF 35 V, 8 x 10 mm, 2000 h |
| L1 | YJYCOIN YNR6045-220M (C341068) | 22 µH, Bauform NR6045, Sättigung 2,05 A, 89 mΩ. Der eingesetzte SWPA6045S220MT (C83454) war im Oktober 2026 bei LCSC nicht gelistet, bei JLCPCB als Extended-Teil geführt |
| R11 | UniOhm 25121WJ0201T4E | reichlich Bestand |
| D3 | jede SMF33A | SOD-123FL, unidirektional, 33 V. Bestand bei LCSC gering (20 Stück am 2026-10-23) |

Ein Ersatzteil mit anderer Bauform passt nicht zwingend auf das Layout.

## Kosten (Schätzung, kein Angebot)

| Posten | ca. |
|---|---|
| Einrichtung + Schablone (Economic) | 9,71 $ |
| ca. 11 Extended-Bauteilsorten à 3,07 $ (größter Posten) | 33,77 $ |
| Handlötung THT (2 Klemmen, Buchsenleisten) | 5 $ |
| Bauteile für 2 Platinen (LM5166 allein 2,80 bis 4,30 $/Stück) | 15 bis 20 $ |
| 5 Leiterplatten | 2 $ |
| Versand nach Deutschland | 10 bis 20 $ |
| Einfuhrumsatzsteuer 19 % | von JLCPCB an der Kasse berechnet |
| **Summe** | **90 bis 100 €** |
| mit Neukunden-Gutscheinen (nur erste Bestellung) | 65 bis 75 € |

Gebühren: [JLCPCB-Preisliste](https://jlcpcb.com/help/article/pcb-assembly-price). Ohne Modul auf der Platine ist Economic möglich
(Einrichtung 8,18 $, Schablone 1,53 $). Mit ESP32-Modul auf der Platine wäre nur die teurere Standard-Bestückung möglich; das
ist der Grund für die Trägerplatine mit gestecktem DevKitC.

## Alternativen

- PCBWay: Angebot „29 $ Bestückung“ (alle Bauteile werden von PCBWay beschafft; Preis für Leiterplatte, Bauteile und Versand
  erst nach manueller Prüfung). Eine Option, falls bei JLCPCB Teile fehlen. Die BOM enthält Herstellerteilenummern (Spalte MPN).
- EU-Hersteller (AISLER, Eurocircuits u. a.): für 2 Platinen laut veröffentlichten Preisen deutlich teurer (AISLER 2022:
  7,50 € je Bauteilsorte, bei 25 Sorten ca. 190 € allein dafür). Vorteile: kein Zoll, deutsche Rechnung.

## Risiken bei der Bestellung

- Lagerbestand: Das JLCPCB-Bestückungslager kann von LCSC abweichen. Maßgeblich ist die Bauteilliste beim BOM-Upload.
- Drehwinkel und Polarität in der Vorschau prüfen (siehe oben).
- Kein Bestellrisiko, aber vor der Bestellung sinnvoll: die Busspannung der eigenen Anlage messen. Liegt sie im Ruhezustand
  unter ca. 18 V, startet die Platine nicht und die Bestellung wäre umsonst ([anleitung.md](anleitung.md), Schritt 3).
