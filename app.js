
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

// =====================================
// Supabase - Save Positive Detections
// =====================================

async function saveDetection(blob, data) {
  const detections = Array.isArray(data.detections)
    ? data.detections
    : [];

  const count = Number(data.count ?? detections.length);

  if (count <= 0) {
    return { skipped: true };
  }

  const imagePath = `detections/live-${Date.now()}.jpg`;

  const uploadResponse = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${imagePath}`,
    {
      method: "POST",
      headers: supabaseHeaders({
        "Content-Type": "image/jpeg",
        "x-upsert": "false"
      }),
      body: blob
    }
  );

  if (!uploadResponse.ok) {
    throw new Error(
      "Storage upload failed: " + await uploadResponse.text()
    );
  }

  const averageConfidence = detections.length
    ? detections.reduce(
        (sum, item) => sum + Number(item.confidence || 0),
        0
      ) / detections.length
    : 0;

  const pollutionLevel =
    count <= 3 ? "Low" :
    count <= 7 ? "Medium" :
    "High";

  const record = {
    image_path: imagePath,
    objects_count: count,
    detected_classes: ["litter"],
    confidence: Number(averageConfidence.toFixed(4)),
    pollution_level: pollutionLevel
  };

  const saveResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/detections`,
    {
      method: "POST",
      headers: supabaseHeaders({
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      }),
      body: JSON.stringify(record)
    }
  );

  if (!saveResponse.ok) {
    throw new Error(
      "Database insert failed: " + await saveResponse.text()
    );
  }

  return {
    imagePath,
    count,
    pollutionLevel
  };
}

// =====================================
// Live Camera Elements
// =====================================

const video = document.getElementById("cameraVideo");
const captureCanvas = document.getElementById("cameraCaptureCanvas");
const overlay = document.getElementById("detectionOverlay");

const startCameraBtn = document.getElementById("startCameraBtn");
const stopCameraBtn = document.getElementById("stopCameraBtn");
const startDetectionBtn = document.getElementById("startDetectionBtn");
const stopDetectionBtn = document.getElementById("stopDetectionBtn");

const detectMessage = document.getElementById("detectMessage");
const resultsList = document.getElementById("results");

const cameraPlaceholder = document.getElementById("cameraPlaceholder");
const cameraLiveBadge = document.getElementById("cameraLiveBadge");
const cameraResolution = document.getElementById("cameraResolution");
const cameraSelect = document.getElementById("cameraSelect");

async function refreshCameraList(activeDeviceId = "") {
  if (!navigator.mediaDevices?.enumerateDevices || !cameraSelect) return;

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    const previousValue = activeDeviceId || cameraSelect.value;

    cameraSelect.innerHTML = "";

    cameras.forEach((camera, index) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label || `Camera ${index + 1}`;
      cameraSelect.appendChild(option);
    });

    if (
      previousValue &&
      cameras.some((camera) => camera.deviceId === previousValue)
    ) {
      cameraSelect.value = previousValue;
    }

    cameraSelect.disabled = cameras.length < 2;

  } catch (error) {
    console.warn("Could not list cameras:", error);
  }
}

function setDetectMessage(ar, en) {
  if (detectMessage) {
    detectMessage.textContent = lang === "ar" ? ar : en;
  }
}

function updateCameraButtons() {
  const cameraOn = Boolean(cameraStream);

  if (startCameraBtn) startCameraBtn.disabled = cameraOn;
  if (stopCameraBtn) stopCameraBtn.disabled = !cameraOn;

  if (startDetectionBtn) {
    startDetectionBtn.disabled = !cameraOn || detectionRunning;
  }

  if (stopDetectionBtn) {
    stopDetectionBtn.disabled = !detectionRunning;
  }
}

