#include "esphome/core/helpers.h"
#include "esphome/core/log.h"
#include "SiedleInhomeBus.h"

#ifdef USE_MQTT
#include "esphome/components/mqtt/mqtt_client.h"
#endif

namespace esphome
{
    namespace siedle_inhome_bus
    {

        static const char *TAG = "siedle_inhome_bus.component";

        static const uint32_t BIT_DURATION_US = 2000;
        static const uint8_t TICKS_PER_BIT = 4;
        static const uint8_t MESSAGE_BITS = 32;

        void SiedleInhomeBus::setup()
        {
            // Outputs first: TX and load transistors off before anything else happens
            this->load_pin_->setup();
            this->load_pin_->digital_write(false);
            this->tx_pin_->setup();
            this->tx_pin_->digital_write(true);

            // Inputs
            this->carrier_pin_->setup();
            this->rx_pin_->setup();

            // ISR Pins
            this->isr_carrier_pin_ = this->carrier_pin_->to_isr();
            this->isr_rx_pin_ = this->rx_pin_->to_isr();
            this->isr_load_pin_ = this->load_pin_->to_isr();
            this->isr_tx_pin_ = this->tx_pin_->to_isr();

            // Timer interrupt. Needs CONFIG_ESP_TIMER_SUPPORTS_ISR_DISPATCH_METHOD in sdkconfig (set by __init__.py).
            const esp_timer_create_args_t timer_args = {
                .callback = reinterpret_cast<void (*)(void *)>(&SiedleInhomeBus::s_timer_intr),
                .arg = this,
                .dispatch_method = ESP_TIMER_ISR,
                .name = "siedle_bus_timer",
                .skip_unhandled_events = false};
            esp_err_t err = esp_timer_create(&timer_args, &bus_timer_);
            if (err != ESP_OK)
            {
                ESP_LOGE(TAG, "esp_timer_create failed: %s", esp_err_to_name(err));
                this->mark_failed();
                return;
            }

            // Carrier GPIO interrupt (only after the timer exists)
            this->carrier_pin_->attach_interrupt(&SiedleInhomeBus::s_gpio_intr, this,
                                                 gpio::INTERRUPT_RISING_EDGE);
        }

        void SiedleInhomeBus::loop()
        {
            uint8_t aborted_at_bit = this->aborted_at_bit_.exchange(0, std::memory_order_relaxed);
            if (aborted_at_bit != 0)
            {
                if (aborted_at_bit == MESSAGE_BITS)
                    ESP_LOGD(TAG, "Short carrier pulse (noise), ignored");
                else
                    ESP_LOGW(TAG, "Carrier lost while receiving, telegram truncated, %d of %d bits missing",
                             aborted_at_bit, MESSAGE_BITS);
            }

            // Reset binary sensors set in the previous loop (use a delayed_off filter to hold them)
            for (const auto &[key, binary_sensor] : this->binary_sensors_)
            {
                if (binary_sensor->has_state() && binary_sensor->state)
                {
                    binary_sensor->publish_state(false);
                }
            }

            uint32_t tail = this->rx_tail_.load(std::memory_order_relaxed);
            // Bound one main-loop pass even if callbacks run slowly while new frames arrive.
            const uint32_t head = this->rx_head_.load(std::memory_order_acquire);
            for (uint8_t processed = 0; tail != head && processed < RX_QUEUE_SIZE; processed++)
            {
                uint32_t raw = this->rx_queue_[tail % RX_QUEUE_SIZE];
                tail++;
                this->rx_tail_.store(tail, std::memory_order_release);
                this->handle_received_(raw);
            }

            if (this->tx_complete_.exchange(false, std::memory_order_acquire))
            {
                SiedleInhomeBusMessage msg(this->active_tx_raw_);
                this->sent_count_++;
                this->publish_mqtt_telegram_("tx", this->active_tx_raw_);
                for (auto *trigger : this->sent_triggers_)
                    trigger->trigger(msg.get_command(), msg.get_destination(), msg.get_source(), this->active_tx_raw_);
            }
            this->try_send_();
        }

