
// =====================================
// SEA GUARD AI - Live Camera Frontend
// Supabase + YOLO + GPS + Arabic/English
// Original Camera Mode - No Camera Switch
// =====================================

const BACKEND_URL = "https://vxli22--sea-guard-ai-api.us-east.modal.run";
const SUPABASE_URL = "https://rxqabdaoqqrhfpeklvck.supabase.co";
const SUPABASE_KEY = "sb_publishable_luzFlnKSzkIuvKSXqVqbKg_87ZEzc_W";
const STORAGE_BUCKET = "sea-guard-images";

let lang = "ar";
let cameraStream = null;
let cameraFacingMode = "environment";
let cameraSwitching = false;
let detectionRunning = false;
let detectionTimer = null;
let detectionBusy = false;
let lastSavedAt = 0;
let gpsPosition = null;

const DETECTION_INTERVAL_MS = 1600;
const SAVE_COOLDOWN_MS = 15000;

// =====================================
// Helpers
// =====================================

const $ = (id) => document.getElementById(id);

function setMessage(ar, en) {
  const el = $("detectMessage");
  if (el) el.textContent = lang === "ar" ? ar : en;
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

  const button = $("langBtn");
  if (button) button.textContent = lang === "ar" ? "EN" : "AR";
}

if ($("langBtn")) {
  $("langBtn").addEventListener("click", () => {
    lang = lang === "ar" ? "en" : "ar";
    applyLanguage();
    refreshSensors();
  });
}

applyLanguage();

// =====================================
// Supabase
// =====================================

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    ...extra
  };
}

