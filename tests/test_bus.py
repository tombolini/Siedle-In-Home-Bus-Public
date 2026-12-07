"""Compile the real bus implementation against a minimal GPIO/timer harness.

Run: python3 -m unittest discover -s tests -v
These tests exercise the production queue and ISR state machine, not a reimplementation.
"""
import pathlib
import shutil
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPONENT = ROOT / 'firmware/components/siedle_inhome_bus'
STUB = r'''
#pragma once
#include <cstdint>
#include <cinttypes>
#include <cstdio>
#include <functional>
#include <string>
#define IRAM_ATTR
#define HOT
#define ESP_LOGD(...) ((void)0)
#define ESP_LOGE(...) ((void)0)
#define ESP_LOGW(...) ((void)0)
#define ESP_LOGI(...) ((void)0)
#define ESP_LOGCONFIG(...) ((void)0)
#define LOG_PIN(...) ((void)0)
#define LOG_BINARY_SENSOR(...) ((void)0)
#define YESNO(x) ((x) ? "yes" : "no")
#define portMUX_INITIALIZER_UNLOCKED 0
#define portENTER_CRITICAL(x) do {if(test_before_lock)test_before_lock();} while(0)
#define portEXIT_CRITICAL(x) ((void)0)
#define portENTER_CRITICAL_ISR(x) ((void)0)
#define portEXIT_CRITICAL_ISR(x) ((void)0)
using portMUX_TYPE = int;
using esp_err_t = int;
using esp_timer_handle_t = void *;
constexpr int ESP_OK = 0, ESP_TIMER_ISR = 1;
inline bool fail_timer = false, fail_save = false, fail_sync = false;
inline unsigned sync_calls=0;
inline std::function<void()> test_before_lock;
struct esp_timer_create_args_t {
  void (*callback)(void *); void *arg; int dispatch_method; const char *name; bool skip_unhandled_events;
};
inline int esp_timer_create(const esp_timer_create_args_t *, esp_timer_handle_t *) { return 0; }
inline int esp_timer_start_periodic(esp_timer_handle_t, uint64_t) { return fail_timer ? -1 : 0; }
inline int esp_timer_stop(esp_timer_handle_t) { return 0; }
inline const char *esp_err_to_name(int) { return "test"; }
namespace esphome {
class ESPPreferenceObject {
 public: template<class T> bool load(T *) { return false; } template<class T> bool save(const T *) { return !fail_save; }
};
class Preferences {
 public: template<class T> ESPPreferenceObject make_preference(uint32_t) { return {}; } bool sync() { sync_calls++;return !fail_sync; }
};
inline Preferences preferences; inline Preferences *global_preferences = &preferences;
inline uint32_t test_ms = 10000;
inline uint32_t millis() { return test_ms; }
inline uint32_t micros() { return test_ms * 1000; }
namespace setup_priority { constexpr float HARDWARE = 800; }
namespace gpio { constexpr int INTERRUPT_RISING_EDGE = 1; }
class Component {
 bool failed = false;
 public:
 virtual ~Component() = default;
 virtual void setup() {} virtual void loop() {} virtual void dump_config() {} virtual void on_shutdown() {}
 virtual float get_setup_priority() const { return 0; }
 bool is_failed() const { return failed; }
 void mark_failed() { failed = true; }
};
class ISRInternalGPIOPin {
 bool *state_ = nullptr;
 public:
 ISRInternalGPIOPin() = default;
 explicit ISRInternalGPIOPin(bool *state) : state_(state) {}
 bool digital_read() const { return *state_; }
 void digital_write(bool value) { *state_ = value; }
};
class InternalGPIOPin {
 public:
 bool state = false;
 void setup() {}
 bool digital_read() const { return state; }
 void digital_write(bool value) { state = value; }
 ISRInternalGPIOPin to_isr() { return ISRInternalGPIOPin(&state); }
 template<class T> void attach_interrupt(void (*)(T *), T *, int) {}
};
template<class... Args> class Trigger {
 public:
 std::function<void(Args...)> callback;
 void trigger(Args... args) { if (callback) callback(args...); }
};
namespace binary_sensor {
class BinarySensor {
 public:
 bool state = false;
 bool has_state() const { return true; }
 void publish_state(bool value) { state = value; }
 void publish_initial_state(bool value) { state = value; }
};
}
}
'''
HARNESS = r'''
#include <cassert>
#include "SiedleInhomeBus.h"
using namespace esphome;
using namespace esphome::siedle_inhome_bus;
class Bus : public SiedleInhomeBus {
 public:
 InternalGPIOPin carrier, rx, load, tx;
 Bus() {
   set_carrier_pin(&carrier); set_rx_pin(&rx); set_load_pin(&load); set_tx_pin(&tx); setup();
 }
 size_t queued() const { return tx_queue_.size(); }
 uint8_t front_command() { return SiedleInhomeBusMessage(tx_queue_.front().raw).get_command(); }
 bool idle() const {return bus_status_==SiedleInhomeBus::idle;}
 void rise(){gpio_intr();}
 void receive(uint32_t raw){carrier.state=true;rise();for(int bit=31;bit>=0;bit--){rx.state=bitRead(raw,bit);ticks(bit==31?2:4);}carrier.state=false;ticks(8);loop();}
 void inject(uint32_t raw) {const auto head=rx_head_.load();rx_queue_[head%RX_QUEUE_SIZE]=raw;rx_head_.store(head+1);}
 void ticks(int n) { for (int i=0; i<n; ++i) timer_intr(); }
};
int main() {
 // API/MQTT integers must be validated before narrowing to 8-bit message fields.
 {
   Bus bus;bus.set_opener_enabled(true);
   assert(!bus.send_message(268,16,20));assert(!bus.send_message(12,272,20));
   assert(!bus.send_message(-244,16,20));assert(!bus.send_message(12,16,-236));
   assert(!bus.send_message(12,16,20,256,8));assert(!bus.send_automatic_message(268,16,20));
   assert(bus.queued()==0&&!bus.load.state);
   assert(SiedleInhomeBusMessage::parse_field("0x0C",63)==12);
   assert(SiedleInhomeBusMessage::parse_field("08",31)==8);
   for(const char *bad:{"", "12oops", "999999999999999999999999999999", "-1", "0x", "256"})
     assert(SiedleInhomeBusMessage::parse_field(bad,63)==-1);
 }
 // A carrier arriving between the optimistic check and TX critical section wins.
 {
   Bus bus;assert(bus.send_message(44,0,20));int locks=0;
   test_before_lock=[&](){if(++locks==2)bus.carrier.state=true;};bus.loop();test_before_lock={};
   assert(bus.queued()==1&&!bus.load.state&&bus.get_sent_count()==0);
   bus.carrier.state=false;test_ms+=21;bus.loop();assert(bus.load.state);
 }
 // RX timer start failure must not leave the receiver stuck in 'receiving'.
 {
   Bus bus;fail_timer=true;bus.carrier.state=true;bus.rise();
   assert(bus.idle()&&bus.get_timer_start_error_count()==1);
   fail_timer=false;bus.carrier.state=false;
   bus.receive(SiedleInhomeBusMessage(9,16,8,20,8).get_raw());assert(bus.get_received_count()==1);
 }
 // sync() failures must leave history dirty and retry at a bounded rate.
 {
   Bus bus;bus.restore_history();bus.history.add("WiFi disconnected",1000000,1);
   fail_sync=true;bus.save_history(true);assert(bus.history.dirty);
   auto attempts=sync_calls;bus.save_history();assert(sync_calls==attempts);
   test_ms+=300001;fail_sync=false;bus.save_history();assert(!bus.history.dirty);
   bus.history.add("API disconnected",1000000,2);fail_save=true;bus.save_history(true);
   assert(bus.history.dirty);fail_save=false;test_ms+=300001;bus.save_history();assert(!bus.history.dirty);
 }

 // Refilled RX queues must yield to HTTP/WiFi/watchdog instead of draining forever.
 {
   Bus bus;int callbacks=0;MessageTrigger received(&bus);
   received.callback=[&](auto,auto,auto,auto raw){callbacks++;if(callbacks<100)bus.inject(raw);};
   bus.inject(0x12345678);bus.loop();assert(callbacks==1);
   bus.loop();assert(callbacks==2);
 }

 // The lockout applies even to direct/raw sends, and removes only pending unlocks.
 {
   Bus bus;
   assert(!bus.send_message(0x0C, 16, 20));
   bus.set_opener_enabled(true);
   assert(bus.send_message(0x0C, 16, 20));
   assert(bus.send_message(0x2C, 0, 20));
   bus.set_opener_enabled(false);
   assert(bus.queued() == 1 && bus.front_command() == 0x2C);
   assert(bus.get_sent_count() == 0);
 }
 // One queued unlock, completion after exactly 32 x 4 ticks, callback outside ISR.
 {
   Bus bus; bus.set_opener_enabled(true);
   SentTrigger sent(&bus); int callbacks = 0;
   sent.callback = [&](auto command, auto destination, auto source, auto) {
     assert(command == 0x0C && destination == 16 && source == 20); callbacks++;
   };
   assert(bus.send_message(0x0C,16,20));
   assert(!bus.send_message(0x0C,16,20));
   bus.loop();
   assert(bus.load.state && bus.get_sent_count() == 0 && callbacks == 0);
   bus.ticks(127); bus.loop();
   assert(bus.get_sent_count() == 0 && callbacks == 0);
   bus.ticks(1);
   assert(!bus.load.state && bus.tx.state && callbacks == 0);
   bus.loop();
   assert(bus.get_sent_count() == 1 && callbacks == 1);
   bus.loop(); assert(callbacks == 1);
   assert(!bus.send_message(0x0C,16,20)); // raw sends share the rate limit
   test_ms += 3000; bus.ticks(8);
   assert(bus.send_message(0x0C,16,20));
 }
 // Timeout is observable and must never report an unlock sent.
 {
   Bus bus; bus.set_opener_enabled(true); bus.carrier.state = true;
   SendFailedTrigger failed(&bus); int failures = 0;
   failed.callback = [&](auto cmd, auto, auto, auto, std::string reason) {
     assert(cmd == 0x0C && reason.find("Failed:") == 0); failures++;
   };
   assert(bus.send_message(0x0C,16,20)); bus.loop(); test_ms += 5001; bus.loop();
   assert(bus.queued() == 0 && bus.get_sent_count() == 0 && failures == 1);
 }
 // OTA drains queued requests and prevents new ones.
 {
   Bus bus; bus.set_opener_enabled(true);
   assert(bus.send_message(0x0C,16,20)); bus.set_send_enabled(false);
   assert(bus.queued() == 0 && !bus.send_message(0x0C,16,20));
 }
 // Failure to arm the timer releases the pins and cannot claim success.
 {
   Bus bus; bus.set_opener_enabled(true); fail_timer = true;
   assert(bus.send_message(0x0C,16,20)); bus.loop();
   assert(!bus.load.state && bus.tx.state && bus.get_sent_count() == 0);
   test_ms += 5001; bus.loop();
   assert(bus.queued() == 0 && bus.get_send_error_count() == 1);
   fail_timer = false;
 }
 // Automatic permission is rechecked when the queued command would actually send.
 {
   Bus bus; bus.set_opener_enabled(true); bool allowed=true;
   bus.set_auto_send_guard([&](){ return allowed; });
   bus.carrier.state=true;
   assert(bus.send_automatic_message(0x0C,16,20)); bus.loop(); allowed=false;
   bus.carrier.state=false; bus.loop();
   assert(bus.queued()==0 && bus.get_sent_count()==0 && !bus.load.state);
   assert(bus.send_message(0x2C,0,20)); bus.cancel_automatic(); assert(bus.queued()==1);
 }
 // Cancellation removes automatic requests without filtering manual/light requests.
 // Missing home WiFi blocks manual, automatic and raw software unlocks; light stays usable.
 {
   Bus bus; bus.set_opener_enabled(true); bool network=false;
   bus.set_opener_access_guard([&](){return network;});bus.set_auto_send_guard([](){return true;});
   assert(!bus.send_message(0x0C,16,20));assert(!bus.send_automatic_message(0x0C,16,20));
   SiedleInhomeBusMessage raw(0x0C,16,8,20,8);assert(!bus.send_message(raw));
   assert(bus.send_message(0x2C,0,20));bus.loop();bus.ticks(128);bus.loop();
   network=true;test_ms+=4000;bus.carrier.state=true;
   assert(bus.send_automatic_message(0x0C,16,20));network=false;bus.carrier.state=false;bus.loop();
   assert(bus.queued()==0 && bus.get_sent_count()==1 && !bus.load.state);
 }
 // Cancellation removes automatic requests without filtering manual/light requests.
 {
   Bus bus; bus.set_opener_enabled(true); bus.set_auto_send_guard([](){return true;});
   assert(bus.send_automatic_message(0x0C,16,20)); assert(bus.send_message(0x2C,0,20));
   bus.cancel_automatic(); assert(bus.queued()==1 && bus.front_command()==0x2C);
 }
 // Disabling while a frame is already active finishes that frame; never sends another.
 {
   Bus bus; bus.set_opener_enabled(true);
   assert(bus.send_message(0x0C,16,20)); bus.loop(); bus.set_opener_enabled(false);
   bus.ticks(128); bus.loop();
   assert(bus.get_sent_count() == 1 && bus.queued() == 0);
   assert(!bus.send_message(0x0C,16,20));
 }
}
'''