// =====================================
// Start Camera
// =====================================

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setDetectMessage(
      "المتصفح لا يدعم تشغيل الكاميرا. افتح الموقع عبر HTTPS أو localhost.",
      "Camera access is unavailable. Open the site over HTTPS or localhost."
    );
    return;
  }

  startCameraBtn.disabled = true;

  setDetectMessage(
    "جارٍ طلب إذن تشغيل الكاميرا...",
    "Requesting camera permission..."
  );

  const selectedDeviceId = cameraSelect?.value || "";

  const options = [
    {
      video: {
        ...(selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId } }
          : {}),
        width: { ideal: 2560 },
        height: { ideal: 1440 },
        frameRate: { ideal: 30 }
      },
      audio: false
    },
    {
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      },
      audio: false
    },
    {
      video: true,
      audio: false
    }
  ];

  let lastError;

  for (const constraints of options) {
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia(
        constraints
      );
      break;

    } catch (error) {
      lastError = error;

      if (
        error.name === "NotAllowedError" ||
        error.name === "NotFoundError"
      ) {
        break;
      }
    }
  }

  if (!cameraStream) {
    console.error("Camera error:", lastError);

    startCameraBtn.disabled = false;

    const reason = lastError?.name || "UnknownError";

    setDetectMessage(
      reason === "NotAllowedError"
        ? "لم تسمح للمتصفح باستخدام الكاميرا. فعّل إذن الكاميرا من إعدادات الموقع."
        : reason === "NotFoundError"
          ? "لم يتم العثور على كاميرا متصلة بالجهاز."
          : `تعذر تشغيل الكاميرا: ${lastError?.message || reason}`,

      reason === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in site settings."
        : reason === "NotFoundError"
          ? "No camera was found on this device."
          : `Could not start camera: ${lastError?.message || reason}`
    );

    return;
  }

  video.srcObject = cameraStream;

  try {
    await video.play();
  } catch (error) {
    console.warn("Video play:", error);
  }

  cameraPlaceholder.hidden = true;

  const track = cameraStream.getVideoTracks()[0];
  const settings = track?.getSettings?.() || {};

  await refreshCameraList(settings.deviceId || "");

  if (cameraResolution) {
    cameraResolution.textContent =
      `LIVE CAMERA · ${settings.width || "?"} × ${settings.height || "?"}`;
  }

  if (cameraLiveBadge) {
    cameraLiveBadge.innerHTML = "<i></i> LIVE";
    cameraLiveBadge.classList.add("camera-on");
  }

  setDetectMessage(
    "الكاميرا تعمل الآن. اضغط بدء التحليل المباشر لتشغيل YOLO.",
    "Camera is running. Press Start Live Detection to run YOLO."
  );

  updateCameraButtons();
}

// =====================================
// Stop Detection
// =====================================

function stopDetection() {
  detectionRunning = false;

  if (detectionTimer) {
    clearTimeout(detectionTimer);
  }

  detectionTimer = null;
  detectionBusy = false;

  if (overlay) {
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }

  updateCameraButtons();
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

  if (video) {
    video.pause();
    video.srcObject = null;
  }

  if (cameraPlaceholder) {
    cameraPlaceholder.hidden = false;
  }

  if (cameraLiveBadge) {
    cameraLiveBadge.innerHTML = "<i></i> CAMERA OFF";
    cameraLiveBadge.classList.remove("camera-on");
  }

  if (cameraResolution) {
    cameraResolution.textContent = "LIVE CAMERA · READY";
  }

  updateCameraButtons();

  setDetectMessage(
    "تم إيقاف الكاميرا.",
    "Camera stopped."
  );
}

// =====================================
// Draw YOLO Detection Boxes
// =====================================

