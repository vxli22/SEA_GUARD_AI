
// =====================================
// SEA GUARD AI - Complete Frontend
// Supabase + YOLO + GPS + Arabic/English
// =====================================

// YOLO Backend (Modal) - رابط الخدمة المنشورة
const BACKEND_URL = "https://vxli22--sea-guard-ai-api.us-east.modal.run";

// Supabase Database
const SUPABASE_URL = "https://rxqabdaoqqrhfpeklvck.supabase.co";
const SUPABASE_KEY = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";

// =====================================
// Language Settings
// =====================================

let lang = "ar";

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  document.querySelectorAll("[data-ar][data-en]").forEach((el) => {
    el.innerHTML = el.dataset[lang];
  });

  const langBtn = document.getElementById("langBtn");

  if (langBtn) {
    langBtn.textContent = lang === "ar" ? "EN" : "AR";
  }
}

const langBtn = document.getElementById("langBtn");

if (langBtn) {
  langBtn.addEventListener("click", () => {
    lang = lang === "ar" ? "en" : "ar";
    applyLanguage();
    refreshSensors();
  });
}

applyLanguage();

// =====================================
// Supabase - Sensor Readings
// =====================================

async function refreshSensors() {
  const status = document.getElementById("connectionStatus");
  const message = document.getElementById("sensorMessage");

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/sensor_readings?select=tds_ppm,turbidity_ntu,temperature_c,ph,created_at&order=created_at.desc&limit=1`,
      {
        method: "GET",
        headers: {
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    if (!response.ok) {
      throw new Error("Supabase error: " + response.status);
    }

    const rows = await response.json();

    if (status) {
      status.textContent = lang === "ar" ? "متصل" : "Connected";
      status.classList.add("connected");
      status.classList.remove("error");
    }

    if (!rows.length) {
      if (message) {
        message.textContent = lang === "ar"
          ? "قاعدة البيانات متصلة، بانتظار قراءات الحساسات."
          : "Database connected. Waiting for sensor readings.";
      }

      return;
    }

    const data = rows[0];

    const fields = {
      tds_ppm: "tdsValue",
      turbidity_ntu: "turbidityValue",
      temperature_c: "temperatureValue",
      ph: "phValue"
    };

    Object.entries(fields).forEach(([key, id]) => {
      const element = document.getElementById(id);

      if (element) {
        element.textContent = data[key] ?? "--";
      }
    });

    const updated = document.getElementById("lastUpdate");

    if (updated) {
      updated.textContent = data.created_at
        ? new Date(data.created_at).toLocaleString(
            lang === "ar" ? "ar-SA" : "en-US"
          )
        : "--";
    }

    if (message) {
      message.textContent = lang === "ar"
        ? "تم تحديث قراءات الحساسات من قاعدة البيانات."
        : "Sensor readings updated from database.";
    }

  } catch (error) {
    console.error("Supabase error:", error);

    if (status) {
      status.textContent = lang === "ar" ? "غير متصل" : "Not connected";
      status.classList.add("error");
      status.classList.remove("connected");
    }

    if (message) {
      message.textContent = lang === "ar"
        ? "تعذر الاتصال بقاعدة البيانات."
        : "Could not connect to the database.";
    }
  }
}

// تحديث القراءات كل 10 ثوانٍ
refreshSensors();
setInterval(refreshSensors, 10000);

// =====================================
// YOLO - Image Detection (Modal)
// =====================================

const detectForm = document.getElementById("detectForm");

if (detectForm) {
  detectForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const input = document.getElementById("imageInput");
    const file = input && input.files ? input.files[0] : null;

    const message = document.getElementById("detectMessage");
    const canvas = document.getElementById("resultCanvas");
    const list = document.getElementById("results");
    const button = document.getElementById("analyzeBtn");

    if (!file) return;

    message.textContent = lang === "ar"
      ? "جارٍ تحليل الصورة..."
      : "Analyzing image...";

    list.innerHTML = "";
    canvas.hidden = true;
    button.disabled = true;

    try {
      const formData = new FormData();
      formData.append("image", file);

      // إرسال الصورة إلى Modal
      const response = await fetch(BACKEND_URL + "/detect", {
        method: "POST",
        body: formData
      });

      const responseText = await response.text();
      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        const preview = responseText
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 180);

        throw new Error(
          `الخادم أعاد صفحة بدل JSON (HTTP ${response.status}). ${preview || "استجابة فارغة"}`
        );
      }

      if (!response.ok || !data.ok) {
        throw new Error(
          data.detail || data.error || `HTTP ${response.status}: AI request failed`
        );
      }

      const image = new Image();
      const objectUrl = URL.createObjectURL(file);

      image.onload = () => {
        const maxWidth = 1000;
        const scale = Math.min(1, maxWidth / image.naturalWidth);

        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);

        const ctx = canvas.getContext("2d");

        ctx.drawImage(
          image,
          0,
          0,
          canvas.width,
          canvas.height
        );

        (data.detections || []).forEach((item) => {
          const [x1, y1, x2, y2] = item.xyxy || item.box;

          if (!item.xyxy && !item.box) return;

          const sx = canvas.width / image.naturalWidth;
          const sy = canvas.height / image.naturalHeight;

          const x = x1 * sx;
          const y = y1 * sy;
          const width = (x2 - x1) * sx;
          const height = (y2 - y1) * sy;

          ctx.lineWidth = Math.max(2, canvas.width / 400);
          ctx.strokeStyle = "#b9ff5b";
          ctx.strokeRect(x, y, width, height);

          const label = `${String(item.class || "LITTER").toUpperCase()} ${(item.confidence * 100).toFixed(1)}%`;

          ctx.font = "bold 14px Arial";

          const labelWidth = ctx.measureText(label).width + 12;

          ctx.fillStyle = "#b9ff5b";
          ctx.fillRect(
            x,
            Math.max(0, y - 24),
            labelWidth,
            24
          );

          ctx.fillStyle = "#173c2a";

          ctx.fillText(
            label,
            x + 6,
            Math.max(17, y - 7)
          );

          const li = document.createElement("li");

          li.textContent =
            `${item.class} — ${(item.confidence * 100).toFixed(1)}%`;

          list.appendChild(li);
        });

        canvas.hidden = false;
        URL.revokeObjectURL(objectUrl);

        const count = data.count ?? (data.detections || []).length;

        message.textContent = lang === "ar"
          ? `اكتمل التحليل: تم اكتشاف ${count} من النفايات`
          : `Analysis complete: ${count} item(s) detected`;
      };

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);

        message.textContent = lang === "ar"
          ? "تعذر عرض الصورة."
          : "Could not display the selected image.";
      };

      image.src = objectUrl;

    } catch (error) {
      console.error("YOLO error:", error);

      message.textContent =
        (lang === "ar" ? "تعذر التحليل: " : "Analysis failed: ") +
        error.message;

    } finally {
      button.disabled = false;
    }
  });
}

// =====================================
// GPS - Device Location
// =====================================

const getLocationBtn = document.getElementById("getLocationBtn");

if (getLocationBtn) {
  getLocationBtn.addEventListener("click", () => {
    const status = document.getElementById("gpsStatus");
    const coords = document.getElementById("gpsCoordinates");
    const map = document.getElementById("gpsMap");
    const badge = document.getElementById("gpsBadge");

    if (!navigator.geolocation) {
      status.textContent = lang === "ar"
        ? "المتصفح لا يدعم تحديد الموقع."
        : "Geolocation is not supported.";

      return;
    }

    status.textContent = lang === "ar"
      ? "جارٍ طلب إذن الموقع..."
      : "Requesting location permission...";

    getLocationBtn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const accuracy = Math.round(position.coords.accuracy);

        coords.hidden = false;

        coords.textContent = lang === "ar"
          ? `خط العرض: ${latitude.toFixed(6)} | خط الطول: ${longitude.toFixed(6)} | دقة تقريبية: ${accuracy} متر`
          : `Lat: ${latitude.toFixed(6)} | Lon: ${longitude.toFixed(6)} | Accuracy: ${accuracy} m`;

        map.src =
          `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - 0.01}%2C${latitude - 0.01}%2C${longitude + 0.01}%2C${latitude + 0.01}&layer=mapnik&marker=${latitude}%2C${longitude}`;

        map.hidden = false;

        badge.textContent = lang === "ar"
          ? "تم تحديد موقع الجهاز"
          : "Device location acquired";

        status.textContent = lang === "ar"
          ? "تم تحديد الموقع بنجاح."
          : "Location acquired successfully.";

        getLocationBtn.disabled = false;
      },

      (error) => {
        const messages = lang === "ar"
          ? {
              1: "رفضت إذن الموقع. اسمح للموقع بالوصول إلى موقع الجهاز من إعدادات المتصفح.",
              2: "تعذر تحديد الموقع. تحقق من GPS أو اتصال الجهاز.",
              3: "انتهت مهلة تحديد الموقع. حاول مرة أخرى."
            }
          : {
              1: "Location permission was denied.",
              2: "Unable to determine location.",
              3: "Location request timed out. Try again."
            };

        status.textContent = messages[error.code] ||
          (lang === "ar"
            ? "حدث خطأ أثناء تحديد الموقع."
            : "An error occurred while getting location.");

        getLocationBtn.disabled = false;
      },

      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000
      }
    );
  });
}