async function refreshSensors() {
  const status = $("connectionStatus");
  const message = $("sensorMessage");

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/sensor_readings?select=tds_ppm,turbidity_ntu,temperature_c,ph,created_at&order=created_at.desc&limit=1`,
      {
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
      status.textContent = lang === "ar" ? "متصل" : "Connected";
      status.classList.add("connected");
      status.classList.remove("error");
    }

    if (!rows.length) {
      if (message) {
        message.textContent = lang === "ar"
          ? "قاعدة البيانات متصلة، بانتظار قراءات الحساسات."
          : "Connected. Waiting for sensor readings.";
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
      if ($(id)) $(id).textContent = data[key] ?? "--";
    });

    if ($("lastUpdate")) {
      $("lastUpdate").textContent = data.created_at
        ? new Date(data.created_at).toLocaleString(
            lang === "ar" ? "ar-SA" : "en-US"
          )
        : "--";
    }

    if (message) {
      message.textContent = lang === "ar"
        ? "تم تحديث قراءات الحساسات."
        : "Sensor readings updated.";
    }

  } catch (error) {
    console.error("Supabase error:", error);

    if (status) {
      status.textContent = lang === "ar" ? "غير متصل" : "Disconnected";
      status.classList.add("error");
      status.classList.remove("connected");
    }

    if (message) {
      message.textContent = lang === "ar"
        ? "تعذر الاتصال بقاعدة البيانات."
        : "Database connection failed.";
    }
  }
}

refreshSensors();
setInterval(refreshSensors, 10000);

// =====================================
// Camera UI
// =====================================

function updateCameraUI(isOn) {
  if ($("startCameraBtn")) $("startCameraBtn").disabled = isOn;
  if ($("stopCameraBtn")) $("stopCameraBtn").disabled = !isOn;
  if ($("switchCameraBtn")) $("switchCameraBtn").disabled = !isOn || cameraSwitching;
  if ($("startDetectionBtn")) $("startDetectionBtn").disabled = !isOn;
  
  if ($("cameraPlaceholder")) {
    $("cameraPlaceholder").hidden = isOn;
  }

  if ($("cameraLiveBadge")) {
    $("cameraLiveBadge").innerHTML = isOn
      ? '<i></i> LIVE'
      : '<i></i> CAMERA OFF';

    $("cameraLiveBadge").classList.toggle("camera-on", isOn);
  }

  if ($("cameraResolution")) {
    $("cameraResolution").textContent = isOn
      ? "LIVE CAMERA"
      : "LIVE CAMERA · READY";
  }
}

// =====================================
// Start Camera
// =====================================

async function startCamera() {
  try {
    if (!navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {
      throw new Error("CAMERA_NOT_SUPPORTED");
    }

    setMessage(
      "جاري طلب إذن تشغيل الكاميرا...",
      "Requesting camera permission..."
    );

    // طلب إذن الكاميرا
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: cameraFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    const video = $("cameraVideo");

    if (!video) {
      throw new Error("VIDEO_ELEMENT_NOT_FOUND");
    }

    video.srcObject = cameraStream;
    video.muted = true;
    video.playsInline = true;

    await video.play();

    updateCameraUI(true);

    setMessage(
      "الكاميرا تعمل بنجاح. يمكنك الآن بدء التحليل.",
      "Camera started successfully. You can now start detection."
    );

  } catch (error) {
    console.error("Camera error:", error);

    let ar = "تعذر تشغيل الكاميرا. تحقق من صلاحية الوصول للكاميرا.";
    let en = "Could not start camera. Check camera permissions.";

    if (error.name === "NotAllowedError" ||
        error.name === "PermissionDeniedError") {
      ar = "تم رفض إذن الكاميرا. اسمح للموقع باستخدام الكاميرا من إعدادات المتصفح.";
      en = "Camera permission denied. Allow camera access in browser settings.";
    }

    if (error.name === "NotFoundError") {
      ar = "لم يتم العثور على كاميرا متصلة بالجهاز.";
      en = "No camera was found on this device.";
    }

    if (error.message === "CAMERA_NOT_SUPPORTED") {
      ar = "المتصفح لا يدعم تشغيل الكاميرا أو أن الموقع ليس عبر HTTPS.";
      en = "Camera requires a supported browser and HTTPS.";
    }

    setMessage(ar, en);
    updateCameraUI(false);
  }
}

// =====================================
// Switch Front / Rear Camera
// =====================================

async function switchCamera() {
  if (!cameraStream || cameraSwitching) return;

  cameraSwitching = true;
  const previousMode = cameraFacingMode;
  const nextMode = previousMode === "environment" ? "user" : "environment";
  const video = $("cameraVideo");

  if ($("switchCameraBtn")) $("switchCameraBtn").disabled = true;
  setMessage("جاري تبديل الكاميرا...", "Switching camera...");

  // أوقف الكاميرا الحالية قبل فتح الأخرى لتجنب تعليق الجهاز
  cameraStream.getTracks().forEach(track => track.stop());
  cameraStream = null;
  if (video) video.srcObject = null;

  try {
    cameraFacingMode = nextMode;
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: cameraFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    video.srcObject = cameraStream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    updateCameraUI(true);
    setMessage(
      nextMode === "user" ? "تم التبديل إلى الكاميرا الأمامية." : "تم التبديل إلى الكاميرا الخلفية.",
      nextMode === "user" ? "Switched to front camera." : "Switched to rear camera."
    );
  } catch (error) {
    console.error("Camera switch error:", error);
    cameraFacingMode = previousMode;
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: previousMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      video.srcObject = cameraStream;
      await video.play();
      updateCameraUI(true);
      setMessage(
        "ما قدرنا نبدّل الكاميرا؛ رجعنا للكاميرا السابقة.",
        "Could not switch camera. Restored the previous camera."
      );
    } catch (restoreError) {
      console.error("Camera restore error:", restoreError);
      cameraStream = null;
      updateCameraUI(false);
      setMessage(
        "تعذر تبديل الكاميرا وتشغيل السابقة. اضغط تشغيل الكاميرا مرة أخرى.",
        "Camera switch failed. Press Start Camera to try again."
      );
    }
  } finally {
    cameraSwitching = false;
    if ($("switchCameraBtn")) $("switchCameraBtn").disabled = !cameraStream;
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

  if ($("cameraVideo")) {
    $("cameraVideo").srcObject = null;
  }

  const canvas = $("detectionOverlay");
  if (canvas) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  updateCameraUI(false);

  setMessage(
    "تم إيقاف الكاميرا.",
    "Camera stopped."
  );
}

// =====================================
// GPS
// =====================================

async function getLocation() {
  if (!navigator.geolocation) {
    updateGPSMessage(
      "جهازك لا يدعم تحديد الموقع.",
      "Geolocation is not supported."
    );
    return;
  }

  updateGPSMessage(
    "جاري تحديد موقعك...",
    "Getting your location..."
  );

  navigator.geolocation.getCurrentPosition(
    (position) => {
      gpsPosition = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      };

      const lat = gpsPosition.latitude;
      const lng = gpsPosition.longitude;

      if ($("gpsCoordinates")) {
        $("gpsCoordinates").hidden = false;
        $("gpsCoordinates").textContent =
          `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
      }

      if ($("gpsMap")) {
        $("gpsMap").hidden = false;
        $("gpsMap").src =
          `https://www.google.com/maps?q=${lat},${lng}&output=embed`;
      }

      if ($("gpsBadge")) {
        $("gpsBadge").textContent =
          lang === "ar" ? "تم تحديد الموقع" : "Location found";
      }

      updateGPSMessage(
        "تم تحديد موقع الجهاز بنجاح.",
        "Device location found successfully."
      );
    },
    (error) => {
      console.error("GPS error:", error);

      updateGPSMessage(
        "تعذر تحديد الموقع. اسمح للموقع بالوصول إلى GPS.",
        "Could not get location. Allow location permission."
      );
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    }
  );
}

