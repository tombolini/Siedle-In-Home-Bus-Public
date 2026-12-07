#pragma once

#include <cstdint>
#include <string>
#include <cerrno>
#include <cstdlib>
#include <cctype>

#include "esphome/core/defines.h"

#define LOG_SIEDLE_MESSAGE(prefix, msg) \
  if ((msg) != nullptr) { \
    ESP_LOGCONFIG(TAG, prefix "Message:"); \
    ESP_LOGCONFIG(TAG, prefix "  Command: 0x%02X", (msg)->get_command()); \
    ESP_LOGCONFIG(TAG, prefix "  Destination: 0x%02X", (msg)->get_destination()); \
    ESP_LOGCONFIG(TAG, prefix "    Bus: 0x%02X", (msg)->get_destination_bus()); \
    ESP_LOGCONFIG(TAG, prefix "  Source: 0x%02X", (msg)->get_source()); \
    ESP_LOGCONFIG(TAG, prefix "    Bus: 0x%02X", (msg)->get_source_bus()); \
  }

#define bitRead(value, bit)            (((value) >> (bit)) & 0x01)

namespace esphome {
namespace siedle_inhome_bus {

  class SiedleInhomeBusMessage {
    public:
      SiedleInhomeBusMessage (uint8_t command,
                              uint8_t destination,
                              uint8_t destination_bus,
                              uint8_t source,
                              uint8_t source_bus);
      
      SiedleInhomeBusMessage (uint32_t raw_msg) { raw_msg_ = raw_msg; }

      /// Bits that carry command, destination and source (frame bits excluded)
      static const uint32_t FIELD_MASK = 0x1FFFC7FC;

      /// Short name of a known command ("ring", "door_open", ...), "unknown" otherwise
      static const char *command_name(uint8_t command);
      static bool fields_valid(int command, int destination, int source, int destination_bus=8, int source_bus=8) {
        return command >= 0 && command <= 63 && destination >= 0 && destination <= 31 &&
          source >= 0 && source <= 31 && destination_bus >= 0 && destination_bus <= 15 &&
          source_bus >= 0 && source_bus <= 15;
      }
      static int parse_field(const char *text, int maximum) {
        if (!text) return -1;
        while (std::isspace(static_cast<unsigned char>(*text))) text++;
        if (!*text) return -1;
        const int base = text[0] == '0' && (text[1] == 'x' || text[1] == 'X') ? 16 : 10;
        char *end; errno = 0;
        const long value = std::strtol(text, &end, base);
        if (end == text || errno == ERANGE || value < 0 || value > maximum) return -1;
        while (std::isspace(static_cast<unsigned char>(*end))) end++;
        return *end ? -1 : static_cast<int>(value);
      }

      uint32_t get_raw() { return raw_msg_; }
      std::string get_string();
      bool has_expected_frame_bits();
      bool log_unexpected_bits();
      
      uint8_t get_command();
      uint8_t get_destination();
      uint8_t get_destination_bus();
      uint8_t get_source();
      uint8_t get_source_bus();

    protected:
      uint32_t raw_msg_;

      uint8_t get_msg_prolog();
      uint8_t get_msg_middle();
      uint8_t get_msg_epilog();
  };

}  // namespace siedle_inhome_bus
}  // namespace esphome
