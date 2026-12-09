#include <Wire.h>
#include <Adafruit_ADS1X15.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecure.h>

// 1. إعدادات شبكة الواي فاي
const char* ssid = "A";
const char* password = "12345678";

// 2. بيانات قاعدة بيانات Supabase
const char* host = "rxqabdaoqqrhfpeklvck.supabase.co";
const char* endpoint = "/rest/v1/sensor_readings";
const char* supabaseKey = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";

// 3. تعريف منافذ الحساسات
const int SDA_PIN  = 4;  // D2
const int SCL_PIN  = 5;  // D1
const int TRIG_PIN = 14; // D5
const int ECHO_PIN = 12; // D6

Adafruit_ADS1115 ads;
bool adsFound = false;

// تعريف كائن الاتصال مرة واحدة فقط لحماية الذاكرة من الامتلاء
WiFiClientSecure client;

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("\n=== بدء تشغيل نظام SEA GUARD AI ===");

  Wire.begin(SDA_PIN, SCL_PIN);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  if (ads.begin()) {
    ads.setGain(GAIN_ONE);
    adsFound = true;
    Serial.println("تم الاتصال بقطعة ADS1115 بنجاح!");
  } else {
    Serial.println("تنبيه: لم يتم العثور على ADS1115");
  }

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  Serial.print("جاري الاتصال بالواي فاي");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nتم الاتصال بالواي فاي بنجاح!");

  // إعداد التشفير مرة واحدة فقط لتقليل استهلاك الذاكرة
  client.setInsecure();
  client.setBufferSizes(1024, 512);
}

void loop() {
  // إعادة الاتصال بالواي فاي تلقائياً إذا انقطع
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("انقطع الواي فاي، جاري إعادة الاتصال...");
    WiFi.reconnect();
    delay(3000);
    return;
  }

  float ph_val = 7.0;
  float tds_val = 0.0;
  float turbidity_val = 0.0;
  float temp_val = 25.0;

  if (adsFound) {
    int16_t adc0 = ads.readADC_SingleEnded(0);
    int16_t adc1 = ads.readADC_SingleEnded(1);
    int16_t adc2 = ads.readADC_SingleEnded(2);

    float volt0 = ads.computeVolts(adc0);
    float volt1 = ads.computeVolts(adc1);
    float volt2 = ads.computeVolts(adc2);

    ph_val = 3.5 * volt0;
    tds_val = (133.42 * pow(volt1, 3) - 255.86 * pow(volt1, 2) + 857.39 * volt1) * 0.5;
    if (tds_val < 0) tds_val = 0;
    turbidity_val = volt2 * 100.0;
  }

  Serial.printf("pH: %.2f | TDS: %.1f | العكارة: %.1f | الحرارة: %.1f\n", 
                ph_val, tds_val, turbidity_val, temp_val);

  if (client.connect(host, 443)) {
    String jsonPayload = "{";
    jsonPayload += "\"tds_ppm\":" + String(tds_val, 2) + ",";
    jsonPayload += "\"turbidity_ntu\":" + String(turbidity_val, 2) + ",";
    jsonPayload += "\"temperature_c\":" + String(temp_val, 2) + ",";
    jsonPayload += "\"ph\":" + String(ph_val, 2);
    jsonPayload += "}";

    client.println(String("POST ") + endpoint + " HTTP/1.1");
    client.println(String("Host: ") + host);
    client.println("Content-Type: application/json");
    client.println(String("apikey: ") + supabaseKey);
    client.println("Prefer: return=minimal");
    client.print("Content-Length: ");
    client.println(jsonPayload.length());
    client.println("Connection: close");
    client.println();
    client.println(jsonPayload);

    unsigned long timeout = millis();
    while (client.available() == 0) {
      if (millis() - timeout > 5000) {
        Serial.println("انتهت مهلة انتظار رد السيرفر!");
        client.stop();
        delay(5000);
        return;
      }
      yield(); // إراحة المعالج لمنع إعادة التشغيل
    }

    String statusLine = client.readStringUntil('\n');
    Serial.print("رد السيرفر: ");
    Serial.println(statusLine);

    if (statusLine.indexOf("201") > 0 || statusLine.indexOf("200") > 0) {
      Serial.println("تم حفظ القراءات في موقعك بنجاح!");
    }
    client.stop();
  } else {
    Serial.println("فشل الاتصال بالسيرفر، سيتم المحاولة مرة أخرى...");
    client.stop();
  }

  // إرسال كل 10 ثوانٍ (يطابق سرعة تحديث موقعك ويحافظ على استقرار القطعة)
  delay(10000);
}