STRESS = HARNESS[:HARNESS.index('int main() {')] + r'''
int main(){
 for(uint32_t start:{0U,0xffff0000U}) {
   Bus bus;uint32_t sent=0,received=0;
   for(uint32_t second=0;second<100*3600;second++){
     test_ms=start+10000U+second*1000U;
     if(second%10==0){assert(bus.send_message(44,0,20));bus.loop();bus.ticks(128);bus.carrier.state=false;bus.ticks(8);bus.loop();sent++;}
     if(second%17==0){bus.receive(SiedleInhomeBusMessage(9,16,8,20,8).get_raw());received++;}
     bus.loop();assert(bus.get_sent_count()==sent&&bus.get_received_count()==received&&!bus.load.state);
   }
   assert(bus.queued()==0&&bus.get_timer_start_error_count()==0);
 }
}
'''

class BusRegressionTest(unittest.TestCase):
    def run_harness(self, source):
        compiler = shutil.which('clang++') or shutil.which('g++')
        self.assertIsNotNone(compiler, 'Install a C++ compiler')
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            (root / 'stub.h').write_text(STUB)
            for name in ['esphome/core/automation.h', 'esphome/core/component.h',
                         'esphome/core/hal.h', 'esphome/core/defines.h',
                         'esphome/core/helpers.h', 'esphome/core/log.h', 'esphome/core/preferences.h',
                         'esphome/components/binary_sensor/binary_sensor.h',
                         'esp_timer.h', 'freertos/FreeRTOS.h']:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('#include "stub.h"\n')
            (root / 'test.cpp').write_text(source)
            subprocess.run([compiler, '-std=c++17', '-fsanitize=address,undefined', '-fno-omit-frame-pointer', '-I'+str(root), '-I'+str(COMPONENT),
                            str(root / 'test.cpp'), str(COMPONENT / 'SiedleInhomeBus.cpp'),
                            str(COMPONENT / 'SiedleInhomeBusMessage.cpp'), '-o', str(root / 'test')], check=True)
            subprocess.run([str(root / 'test')], check=True)

    def test_production_queue_and_transmission(self):
        self.run_harness(HARNESS)

    def test_accelerated_100_hours_and_millis_wrap(self):
        self.run_harness(STRESS)
