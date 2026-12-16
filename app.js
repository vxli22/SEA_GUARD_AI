
// =====================================
// SEA GUARD AI - Live Camera Frontend
// Supabase + YOLO + GPS + Arabic/English
// Camera Switch Support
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
let cameraSwitching = false;
let currentFacingMode = "environment";
let lastSavedAt = 0;

const DETECTION_INTERVAL_MS = 1600;
const SAVE_COOLDOWN_MS = 15000;

// =====================================
// Helpers
// =====================================

const $ = (id) => document.getElementById(id);

function message(ar, en) {
  return lang === "ar" ? ar : en;
}

function setText(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

function setDisabled(id, disabled) {
  const el = $(id);
  if (el) el.disabled = disabled;
}

// =====================================
// Language
// =====================================

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  document.querySelectorAll("[data-ar][data-en]").forEach((el) => {
    el.innerHTML = el.dataset[lang];
  });

  setText("langBtn", lang === "ar" ? "EN" : "AR");
  updateCameraButton();
}

if ($("langBtn")) {
  $("langBtn").addEventListener("click", () => {
    lang = lang === "ar" ? "en" : "ar";
    applyLanguage();
    refreshSensors();
  });
}

// =====================================
// Supabase Headers
// =====================================

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    ...extra
  };
}

// =====================================
// Camera UI
// =====================================

function updateCameraButton() {
  const button = $("switchCameraBtn");
  if (!button) return;

  button.textContent =
    lang === "ar"
      ? (currentFacingMode === "environment"
          ? "تبديل إلى الكاميرا الأمامية ↻"
          : "تبديل إلى الكاميرا الخلفية ↻")
      : (currentFacingMode === "environment"
          ? "Switch to Front Camera ↻"
          : "Switch to Back Camera ↻");
}

function updateCameraUI(isOn) {
  const placeholder = $("cameraPlaceholder");
  const badge = $("cameraLiveBadge");

  if (placeholder) placeholder.hidden = isOn;

  if (badge) {
    badge.textContent = isOn ? "● CAMERA LIVE" : "CAMERA OFF";
    badge.classList.toggle("camera-on", isOn);
  }

  setDisabled("startCameraBtn", isOn);
  setDisabled("stopCameraBtn", !isOn);
  setDisabled("switchCameraBtn", !isOn);
  setDisabled("startDetectionBtn", !isOn);
  setDisabled("stopDetectionBtn", true);

  if (!isOn) {
    clearDetectionOverlay();
  }
}

// =====================================
// Start Camera
// =====================================

async function startCamera(facingMode = currentFacingMode) {
  const video = $("cameraVideo");

  if (!video) {
    alert(message(
      "لم يتم العثور على عنصر الكاميرا.",
      "Camera video element not found."
    ));
    return false;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    alert(message(
      "المتصفح لا يدعم الكاميرا أو أن الموقع لا يستخدم اتصال HTTPS.",
      "Camera is unavailable. Make sure the site uses HTTPS."
    ));
    return false;
  }

  let newStream = null;

  try {
    newStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    const oldStream = cameraStream;

    video.srcObject = newStream;
    video.setAttribute("playsinline", "");
    video.muted = true;

    await video.play();

    cameraStream = newStream;
    currentFacingMode = facingMode;

    if (oldStream) {
      oldStream.getTracks().forEach(track => track.stop());
    }

    const track = newStream.getVideoTracks()[0];
    const settings = track?.getSettings?.();

    if (settings?.width && settings?.height) {
      setText(
        "cameraResolution",
        `${settings.width} × ${settings.height}`
      );
    }

    updateCameraButton();
    updateCameraUI(true);

    console.log("Camera started:", facingMode);

    return true;

  } catch (error) {
    console.error("Camera error:", error);

    if (newStream) {
      newStream.getTracks().forEach(track => track.stop());
    }

    alert(message(
      "تعذر تشغيل الكاميرا. تأكد من السماح للمتصفح باستخدامها.",
      "Could not start camera. Please allow camera access."
    ));

    return false;
  }
}

// =====================================
// Switch Front / Back Camera
// =====================================

async function switchCamera() {
  if (cameraSwitching || !cameraStream) return;

  cameraSwitching = true;
  setDisabled("switchCameraBtn", true);

  const wasDetecting = detectionRunning;

  try {
    stopDetection();

    while (detectionBusy) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const nextMode =
      currentFacingMode === "environment"
        ? "user"
        : "environment";

    const success = await startCamera(nextMode);

    if (!success) {
      updateCameraButton();
      return;
    }

    if (wasDetecting) {
      startDetection();
    }

    setText(
      "detectMessage",
      message(
        "تم تبديل الكاميرا بنجاح.",
        "Camera switched successfully."
      )
    );

  } finally {
    cameraSwitching = false;
    setDisabled("switchCameraBtn", !cameraStream);
  }
}

