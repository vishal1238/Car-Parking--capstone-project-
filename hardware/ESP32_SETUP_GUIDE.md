# ESP32 Hardware Setup & Wiring Guide

## Bill of Materials
- 1 × ESP32 DevKit V1
- 4 × HC-SR04 Ultrasonic Sensors
- 4 × Red LEDs + 4 × Green LEDs
- 8 × 220Ω resistors (LED current limiting)
- 4 × 1kΩ resistors + 4 × 2kΩ resistors (5V → 3.3V Echo voltage dividers)
- Breadboard, jumper wires, and regulated 5V power supply

## Hardware Safety (Critical)
The HC-SR04 **ECHO** pin outputs **5V**, while ESP32 GPIOs are **3.3V max**. Never connect an Echo pin directly to an ESP32 GPIO.

For **every** Echo pin, wire a voltage divider:
```text
HC-SR04 ECHO ──[ 1kΩ ]──┬── ESP32 GPIO (Echo)
                        │
                     [ 2kΩ ]
                        │
                       GND
```
This steps 5V down to `5V × (2k / (1k + 2k)) = 3.33V`.

## GPIO Pin Assignments

| Slot | HC-SR04 TRIG | HC-SR04 ECHO (via divider) | Green LED (220Ω) | Red LED (220Ω) |
| :--- | :--- | :--- | :--- | :--- |
| `B-01` | GPIO 13 | GPIO 34 | GPIO 25 | GPIO 26 |
| `B-02` | GPIO 14 | GPIO 35 | GPIO 27 | GPIO 12 |
| `B-03` | GPIO 16 | GPIO 32 | GPIO 18 | GPIO 19 |
| `B-04` | GPIO 17 | GPIO 33 | GPIO 21 | GPIO 22 |

> **Power**: Power the HC-SR04 `VCC` pins from the regulated 5V supply (or `VIN` if USB-powered) and share a common `GND` with the ESP32.

## Arduino IDE Configuration
1. Install the **ESP32 by Espressif Systems** board package in Arduino IDE (`Tools → Board → Boards Manager`).
2. Select **DOIT ESP32 DEVKIT V1** and set Upload Speed to `115200`.
3. Open [esp32_smartpark.ino](file:///c:/Users/weber/Desktop/Car%20Parking/hardware/esp32_smartpark/esp32_smartpark.ino).
4. Set `WIFI_SSID`, `WIFI_PASSWORD`, `API_BASE_URL` (your server's LAN IP, e.g. `http://192.168.1.100:5000/api/iot`), and `DEVICE_API_KEY` (matching `IOT_DEVICE_KEY` in `server/.env` or a key generated via `POST /api/iot/devices/register`).
5. Upload and open Serial Monitor at `115200` baud.