function drawDetections(data, frameWidth, frameHeight) {
  if (!overlay || !video) return;

  const width = video.videoWidth || frameWidth;
  const height = video.videoHeight || frameHeight;

  if (!width || !height) return;

  overlay.width = width;
  overlay.height = height;

  const ctx = overlay.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  const detections = Array.isArray(data.detections)
    ? data.detections
    : [];

  detections.forEach(item => {
    const box = item.xyxy || item.box;

    if (!Array.isArray(box) || box.length < 4) return;

    const [x1, y1, x2, y2] = box.map(Number);

    if (![x1, y1, x2, y2].every(Number.isFinite)) {
      return;
    }

    const lineWidth = Math.max(3, width / 500);

    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = "#b9ff5b";
    ctx.fillStyle = "#b9ff5b";

    ctx.strokeRect(
      x1,
      y1,
      x2 - x1,
      y2 - y1
    );

    const label =
      `MARINE WASTE ${(Number(item.confidence || 0) * 100).toFixed(1)}%`;

    ctx.font = `bold ${Math.max(16, width / 90)}px Arial`;

    const labelHeight = Math.max(26, width / 65);
    const labelWidth = ctx.measureText(label).width + 16;
    const labelY = Math.max(0, y1 - labelHeight);

    ctx.fillRect(
      x1,
      labelY,
      labelWidth,
      labelHeight
    );

    ctx.fillStyle = "#173c2a";

    ctx.fillText(
      label,
      x1 + 8,
      labelY + labelHeight * 0.72
    );
  });

  if (resultsList) {
    resultsList.innerHTML = "";

    detections.forEach(item => {
      const li = document.createElement("li");

      li.textContent =
        `MARINE WASTE — ${(Number(item.confidence || 0) * 100).toFixed(1)}%`;

      resultsList.appendChild(li);
    });

    if (!detections.length) {
      const li = document.createElement("li");

      li.textContent = lang === "ar"
        ? "لا توجد نفايات مكتشفة في آخر لقطة."
        : "No waste detected in the latest frame.";

      resultsList.appendChild(li);
    }
  }
}

// =====================================
// Capture Camera Frame
// =====================================

function captureFrame() {
  if (
    !video ||
    !captureCanvas ||
    !video.videoWidth ||
    !video.videoHeight
  ) {
    return Promise.reject(
      new Error("Video is not ready yet.")
    );
  }

  captureCanvas.width = video.videoWidth;
  captureCanvas.height = video.videoHeight;

  const ctx = captureCanvas.getContext("2d");

  ctx.drawImage(
    video,
    0,
    0,
    captureCanvas.width,
    captureCanvas.height
  );

  return new Promise((resolve, reject) => {
    captureCanvas.toBlob(
      blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(
            new Error("Could not capture camera frame.")
          );
        }
      },
      "image/jpeg",
      0.82
    );
  });
}

// =====================================
// Send Frame to YOLO Backend
// =====================================

async function analyzeNextFrame() {
  if (!detectionRunning || !cameraStream || detectionBusy) {
    return;
  }

  detectionBusy = true;

  try {
    const blob = await captureFrame();

    const formData = new FormData();

    formData.append(
      "image",
      blob,
      `live-${Date.now()}.jpg`
    );

    const response = await fetch(
      BACKEND_URL + "/detect",
      {
        method: "POST",
        body: formData
      }
    );

    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        `الخادم أعاد استجابة غير متوقعة (HTTP ${response.status}).`
      );
    }

    if (!response.ok || !data.ok) {
      throw new Error(
        data.detail ||
        data.error ||
        `HTTP ${response.status}: AI request failed`
      );
    }

    const detections = Array.isArray(data.detections)
      ? data.detections
      : [];

    const count = Number(
      data.count ?? detections.length
    );

    drawDetections(
      data,
      captureCanvas.width,
      captureCanvas.height
    );

    if (count > 0) {
      setDetectMessage(
        `تم اكتشاف ${count} جسم. جارٍ عرض نتائج YOLO المباشرة.`,
        `${count} object(s) detected. Showing live YOLO results.`
      );

      if (Date.now() - lastSavedAt >= SAVE_COOLDOWN_MS) {
        try {
          await saveDetection(blob, data);

          lastSavedAt = Date.now();

          setDetectMessage(
            `تم اكتشاف ${count} جسم وحفظ لقطة في قاعدة البيانات.`,
            `${count} object(s) detected. A snapshot was saved to the database.`
          );

        } catch (saveError) {
          console.error("Save detection error:", saveError);

          setDetectMessage(
            `تم الكشف، لكن تعذر الحفظ: ${saveError.message}`,
            `Detection succeeded, but saving failed: ${saveError.message}`
          );
        }
      }

    } else {
      setDetectMessage(
        "التحليل يعمل — لم يتم اكتشاف نفايات في آخر لقطة.",
        "Detection is running — no waste found in the latest frame."
      );
    }

  } catch (error) {
    console.error("Live YOLO error:", error);

    setDetectMessage(
      `تعذر التحليل: ${error.message}`,
      `Analysis failed: ${error.message}`
    );

  } finally {
    detectionBusy = false;

    if (detectionRunning) {
      detectionTimer = setTimeout(
        analyzeNextFrame,
        DETECTION_INTERVAL_MS
      );
    }
  }
}

