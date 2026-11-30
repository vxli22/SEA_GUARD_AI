
// =====================================
// SEA GUARD AI - Supabase Sensors
// =====================================

const SUPABASE_URL = "https://rxqabdaoqqrhfpeklvck.supabase.co";

const SUPABASE_KEY = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";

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
      throw new Error("Supabase connection failed: " + response.status);
    }

    const rows = await response.json();

    if (!rows.length) {
      if (status) {
        status.textContent = lang === "ar" ? "متصل - لا توجد بيانات" : "Connected - No data";
        status.classList.remove("error");
        status.classList.add("connected");
      }

      if (message) {
        message.textContent = lang === "ar"
          ? "قاعدة البيانات متصلة، بانتظار قراءات الحساسات."
          : "Database connected. Waiting for sensor readings.";
      }
      return;
    }

    const data = rows[0];

    document.getElementById("tdsValue").textContent =
      data.tds_ppm ?? "--";

    document.getElementById("turbidityValue").textContent =
      data.turbidity_ntu ?? "--";

    document.getElementById("temperatureValue").textContent =
      data.temperature_c ?? "--";

    document.getElementById("phValue").textContent =
      data.ph ?? "--";

    const updated = document.getElementById("lastUpdate");

    if (updated) {
      updated.textContent = data.created_at
        ? new Date(data.created_at).toLocaleString(
            lang === "ar" ? "ar-SA" : "en-US"
          )
        : "--";
    }

    if (status) {
      status.textContent = lang === "ar" ? "متصل" : "Connected";
      status.classList.remove("error");
      status.classList.add("connected");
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
      status.classList.remove("connected");
      status.classList.add("error");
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