        void SiedleInhomeBus::handle_received_(uint32_t raw)
        {
            SiedleInhomeBusMessage msg(raw);
            this->received_count_++;

            bool unexpected = !msg.has_expected_frame_bits();
            if (unexpected)
                this->unexpected_count_++;

            if (this->enabled_dump_)
            {
                ESP_LOGI(TAG, "Received %s (raw 0x%08" PRIX32 ")", msg.get_string().c_str(), raw);
                msg.log_unexpected_bits();
            }
            this->publish_mqtt_telegram_("rx", raw);

            for (auto *trigger : this->message_triggers_)
            {
                trigger->trigger(msg.get_command(), msg.get_destination(), msg.get_source(), raw);
            }

            auto binary_sensor_itr = this->binary_sensors_.find(raw & SiedleInhomeBusMessage::FIELD_MASK);
            if (binary_sensor_itr != this->binary_sensors_.end())
            {
                binary_sensor_itr->second->publish_state(true);
            }
        }

        void SiedleInhomeBus::dump_config()
        {
            ESP_LOGCONFIG(TAG, "Siedle In-Home Bus");

            LOG_PIN("  Carrier Pin: ", this->carrier_pin_);
            LOG_PIN("  RX Pin:      ", this->rx_pin_);
            LOG_PIN("  Load Pin:    ", this->load_pin_);
            LOG_PIN("  TX Pin:      ", this->tx_pin_);
            ESP_LOGCONFIG(TAG, "  Dump: %s", YESNO(this->enabled_dump_));
            ESP_LOGCONFIG(TAG, "  Send guard time: %" PRIu32 " ms", this->send_guard_time_ms_);
            ESP_LOGCONFIG(TAG, "  Send timeout: %" PRIu32 " ms", this->send_timeout_ms_);
            ESP_LOGCONFIG(TAG, "  Sending enabled: %s", YESNO(this->send_enabled_));
#ifdef USE_MQTT
            ESP_LOGCONFIG(TAG, "  MQTT telegrams: %s", YESNO(this->mqtt_telegrams_));
#endif
            if (this->is_failed())
            {
                ESP_LOGE(TAG, "  Setup failed (bus timer could not be created)");
            }

            // Binary sensors
            for (const auto &[key, binary_sensor] : this->binary_sensors_)
            {
                LOG_BINARY_SENSOR("  ", "Binary Sensor:", binary_sensor);
                LOG_SIEDLE_MESSAGE("    ", binary_sensors_messages_[key]);
            }
        }

        void SiedleInhomeBus::set_send_enabled(bool enabled)
        {
            const bool changed = enabled != this->send_enabled_;
            this->send_enabled_ = enabled;
            if (!enabled)
            {
                while (!this->tx_queue_.empty())
                {
                    uint32_t raw = this->tx_queue_.front().raw;
                    this->tx_queue_.pop();
                    this->fail_send_(raw, "Sending disabled (update in progress)");
                }
            }
            if (changed)
                ESP_LOGI(TAG, "Sending %s", enabled ? "enabled" : "disabled");
        }

        bool SiedleInhomeBus::fail_send_(uint32_t raw, const char *reason)
        {
            this->send_error_count_++;
            SiedleInhomeBusMessage msg(raw);
            ESP_LOGW(TAG, "%s: %s", reason, msg.get_string().c_str());
            for (auto *trigger : this->send_failed_triggers_)
                trigger->trigger(msg.get_command(), msg.get_destination(), msg.get_source(), raw, std::string(reason));
            return false;
        }

        bool SiedleInhomeBus::opener_pending_() const
        {
            auto pending = this->tx_queue_;
            while (!pending.empty())
            {
                SiedleInhomeBusMessage msg(pending.front().raw);
                if (msg.get_command() == this->opener_command_)
                    return true;
                pending.pop();
            }
            return false;
        }

