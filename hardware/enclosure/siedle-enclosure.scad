// Gehaeuse fuer Traegerplatine rev c2 (32 x 75 mm) + ESP32-DevKitC-32E + Supercap VEC6R0155QGI
// FDM, SLA oder MJF, ohne Stuetzmaterial. Unterteil mit dem Boden aufs Druckbett, Deckel mit der Logo-Seite aufs Druckbett.
// Verschraubt von der Rueckseite (Wandseite) mit 4 Senkkopfschrauben M2 x 20 (DIN 965), Front ohne Schrauben.
// Zwei Schrauben gehen durch Abstandshalter und Platine (H1/H2) in die Niederhalter des Deckels und klemmen
// die Platine, zwei gehen in Dome am Deckel unterhalb des Supercaps. Keine Schraube in Antennennaehe.
//
// Koordinaten: X/Y wie die Platine von oben, Y = 75 - y_KiCad (Antennenende oben bei Y = 75,
// Klemmen unten). Z = 0 ist die Innenseite des Bodens.
// Aufgehaengt wird das Gehaeuse senkrecht: Antenne oben, Kabel kommt unten heraus.
//
// part = "base" | "lid" | "logo" | "print" (STL)  |  "assembly" | "closed" | "base_dummy" | "exploded" (Vorschau)

part = "assembly";

/* [Platine] */
pcb_w = 32;            // KiCad Edge.Cuts
pcb_l = 75;
pcb_t = 1.6;
hole_xy = [[2.8, 22.7], [29.2, 22.7]];   // H1/H2 (KiCad 102.8/129.2, 151.3)
hole_d = 2.2;

/* [Hoehen ueber Platinenoberseite, vor dem Druck nachmessen] */
socket_h = 8.5;        // Buchsenleiste J2/J3 (C319202, Standard 8,5 mm)
header_h = 2.5;        // Kunststoff der Stiftleiste unter dem DevKitC
devkit_t = 1.6;
devkit_top = 3.1;      // hoechstes Bauteil auf dem DevKitC (WROOM-32E 3,1 mm)
headroom = 2.3;        // Luft zwischen DevKitC und Deckel

/* [DevKitC] */
devkit_w = 27.94;
devkit_l = 48.26;
devkit_y0 = 75 - 49.26;   // USB-Ende, Antennenende bei Y = 74
antenna_over = 6;         // Modul steht 6 mm ueber das DevKitC hinaus

/* [Supercap] */
cap_w = 17; cap_t = 8.5; cap_l = 22;   // Vinatech VEC6R0155QGI 8,5 x 17 x 22, Raster 4,7 mm
cap_x = 20.5;             // Mitte J4 (Pins bei 18 und 23)
term_entry_z = 4.0;       // Mitte der Klemmenoeffnung ueber Platine (KF301, ca.)
bay_len = 43;             // Raum unterhalb der Platinenkante fuer Supercap und Kabel
cap_lead = 15;            // Drahtlaenge Supercap (Datenblatt: min. 15 mm), ca. 5 mm stecken in J4

/* [Gehaeuse] */
wall = 2.0;
floor_t = 2.0;
gap = 0.6;                // Luft Platine - Wand
standoff_h = 5;           // Boden bis Platinenunterseite (Loetpins ca. 3 mm)
top_gap = 3;              // Luft vor der Antennenspitze
r_out = 6;                // Eckenradius aussen
fillet = 2.0;             // Rundung Deckelkante
lid_t = 2.4;
lip_h = 4;
lip_t = 1.2;
fit = 0.3;                // Spiel Deckelrand - Wand
chamfer = 0.8;            // Fase an Rueckseite und Deckelkante
post_gap = 0.1;           // Luft Niederhalter - Platine (Schraube zieht nach)

/* [Schrauben] */
screw_len = 20;           // M2 x 20 Senkkopf DIN 965
screw_pilot = 1.6;        // Kernloch in Niederhalter und Dom (Schraube formt das Gewinde)
screw_clear = 2.4;        // Durchgang Boden, Abstandshalter
screw_head = 4.2;         // Senkung (Kopf 3,8 mm, 90 Grad)
boss_d = 5.5;
boss_in = 3.6;            // Dom-Mitte: Abstand von den Innenwaenden
post_d = 4.5;             // Niederhalter