function updateGPSMessage(ar, en) {
  if ($("gpsStatus")) {
    $("gpsStatus").textContent = lang === "ar" ? ar : en;
  }
}

if ($("getLocationBtn")) {
  $("getLocationBtn").addEventListener("click", getLocation);
}

// =====================================
// Camera Clock
// =====================================

function updateClock() {
  if ($("cameraClock")) {
    $("cameraClock").textContent =
      new Date().toLocaleTimeString(
        lang === "ar" ? "ar-SA" : "en-US"
      );
  }
}

updateClock();
setInterval(updateClock, 1000);

// =====================================
// Detection Overlay
// =====================================

function drawDetections(detections) {
  const video = $("cameraVideo");
  const canvas = $("detectionOverlay");

  if (!video || !canvas || !video.videoWidth) return;

  const ctx = canvas.getContext("2d");

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  detections.forEach((item) => {
    if (!item.xyxy) return;

    const [x1, y1, x2, y2] = item.xyxy;
    const width = x2 - x1;
    const height = y2 - y1;

    ctx.strokeStyle = "#38e58a";
    ctx.lineWidth = 3;
    ctx.strokeRect(x1, y1, width, height);

    ctx.fillStyle = "#38e58a";
    ctx.font = "bold 18px Arial";

    ctx.fillText(
      `Marine Waste ${(item.confidence * 100).toFixed(1)}%`,
      x1,
      Math.max(20, y1 - 8)
    );
  });
}

// =====================================
// Display Results
// =====================================

function displayDetectionResult(result) {
  const detections = result.detections || [];
  const list = $("results");

  drawDetections(detections);

  if (!list) return;

  list.innerHTML = "";

  if (!detections.length) {
    const li = document.createElement("li");
    li.textContent = lang === "ar"
      ? "لم يتم اكتشاف نفايات بحرية في هذه اللقطة."
      : "No marine waste detected in this frame.";
    list.appendChild(li);
    return;
  }

  detections.forEach((item) => {
    const li = document.createElement("li");

    li.textContent =
      `Marine Waste — ${(item.confidence * 100).toFixed(1)}%`;

    list.appendChild(li);
  });
}

// =====================================
// Save Detection to Supabase
// =====================================

async function saveDetection(result, blob) {
  const now = Date.now();

  if (now - lastSavedAt < SAVE_COOLDOWN_MS) return;

  lastSavedAt = now;

  try {
    const filename = `detection_${now}.jpg`;

    const uploadResponse = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${filename}`,
      {
        method: "POST",
        headers: supabaseHeaders({
          "Content-Type": "image/jpeg",
          "x-upsert": "true"
        }),
        body: blob
      }
    );

    if (!uploadResponse.ok) {
      throw new Error(await uploadResponse.text());
    }

    const detections = result.detections || [];

    const confidence = detections.length
      ? Math.max(...detections.map(item => item.confidence))
      : 0;

    const pollutionLevel =
      detections.length >= 5 ? "high" :
      detections.length >= 2 ? "medium" :
      detections.length >= 1 ? "low" : "none";

    const row = {
      image_path: filename,
      objects_count: detections.length,
      detected_classes: detections.length
        ? ["litter"]
        : [],
      confidence: confidence,
      pollution_level: pollutionLevel
    };

    const dbResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/detections`,
      {
        method: "POST",
        headers: supabaseHeaders({
          "Content-Type": "application/json",
          "Prefer": "return=minimal"
        }),
        body: JSON.stringify(row)
      }
    );

    if (!dbResponse.ok) {
      throw new Error(await dbResponse.text());
    }

  } catch (error) {
    console.error("Save detection error:", error);
  }
}

