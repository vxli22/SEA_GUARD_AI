// SEA GUARD AI - Frontend
// Colab/ngrok backend URL (temporary; changes when the Colab tunnel restarts)
const BACKEND_URL = "https://dealt-postal-giddy.ngrok-free.dev";

let lang = "ar";

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-ar][data-en]").forEach((el) => {
    el.innerHTML = el.dataset[lang];
  });
  const langBtn = document.getElementById("langBtn");
  if (langBtn) langBtn.textContent = lang === "ar" ? "EN" : "AR";
}

const langBtn = document.getElementById("langBtn");
if (langBtn) {
  langBtn.addEventListener("click", () => {
    lang = lang === "ar" ? "en" : "ar";
    applyLanguage();
  });
}
applyLanguage();

// Sensor readings remain separate from the temporary Colab AI endpoint.
async function refreshSensors() {
  try {
    const response = await fetch("/api/sensors");
    if (!response.ok) return;
    const data = await response.json();
    const fields = {
      ph: "phValue",
      tds: "tdsValue",
      turbidity: "turbidityValue",
      temperature: "temperatureValue"
    };
    Object.entries(fields).forEach(([key, id]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = data[key] ?? "--";
    });
    const updated = document.getElementById("lastUpdate");
    if (updated) updated.textContent = data.updated_at || "--";
    const status = document.getElementById("connectionStatus");
    if (status) {
      status.textContent = lang === "ar" ? "متصل" : "Connected";
      status.classList.add("connected");
      status.classList.remove("error");
    }
  } catch (error) {
    const status = document.getElementById("connectionStatus");
    if (status) {
      status.textContent = lang === "ar" ? "غير متصل" : "Not connected";
      status.classList.add("error");
      status.classList.remove("connected");
    }
  }
}
refreshSensors();
setInterval(refreshSensors, 10000);

// Send an uploaded image to the trained YOLO model running in Colab.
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

    message.textContent = lang === "ar" ? "جارٍ تحليل الصورة..." : "Analyzing image...";
    list.innerHTML = "";
    canvas.hidden = true;
    button.disabled = true;

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch(BACKEND_URL + "/detect", {
        method: "POST",
        headers: { "ngrok-skip-browser-warning": "true" },
        body: formData
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "AI request failed");
      }

      const image = new Image();
      const objectUrl = URL.createObjectURL(file);
      image.onload = () => {
        const maxWidth = 1000;
        const scale = Math.min(1, maxWidth / image.naturalWidth);
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

        data.detections.forEach((item) => {
          const [x1, y1, x2, y2] = item.box;
          const sx = canvas.width / image.naturalWidth;
          const sy = canvas.height / image.naturalHeight;
          const x = x1 * sx, y = y1 * sy;
          const width = (x2 - x1) * sx, height = (y2 - y1) * sy;
          ctx.lineWidth = Math.max(2, canvas.width / 400);
          ctx.strokeStyle = "#b9ff5b";
          ctx.strokeRect(x, y, width, height);
          const label = `LITTER ${(item.confidence * 100).toFixed(1)}%`;
          ctx.font = "bold 14px Arial";
          const labelWidth = ctx.measureText(label).width + 12;
          ctx.fillStyle = "#b9ff5b";
          ctx.fillRect(x, Math.max(0, y - 24), labelWidth, 24);
          ctx.fillStyle = "#173c2a";
          ctx.fillText(label, x + 6, Math.max(17, y - 7));
          const li = document.createElement("li");
          li.textContent = `${item.class} — ${(item.confidence * 100).toFixed(1)}%`;
          list.appendChild(li);
        });

        canvas.hidden = false;
        URL.revokeObjectURL(objectUrl);
        message.textContent = lang === "ar"
          ? `اكتمل التحليل: تم اكتشاف ${data.count} من النفايات`
          : `Analysis complete: ${data.count} litter item(s) detected`;
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        throw new Error("Could not display the selected image");
      };
      image.src = objectUrl;
    } catch (error) {
      message.textContent = (lang === "ar" ? "تعذر التحليل: " : "Analysis failed: ") + error.message;
    } finally {
      button.disabled = false;
    }
  });
}


// Device GPS: browser location permission is required (HTTPS on GitHub Pages).
const getLocationBtn = document.getElementById("getLocationBtn");
if (getLocationBtn) {
  getLocationBtn.addEventListener("click", () => {
    const status = document.getElementById("gpsStatus");
    const coords = document.getElementById("gpsCoordinates");
    const map = document.getElementById("gpsMap");
    const badge = document.getElementById("gpsBadge");

    if (!navigator.geolocation) {
      status.textContent = lang === "ar" ? "المتصفح لا يدعم تحديد الموقع." : "Geolocation is not supported by this browser.";
      return;
    }

    status.textContent = lang === "ar" ? "جارٍ طلب إذن الموقع..." : "Requesting location permission...";
    getLocationBtn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const accuracy = Math.round(position.coords.accuracy);

        coords.hidden = false;
        coords.textContent = lang === "ar"
          ? `خط العرض: ${latitude.toFixed(6)} | خط الطول: ${longitude.toFixed(6)} | دقة تقريبية: ${accuracy} متر`
          : `Lat: ${latitude.toFixed(6)} | Lon: ${longitude.toFixed(6)} | Approx. accuracy: ${accuracy} m`;

        map.src = `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - 0.01}%2C${latitude - 0.01}%2C${longitude + 0.01}%2C${latitude + 0.01}&layer=mapnik&marker=${latitude}%2C${longitude}`;
        map.hidden = false;
        badge.textContent = lang === "ar" ? "تم تحديد موقع الجهاز" : "Device location acquired";
        status.textContent = lang === "ar" ? "تم تحديد الموقع بنجاح." : "Location acquired successfully.";
        getLocationBtn.disabled = false;
      },
      (error) => {
        const messages = lang === "ar"
          ? { 1: "رفضت إذن الموقع. اسمح للموقع بالوصول إلى موقع الجهاز من إعدادات المتصفح.", 2: "تعذر تحديد الموقع. تحقق من GPS أو اتصال الجهاز.", 3: "انتهت مهلة تحديد الموقع. حاول مرة أخرى." }
          : { 1: "Location permission was denied. Allow location access in browser settings.", 2: "Unable to determine location. Check device location services or connection.", 3: "Location request timed out. Please try again." };
        status.textContent = messages[error.code] || (lang === "ar" ? "حدث خطأ أثناء تحديد الموقع." : "An error occurred while getting location.");
        getLocationBtn.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  });
}
