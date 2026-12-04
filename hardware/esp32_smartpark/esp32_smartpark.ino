/*
 * SmartPark IoT - ESP32 DevKit V1 Controller (4x HC-SR04 + 4x Red/Green LEDs)
 *
 * HARDWARE SAFETY WARNING:
 * HC-SR04 Echo pins output ~5V. ESP32 GPIO inputs are 3.3V tolerant ONLY.
 * ALWAYS connect a 1kΩ (series from Echo to GPIO) + 2kΩ (GPIO to GND) voltage
 * divider on EVERY Echo pin to step 5V down to ~3.33V.
 */

#include <WiFi.h>
#include <HTTPClient.h>

// ---------------- Configuration ----------------
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* API_BASE_URL = "http://192.168.1.100:5000/api/iot";
const char* DEVICE_ID = "ESP32_PARKING_01";
const char* DEVICE_API_KEY = "REPLACE_WITH_YOUR_IOT_DEVICE_KEY";
const char* FIRMWARE_VERSION = "1.0.0";

const unsigned long SAMPLE_INTERVAL_MS = 500;
const unsigned long HEARTBEAT_INTERVAL_MS = 30000;
const int DEBOUNCE_COUNT = 3;
const int SAMPLES_PER_READ = 5;

struct SlotConfig {
  const char* slotId;
  uint8_t trigPin;
  uint8_t echoPin;       // Connect via 1kΩ + 2kΩ voltage divider!
  uint8_t greenLedPin;   // 220Ω series resistor
  uint8_t redLedPin;     // 220Ω series resistor
  float thresholdCm;
  bool lastConfirmedOccupied;
  bool pendingOccupied;
  int consecutiveMatches;
  bool initialized;
};

SlotConfig slots[4] = {
  { "B-01", 13, 34, 25, 26, 25.0, false, false, 0, false },
  { "B-02", 14, 35, 27, 12, 25.0, false, false, 0, false },
  { "B-03", 16, 32, 18, 19, 25.0, false, false, 0, false },
  { "B-04", 17, 33, 21, 22, 25.0, false, false, 0, false }
};

unsigned long lastSampleAt = 0;
unsigned long lastHeartbeatAt = 0;

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.print("Connecting to WiFi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi connected. IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\nWiFi connection timed out; will retry.");
  }
}

float measureSingleDistanceCm(uint8_t trigPin, uint8_t echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  long duration = pulseIn(echoPin, HIGH, 30000); // 30ms timeout (~515 cm max)
  if (duration == 0) return -1.0;
  return (duration * 0.0343f) / 2.0f;
}

float measureMedianDistanceCm(uint8_t trigPin, uint8_t echoPin) {
  float readings[SAMPLES_PER_READ];
  int validCount = 0;

  for (int i = 0; i < SAMPLES_PER_READ; i++) {
    float d = measureSingleDistanceCm(trigPin, echoPin);
    if (d >= 0.0 && d <= 450.0) {
      readings[validCount++] = d;
    }
    delay(20);
  }

  if (validCount == 0) return -1.0;

  for (int i = 0; i < validCount - 1; i++) {
    for (int j = i + 1; j < validCount; j++) {
      if (readings[j] < readings[i]) {
        float tmp = readings[i];
        readings[i] = readings[j];
        readings[j] = tmp;
      }
    }
  }
  return readings[validCount / 2];
}

void setSlotLeds(const SlotConfig& slot, bool occupied) {
  digitalWrite(slot.redLedPin, occupied ? HIGH : LOW);
  digitalWrite(slot.greenLedPin, occupied ? LOW : HIGH);
}

bool postJson(const String& endpoint, const String& payload) {
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) return false;
  }

  HTTPClient http;
  http.begin(String(API_BASE_URL) + endpoint);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-id", DEVICE_ID);
  http.addHeader("x-device-key", DEVICE_API_KEY);
  http.setTimeout(5000);

  int httpCode = http.POST(payload);
  http.end();

  if (httpCode >= 200 && httpCode < 300) {
    return true;
  }
  Serial.printf("HTTP %s failed with code %d\n", endpoint.c_str(), httpCode);
  return false;
}

void sendHeartbeat() {
  String payload = "{";
  payload += "\"deviceId\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"firmwareVersion\":\"" + String(FIRMWARE_VERSION) + "\",";
  payload += "\"rssi\":" + String(WiFi.RSSI()) + ",";
  payload += "\"slots\":[\"B-01\",\"B-02\",\"B-03\",\"B-04\"]";
  payload += "}";

  if (postJson("/device-heartbeat", payload)) {
    Serial.println("Heartbeat sent.");
  }
}

void sendSensorUpdate(const SlotConfig& slot, float distance, bool occupied) {
  String payload = "{";
  payload += "\"deviceId\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"slotId\":\"" + String(slot.slotId) + "\",";
  payload += "\"distance\":" + String(distance, 2) + ",";
  payload += "\"occupancy\":\"" + String(occupied ? "OCCUPIED" : "FREE") + "\"";
  payload += "}";

  if (postJson("/sensor-data", payload)) {
    Serial.printf("Slot %s -> %s (%.2f cm)\n",
      slot.slotId, occupied ? "OCCUPIED" : "FREE", distance);
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) {
    pinMode(slots[i].trigPin, OUTPUT);
    pinMode(slots[i].echoPin, INPUT);
    pinMode(slots[i].greenLedPin, OUTPUT);
    pinMode(slots[i].redLedPin, OUTPUT);
    setSlotLeds(slots[i], false);
  }
  connectWiFi();
  sendHeartbeat();
}

void loop() {
  unsigned long now = millis();

  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatAt = now;
    sendHeartbeat();
  }

  if (now - lastSampleAt >= SAMPLE_INTERVAL_MS) {
    lastSampleAt = now;

    for (int i = 0; i < 4; i++) {
      float distance = measureMedianDistanceCm(slots[i].trigPin, slots[i].echoPin);
      if (distance < 0) continue; // Ignore timed-out / invalid pulse

      bool isOccupied = distance <= slots[i].thresholdCm;

      if (!slots[i].initialized) {
        slots[i].initialized = true;
        slots[i].lastConfirmedOccupied = isOccupied;
        slots[i].pendingOccupied = isOccupied;
        slots[i].consecutiveMatches = DEBOUNCE_COUNT;
        setSlotLeds(slots[i], isOccupied);
        sendSensorUpdate(slots[i], distance, isOccupied);
        continue;
      }

      if (isOccupied == slots[i].pendingOccupied) {
        slots[i].consecutiveMatches++;
      } else {
        slots[i].pendingOccupied = isOccupied;
        slots[i].consecutiveMatches = 1;
      }

      if (slots[i].consecutiveMatches >= DEBOUNCE_COUNT &&
          slots[i].pendingOccupied != slots[i].lastConfirmedOccupied) {
        slots[i].lastConfirmedOccupied = slots[i].pendingOccupied;
        setSlotLeds(slots[i], slots[i].lastConfirmedOccupied);
        sendSensorUpdate(slots[i], distance, slots[i].lastConfirmedOccupied);
      }
    }
  }
}