// =====================================
// Start Live Detection
// =====================================

function startDetection() {
  if (!cameraStream) {
    setDetectMessage(
      "شغّل الكاميرا أولاً.",
      "Start the camera first."
    );
    return;
  }

  if (detectionRunning) return;

  detectionRunning = true;

  if (resultsList) {
    resultsList.innerHTML = "";
  }

  updateCameraButtons();

  setDetectMessage(
    "بدأ التحليل المباشر باستخدام YOLO...",
    "Live YOLO detection started..."
  );

  analyzeNextFrame();
}

// =====================================
// Camera Buttons
// =====================================

if (startCameraBtn) {
  startCameraBtn.addEventListener("click", startCamera);
}

if (cameraSelect) {
  cameraSelect.addEventListener("change", () => {
    if (cameraStream) {
      setDetectMessage(
        "تم اختيار كاميرا أخرى. أوقف الكاميرا الحالية ثم شغّلها لتطبيق الاختيار.",
        "Another camera is selected. Stop the current camera, then start it to apply the selection."
      );
    }
  });
}

if (stopCameraBtn) {
  stopCameraBtn.addEventListener("click", stopCamera);
}

if (startDetectionBtn) {
  startDetectionBtn.addEventListener("click", startDetection);
}

if (stopDetectionBtn) {
  stopDetectionBtn.addEventListener("click", () => {
    stopDetection();

    setDetectMessage(
      "تم إيقاف التحليل المباشر. الكاميرا ما زالت تعمل.",
      "Live detection stopped. The camera is still running."
    );
  });
}

updateCameraButtons();

window.addEventListener("beforeunload", () => {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
  }
});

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
      if (status) {
        status.textContent = lang === "ar"
          ? "المتصفح لا يدعم تحديد الموقع."
          : "Geolocation is not supported.";
      }
      return;
    }

    if (status) {
      status.textContent = lang === "ar"
        ? "جارٍ طلب إذن الموقع..."
        : "Requesting location permission...";
    }

    getLocationBtn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      position => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const accuracy = Math.round(position.coords.accuracy);

        if (coords) {
          coords.hidden = false;

          coords.textContent = lang === "ar"
            ? `خط العرض: ${latitude.toFixed(6)} | خط الطول: ${longitude.toFixed(6)} | دقة تقريبية: ${accuracy} متر`
            : `Lat: ${latitude.toFixed(6)} | Lon: ${longitude.toFixed(6)} | Accuracy: ${accuracy} m`;
        }

        if (map) {
          map.src =
            `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - 0.01}%2C${latitude - 0.01}%2C${longitude + 0.01}%2C${latitude + 0.01}&layer=mapnik&marker=${latitude}%2C${longitude}`;

          map.hidden = false;
        }

        if (badge) {
          badge.textContent = lang === "ar"
            ? "تم تحديد موقع الجهاز"
            : "Device location acquired";
        }

        if (status) {
          status.textContent = lang === "ar"
            ? "تم تحديد الموقع بنجاح."
            : "Location acquired successfully.";
        }

        getLocationBtn.disabled = false;
      },

      error => {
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

        if (status) {
          status.textContent =
            messages[error.code] ||
            (lang === "ar"
              ? "حدث خطأ أثناء تحديد الموقع."
              : "An error occurred while getting location.");
        }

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