/* [Kabel] */
cable_slot_w = 5.5;       // Schlitz unten in der Stirnwand (flache Zwillingslitze 2 x 0,5)
cable_slot_h = 3.5;
cable_x = 8;
back_hole_d = 8;          // Kabel aus der Wand (Unterputzdose)
back_hole_xy = [5, -30];

/* [Schluesselloecher] */
key_x = [9, 23];
key_y = 34;               // Mitte der grossen Oeffnung
key_head_d = 6.0;         // Nagelkopf bis 5,5 mm
key_shank_w = 2.4;        // Nagelschaft bis 2 mm
key_slot = 7;             // Weg nach oben
key_lip = 1.4;            // Materialstaerke ueber dem Schaft (Wandseite)
key_pocket = 2.2;         // Tasche fuer den Nagelkopf
key_cap = 0.8;            // Deckel der Tasche (Innenseite)

/* [Logo] */
logo_style = "wellen";    // "glocke" | "klein" | "linie" | "wellen" | "keins"
logo_depth = 0.6;
logo_scale = logo_style == "klein" ? 1.3 : logo_style == "wellen" ? 2.2 : 2.4;
logo_xy = logo_style == "klein" ? [pcb_w / 2, -33] : [pcb_w / 2, 52];
logo_line = 0.35;          // Strichstaerke "linie" in Logo-Einheiten

$fn = 48;
eps = 0.01;

// abgeleitete Masse
pcb_z = standoff_h;                          // Platinenunterseite
pcb_top = pcb_z + pcb_t;
devkit_z = pcb_top + socket_h + header_h;    // DevKitC-Unterseite
inner_h = devkit_z + devkit_t + devkit_top + headroom;
in_x0 = -gap; in_x1 = pcb_w + gap;
in_y0 = -bay_len; in_y1 = devkit_y0 + devkit_l + antenna_over + top_gap;
out_x0 = in_x0 - wall; out_x1 = in_x1 + wall;
out_y0 = in_y0 - wall; out_y1 = in_y1 + wall;
cap_z = pcb_top + term_entry_z - cap_t / 2;   // Unterseite Supercap
boss_xy = [[in_x0 + boss_in, in_y0 + boss_in], [in_x1 - boss_in, in_y0 + boss_in]];
screw_xy = concat(hole_xy, boss_xy);
cradle_y0 = in_y0 + boss_in + boss_d / 2 + 1;

echo(str("Aussenmass ", out_x1 - out_x0, " x ", out_y1 - out_y0, " x ", floor_t + inner_h + lid_t, " mm"));

// abgerundetes Rechteck, optional mit Fase unten (cb) oder oben (ct)
module crect(x0, y0, x1, y1, h, r, cb = 0, ct = 0) {
    hull() {
        translate([0, 0, cb]) rrect(x0, y0, x1, y1, h - cb - ct, r);
        if (cb > 0) rrect(x0 + cb, y0 + cb, x1 - cb, y1 - cb, eps, r - cb);
        if (ct > 0) translate([0, 0, h - eps]) rrect(x0 + ct, y0 + ct, x1 - ct, y1 - ct, eps, r - ct);
    }
}
// abgerundetes Rechteck mit gerundeter Oberkante (Viertelkreis, Radius f)
module frect(x0, y0, x1, y1, h, r, f) {
    n = 8;
    hull() {
        rrect(x0, y0, x1, y1, h - f, r);
        for (i = [1:n]) let(a = 90 * i / n, d = f * (1 - cos(a)), z = h - f + f * sin(a))
            translate([0, 0, z - eps]) rrect(x0 + d, y0 + d, x1 - d, y1 - d, eps, r - d);
    }
}
module rrect(x0, y0, x1, y1, h, r) {
    translate([x0 + r, y0 + r, 0]) linear_extrude(h)
        offset(r) square([x1 - x0 - 2 * r, y1 - y0 - 2 * r]);
}

