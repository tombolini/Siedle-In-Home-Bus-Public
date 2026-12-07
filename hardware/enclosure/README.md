# Gehäuse für Trägerplatine c2 (3D-Druck)

![Geschlossenes Gehäuse](img/geschlossen.png)

Zweiteiliges Gehäuse für die Trägerplatine c2 (32 × 75 mm) mit aufgestecktem
ESP32-DevKitC-32E und Supercap Vinatech VEC6R0155QGI. Außenmaße: 37,2 × 130 × 29 mm.
Montage senkrecht, Antenne oben und Kabelausgang unten. Andere Supercaps vor dem Druck auf Passform prüfen.

## Druckdateien

| Datei | Inhalt |
|---|---|
| `3mf/siedle-gehaeuse-beide-teile.3mf` | Unterteil und Deckel auf einer Druckplatte, bereits ausgerichtet |
| `3mf/siedle-gehaeuse-unterteil.3mf` | Unterteil einzeln |
| `3mf/siedle-gehaeuse-deckel.3mf` | Deckel mit separatem Logo-Bauteil für optionalen Mehrfarbdruck |
| `stl/` | Unterteil, Deckel und Logo als einzelne STL-Dateien |
| `siedle-enclosure.scad` | Bearbeitbare OpenSCAD-Quelle |

Die 3MF-Dateien enthalten die Geometrie und Ausrichtung; das passende Drucker- und Materialprofil im Slicer auswählen.

## Drucken

| Einstellung | Empfehlung |
|---|---|
| Material | PETG (FDM) oder PA12 (MJF) |
| Schichthöhe bei FDM | 0,2 mm |
| Wände | 3 Perimeter |
| Füllung | 20 % |
| Stützmaterial | keines |
| Unterteil | Rückseite auf das Druckbett |
| Deckel | Logo-Seite auf das Druckbett |

Für ein farbiges Logo dem Bauteil „Logo“ in der 3MF ein anderes Filament zuweisen.
Für ein einfarbiges Gehäuse Deckel und Logo mit demselben Filament drucken.
Bei einem Druckdienst keine Skalierung vornehmen lassen.

## Zusammenbau

Benötigt werden vier Senkkopfschrauben M2 × 20 (DIN 965) und ein Kabelbinder bis 4 mm Breite.

1. Platine auf die Abstandshalter legen; die Zentrierstifte greifen in H1/H2.
2. Supercap in die Mulde unterhalb der Platine legen, polrichtig an J4 anschließen und
   mit dem Kabelbinder durch den Tunnel befestigen. Die Anschlussdrähte nicht kürzen;
   der Supercap darf nicht an ihnen hängen.
3. Buskabel von J1 über die Zugentlastungsstifte zum unteren Kabelausgang führen.
   Alternativ die rückseitige Öffnung für das Kabel aus der Wand verwenden.
4. Deckel aufsetzen: Logo oben, zur Antenne hin. Nur so passen die Niederhalter auf H1/H2.
5. Alle vier Schrauben von der Rückseite einsetzen und nur handfest anziehen.
   Zwei Schrauben halten zugleich die Platine, zwei verschrauben den unteren Gehäuseteil.

![Zusammenbau](img/explosion.png)

Zur Wandmontage dienen die beiden Schlüssellöcher im Abstand von 14 mm.
Passende Schrauben oder Nägel: Kopf bis 5,5 mm, Schaft bis 2 mm.
Die Antenne oben möglichst frei von Metall halten.

![Rückseite](img/rueckseite.png)

Es gibt bewusst keine USB-Öffnung. Den ESP32 vor dem Einsetzen per USB flashen;
spätere Updates erfolgen über WLAN. **USB und Bus niemals gleichzeitig anschließen.**
Zum Erreichen des EN-Tasters den Deckel abnehmen.