// =====================================
// Stop Camera
// =====================================

function stopCamera() {
  stopDetection();

  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  const video = $("cameraVideo");

  if (video) {
    video.pause();
    video.srcObject = null;
  }

  updateCameraUI(false);

  setText("cameraResolution", "LIVE CAMERA · READY");

  setText(
    "detectMessage",
    message("تم إيقاف الكاميرا.", "Camera stopped.")
  );
}

// =====================================
// Camera Buttons
// =====================================

if ($("startCameraBtn")) {
  $("startCameraBtn").addEventListener("click", () => {
    startCamera();
  });
}

if ($("stopCameraBtn")) {
  $("stopCameraBtn").addEventListener("click", stopCamera);
}

if ($("switchCameraBtn")) {
  $("switchCameraBtn").addEventListener("click", switchCamera);
}

// =====================================
// Detection Overlay
// =====================================

function clearDetectionOverlay() {
  const canvas = $("detectionOverlay");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// =====================================
// YOLO Detection
// =====================================

async function detectFrame() {
  if (!cameraStream || detectionBusy || cameraSwitching) return;

  const video = $("cameraVideo");
  const canvas = $("cameraCaptureCanvas");

  if (!video || !canvas || video.readyState < 2) return;

  detectionBusy = true;

  try {
    const width = video.videoWidth;
    const height = video.videoHeight;

    if (!width || !height) return;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, width, height);

    const blob = await new Promise(resolve => {
      canvas.toBlob(resolve, "image/jpeg", 0.85);
    });

    if (!blob) {
      throw new Error("Could not create camera image.");
    }

    // =================================
    // Send image to Modal
    // Send both field names for compatibility
    // =================================

    const formData = new FormData();

    formData.append("file", blob, "camera.jpg");
    formData.append("image", blob, "camera.jpg");

    console.log("Sending image to Modal:", blob.size);

    const response = await fetch(
      `${BACKEND_URL}/detect`,
      {
        method: "POST",
        body: formData
      }
    );

    // Read response safely
    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(
        "Invalid Modal response: " + responseText
      );
    }

    if (!response.ok) {
      throw new Error(
        `Modal HTTP ${response.status}: ` +
        JSON.stringify(result)
      );
    }

    if (result.ok === false) {
      throw new Error(
        result.error || "YOLO detection failed."
      );
    }

    console.log("YOLO result:", result);

    displayDetectionResult(result);

    const now = Date.now();

    if (now - lastSavedAt >= SAVE_COOLDOWN_MS) {
      await saveDetection(result);
      lastSavedAt = now;
    }

  } catch (error) {
    console.error("Detection error:", error);

    setText(
      "detectMessage",
      message(
        "فشل الكشف: " + error.message,
        "Detection failed: " + error.message
      )
    );

  } finally {
    detectionBusy = false;
  }
}

// =====================================
// Display Detection Results
// =====================================

function displayDetectionResult(result) {
  const count = Number(
    result.count ?? result.objects_count ?? 0
  );

  const results = $("results");

  if (results) {
    results.innerHTML = "";

    const item = document.createElement("li");

    item.textContent = message(
      `عدد الأجسام المكتشفة: ${count}`,
      `Detected objects: ${count}`
    );

    results.appendChild(item);

    const classes =
      result.detected_classes ||
      result.classes ||
      [];

    if (Array.isArray(classes)) {
      classes.forEach(name => {
        const li = document.createElement("li");

        li.textContent =
          name === "litter"
            ? "Marine Waste"
            : String(name);

        results.appendChild(li);
      });
    }
  }

  setText(
    "detectMessage",
    count > 0
      ? message(
          `تم اكتشاف ${count} من الأجسام المحتملة.`,
          `${count} possible objects detected.`
        )
      : message(
          "لم يتم اكتشاف نفايات في هذه اللقطة.",
          "No waste detected in this frame."
        )
  );
}

// =====================================
// Start Detection
// =====================================

function startDetection() {
  if (!cameraStream || detectionRunning || cameraSwitching) return;

  detectionRunning = true;

  setDisabled("startDetectionBtn", true);
  setDisabled("stopDetectionBtn", false);

  setText(
    "detectMessage",
    message(
      "بدأ التحليل المباشر باستخدام YOLO...",
      "Live YOLO detection started..."
    )
  );

  detectFrame();

  detectionTimer = setInterval(
    detectFrame,
    DETECTION_INTERVAL_MS
  );
}

// =====================================
// Stop Detection
// =====================================

function stopDetection() {
  detectionRunning = false;

  if (detectionTimer) {
    clearInterval(detectionTimer);
    detectionTimer = null;
  }

  setDisabled("startDetectionBtn", !cameraStream);
  setDisabled("stopDetectionBtn", true);

  clearDetectionOverlay();
}

if ($("startDetectionBtn")) {
  $("startDetectionBtn").addEventListener(
    "click",
    startDetection
  );
}