// ---------- Klingel-Logo (wie auf der Platinenunterseite, gen_pcb.py bell_logo) ----------
module bell_logo_2d() {
    half = [[0.6, -3.7], [1.6, -3.4], [2.3, -2.6], [2.6, -1.4], [2.7, 0], [2.9, 1.0], [3.4, 1.8], [3.8, 2.3], [3.8, 2.8]];
    pts = concat(half, [for (i = [len(half) - 1:-1:0]) [-half[i][0], half[i][1]]]);
    mirror([0, 1]) {    // KiCad-y zeigt nach unten
        polygon(pts);
        translate([0, -4.2]) circle(0.55, $fn = 24);
        translate([0, 3.6]) circle(0.75, $fn = 24);
        for (r = [4.6, 5.8], s = [1, -1])
            translate([0, -0.5]) arc(r, 0.4, s > 0 ? -35 : 145, s > 0 ? 35 : 215);
    }
}
module bell_body_2d() {
    half = [[0.6, -3.7], [1.6, -3.4], [2.3, -2.6], [2.6, -1.4], [2.7, 0], [2.9, 1.0], [3.4, 1.8], [3.8, 2.3], [3.8, 2.8]];
    pts = concat(half, [for (i = [len(half) - 1:-1:0]) [-half[i][0], half[i][1]]]);
    mirror([0, 1]) { polygon(pts); translate([0, -4.2]) circle(0.55, $fn = 24); translate([0, 3.6]) circle(0.75, $fn = 24); }
}
// Logo in Deckelkoordinaten (2D)
module logo_2d() {
    translate(logo_xy) scale(logo_scale) {
        if (logo_style == "glocke" || logo_style == "klein") bell_logo_2d();
        if (logo_style == "linie") {
            difference() { offset(delta = logo_line / 2) bell_body_2d(); offset(delta = -logo_line / 2) bell_body_2d(); }
            mirror([0, 1]) for (r = [4.6, 5.8], s = [1, -1]) translate([0, -0.5]) arc(r, 0.4, s > 0 ? -35 : 145, s > 0 ? 35 : 215);
        }
        if (logo_style == "wellen") {
            circle(0.9, $fn = 32);
            for (r = [2.4, 4.0], s = [1, -1]) arc(r, 0.55, s > 0 ? -40 : 140, s > 0 ? 40 : 220);
        }
    }
}
module arc(r, w, a0, a1) {
    n = 24;
    outer = [for (i = [0:n]) let(a = a0 + (a1 - a0) * i / n) [(r + w / 2) * cos(a), (r + w / 2) * sin(a)]];
    inner = [for (i = [n:-1:0]) let(a = a0 + (a1 - a0) * i / n) [(r - w / 2) * cos(a), (r - w / 2) * sin(a)]];
    polygon(concat(outer, inner));
    for (a = [a0, a1]) translate([r * cos(a), r * sin(a)]) circle(w / 2, $fn = 16);
}

// ---------- Unterteil ----------
module keyhole_boss() {
    bw = key_head_d + 3; bl = key_head_d + key_slot + 3;
    translate([-bw / 2, -key_head_d / 2 - 1.5, 0]) cube([bw, bl, key_lip + key_pocket + key_cap - floor_t]);
}
module keyhole_cut() {
    // grosse Oeffnung, durch Wand- und Taschenebene
    translate([0, 0, -floor_t - eps]) cylinder(d = key_head_d, h = key_lip + key_pocket + eps);
    // Schaftschlitz nach oben (Richtung Antenne)
    hull() for (y = [0, key_slot]) translate([0, y, -floor_t - eps]) cylinder(d = key_shank_w, h = key_lip + 2 * eps);
    // Tasche fuer den Kopf
    hull() for (y = [0, key_slot]) translate([0, y, -floor_t + key_lip]) cylinder(d = key_head_d, h = key_pocket);
}

