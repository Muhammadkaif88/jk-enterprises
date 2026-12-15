/*
 * EDUKKIT ERP - ESP32 + RC522 RFID Attendance Terminal
 * Wiring (ESP32 -> RC522 RFID Reader):
 *   3.3V -> 3V3 (NEVER connect RC522 to 5V!)
 *   GND  -> GND
 *   SDA  -> GPIO 5
 *   SCK  -> GPIO 18
 *   MOSI -> GPIO 23
 *   MISO -> GPIO 19
 *   RST  -> GPIO 4
 *   Buzzer (+) -> GPIO 15, (-) -> GND
 *
 * Libraries needed in Arduino IDE:
 *   1. MFRC522 by GithubCommunity
 *   2. ArduinoJson by Benoit Blanchon (v6 or v7)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ArduinoJson.h>

const char* WIFI_SSID = "YOUR_OFFICE_WIFI_NAME";
const char* WIFI_PASS = "YOUR_OFFICE_WIFI_PASSWORD";

// Replace with your live Vercel URL or local PC LAN IP:
// e.g. https://your-erp.vercel.app/api/staff-tracking/rfid/scan
const char* ERP_SCAN_URL = "https://YOUR-ERP-DOMAIN/api/staff-tracking/rfid/scan";

// Generate this key in ERP -> Staff Tracking -> Daily Attendance -> Configure RFID & Cards
const char* DEVICE_API_KEY = "PASTE_YOUR_DEVICE_KEY_HERE";

#define SS_PIN      5
#define RST_PIN     4
#define BUZZER_PIN  15

MFRC522 rfid(SS_PIN, RST_PIN);

void beepOk() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);
}

void beepError() {
  for (int i = 0; i < 2; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(90);
    digitalWrite(BUZZER_PIN, LOW);
    delay(90);
  }
}

String readUidHex() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  SPI.begin();
  rfid.PCD_Init();
  Serial.println("RC522 Initialized");

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected! IP: " + WiFi.localIP().toString());
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(50);
    return;
  }

  String cardUid = readUidHex();
  Serial.println("Tapped Card UID: " + cardUid);

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    String url = String(ERP_SCAN_URL);
    if (url.startsWith("https://")) {
      WiFiClientSecure client;
      client.setInsecure();
      http.begin(client, url);
    } else {
      http.begin(url);
    }

    http.addHeader("Content-Type", "application/json");
    http.addHeader("x-rfid-device-key", DEVICE_API_KEY);

    StaticJsonDocument<128> reqDoc;
    reqDoc["cardUid"] = cardUid;
    String body;
    serializeJson(reqDoc, body);

    int code = http.POST(body);
    String resp = http.getString();
    Serial.printf("HTTP %d -> %s\n", code, resp.c_str());

    if (code >= 200 && code < 300) {
      beepOk();
    } else {
      beepError();
    }
    http.end();
  } else {
    beepError();
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1500);
}
