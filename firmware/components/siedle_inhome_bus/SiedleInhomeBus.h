#pragma once

#include <atomic>
#include <map>
#include <functional>
#include <queue>
#include <string>
#include <vector>

#include "esphome/core/automation.h"
#include "esphome/core/component.h"
#include "esphome/core/hal.h"
#include "esphome/components/binary_sensor/binary_sensor.h"

#include "esp_timer.h"
#include "esphome/core/preferences.h"
#include "freertos/FreeRTOS.h"

#include "SiedleInhomeBusMessage.h"
#include "AutomationPolicy.h"

namespace esphome {
namespace siedle_inhome_bus {

static_assert(std::atomic<uint32_t>::is_always_lock_free, "Bus ISR requires lock-free 32-bit atomics");

class MessageTrigger;
class SentTrigger;
class SendFailedTrigger;

class SiedleInhomeBus : public Component {
 public:
  void setup() override;
  void loop() override;
  void dump_config() override;
  void on_shutdown() override { save_history(true); }
  // Run before everything else so the TX/load transistors are switched off as early as possible
  float get_setup_priority() const override { return setup_priority::HARDWARE; }

  void set_carrier_pin(InternalGPIOPin *carrier_pin) { carrier_pin_ = carrier_pin; }
  void set_rx_pin(InternalGPIOPin *rx_pin) { rx_pin_ = rx_pin; }
  void set_load_pin(InternalGPIOPin *load_pin) { load_pin_ = load_pin; }
  void set_tx_pin(InternalGPIOPin *tx_pin) { tx_pin_ = tx_pin; }
  void set_dump(bool enabled_dump) { enabled_dump_ = enabled_dump; }
  void set_send_guard_time(uint32_t ms) { send_guard_time_ms_ = ms; }
  void set_send_timeout(uint32_t ms) { send_timeout_ms_ = ms; }
  void set_mqtt_telegrams(bool enabled) { mqtt_telegrams_ = enabled; }

  void register_binary_sensor(binary_sensor::BinarySensor *obj, SiedleInhomeBusMessage *msg) {
    uint32_t key = msg->get_raw() & SiedleInhomeBusMessage::FIELD_MASK;
    binary_sensors_messages_[key] = msg;
    this->binary_sensors_[key] = obj;
    obj->publish_initial_state(false);
  }
  void register_message_trigger(MessageTrigger *trigger) { this->message_triggers_.push_back(trigger); }
  void register_sent_trigger(SentTrigger *trigger) { this->sent_triggers_.push_back(trigger); }
  void register_send_failed_trigger(SendFailedTrigger *trigger) { this->send_failed_triggers_.push_back(trigger); }

  /// Applies to all entry points, including raw API/MQTT messages. Does not interrupt an active frame.
  void set_opener_enabled(bool enabled);
  void set_opener_command(uint8_t command) { opener_command_ = command; }
  void set_opener_min_interval(uint32_t ms) { opener_min_interval_ms_ = ms; }

  void set_auto_policy(std::function<const char *()> policy) { auto_policy_ = std::move(policy); }
  const char *get_auto_status() const { return auto_policy_ ? auto_policy_() : "off"; }
  void restore_history();
  void save_history(bool force=false);
  ActivityHistory history;
  uint32_t get_boot_count() const { return boot_count_; }
  void set_auto_send_guard(std::function<bool()> guard) { auto_send_guard_ = std::move(guard); }
  void set_opener_access_guard(std::function<bool()> guard) { opener_access_guard_ = std::move(guard); }
  void cancel_automatic();
  bool send_automatic_message(int command, int destination, int source);
  void set_ui_fallback_password(const std::string &password) { ui_fallback_password_ = password; }
  const std::string &get_ui_fallback_password() const { return ui_fallback_password_; }

  /// Block sending (e.g. during OTA). Queued messages are dropped, new ones refused.
  void set_send_enabled(bool enabled);
  bool is_send_enabled() const { return this->send_enabled_; }
  /// True while a telegram is on the bus or the guard time after it has not passed
  bool is_bus_busy() const;

  /// Publish a payload to <MQTT topic prefix>/<subtopic>. Does nothing without the mqtt component
  /// or while it is disconnected. Returns true if the message was handed to the MQTT client.
  bool publish_mqtt(const std::string &subtopic, const std::string &payload, bool retain = false);

  /// Queue a message for sending. Returns false if the queue is full.
  bool send_message(SiedleInhomeBusMessage &msg);
  /// Queue a message built from its fields (for lambdas / Home Assistant actions).
  bool send_message(int command, int destination, int source, int destination_bus = 0x08,
                    int source_bus = 0x08);

  // Diagnostic counters (since boot)
  uint32_t get_received_count() const { return this->received_count_; }
  uint32_t get_sent_count() const { return this->sent_count_; }
  /// Telegrams that started but lost the carrier before the last bit (truncated telegrams)
  uint32_t get_receive_error_count() const { return this->receive_error_count_.load(); }
  /// Carrier pulses shorter than half a bit (1 ms): interference, never a telegram
  uint32_t get_noise_pulse_count() const { return this->noise_pulse_count_.load(); }
  uint32_t get_send_error_count() const { return this->send_error_count_; }
  uint32_t get_unexpected_count() const { return this->unexpected_count_; }
  uint32_t get_rx_overflow_count() const { return this->rx_overflow_count_.load(); }
  uint32_t get_timer_start_error_count() const { return this->timer_start_errors_.load(); }

