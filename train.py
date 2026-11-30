
// =====================================
// SEA GUARD AI - Supabase Connection
// =====================================

const SUPABASE_URL = "https://rxqabdaoqqrhfpeklvck.supabase.co";
const SUPABASE_KEY = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";

// =====================================
// Language Settings
// =====================================

const langBtn = document.getElementById("langBtn");
let currentLang = "ar";

function applyLanguage() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === "ar" ? "rtl" : "ltr";
    document.body.dir = currentLang === "ar" ? "rtl" : "ltr";

    document.querySelectorAll("[data-ar][data-en]").forEach(element => {
        element.innerHTML = element.getAttribute(`data-${currentLang}`);
    });

    if (langBtn) {
        langBtn.textContent = currentLang === "ar" ? "EN" : "AR";
    }
}

if (langBtn) {
    langBtn.addEventListener("click", () => {
        currentLang = currentLang === "ar" ? "en" : "ar";
        applyLanguage();
    });
}

// =====================================
// Demo Camera
// =====================================

const oceanVideo = document.getElementById("oceanVideo");
const cameraScreen = document.querySelector(".camera-screen");

if (oceanVideo && cameraScreen) {
    oceanVideo.addEventListener("canplay", () => {
        cameraScreen.classList.add("video-ready");
    });

    oceanVideo.addEventListener("error", () => {
        cameraScreen.classList.remove("video-ready");
    });

    oceanVideo.play().catch(() => {
        // The animated demo background remains visible if video is unavailable.
    });
}

// Demo clock
function updateDemoClock() {
    const clock = document.getElementById("demoClock");

    if (clock) {
        clock.textContent = new Date().toLocaleTimeString("en-GB", {
            hour12: false
        });
    }
}

updateDemoClock();
setInterval(updateDemoClock, 1000);

// =====================================
// Connection Status
// =====================================

function setConnectionStatus(type, message) {
    const status = document.getElementById("connectionStatus");

    if (!status) return;

    status.textContent = message;
    status.className = "connection-status";

    if (type) {
        status.classList.add(type);
    }
}

// =====================================
// Load Sensor Data from Supabase
// =====================================

async function loadSensorData() {
    const message = document.getElementById("sensorMessage");

    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/sensor_readings?select=esp32_id,tds_ppm,turbidity_ntu,temperature_c,ph,created_at&order=created_at.desc&limit=1`,
            {
                method: "GET",
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`
                }
            }
        );

        if (!response.ok) {
            const error = await response.text();
            throw new Error(error);
        }

        const readings = await response.json();

        setConnectionStatus(
            "connected",
            currentLang === "ar"
                ? "متصل بقاعدة البيانات"
                : "Database Connected"
        );

        if (readings.length === 0) {
            if (message) {
                message.textContent = currentLang === "ar"
                    ? "تم الاتصال بقاعدة البيانات، لكن لا توجد قراءات متاحة حتى الآن."
                    : "Database connected, but no readings are available yet.";
            }
            return;
        }

        const data = readings[0];

        const tds = document.getElementById("tdsValue");
        const turbidity = document.getElementById("turbidityValue");
        const temperature = document.getElementById("temperatureValue");
        const ph = document.getElementById("phValue");
        const lastUpdate = document.getElementById("lastUpdate");

        if (tds) tds.textContent = data.tds_ppm ?? "--";
        if (turbidity) turbidity.textContent = data.turbidity_ntu ?? "--";
        if (temperature) temperature.textContent = data.temperature_c ?? "--";
        if (ph) ph.textContent = data.ph ?? "--";

        if (lastUpdate && data.created_at) {
            const date = new Date(data.created_at);

            lastUpdate.textContent = date.toLocaleString(
                currentLang === "ar" ? "ar-SA" : "en-US"
            );
        }

        if (message) {
            message.textContent = currentLang === "ar"
                ? "تم تحديث بيانات الحساسات بنجاح."
                : "Sensor data updated successfully.";
        }

    } catch (error) {
        console.error("SEA GUARD AI Error:", error);

        setConnectionStatus(
            "error",
            currentLang === "ar" ? "خطأ في الاتصال" : "Connection Error"
        );

        if (message) {
            message.textContent = currentLang === "ar"
                ? "تعذر تحميل البيانات. تحقق من إعدادات قاعدة البيانات."
                : "Unable to load data. Check database settings.";
        }
    }
}

// =====================================
// Start Website
// =====================================

applyLanguage();
loadSensorData();

// Refresh sensor readings every 10 seconds
setInterval(loadSensorData, 10000);
