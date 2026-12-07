#include <cstdint>
#include <cstdio>
#include "esphome/core/log.h"
#include "SiedleInhomeBusMessage.h"

namespace esphome {
namespace siedle_inhome_bus {

  static const uint8_t MSG_PROLOG = 0b010;
  static const uint8_t MSG_MIDDLE = 0b010;
  static const uint8_t MSG_EPILOG = 0b00;

  static const char *TAG = "siedle_inhome_bus.message";

  SiedleInhomeBusMessage::SiedleInhomeBusMessage (uint8_t command, uint8_t destination, uint8_t destination_bus, uint8_t source, uint8_t source_bus) {
    raw_msg_ = MSG_PROLOG;

    raw_msg_ = (raw_msg_<<6) | (command & 0x3F);

    raw_msg_ = (raw_msg_<<5) | (destination & 0x1F);

    raw_msg_ = (raw_msg_<<4) | (destination_bus & 0x0F);

    raw_msg_ = (raw_msg_<<3) + MSG_MIDDLE;

    raw_msg_ = (raw_msg_<<5) | (source & 0x1F);

    raw_msg_ = (raw_msg_<<4) | (source_bus & 0x0F);

    raw_msg_ = (raw_msg_<<2) + MSG_EPILOG;
  };
    
  const char *SiedleInhomeBusMessage::command_name(uint8_t command) {
    // Meanings from docs/collected-commands.md, not all confirmed
    switch (command) {
      case 0x01: return "sound_active";
      case 0x02: return "sound_start_2";
      case 0x04: return "cmd_04";
      case 0x05: return "cmd_05";
      case 0x09: return "ring";
      case 0x0C: return "door_open";
      case 0x21: return "sound_stop";
      case 0x28: return "cmd_28";
      case 0x2C: return "light";
      case 0x39: return "sound_start";
      default: return "unknown";
    }
  }

  std::string SiedleInhomeBusMessage::get_string() {
    char buf[80];
    snprintf(buf, sizeof(buf), "Command: 0x%02X (%s), Destination: %02X:%02X, Source: %02X:%02X",
             get_command(), command_name(get_command()), get_destination_bus(), get_destination(),
             get_source_bus(), get_source());
    return buf;
  }

  bool SiedleInhomeBusMessage::has_expected_frame_bits() {
    return get_msg_prolog() == MSG_PROLOG && get_msg_middle() == MSG_MIDDLE && get_msg_epilog() == MSG_EPILOG;
  }

  bool SiedleInhomeBusMessage::log_unexpected_bits() {
    bool is_unexpected = false;

    if ( get_msg_prolog() != MSG_PROLOG) {
      ESP_LOGW(TAG, "Unexpected prolog 0x%02X", get_msg_prolog());
      is_unexpected = true;
    }
    
    if ( get_msg_middle() != MSG_MIDDLE) {
      ESP_LOGW(TAG, "Unexpected middle 0x%02X", get_msg_middle());
      is_unexpected = true;
    }
    
    if ( get_msg_epilog() != MSG_EPILOG) {
      ESP_LOGW(TAG, "Unexpected epilog 0x%02X", get_msg_epilog());
      is_unexpected = true;
    }

    if ( is_unexpected) {
      ESP_LOGW(TAG, "  for %s", get_string().c_str());
    }

    return is_unexpected;
  }
  
  uint8_t SiedleInhomeBusMessage::get_msg_prolog() {
    return (bitRead(raw_msg_,31)<<2) +
           (bitRead(raw_msg_,30)<<1) +
           (bitRead(raw_msg_,29)<<0);
  }
  
  uint8_t SiedleInhomeBusMessage::get_command() {
    return (bitRead(raw_msg_,28)<<5) +
           (bitRead(raw_msg_,27)<<4) +
           (bitRead(raw_msg_,26)<<3) +
           (bitRead(raw_msg_,25)<<2) +
           (bitRead(raw_msg_,24)<<1) +
           (bitRead(raw_msg_,23)<<0);
  }
  uint8_t SiedleInhomeBusMessage::get_destination() {
    return (bitRead(raw_msg_,22)<<4) + 
           (bitRead(raw_msg_,21)<<3) + 
           (bitRead(raw_msg_,20)<<2) + 
           (bitRead(raw_msg_,19)<<1) + 
           (bitRead(raw_msg_,18)<<0);
  }

  uint8_t SiedleInhomeBusMessage::get_destination_bus() {
    return (bitRead(raw_msg_,17)<<3) +
           (bitRead(raw_msg_,16)<<2) +
           (bitRead(raw_msg_,15)<<1) +
           (bitRead(raw_msg_,14)<<0);
  }
  
  uint8_t SiedleInhomeBusMessage::get_msg_middle() {
    return (bitRead(raw_msg_,13)<<2) +
           (bitRead(raw_msg_,12)<<1) +
           (bitRead(raw_msg_,11)<<0);
  }

  uint8_t SiedleInhomeBusMessage::get_source() {
    return (bitRead(raw_msg_,10)<<4) +
           (bitRead(raw_msg_, 9)<<3) +
           (bitRead(raw_msg_, 8)<<2) +
           (bitRead(raw_msg_, 7)<<1) +
           (bitRead(raw_msg_, 6)<<0);
  }
  uint8_t SiedleInhomeBusMessage::get_source_bus() {
    return (bitRead(raw_msg_, 5)<<3) +
           (bitRead(raw_msg_, 4)<<2) +
           (bitRead(raw_msg_, 3)<<1) +
           (bitRead(raw_msg_, 2)<<0);
  }
  
  uint8_t SiedleInhomeBusMessage::get_msg_epilog() {
    return (bitRead(raw_msg_, 1)<<1) +
           (bitRead(raw_msg_, 0)<<0);
  }

}  // namespace siedle_inhome_bus
}  // namespace esphome