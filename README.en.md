# Siedle In-Home-Bus interface for Home Assistant

> **This repository is closed** (no issues, no pull requests, no support). Provided as is, without warranty, build and use at your own risk, no liability for damage. The [guide](docs/anleitung.md) (German) must be followed completely. Forking and building on it is explicitly allowed.

## Please read first

This is a private hobby project. I come from software development, electronics is not my field. The bus circuit is based on the
project by [angelnu](https://github.com/angelnu/esphome/tree/master/devices/pcb-siedle-bus). The project was also a test of how far AI can take you in
board design (schematic, layout, firmware, documentation). The test was successful: the board runs on two installations.
Everything was made with AI assistance and checked by me in practice. So, honestly:

- **I pass it on as is, without warranty.** No support, no guarantee of function, fitness or safety, no promise of updates.
  See the disclaimer of the license (Apache-2.0, sections 7 and 8).
- **This repository is closed:** no issues, no pull requests, no discussions, no support. I do not want to maintain it, please
  understand.
- **Forking and building on it is explicitly allowed**, including your own changes and further development (Apache-2.0:
  keep `LICENSE` and `NOTICE`, mark your changes). Fork the repository and continue in your fork.
- **No liability for damage**, in particular to the board, ESP32, bus telephone, bus power supply, door station or the rest of
  the building installation, nor for consequential damage, to the extent permitted by law. You connect to the bus at your own risk.
- **Please follow the guide ([docs/anleitung.md](docs/anleitung.md), German) completely and in the given order**, above all its
  rules (never USB and bus at the same time, only measure voltage on the bus, supercap polarity) and all measurements before
  connecting. Do not continue if measured values differ. The guide may contain errors and does not promise function on other
  installations. Coordinate work on a shared installation (rented flat, owners' association) beforehand.
- The project interfaces with building electronics and can open a door: anyone with access to the web page, Home Assistant or MQTT
  can trigger the door opener (lock switch **Door opener enabled**, optional web page password, see
  [docs/firmware.md](docs/firmware.md), in German).
- Independent hobby project, not affiliated with the manufacturer. Siedle is a trademark of its owner.

## How well is it tested?

I call it **test depth 2**: two independent builds on two different installations.

- **Mine** has been running on the bus for about two weeks (as of early December 2026) without problems: no heating, nothing
  unusual, no brownouts (undervoltage restarts). My installation: BTS 850-02 bus telephone, BNG 650 bus power supply, built 2013.
- **A second build** runs on a different installation (built 2022: BNG 650-0 power supply, Siedle Vario door station, AIB 150-01
  indoor stations), also without problems. There the door station rings with another command (`0x31` instead of `0x09`); the door
  opener worked right away. This version lets you set the ring command, see [docs/firmware.md](docs/firmware.md) (German; experimental).
- That is more than nothing, but not a long-term or series test. I cannot promise it works on your installation the same way.
  Measured values and telegrams can differ, hence the measurements in the guide.

## Ordering: date and availability

I ordered the boards from JLCPCB on **23 October 2026**. Prices, part numbers and stock levels in
[docs/bestellung.md](docs/bestellung.md) (German) refer to that date. Some parts may be more expensive, differently available or
no longer available by now (even then the stock of some parts was low). What JLCPCB shows after uploading the files is what counts.
If a part is gone, you need to find a suitable replacement; I do not maintain the order.

## What it does

- Detects the doorbell of your own door station (sensor, event, counters). If your installation rings with another bus
  command, the ring command can be changed at runtime without reflashing.
- Door opener from Home Assistant, MQTT or the web page, with a lock switch and a 3 s limit (door opening by a bus telephone
  is recorded as an event, experimental).
- Automatic opening after a ring: once, party mode for some hours, or a schedule. Optional stairwell light.
- History (last 96 activities), counters, bus telegrams, undervoltage restart counter. Addresses are learned from the first
  ring or door opener telegram.
- Powered from the bus (supercap buffers WiFi peaks). Everything runs locally, no cloud. The clock uses NTP: the default
  pool.ntp.org needs Internet, a local time server can be set. Fallback hotspot with the web page after 2 minutes without
  home WiFi (experimental). OTA updates.
- Not possible: speaking/audio, muting the bus telephone.

## Modes: Home Assistant, MQTT, web page

The firmware is made of packages switched on or off with `#` under `packages:` in `firmware/siedle-carrier.yaml`. The bus
package `core.yaml` is always active.

| Goal | Setting in `siedle-carrier.yaml` |
|---|---|
| Home Assistant via the ESPHome integration (default) | `homeassistant:` active, `mqtt:` commented out |
| MQTT only | comment out `homeassistant:`, enable `mqtt:`, set `mqtt_*` in `secrets.yaml` |
| Both | both active plus `mqtt_discovery: "false"` (otherwise every entity appears twice) |
| **No web page** | comment out `webserver:`. Home Assistant, MQTT, door opener, automation and counters keep working; only the web page (also on the fallback hotspot) goes away |
| Web page with password | `webserver:` and `webserver_auth:` active, `web_username`/`web_password` in `secrets.yaml` (HTTP Digest Auth, no HTTPS) |
| Web page without password (default) | `webserver:` active. Anyone on the home network can use it, including the door opener |

Without Home Assistant and MQTT the web page is the only way to operate the device; without all three there is no user
interface. Details (German): [docs/firmware.md](docs/firmware.md).

## Fork it

This repository is not run as an open project. To improve it, adapt it to another installation or publish changes, fork it
and work in your fork (Apache-2.0).

## Hardware and files

- Board: 32 x 75 mm, fully assembled by JLCPCB (Economic assembly), regulator LM5166 with undervoltage lockout. Bus side based on
  [angelnu/esphome pcb-siedle-bus](https://github.com/angelnu/esphome/tree/master/devices/pcb-siedle-bus) (Apache-2.0, see `LICENSE`, `NOTICE`).
- Bought separately: ESP32-DevKitC-32E (WROOM version, plugs into J2/J3) and a supercap (5.5 V or more, 1 to 1.5 F, two wires, screwed into J4).
- Files: KiCad 9 project in `hardware/kicad/siedle-carrier/`, Gerber/BOM/CPL in `hardware/production/`, ESPHome configuration in `firmware/` (version 1.0.0), optional 3D-printable enclosure (STL, 3MF, OpenSCAD source) in `hardware/enclosure/`.
- Tested on two installations (see "How well is it tested?"). No warranty, use at your own risk.

## Firmware

Firmware 1.0.0 requires ESPHome 2026.11.0 or newer. See the [release notes](docs/release-1.0.md) (German).
