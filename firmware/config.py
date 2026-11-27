"""Firmware configuration: pin map (mirrors hardware/schematic.md) and timing."""

FIRMWARE_VERSION = "0.1.0"

# --- pins (ESP32-C3-MINI-1) -----------------------------------------------
PIN_I2C_SDA = 6
PIN_I2C_SCL = 7
PIN_PIR = 3  # RTC GPIO, deep-sleep wake
PIN_BUTTON = 4  # RTC GPIO, active low
PIN_BUZZER = 21
PIN_LED_GREEN = 5
PIN_LED_RED = 10
PIN_VBAT_SENSE = 0  # ADC1_CH0
PIN_USB_SENSE = 1

I2C_FREQ = 100000
MLX90614_ADDR = 0x5A

# --- timing -----------------------------------------------------------------
SAMPLE_PERIOD_S = 10  # matches the detector's SAMPLE_PERIOD_S
STATUS_PERIOD_S = 300  # retained status message while awake
IDLE_CHECK_S = 60  # battery mode: IR check interval while cold
HEARTBEAT_S = 900  # battery mode: Wi-Fi check-in while cold
CHIME_MAX_S = 600  # chime stops after 10 min; LED keeps blinking
BUTTON_DEBOUNCE_MS = 30

# --- connectivity ------------------------------------------------------------
MQTT_PORT = 1883
MQTT_KEEPALIVE_S = 60
OUTBOX_MAX = 64  # queued messages kept while offline (oldest dropped first)
SECRETS_FILE = "secrets.json"  # written by comms/provisioning.py

# Battery thresholds (2×AAA alkaline, volts at the divider midpoint × 2)
BATTERY_FULL_V = 3.2
BATTERY_EMPTY_V = 2.0
BATTERY_LOW_PCT = 15
