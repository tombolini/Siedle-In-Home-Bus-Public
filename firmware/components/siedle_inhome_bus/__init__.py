from esphome import automation, pins
import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components.esp32 import add_idf_sdkconfig_option
from esphome.const import (
    CONF_ID,
    CONF_RX_PIN,
    CONF_TX_PIN,
    CONF_DUMP,
    CONF_COMMAND,
    CONF_SOURCE,
    CONF_TRIGGER_ID,
)

MULTI_CONF = True
DEPENDENCIES = ["esp32"]
CONF_SIEDLE_INHOME_BUS_ID = "siedle_inhome_bus_id"
AUTO_LOAD = ["binary_sensor", "button"]

siedle_inhome_bus_ns = cg.esphome_ns.namespace("siedle_inhome_bus")
SiedleInhomeBus = siedle_inhome_bus_ns.class_("SiedleInhomeBus", cg.Component)

SiedleInhomeBusMessage = siedle_inhome_bus_ns.class_("SiedleInhomeBusMessage")
MessageTrigger = siedle_inhome_bus_ns.class_(
    "MessageTrigger",
    automation.Trigger.template(cg.uint8, cg.uint8, cg.uint8, cg.uint32),
)

SentTrigger = siedle_inhome_bus_ns.class_(
    "SentTrigger",
    automation.Trigger.template(cg.uint8, cg.uint8, cg.uint8, cg.uint32),
)

SendFailedTrigger = siedle_inhome_bus_ns.class_(
    "SendFailedTrigger",
    automation.Trigger.template(cg.uint8, cg.uint8, cg.uint8, cg.uint32, cg.std_string),
)

CONF_SOURCE_BUS = "source_bus"
CONF_DESTINATION = "destination"
CONF_DESTINATION_BUS = "destination_bus"

CONF_CARRIER_PIN = "carrier_pin"
CONF_LOAD_PIN = "load_pin"
CONFIG_MESSAGE_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(SiedleInhomeBusMessage),
        cv.Required(CONF_COMMAND): cv.All(cv.hex_int_range(max=63), cv.uint32_t),
        cv.Required(CONF_DESTINATION): cv.All(cv.hex_int_range(max=31), cv.uint8_t),
        cv.Optional(CONF_DESTINATION_BUS, default=0x08): cv.All(cv.hex_int_range(max=15), cv.uint8_t),
        cv.Required(CONF_SOURCE): cv.All(cv.hex_int_range(max=31), cv.uint8_t),
        cv.Optional(CONF_SOURCE_BUS, default=0x08): cv.All(cv.hex_int_range(max=15), cv.uint8_t),
    }
)

def new_Pmessage(config):
    return cg.new_Pvariable(
        config[CONF_ID],
        config[CONF_COMMAND],
        config[CONF_DESTINATION],
        config[CONF_DESTINATION_BUS],
        config[CONF_SOURCE],
        config[CONF_SOURCE_BUS],
    )

CONF_SEND_GUARD_TIME = "send_guard_time"
CONF_SEND_TIMEOUT = "send_timeout"
CONF_ON_MESSAGE = "on_message"
CONF_ON_SENT = "on_sent"
CONF_ON_SEND_FAILED = "on_send_failed"
CONF_MQTT_TELEGRAMS = "mqtt_telegrams"
CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(SiedleInhomeBus),
        cv.Required(CONF_CARRIER_PIN): pins.internal_gpio_input_pin_schema,
        cv.Required(CONF_RX_PIN): pins.internal_gpio_input_pin_schema,
        cv.Required(CONF_LOAD_PIN): pins.internal_gpio_output_pin_schema,
        cv.Required(CONF_TX_PIN): pins.internal_gpio_output_pin_schema,
        cv.Optional(CONF_DUMP, default=True): cv.boolean,
        cv.Optional("ui_fallback_password", default=""): cv.string_strict,
        # Minimum time the bus must be quiet before sending
        cv.Optional(CONF_SEND_GUARD_TIME, default="20ms"): cv.All(
            cv.positive_time_period_milliseconds,
            cv.Range(max=cv.TimePeriod(seconds=1)),
        ),
        # Drop a queued message if the bus stays busy for this long
        cv.Optional(CONF_SEND_TIMEOUT, default="5s"): cv.positive_time_period_milliseconds,
        # Publish every telegram as JSON on <mqtt topic_prefix>/telegram (only if mqtt is configured)
        cv.Optional(CONF_MQTT_TELEGRAMS, default=True): cv.boolean,
        cv.Optional(CONF_ON_MESSAGE): automation.validate_automation(
            {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(MessageTrigger)}
        ),
        cv.Optional(CONF_ON_SENT): automation.validate_automation(
            {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(SentTrigger)}
        ),
        cv.Optional(CONF_ON_SEND_FAILED): automation.validate_automation(
            {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(SendFailedTrigger)}
        ),
    }
).extend(cv.COMPONENT_SCHEMA)

async def to_code(config):
    # The bus timing runs in an esp_timer callback dispatched directly from the
    # timer interrupt. ESP-IDF only supports this when enabled in sdkconfig;
    # a -D build flag is not enough because ESP-IDF itself is built without it.
    add_idf_sdkconfig_option("CONFIG_ESP_TIMER_SUPPORTS_ISR_DISPATCH_METHOD", True)
    # Timer callbacks and the IDF timer functions they call must survive flash cache stalls.
    add_idf_sdkconfig_option("CONFIG_ESP_TIMER_IN_IRAM", True)

    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)

    pin = await cg.gpio_pin_expression(config[CONF_CARRIER_PIN])
    cg.add(var.set_carrier_pin(pin))
    pin = await cg.gpio_pin_expression(config[CONF_RX_PIN])
    cg.add(var.set_rx_pin(pin))
    pin = await cg.gpio_pin_expression(config[CONF_LOAD_PIN])
    cg.add(var.set_load_pin(pin))
    pin = await cg.gpio_pin_expression(config[CONF_TX_PIN])
    cg.add(var.set_tx_pin(pin))
    cg.add(var.set_dump(config[CONF_DUMP]))
    cg.add(var.set_ui_fallback_password(config["ui_fallback_password"]))
    cg.add(var.set_send_guard_time(config[CONF_SEND_GUARD_TIME]))
    cg.add(var.set_send_timeout(config[CONF_SEND_TIMEOUT]))
    cg.add(var.set_mqtt_telegrams(config[CONF_MQTT_TELEGRAMS]))

    for conf in config.get(CONF_ON_MESSAGE, []) + config.get(CONF_ON_SENT, []):
        trigger = cg.new_Pvariable(conf[CONF_TRIGGER_ID], var)
        await automation.build_automation(
            trigger,
            [
                (cg.uint8, "command"),
                (cg.uint8, "destination"),
                (cg.uint8, "source"),
                (cg.uint32, "raw"),
            ],
            conf,
        )

    for conf in config.get(CONF_ON_SEND_FAILED, []):
        trigger = cg.new_Pvariable(conf[CONF_TRIGGER_ID], var)
        await automation.build_automation(
            trigger,
            [(cg.uint8, "command"), (cg.uint8, "destination"), (cg.uint8, "source"),
             (cg.uint32, "raw"), (cg.std_string, "reason")],
            conf,
        )