        void SiedleInhomeBus::set_opener_enabled(bool enabled)
        {
            this->opener_enabled_ = enabled;
            if (enabled)
                return;
            // Preserve non-opener commands and cancel every queued unlock.
            std::queue<PendingMessage> keep;
            while (!this->tx_queue_.empty())
            {
                PendingMessage pending = this->tx_queue_.front();
                uint32_t raw = pending.raw;
                this->tx_queue_.pop();
                SiedleInhomeBusMessage msg(raw);
                if (msg.get_command() == this->opener_command_)
                    this->fail_send_(raw, "Cancelled: door opener disabled");
                else
                    keep.push(pending);
            }
            this->tx_queue_.swap(keep);
        }

        void SiedleInhomeBus::restore_history()
        {
            if (this->history_loaded_) return;
            // Commit once per boot, independent of the 5-minute settings write interval.
            auto boot_preference = global_preferences->make_preference<uint32_t>(0x53424F31);
            boot_preference.load(&this->boot_count_);
            this->boot_count_++;
            if (!boot_preference.save(&this->boot_count_) || !global_preferences->sync())
                ESP_LOGW(TAG, "Could not persist boot count");
            this->history_preference_ = global_preferences->make_preference<ActivityHistory::Storage>(0x53494834);
            this->history_preference_.load(&this->history.storage);
            this->notes_preference_ = global_preferences->make_preference<ActivityHistory::NoteStorage>(0x534E4F31);
            this->notes_preference_.load(&this->history.notes);
            this->history.validate();
            this->history.retain_previous_boot(); // Do not assign this boot's clock to older undated diagnostics.
            this->history_loaded_ = true;
        }

        void SiedleInhomeBus::save_history(bool force)
        {
            if ((!force && this->is_bus_busy()) || !this->history_loaded_ || !this->history.dirty || (!force && millis()-this->last_history_save_ms_ < 300000)) return;
            // save() only queues data; sync() can still fail and drops failed pending saves.
            // Keep dirty on failure and retry no faster than the normal write interval.
            this->last_history_save_ms_ = millis();
            const bool stored = this->history_preference_.save(&this->history.storage) &&
                this->notes_preference_.save(&this->history.notes) && global_preferences->sync();
            if (stored) this->history.dirty = false;
            else ESP_LOGW(TAG, "History write failed; retaining data for retry");
        }

        void SiedleInhomeBus::cancel_automatic()
        {
            if (this->tx_queue_.empty()) return;
            std::queue<PendingMessage> keep;
            while (!this->tx_queue_.empty()) {
                auto pending = this->tx_queue_.front(); this->tx_queue_.pop();
                if (pending.automatic) this->fail_send_(pending.raw, "Cancelled: automatic opening no longer allowed");
                else keep.push(pending);
            }
            this->tx_queue_.swap(keep);
        }

        bool SiedleInhomeBus::send_automatic_message(int command, int destination, int source)
        {
            if (!SiedleInhomeBusMessage::fields_valid(command, destination, source)) {
                this->send_error_count_++;
                return false;
            }
            SiedleInhomeBusMessage msg(command, destination, 0x08, source, 0x08);
            return this->enqueue_(msg, true);
        }

        bool SiedleInhomeBus::publish_mqtt(const std::string &subtopic, const std::string &payload, bool retain)
        {
#ifdef USE_MQTT
            auto *client = mqtt::global_mqtt_client;
            if (client == nullptr || !client->is_connected())
                return false;
            return client->publish(client->get_topic_prefix() + "/" + subtopic, payload, 0, retain);
#else
            return false;
#endif
        }

