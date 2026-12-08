   #include <Wire.h>

const int SDA_PIN  = 4;  // D2
const int SCL_PIN  = 5;  // D1
const int TRIG_PIN = 14; // D5
const int ECHO_PIN = 12; // D6

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("\n=== اختبار اللوحة والحساسات ===");

  Wire.begin(SDA_PIN, SCL_PIN);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  // البحث عن قطعة ADS1115 في كل العناوين الممكنة
  bool found = false;
  for (byte address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      Serial.print("تم العثور على قطعة I2C على العنوان: 0x");
      Serial.println(address, HEX);
      found = true;
    }
  }
  if (!found) {
    Serial.println("لم يتم العثور على ADS1115 (تأكد من اللحام وأسلاك D1 و D2)");
  }
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  float distance = (duration == 0) ? -1 : (duration * 0.0343) / 2.0;

  Serial.print("قراءة حساس المسافة: ");
  if (distance < 0) Serial.println("غير موصل");
  else {
    Serial.print(distance);
    Serial.println(" cm");
  }

  delay(1500);
}
