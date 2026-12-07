#pragma once
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <ctime>
#include <cmath>

namespace esphome { namespace siedle_inhome_bus {
// All durations are below half the uint32_t millis range, so subtraction survives wraparound.
class AutomationPolicy {
 public:
  static uint32_t duration_ms(float value, uint32_t unit, uint32_t fallback, uint32_t maximum) {
    if (!std::isfinite(value) || value < 1 || value > maximum) value = fallback;
    return static_cast<uint32_t>(value * unit);
  }
  void set_mode(int mode, uint32_t duration_ms, uint32_t now) {
    timed_ = mode == 1 || mode == 2;
    deadline_ = now + duration_ms;
    expiry_utc_ = 0;
    revision_++;
  }
  void reset_deadline(uint32_t duration_ms, uint32_t now) { deadline_ = now + duration_ms; expiry_utc_ = 0; revision_++; }
  uint32_t revision() const { return revision_; }
  void clock_updated() { expiry_utc_ = 0; }
  // Latch UTC once per deadline/time sync; second rounding must not cause repeated state updates.
  uint32_t expires_at_utc(uint32_t now, uint32_t utc) {
    const auto seconds = remaining(now);
    if (!seconds || !utc) return 0;
    if (!expiry_utc_) expiry_utc_ = utc + seconds;
    return expiry_utc_;
  }
  uint32_t remaining(uint32_t now) const { return timed_ ? seconds_left_(deadline_, now) : 0; }
  bool expired(uint32_t now) const { return timed_ && remaining(now) == 0; }
  static bool window_active(uint8_t days, uint8_t weekday, uint16_t minute, uint16_t from, uint16_t until) {
    if (weekday < 1 || weekday > 7 || minute >= 1440 || from >= 1440 || until >= 1440 || from == until) return false;
    // ESPTime: Sunday=1. Schedule mask: Monday=bit0 ... Sunday=bit6.
    const uint8_t today = (weekday + 5) % 7;
    const uint8_t previous = (today + 6) % 7;
    if (from < until) return (days & (1U << today)) && minute >= from && minute < until;
    return (minute >= from && (days & (1U << today))) || (minute < until && (days & (1U << previous)));
  }
  const char *status(int mode, bool enabled, bool clock_valid, uint8_t weekday, uint16_t minute,
                     uint8_t days, uint16_t from, uint16_t until, bool second, uint16_t from2, uint16_t until2,
                     uint32_t now, bool network_allowed=true) const {
    if (mode <= 0 || mode > 3) return "off";
    if (!enabled) return "disabled";
    if (!network_allowed) return "hotspot_blocked";
    if ((mode == 1 || mode == 2) && expired(now)) return "expired";
    if (mode != 3) return "armed";
    if (!clock_valid) return "clock_invalid";
    return window_active(days, weekday, minute, from, until) ||
      (second && window_active(days, weekday, minute, from2, until2)) ? "armed" : "outside_schedule";
  }
 private:
  static uint32_t seconds_left_(uint32_t deadline, uint32_t now) {
    int32_t difference = static_cast<int32_t>(deadline - now);
    return difference > 0 ? (static_cast<uint32_t>(difference) + 999) / 1000 : 0;
  }
  bool timed_{false};
  uint32_t deadline_{0};
  uint32_t expiry_utc_{0}, revision_{0};
};

// Compact persistent ring: 96 records x 12 bytes plus header. No raw audio traffic.
class ActivityHistory {
 public:
  struct Record { uint32_t utc{0}, uptime{0}; uint8_t code{0}, a{0}, b{0}, reserved{0}; };
  struct Storage { uint32_t magic{0x53494834}; uint16_t head{0}, count{0}; std::array<Record,96> records{}; };
  // Optional free-text note (e.g. the reason of a door opening from Home Assistant). Kept in a
  // separate small store so the 96-record format above stays compatible. Record.reserved = slot + 1.
  static constexpr size_t NOTE_SLOTS = 8, NOTE_LENGTH = 48;
  struct Note { uint32_t utc{0}, uptime{0}; char text[NOTE_LENGTH]{}; };
  struct NoteStorage { uint32_t magic{0x534E4F31}; uint8_t next{0}, pad[3]{}; std::array<Note,NOTE_SLOTS> notes{}; };
  static constexpr uint8_t PRIOR_BOOT = 0x80, NOTE_MASK = 0x7F;
  uint32_t revision() const { return revision_; }
  // Printable ASCII/UTF-8 only, no control characters, at most NOTE_LENGTH - 1 bytes on a character boundary.
  static std::string clean_note(const std::string &text) {
    std::string out; out.reserve(NOTE_LENGTH);
    for (unsigned char c : text) {
      if (c < 0x20 || c == 0x7F) c = ' ';
      if (c == ' ' && (out.empty() || out.back() == ' ')) continue;
      out += static_cast<char>(c);
      if (out.size() >= NOTE_LENGTH) break;
    }
    while (!out.empty() && out.back() == ' ') out.pop_back();
    if (out.size() > NOTE_LENGTH - 1) {
      size_t cut = NOTE_LENGTH - 1;
      while (cut > 0 && (static_cast<unsigned char>(out[cut]) & 0xC0) == 0x80) cut--;
      out.resize(cut);
    }
    return out;
  }
  void add(const std::string &message, uint32_t utc, uint32_t uptime, const std::string &note = "") {
    prune(utc);
    storage.head = (storage.head + 95) % 96;
    auto &record = storage.records[storage.head]; record = {}; record.utc = utc; record.uptime = uptime;
    const std::string text = clean_note(note);
    if (!text.empty()) {
      const uint8_t slot = notes.next % NOTE_SLOTS;
      notes.next = (slot + 1) % NOTE_SLOTS;
      // Several records can share a timestamp. Invalidate old references before slot reuse.
      for (auto &old : storage.records)
        if ((old.reserved & NOTE_MASK) == slot + 1) old.reserved &= PRIOR_BOOT;
      auto &entry = notes.notes[slot]; entry = {}; entry.utc = utc; entry.uptime = uptime;
      std::memcpy(entry.text, text.data(), text.size());
      record.reserved = slot + 1;
    }
    for (uint8_t i = 0; i < 27; i++) if (message == labels_(i)) { record.code = i; break; }
    unsigned a, b;
    if (std::sscanf(message.c_str(), "Addresses learned: entrance %u, handset %u", &a, &b) == 2) {
      record.code = 19; record.a = a; record.b = b;
    } else if (message.find("Unlock: ") == 0) {
      record.code = 20;
      std::string reason = message.substr(8);
      const char *codes[] = {"hotspot", "Cancelled", "automatic", "disabled", "3 seconds", "already queued", "queue full", "bus busy", "Sending disabled"};
      record.a = 9;
      for (uint8_t i=0;i<9;i++) if (reason.find(codes[i]) != std::string::npos) { record.a=i; break; }
      if (reason.find("automatic") != std::string::npos) record.a=2;
    }
    if (storage.count < 96) storage.count++;
    dirty = true;
    revision_++;
  }
  // Preserve the flash layout; new codes carry the observed source and entrance addresses.
  void add_handset_unlock(bool own, uint8_t source, uint8_t entrance, uint32_t utc, uint32_t uptime) {
    add(own ? "Unlock requested - your handset" : "Unlock requested - another handset", utc, uptime);
    auto &r = storage.records[storage.head];
    r.code = own ? 27 : 28; r.a = source; r.b = entrance;
  }
  void retain_previous_boot() {
    for (size_t i=0;i<storage.count;i++) {
      auto &r = storage.records[(storage.head+i)%96];
      if (!r.utc && !(r.reserved & PRIOR_BOOT)) {
        r.reserved |= PRIOR_BOOT; dirty = true; revision_++;
      }
    }
  }
  // No age limit: the 96-entry ring buffer drops the oldest entry. Only untimed entries can be discarded.
  void prune(uint32_t /*utc*/, bool discard_untimed=false) {
    if(!discard_untimed) return;
    size_t kept=0;
    for(size_t i=0;i<storage.count;i++) {
      const auto record=storage.records[(storage.head+i)%96];
      if(!record.utc) continue;
      storage.records[(storage.head+kept)%96]=record; kept++;
    }
    if(kept!=storage.count) { storage.count=kept; dirty=true; revision_++; }
  }
  void backfill(uint32_t utc, uint32_t uptime) {
    for(size_t i=0;i<storage.count;i++) {
      auto &record=storage.records[(storage.head+i)%96];
      if(!record.utc && !(record.reserved & PRIOR_BOOT) && uptime>=record.uptime) {
        const uint32_t dated=utc-(uptime-record.uptime);
        if(record.reserved && record.reserved<=NOTE_SLOTS) {
          auto &note=notes.notes[record.reserved-1];
          if(!note.utc && note.uptime==record.uptime) note.utc=dated;
        }
        record.utc=dated;dirty=true;revision_++;
      }
    }
  }
  std::string at(size_t index, bool with_date=true) const {
    if (index >= storage.count) return "-";
    const auto &r = storage.records[(storage.head + index) % 96];
    char stamp[32];
    if (r.utc) {
      std::time_t t = r.utc; std::tm local{}; localtime_r(&t, &local);
      std::strftime(stamp,sizeof(stamp),with_date ? "%d.%m. %H:%M:%S" : "%H:%M:%S",&local);
    } else std::snprintf(stamp,sizeof(stamp),(r.reserved & PRIOR_BOOT) ? "+%us (previous boot)" : "+%us",static_cast<unsigned>(r.uptime));
    std::string message = labels_(r.code);
    if (r.code == 19) message = "Addresses learned: entrance " + std::to_string(r.a) + ", handset " + std::to_string(r.b);
    if (r.code == 27 || r.code == 28)
      message = std::string(labels_(r.code == 27 ? 3 : 4)) + ", address: " + std::to_string(r.a) + ", entrance: " + std::to_string(r.b);
    if (r.code == 20) {
      const char *reasons[] = {"Blocked - opening via fallback hotspot is disabled", "Cancelled: door opener disabled", "Cancelled: automatic opening no longer allowed", "Blocked: door opener disabled", "Wait 3 seconds between unlocks", "Unlock already queued", "Send queue full", "Failed: bus busy / transmit unavailable", "Sending disabled (update in progress)", "Sending unavailable"};
      message = std::string("Unlock: ") + reasons[r.a < 10 ? r.a : 9];
    }
    const std::string text = note(r);
    if (!text.empty()) message += ", reason: " + text;
    return std::string(stamp) + " - " + message;
  }
  std::string note(const Record &r) const {
    const uint8_t slot = r.reserved & NOTE_MASK;
    if (!slot || slot > NOTE_SLOTS) return "";
    const auto &n = notes.notes[slot - 1];
    if (n.utc != r.utc || n.uptime != r.uptime) return "";
    return std::string(n.text, strnlen(n.text, NOTE_LENGTH));
  }
  size_t size() const { return storage.count; }
  void validate() {
    if (storage.magic != 0x53494834 || storage.head >= 96 || storage.count > 96) storage = {};
    if (notes.magic != 0x534E4F31 || notes.next >= NOTE_SLOTS) notes = {};
    for (auto &n : notes.notes) n.text[NOTE_LENGTH - 1] = 0;
  }
  std::string json(size_t offset=0, size_t limit=24) const {
    const size_t end = storage.count < offset + limit ? storage.count : offset + limit;
    std::string output; output.reserve((end > offset ? end - offset : 0) * 100 + 2); output += '[';
    for (size_t i = offset; i < end; i++) {
      if (i != offset) output += ',';
      output += '"';
      const auto value = at(i);
      for (unsigned char c : value) {
        if (c == '"' || c == '\\') { output += '\\'; output += static_cast<char>(c); }
        else if (c >= 0x20) output += static_cast<char>(c);
      }
      output += '"';
    }
    output += ']'; return output;
  }
  Storage storage{};
  NoteStorage notes{};
  bool dirty{false};
 private:
  uint32_t revision_{0};
  // Codes are persisted in flash: never reorder. 12/13 are legacy (pause removed in 3.5.0) for old records.
  static const char *labels_(uint8_t code) {
    static const char *const labels[] = {"Other event", "Doorbell rang - entrance", "Doorbell rang - other station",
      "Unlock requested - your handset", "Unlock requested - another handset", "Unlock sent - automatic", "Unlock sent - ESP32",
      "Light requested - your handset", "Light command sent - ESP32", "Brownout counter cleared", "Unlock blocked - opener disabled",
      "Unlock blocked - hotspot access disabled", "Automatic opening paused", "Automatic opening resumed", "Automatic mode changed",
      "Settings saved", "Device restarted", "History cleared", "Firmware update started", "Reserved 19", "Reserved 20",
      "WiFi disconnected", "WiFi restored", "API disconnected", "API restored",
      "DNS resolution failed", "DNS resolution restored"};
    return code < 27 ? labels[code] : "Other event";
  }
};
inline const char *opener_result_code(const std::string &reason) {
  if (reason.find("hotspot") != std::string::npos) return "hotspot_blocked";
  if (reason.find("Sending disabled") == 0) return "update_in_progress";
  if (reason.find("Cancelled: automatic") == 0) return "automatic_cancelled";
  if (reason.find("Cancelled") == 0) return "cancelled";
  if (reason.find("disabled") != std::string::npos) return "disabled";
  if (reason.find("3 seconds") != std::string::npos) return "rate_limited";
  if (reason.find("already queued") != std::string::npos) return "already_queued";
  if (reason.find("queue full") != std::string::npos) return "queue_full";
  if (reason.find("bus busy") != std::string::npos) return "bus_busy";
  return "unavailable";
}
}}  // namespace esphome::siedle_inhome_bus