        /// JSON telegram on <prefix>/telegram for logging and own decoders
        void SiedleInhomeBus::publish_mqtt_telegram_(const char *direction, uint32_t raw)
        {
#ifdef USE_MQTT
            if (!this->mqtt_telegrams_)
                return;
            SiedleInhomeBusMessage msg(raw);
            char buf[192];
            snprintf(buf, sizeof(buf),
                     "{\"dir\":\"%s\",\"cmd\":%u,\"name\":\"%s\",\"dst\":%u,\"dst_bus\":%u,"
                     "\"src\":%u,\"src_bus\":%u,\"raw\":\"%08" PRIX32 "\",\"frame_ok\":%s}",
                     direction, (unsigned) msg.get_command(), SiedleInhomeBusMessage::command_name(msg.get_command()),
                     (unsigned) msg.get_destination(), (unsigned) msg.get_destination_bus(),
                     (unsigned) msg.get_source(), (unsigned) msg.get_source_bus(), raw,
                     msg.has_expected_frame_bits() ? "true" : "false");
            this->publish_mqtt("telegram", buf);
#endif
        }

        bool SiedleInhomeBus::is_bus_busy() const
        {
            portENTER_CRITICAL(&this->lock_);
            const bool busy = this->bus_status_ != idle || this->carrier_pin_->digital_read() ||
                   (micros() - this->last_bus_activity_us_) < this->send_guard_time_ms_ * 1000;
            portEXIT_CRITICAL(&this->lock_);
            return busy;
        }

        bool SiedleInhomeBus::send_message(SiedleInhomeBusMessage &msg)
        { return this->enqueue_(msg, false); }

        bool SiedleInhomeBus::enqueue_(SiedleInhomeBusMessage &msg, bool automatic)
        {
            if (!this->send_enabled_)
                return this->fail_send_(msg.get_raw(), "Sending disabled (update in progress)");
            if (this->is_failed())
                return this->fail_send_(msg.get_raw(), "Sending unavailable");
            if (msg.get_command() == this->opener_command_)
            {
                if (!this->opener_enabled_)
                    return this->fail_send_(msg.get_raw(), "Blocked: door opener disabled");
                if (this->opener_access_guard_ && !this->opener_access_guard_())
                    return this->fail_send_(msg.get_raw(), "Blocked - opening via fallback hotspot is disabled");
                if (this->opener_pending_())
                    return this->fail_send_(msg.get_raw(), "Unlock already queued");
                if (this->opener_started_ && millis() - this->last_opener_started_ms_ < this->opener_min_interval_ms_)
                    return this->fail_send_(msg.get_raw(), "Wait 3 seconds between unlocks");
            }
            if (this->tx_queue_.size() >= TX_QUEUE_SIZE)
                return this->fail_send_(msg.get_raw(), "Send queue full");
            if (this->tx_queue_.empty())
            {
                this->tx_waiting_since_ = millis();
            }
            this->tx_queue_.push({msg.get_raw(), automatic});
            return true;
        }

        bool SiedleInhomeBus::send_message(int command, int destination, int source,
                                           int destination_bus, int source_bus)
        {
            if (!SiedleInhomeBusMessage::fields_valid(command, destination, source, destination_bus, source_bus))
            {
                this->send_error_count_++;
                ESP_LOGE(TAG, "Invalid message fields: command 0x%02X, destination 0x%02X:0x%02X, source 0x%02X:0x%02X",
                         command, destination_bus, destination, source_bus, source);
                return false;
            }
            SiedleInhomeBusMessage msg(command, destination, destination_bus, source, source_bus);
            return this->send_message(msg);
        }

