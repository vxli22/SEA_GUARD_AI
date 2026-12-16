// =====================================
// SEA GUARD AI - Live Camera Frontend
// Supabase + YOLO + GPS + Arabic/English
// =====================================

const BACKEND_URL = "https://vxli22--sea-guard-ai-api.us-east.modal.run";
const SUPABASE_URL = "https://rxqabdaoqqrhfpeklvck.supabase.co";
const SUPABASE_KEY = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";
const STORAGE_BUCKET = "sea-guard-images";

let lang = "ar";
let cameraStream = null;
let detectionRunning = false;
let detectionTimer = null;
let detectionBusy = false;
let lastSavedAt = 0;

const DETECTION_INTERVAL_MS = 1600;
const SAVE_COOLDOWN_MS = 15000;

// =====================================
// Language
// =====================================

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  document.querySelectorAll("[data-ar][data-en]").forEach((el) => {
    el.innerHTML = el.dataset[lang];
  });

  const button = document.getElementById("langBtn");
  if (button) button.textContent = lang === "ar" ? "EN" : "AR";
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
// Supabase Headers - Original Version
// =====================================

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    ...extra
  };
}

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
        headers: supabaseHeaders({
          "Content-Type": "application/json"
        })
      }
    );

    if (!response.ok) {
      throw new Error("Supabase error: " + await response.text());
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
      if (element) element.textContent = data[key] ?? "--";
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
    console.error("Supabase sensor error:", error);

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

refreshSensors();
setInterval(refreshSensors, 10000);