if ($("stopDetectionBtn")) {
  $("stopDetectionBtn").addEventListener(
    "click",
    stopDetection
  );
}

// =====================================
// Save Detection to Supabase
// =====================================

async function saveDetection(result) {
  try {
    const detections = result.detections || [];

    const classes =
      result.detected_classes ||
      result.classes ||
      [
        ...new Set(
          detections
            .map(item => item.class || item.name)
            .filter(Boolean)
        )
      ];

    const count = Number(
      result.count ??
      result.objects_count ??
      detections.length
    );

    const confidences = detections
      .map(item => Number(item.confidence))
      .filter(value => Number.isFinite(value));

    const confidence = confidences.length
      ? Math.max(...confidences)
      : Number(result.confidence ?? 0);

    const payload = {
      objects_count: count,
      detected_classes: Array.isArray(classes) ? classes : [],
      confidence: confidence,
      pollution_level:
        count === 0
          ? "Low"
          : count < 5
            ? "Medium"
            : "High"
    };

    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/detections`,
      {
        method: "POST",
        headers: supabaseHeaders({
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        }),
        body: JSON.stringify(payload)
      }
    );

    if (!response.ok) {
      throw new Error(await response.text());
    }

    console.log("Detection saved to Supabase.");

  } catch (error) {
    console.error("Save detection error:", error);
  }
}

// =====================================
// Supabase Sensor Readings
// =====================================

async function refreshSensors() {
  const status = $("connectionStatus");
  const messageEl = $("sensorMessage");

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
      throw new Error(await response.text());
    }

    const rows = await response.json();

    if (status) {
      status.textContent = message("متصل", "Connected");
      status.classList.add("connected");
      status.classList.remove("error");
    }

    if (!rows.length) {
      if (messageEl) {
        messageEl.textContent = message(
          "قاعدة البيانات متصلة، بانتظار قراءات الحساسات.",
          "Database connected. Waiting for sensor readings."
        );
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
      const element = $(id);
      if (element) {
        element.textContent = data[key] ?? "--";
      }
    });

    if ($("lastUpdate")) {
      $("lastUpdate").textContent = data.created_at
        ? new Date(data.created_at).toLocaleString(
            lang === "ar" ? "ar-SA" : "en-US"
          )
        : "--";
    }

    if (messageEl) {
      messageEl.textContent = message(
        "تم تحديث قراءات الحساسات من قاعدة البيانات.",
        "Sensor readings updated from database."
      );
    }

  } catch (error) {
    console.error("Supabase sensor error:", error);

    if (status) {
      status.textContent = message("غير متصل", "Not connected");
      status.classList.add("error");
      status.classList.remove("connected");
    }

    if (messageEl) {
      messageEl.textContent = message(
        "تعذر الاتصال بقاعدة البيانات.",
        "Could not connect to the database."
      );
    }
  }
}

refreshSensors();
setInterval(refreshSensors, 10000);

// =====================================
// GPS
// =====================================

function getCurrentLocation() {
  if (!navigator.geolocation) {
    setText(
      "gpsStatus",
      message(
        "المتصفح لا يدعم تحديد الموقع.",
        "Geolocation is not supported."
      )
    );
    return;
  }

  setText(
    "gpsStatus",
    message(
      "جاري تحديد الموقع...",
      "Getting location..."
    )
  );

  navigator.geolocation.getCurrentPosition(
    position => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;

      setText(
        "gpsStatus",
        message(
          "تم تحديد الموقع بنجاح.",
          "Location found successfully."
        )
      );

      const coordinates = $("gpsCoordinates");

      if (coordinates) {
        coordinates.hidden = false;
        coordinates.textContent =
          `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      }

      const map = $("gpsMap");

      if (map) {
        map.hidden = false;
        map.src =
          `https://www.google.com/maps?q=${lat},${lon}&output=embed`;
      }

      setText(
        "gpsBadge",
        message(
          "تم تحديد الموقع",
          "Location found"
        )
      );
    },

    error => {
      console.error("GPS error:", error);

      setText(
        "gpsStatus",
        message(
          "تعذر تحديد الموقع. تحقق من صلاحيات الموقع.",
          "Could not get location. Check location permissions."
        )
      );
    },

    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    }
  );
}

if ($("getLocationBtn")) {
  $("getLocationBtn").addEventListener(
    "click",
    getCurrentLocation
  );
}

// =====================================
// Camera Clock
// =====================================

function updateClock() {
  const clock = $("cameraClock");
  if (!clock) return;

  clock.textContent = new Date().toLocaleTimeString(
    lang === "ar" ? "ar-SA" : "en-US"
  );
}

updateClock();
setInterval(updateClock, 1000);

// =====================================
// Initialize
// =====================================

applyLanguage();
updateCameraButton();
updateCameraUI(false);

console.log("SEA GUARD AI frontend initialized.");