        /// Send the next queued message once the bus has been free for the guard time
        void SiedleInhomeBus::try_send_()
        {
            if (this->tx_queue_.empty() || this->is_failed())
                return;

            uint32_t raw = this->tx_queue_.front().raw;
            uint32_t now_ms = millis();

            SiedleInhomeBusMessage queued(raw);
            if (queued.get_command() == this->opener_command_ && !this->opener_enabled_)
            {
                this->tx_queue_.pop();
                this->fail_send_(raw, "Cancelled: door opener disabled");
                return;
            }
            // Recheck mode, expiry, permission and schedule at dispatch, after any queue wait.
            // All software-originated unlocks, including raw API/MQTT, share the network gate.
            if (queued.get_command() == this->opener_command_ && this->opener_access_guard_ && !this->opener_access_guard_()) {
                this->tx_queue_.pop();
                this->fail_send_(raw, "Blocked - opening via fallback hotspot is disabled");
                return;
            }
            if (this->tx_queue_.front().automatic && (!this->auto_send_guard_ || !this->auto_send_guard_())) {
                this->tx_queue_.pop();
                this->fail_send_(raw, "Cancelled: automatic opening no longer allowed");
                return;
            }
            bool bus_free = !this->is_bus_busy();
            bool timer_failed = false;
            if (bus_free)
            {
                portENTER_CRITICAL(&this->lock_);
                // The carrier can have arrived since the first check, even if its GPIO ISR
                // is still waiting for this lock. Recheck every bus condition before driving TX.
                bus_free = this->bus_status_ == idle && !this->isr_carrier_pin_.digital_read() &&
                    micros() - this->last_bus_activity_us_ >= this->send_guard_time_ms_ * 1000;
                if (bus_free)
                {
                    this->active_tx_raw_ = raw;
                    this->transferred_msg_ = raw;
                    this->bits_left_ = MESSAGE_BITS - 1;
                    this->bit_ticks_left_ = TICKS_PER_BIT;
                    this->bus_status_ = sending;

                    // Enable load to write, first bit (MSB)
                    this->isr_load_pin_.digital_write(true);
                    this->isr_tx_pin_.digital_write(bitRead(raw, MESSAGE_BITS - 1));
                    if (esp_timer_start_periodic(bus_timer_, BIT_DURATION_US / TICKS_PER_BIT) != ESP_OK)
                    {
                        this->timer_start_errors_.fetch_add(1, std::memory_order_relaxed);
                        this->isr_tx_pin_.digital_write(true);
                        this->isr_load_pin_.digital_write(false);
                        this->bus_status_ = idle;
                        bus_free = false;
                        timer_failed = true;
                    }
                }
                portEXIT_CRITICAL(&this->lock_);
            }

            if (timer_failed) {
                this->tx_queue_.pop();
                this->tx_waiting_since_ = now_ms;
                this->fail_send_(raw, "Failed: bus timer unavailable");
                return;
            }

            if (bus_free)
            {
                SiedleInhomeBusMessage msg(raw);
                ESP_LOGI(TAG, "Sending %s", msg.get_string().c_str());
                this->tx_queue_.pop();
                this->tx_waiting_since_ = now_ms;
                if (msg.get_command() == this->opener_command_)
                {
                    this->last_opener_started_ms_ = now_ms;
                    this->opener_started_ = true;
                }
            }
            else if (now_ms - this->tx_waiting_since_ > this->send_timeout_ms_)
            {
                this->tx_queue_.pop();
                this->tx_waiting_since_ = now_ms;
                this->fail_send_(raw, "Failed: bus busy / transmit unavailable");
            }
        }

        /// GPIO interrupt routine, called on the rising edge of the carrier
        void IRAM_ATTR HOT SiedleInhomeBus::gpio_intr()
        {
            portENTER_CRITICAL_ISR(&this->lock_);
            this->last_bus_activity_us_ = micros();
            if (this->bus_status_ == idle)
            {
                // Start read, first sample in the middle of the first bit
                this->bus_status_ = receiving;
                this->bit_ticks_left_ = TICKS_PER_BIT / 2;
                this->bits_left_ = MESSAGE_BITS;
                this->transferred_msg_ = 0;
                if (esp_timer_start_periodic(bus_timer_, BIT_DURATION_US / TICKS_PER_BIT) != ESP_OK) {
                    this->timer_start_errors_.fetch_add(1, std::memory_order_relaxed);
                    this->bus_status_ = idle;
                }
            }
            portEXIT_CRITICAL_ISR(&this->lock_);
        }

