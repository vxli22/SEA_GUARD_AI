
from pathlib import Path
from datetime import datetime, timezone
import os

# تقليل استهلاك الخيوط والذاكرة على الاستضافة محدودة الموارد
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

ROOT = Path(__file__).resolve().parent
UPLOADS = ROOT / "uploads"
UPLOADS.mkdir(exist_ok=True)

# النموذج موجود في الصفحة الرئيسية باسم best.pt
MODEL_PATH = ROOT / "best.pt"

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

sensor_state = {
    "ph": None,
    "tds": None,
    "turbidity": None,
    "temperature": None,
    "updated_at": None
}

ALLOWED = {".jpg", ".jpeg", ".png", ".webp"}

# تحميل النموذج مرة واحدة وإعادة استخدامه بدل تحميله مع كل صورة
_model = None

def get_model():
    global _model
    if _model is None:
        import torch
        torch.set_num_threads(1)
        from ultralytics import YOLO
        _model = YOLO(str(MODEL_PATH))
    return _model


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:filename>")
def frontend_files(filename):
    return send_from_directory(ROOT, filename)


@app.get("/api/status")
def status():
    return jsonify({
        "ok": True,
        "model_ready": MODEL_PATH.exists(),
        "sensor_data": sensor_state
    })


@app.get("/api/sensors")
def get_sensors():
    return jsonify(sensor_state)


@app.post("/api/sensors")
def receive_sensors():
    data = request.get_json(silent=True) or request.form.to_dict()

    for key in ("ph", "tds", "turbidity", "temperature"):
        if key in data:
            try:
                sensor_state[key] = float(data[key])
            except (TypeError, ValueError):
                return jsonify({"error": f"Invalid value for {key}"}), 400

    sensor_state["updated_at"] = datetime.now(timezone.utc).isoformat()
    return jsonify({"ok": True, "received": sensor_state})


@app.post("/api/detect")
def detect():
    if "image" not in request.files:
        return jsonify({"error": "ارفق صورة في الحقل image"}), 400

    file = request.files["image"]
    suffix = Path(file.filename or "").suffix.lower()

    if suffix not in ALLOWED:
        return jsonify({"error": "صيغة الصورة غير مدعومة"}), 400

    filename = secure_filename(file.filename) or "upload" + suffix
    saved = UPLOADS / filename
    file.save(saved)

    if not MODEL_PATH.exists():
        return jsonify({
            "error": "ملف best.pt غير موجود",
            "model_ready": False
        }), 503

    try:
        model = get_model()
        # حجم 320 يقلل الذاكرة المطلوبة أثناء التحليل على Render المجاني
        result = model.predict(
            source=str(saved),
            conf=0.25,
            imgsz=320,
            max_det=15,
            device="cpu",
            save=False,
            verbose=False
        )[0]

        detections = []

        for box in result.boxes:
            class_id = int(box.cls[0])
            detections.append({
                "class": model.names[class_id],
                "confidence": round(float(box.conf[0]), 4),
                "xyxy": [
                    round(float(v), 1)
                    for v in box.xyxy[0].tolist()
                ]
            })

        return jsonify({
            "ok": True,
            "detections": detections,
            "count": len(detections),
            "model_ready": True
        })

    except Exception as exc:
        return jsonify({"error": f"فشل التحليل: {exc}"}), 500


@app.get("/uploads/<path:filename>")
def uploaded_file(filename):
    return send_from_directory(UPLOADS, filename)


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000))
    )


@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "https://vxli22.github.io"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response