 protected:
  uint32_t boot_count_{0};
  static const uint8_t RX_QUEUE_SIZE = 16;  // power of two
  static const uint8_t TX_QUEUE_SIZE = 8;

  // Bus settings
  InternalGPIOPin *carrier_pin_{nullptr};
  InternalGPIOPin *rx_pin_{nullptr};
  InternalGPIOPin *load_pin_{nullptr};
  InternalGPIOPin *tx_pin_{nullptr};
  bool enabled_dump_{true};
  uint32_t send_guard_time_ms_{20};
  uint32_t send_timeout_ms_{5000};

  // Binary sensors, keyed by the message fields (command, destination, source)
  std::map<uint32_t, binary_sensor::BinarySensor *> binary_sensors_;
  std::map<uint32_t, SiedleInhomeBusMessage *> binary_sensors_messages_;
  std::vector<MessageTrigger *> message_triggers_;
  std::vector<SentTrigger *> sent_triggers_;
  std::vector<SendFailedTrigger *> send_failed_triggers_;
  bool send_enabled_{true};
  bool mqtt_telegrams_{true};
  bool opener_enabled_{false};
  uint8_t opener_command_{0x0C};
  uint32_t opener_min_interval_ms_{3000};
  uint32_t last_opener_started_ms_{0};
  bool opener_started_{false};

  void publish_mqtt_telegram_(const char *direction, uint32_t raw);

  // Receive queue: written by the timer ISR (may run on the other core), read by loop().
  // Single producer / single consumer ring buffer, no heap allocation in the ISR.
  uint32_t rx_queue_[RX_QUEUE_SIZE];
  std::atomic<uint32_t> rx_head_{0};  // written by ISR
  std::atomic<uint32_t> rx_tail_{0};  // written by loop()

  // Send queue: only used from the main loop
  struct PendingMessage { uint32_t raw; bool automatic; };
  std::queue<PendingMessage> tx_queue_;
  std::function<bool()> auto_send_guard_;
  std::function<bool()> opener_access_guard_;
  std::function<const char *()> auto_policy_;
  ESPPreferenceObject history_preference_;
  ESPPreferenceObject notes_preference_;
  uint32_t last_history_save_ms_{0};
  bool history_loaded_{false};
  std::string ui_fallback_password_;
  bool enqueue_(SiedleInhomeBusMessage &msg, bool automatic);
  uint32_t tx_waiting_since_{0};

  void try_send_();
  void handle_received_(uint32_t raw);
  bool fail_send_(uint32_t raw, const char *reason);
  bool opener_pending_() const;

  // Completion is passed out of the ISR; automation/logging runs in loop().
  uint32_t active_tx_raw_{0};
  std::atomic<bool> tx_complete_{false};

  // Interrupt pins
  ISRInternalGPIOPin isr_carrier_pin_;
  ISRInternalGPIOPin isr_rx_pin_;
  ISRInternalGPIOPin isr_load_pin_;
  ISRInternalGPIOPin isr_tx_pin_;

  esp_timer_handle_t bus_timer_{nullptr};
  mutable portMUX_TYPE lock_ = portMUX_INITIALIZER_UNLOCKED;

  enum bus_status_t : uint8_t { idle, receiving, sending, terminating };

  // Shared between ISRs and loop()
  volatile bus_status_t bus_status_{idle};
  volatile uint32_t transferred_msg_{0};
  volatile uint8_t bits_left_{0};
  volatile uint16_t bit_ticks_left_{0};
  volatile uint32_t last_bus_activity_us_{0};
  std::atomic<uint32_t> aborted_at_bit_{0};
  std::atomic<uint32_t> timer_start_errors_{0};
  std::atomic<uint32_t> receive_error_count_{0};
  std::atomic<uint32_t> noise_pulse_count_{0};

  uint32_t received_count_{0};
  uint32_t sent_count_{0};
  uint32_t send_error_count_{0};
  uint32_t unexpected_count_{0};
  std::atomic<uint32_t> rx_overflow_count_{0};

  static void s_gpio_intr(SiedleInhomeBus *arg);
  void gpio_intr();

  static void s_timer_intr(SiedleInhomeBus *arg);
  void timer_intr();
};

/// on_message: fires for every telegram received from the bus
class MessageTrigger : public Trigger<uint8_t, uint8_t, uint8_t, uint32_t> {
 public:
  explicit MessageTrigger(SiedleInhomeBus *parent) { parent->register_message_trigger(this); }
};

/// on_sent: fires after all 32 bits have been transmitted, not an acknowledgement from the lock
class SentTrigger : public Trigger<uint8_t, uint8_t, uint8_t, uint32_t> {
 public:
  explicit SentTrigger(SiedleInhomeBus *parent) { parent->register_sent_trigger(this); }
};

class SendFailedTrigger : public Trigger<uint8_t, uint8_t, uint8_t, uint32_t, std::string> {
 public:
  explicit SendFailedTrigger(SiedleInhomeBus *parent) { parent->register_send_failed_trigger(this); }
};

}  // namespace siedle_inhome_bus
}  // namespace esphome