module base() {
    difference() {
        union() {
            difference() {
                translate([0, 0, -floor_t]) crect(out_x0, out_y0, out_x1, out_y1, floor_t + inner_h, r_out, cb = chamfer);
                rrect(in_x0, in_y0, in_x1, in_y1, inner_h + 1, r_out - wall);
            }
            // Auflageleisten unter den Laengskanten der Platine (frei von Loetpins)
            for (x = [0, pcb_w - 1.4]) translate([x, 2, 0]) cube([1.4, pcb_l - 4, pcb_z]);
            // Abstandshalter in H1/H2, Schraube von hinten
            for (p = hole_xy) translate([p[0], p[1], 0]) cylinder(d = 5, h = pcb_z);
            // Schluesselloch-Verstaerkungen
            for (x = key_x) translate([x, key_y, 0]) keyhole_boss();
            // Supercap-Mulde
            // traegt den Supercap von direkt an J4 bis zur Stirnwand (Drahtlaenge 10 bis 20 mm ausserhalb J4)
            translate([cap_x - cap_w / 2 - 1.2, cradle_y0, 0]) difference() {
                cube([cap_w + 2.4, -4 - cradle_y0, cap_z + 4]);
                translate([1.2, -eps, cap_z]) cube([cap_w, 50, 10]);
                translate([1.2 + cap_w / 2 - 2, -eps, -eps]) cube([4, 50, cap_z + 10]);   // Finger
                // Tunnel fuer einen Kabelbinder (bis 4 mm breit) unter dem Supercap durch
                translate([-eps, -20 - cradle_y0 - 2.25, 1]) cube([cap_w + 2.4 + 2 * eps, 4.5, 2.5]);
            }

            // Zugentlastung: Kabel um die zwei Stifte fuehren
            for (p = [[3.0, -6], [8.5, -13]]) translate([p[0], p[1], 0]) cylinder(d = 3, h = 9);
        }
        // Schluesselloecher
        for (x = key_x) translate([x, key_y, 0]) keyhole_cut();
        // Kabel unten durch die Stirnwand (Wandseite offen)
        translate([cable_x - cable_slot_w / 2, out_y0 - eps, -floor_t - eps]) cube([cable_slot_w, wall + 2 * eps, cable_slot_h + floor_t]);
        // Kabel aus der Wand
        translate([back_hole_xy[0], back_hole_xy[1], -floor_t - eps]) cylinder(d = back_hole_d, h = floor_t + 2 * eps);
        // Schraubloecher von hinten mit Senkung (Kopf buendig mit der Rueckseite)
        for (c = screw_xy) translate([c[0], c[1], -floor_t]) {
            translate([0, 0, -eps]) cylinder(d = screw_clear, h = floor_t + pcb_z + 1);
            translate([0, 0, -eps]) cylinder(d1 = screw_head, d2 = screw_clear, h = (screw_head - screw_clear) / 2 + eps);
        }
    }
}

// ---------- Deckel ----------
module lid() {
    lx0 = in_x0 + fit; lx1 = in_x1 - fit; ly0 = in_y0 + fit; ly1 = in_y1 - fit;
    translate([0, 0, inner_h]) difference() {
        union() {
            frect(out_x0, out_y0, out_x1, out_y1, lid_t, r_out, fillet);
            translate([0, 0, -lip_h]) difference() {
                rrect(lx0, ly0, lx1, ly1, lip_h + eps, r_out - wall - fit);
                translate([0, 0, -eps]) rrect(lx0 + lip_t, ly0 + lip_t, lx1 - lip_t, ly1 - lip_t, lip_h + 3 * eps, max(0.5, r_out - wall - fit - lip_t));
            }
            // Niederhalter: klemmen die Platine bei H1/H2 gegen die Abstandshalter
            for (p = hole_xy) translate([p[0], p[1], -(inner_h - pcb_top - post_gap)]) cylinder(d = post_d, h = inner_h - pcb_top - post_gap + eps);
            // Schraubdome unterhalb des Supercaps, bis auf den Boden
            for (c = boss_xy) translate([c[0], c[1], -inner_h]) cylinder(d = boss_d, h = inner_h + eps);
        }
        // Kernloecher fuer die Schrauben von hinten
        for (p = hole_xy) translate([p[0], p[1], -(inner_h - pcb_top - post_gap) - eps]) cylinder(d = screw_pilot, h = screw_len - floor_t - pcb_z - pcb_t + 1.5);
        for (c = boss_xy) translate([c[0], c[1], -inner_h - eps]) cylinder(d = screw_pilot, h = screw_len - floor_t + 1.5);
        // Klingel-Logo als Vertiefung
        if (logo_style != "keins") translate([0, 0, lid_t - logo_depth]) linear_extrude(logo_depth + eps) logo_2d();
    }
}