// =====================================
// YOLO Detection
// =====================================

async function detectFrame() {
  if (!detectionRunning || detectionBusy) return;

  const video = $("cameraVideo");
  const canvas = $("cameraCaptureCanvas");

  if (!video || !canvas || !video.videoWidth) return;

  detectionBusy = true;

  try {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise(resolve => {
      canvas.toBlob(resolve, "image/jpeg", 0.85);
    });

    if (!blob) throw new Error("Could not capture camera frame.");

    const formData = new FormData();

    // Modal FastAPI endpoint uses the form field "image"
    formData.append("image", blob, "camera.jpg");

    const response = await fetch(`${BACKEND_URL}/detect`, {
      method: "POST",
      body: formData
    });

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(responseText || "Invalid backend response.");
    }

    if (!response.ok || result.ok === false) {
      const detail = result.detail ?? result.error ?? result.message ?? responseText;
      const readableDetail = Array.isArray(detail)
        ? detail.map(item => {
            if (typeof item === "string") return item;
            if (item && typeof item === "object") {
              const field = Array.isArray(item.loc) ? item.loc.join(" → ") : "";
              return [field, item.msg, item.type].filter(Boolean).join(": ");
            }
            return String(item);
          }).join(" | ")
        : (detail && typeof detail === "object"
            ? JSON.stringify(detail)
            : String(detail));
      throw new Error(readableDetail || `HTTP ${response.status}: AI request failed`);
    }

    if (!Array.isArray(result.detections)) {
      throw new Error("استجابة الخادم لا تحتوي على قائمة detections صالحة.");
    }

    displayDetectionResult(result);

    if ((result.detections || []).length > 0) {
      await saveDetection(result, blob);
    }

    setMessage(
      `اكتمل التحليل. عدد الأجسام المكتشفة: ${result.count ?? (result.detections || []).length}`,
      `Analysis complete. Detected objects: ${result.count ?? (result.detections || []).length}`
    );

  } catch (error) {
    console.error("YOLO detection error:", error);

    setMessage(
      "فشل التحليل: " + error.message,
      "Detection failed: " + error.message
    );

  } finally {
    detectionBusy = false;
  }
}

// =====================================
// Start / Stop Detection
// =====================================

function startDetection() {
  if (!cameraStream) {
    setMessage(
      "شغّل الكاميرا أولاً.",
      "Start the camera first."
    );
    return;
  }

  if (detectionRunning) return;

  detectionRunning = true;

  if ($("startDetectionBtn")) {
    $("startDetectionBtn").disabled = true;
  }

  if ($("stopDetectionBtn")) {
    $("stopDetectionBtn").disabled = false;
  }

  setMessage(
    "بدأ التحليل المباشر باستخدام الذكاء الاصطناعي...",
    "Live AI detection started..."
  );

  detectFrame();
  detectionTimer = setInterval(
    detectFrame,
    DETECTION_INTERVAL_MS
  );
}

function stopDetection() {
  detectionRunning = false;

  if (detectionTimer) {
    clearInterval(detectionTimer);
    detectionTimer = null;
  }

  if ($("startDetectionBtn")) {
    $("startDetectionBtn").disabled = !cameraStream;
  }

  if ($("stopDetectionBtn")) {
    $("stopDetectionBtn").disabled = true;
  }
}

// =====================================
// Button Events
// =====================================

if ($("startCameraBtn")) {
  $("startCameraBtn").addEventListener("click", startCamera);
}

if ($("stopCameraBtn")) {
  $("stopCameraBtn").addEventListener("click", stopCamera);
}

if ($("switchCameraBtn")) {
  $("switchCameraBtn").addEventListener("click", switchCamera);
}

if ($("startDetectionBtn")) {
  $("startDetectionBtn").addEventListener("click", startDetection);
}

if ($("stopDetectionBtn")) {
  $("stopDetectionBtn").addEventListener("click", stopDetection);
}

// =====================================
// Initial State
// =====================================

updateCameraUI(false);