        void IRAM_ATTR HOT SiedleInhomeBus::s_gpio_intr(SiedleInhomeBus *arg)
        {
            arg->gpio_intr();
        }

        /// Timer interrupt routine, called each BIT_DURATION_US / TICKS_PER_BIT
        void IRAM_ATTR HOT SiedleInhomeBus::timer_intr()
        {
            portENTER_CRITICAL_ISR(&this->lock_);

            switch (this->bus_status_)
            {
            case receiving:
            {
                if (--this->bit_ticks_left_ > 0)
                    break;

                if (!this->isr_carrier_pin_.digital_read())
                {
                    // Carrier lost: stop the timer so the next telegram starts with a fresh bit phase
                    esp_timer_stop(bus_timer_);
                    this->aborted_at_bit_ = this->bits_left_;
                    // Gone before the first sample (< half a bit): a noise pulse, not a telegram
                    if (this->bits_left_ == MESSAGE_BITS)
                        this->noise_pulse_count_.fetch_add(1, std::memory_order_relaxed);
                    else
                        this->receive_error_count_.fetch_add(1, std::memory_order_relaxed);
                    this->last_bus_activity_us_ = micros();
                    this->bus_status_ = idle;
                    break;
                }
                bool received_bit = this->isr_rx_pin_.digital_read();
                this->transferred_msg_ = (this->transferred_msg_ << 1) | (received_bit ? 1 : 0);

                if (--this->bits_left_ > 0)
                {
                    this->bit_ticks_left_ = TICKS_PER_BIT;
                }
                else
                {
                    // Transmission end - queue message
                    uint32_t head = this->rx_head_.load(std::memory_order_relaxed);
                    if (head - this->rx_tail_.load(std::memory_order_acquire) < RX_QUEUE_SIZE)
                    {
                        this->rx_queue_[head % RX_QUEUE_SIZE] = this->transferred_msg_;
                        this->rx_head_.store(head + 1, std::memory_order_release);
                    }
                    else
                    {
                        this->rx_overflow_count_.fetch_add(1, std::memory_order_relaxed);
                    }

                    // Wait until carrier is off
                    this->bus_status_ = terminating;
                    this->bit_ticks_left_ = 2 * TICKS_PER_BIT;
                }
                break;
            }

            case sending:
            {
                if (--this->bit_ticks_left_ > 0)
                    break;

                if (this->bits_left_ > 0)
                {
                    this->bits_left_--;
                    this->isr_tx_pin_.digital_write(bitRead(this->transferred_msg_, this->bits_left_));
                    this->bit_ticks_left_ = TICKS_PER_BIT;
                }
                else
                {
                    // End transmission: TX and load off. Notify automations from loop(), never the ISR.
                    this->isr_tx_pin_.digital_write(true);
                    this->isr_load_pin_.digital_write(false);
                    this->tx_complete_.store(true, std::memory_order_release);

                    // Wait until carrier is off
                    this->bus_status_ = terminating;
                    this->bit_ticks_left_ = 2 * TICKS_PER_BIT;
                }
                break;
            }

            case terminating:
                if (--this->bit_ticks_left_ > 0)
                    break;
                if (this->isr_carrier_pin_.digital_read())
                {
                    // Carrier still detected - wait another tick
                    this->bit_ticks_left_ = 1;
                }
                else
                {
                    esp_timer_stop(bus_timer_);
                    this->last_bus_activity_us_ = micros();
                    this->bus_status_ = idle;
                }
                break;

            default:
                // Idle: the timer should not be running
                esp_timer_stop(bus_timer_);
                break;
            }

            portEXIT_CRITICAL_ISR(&this->lock_);
        }

        void IRAM_ATTR HOT SiedleInhomeBus::s_timer_intr(SiedleInhomeBus *arg)
        {
            arg->timer_intr();
        }

    } // namespace siedle_inhome_bus
} // namespace esphome
