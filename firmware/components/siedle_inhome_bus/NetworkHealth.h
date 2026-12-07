#pragma once
#include <cstdint>

namespace esphome::siedle_inhome_bus {
// Passive link observation only: no DNS queries, sockets, retries or radio resets.
class NetworkHealth {
 public:
  template<class Record> void poll(bool wifi, bool api, Record record) {
    if (seen_wifi_ && wifi != wifi_) {
      if (!wifi) wifi_disconnects_++;
      record(wifi ? "WiFi restored" : "WiFi disconnected");
    }
    if (seen_api_ && api != api_) {
      if (!api) api_disconnects_++;
      record(api ? "API restored" : "API disconnected");
    }
    seen_wifi_ = seen_wifi_ || wifi;
    seen_api_ = seen_api_ || api;
    wifi_ = wifi; api_ = api;
  }
  uint32_t wifi_disconnects() const { return wifi_disconnects_; }
  uint32_t api_disconnects() const { return api_disconnects_; }
 private:
  uint32_t wifi_disconnects_{0}, api_disconnects_{0};
  bool seen_wifi_{false}, seen_api_{false}, wifi_{false}, api_{false};
};
}  // namespace esphome::siedle_inhome_bus