// ---------- Platzhalter fuer die Vorschau ----------
// Logo farbig ausgefuellt (Farbwechsel beim Druck oder Lackstift), nur Vorschau
logo_color = "#3c4650";
module logo_paint(dz = 0) {
    if (logo_style != "keins") color(logo_color) translate([0, 0, inner_h + lid_t - logo_depth + dz]) linear_extrude(logo_depth - 0.05) logo_2d();
}
module pcb_dummy() {
    color("darkgreen") translate([0, 0, pcb_z]) difference() {
        cube([pcb_w, pcb_l, pcb_t]);
        for (p = hole_xy) translate([p[0], p[1], -1]) cylinder(d = hole_d, h = 5);   // H1/H2
    }
    color("#222") for (x = [3.3, 28.7]) translate([x - 1.27, 75 - 49.77 + 0.25, pcb_top]) cube([2.54, 48.26, socket_h]);
    color("#3a7") for (b = [[1.1, 75 - 64.13], [14.5, 75 - 73.13]]) translate([b[0], b[1], pcb_top]) cube([11.5, 9, 10]);
    color("silver") translate([26.4, 75 - 59.4, pcb_top]) cylinder(d = 8, h = 10.2);
    color("#333") translate([12.4, 31.5, pcb_top]) cube([6, 6, 4.5]);
    // DevKitC
    translate([16 - devkit_w / 2, devkit_y0, devkit_z]) {
        color("#2b2b2b") cube([devkit_w, devkit_l, devkit_t]);
        color("#bbb") translate([devkit_w / 2 - 9, devkit_l + antenna_over - 25.5, devkit_t]) cube([18, 25.5, devkit_top]);
        color("#ccc") translate([devkit_w / 2 - 4, -1, devkit_t]) cube([8, 5.5, 2.8]);
    }
    // Supercap
    color("#1a4fa0") translate([cap_x - cap_w / 2, (75 - 73.1) - (cap_lead - 5) - cap_l, cap_z]) cube([cap_w, cap_l, cap_t]);
}

if (part == "base") translate([0, 0, floor_t]) base();
else if (part == "lid") translate([0, 0, lid_t]) rotate([180, 0, 0]) translate([0, 0, -inner_h]) lid();
else if (part == "logo") translate([0, 0, lid_t]) rotate([180, 0, 0]) translate([0, 0, -inner_h]) translate([0, 0, inner_h + lid_t - logo_depth]) linear_extrude(logo_depth) logo_2d();   // Einlage in Druckrichtung, deckungsgleich mit "lid"
else if (part == "print") {
    translate([0, 0, floor_t]) base();
    translate([out_x1 - out_x0 + 8, 0, lid_t]) rotate([180, 0, 0]) translate([0, 0, -inner_h]) lid();
}
else if (part == "assembly") { color("white") base(); pcb_dummy(); color("white", 0.35) lid(); }
else if (part == "base_dummy") { color("white") base(); pcb_dummy(); }
else if (part == "closed") { color("white") base(); color("white") lid(); logo_paint(); }
else if (part == "closed_plain") { color("white") base(); color("white") lid(); }
else if (part == "exploded") { color("white") base(); pcb_dummy(); color("white") translate([0, 0, 32]) lid(); logo_paint(32); }
