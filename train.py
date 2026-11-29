
// تبديل اللغة العربية والإنجليزية
let currentLanguage = "ar";

const languageBtn = document.getElementById("languageBtn");

languageBtn.addEventListener("click", function () {
    currentLanguage = currentLanguage === "ar" ? "en" : "ar";

    document.documentElement.lang = currentLanguage;
    document.documentElement.dir =
        currentLanguage === "ar" ? "rtl" : "ltr";

    document.querySelectorAll("[data-ar]").forEach(element => {
        element.textContent = element.dataset[currentLanguage];
    });

    languageBtn.textContent =
        currentLanguage === "ar" ? "EN" : "AR";
});


// إنشاء الخريطة
const map = L.map("map").setView([24.7136, 46.6753], 5);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap"
}).addTo(map);

let userMarker;


// تحديد موقع المستخدم GPS
document.getElementById("gpsBtn").addEventListener("click", function () {

    const status = document.getElementById("gpsStatus");
    const coordinates = document.getElementById("coordinates");

    if (!navigator.geolocation) {
        status.textContent = "المتصفح لا يدعم GPS";
        return;
    }

    status.textContent = currentLanguage === "ar"
        ? "جارٍ تحديد موقعك..."
        : "Getting your location...";

    navigator.geolocation.getCurrentPosition(

        function (position) {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            map.setView([latitude, longitude], 15);

            if (userMarker) {
                map.removeLayer(userMarker);
            }

            userMarker = L.marker([latitude, longitude])
                .addTo(map)
                .bindPopup(
                    currentLanguage === "ar"
                        ? "موقعك الحالي"
                        : "Your current location"
                )
                .openPopup();

            coordinates.textContent =
                latitude.toFixed(6) + ", " +
                longitude.toFixed(6);

            status.textContent = currentLanguage === "ar"
                ? "تم تحديد موقعك بنجاح"
                : "Location detected successfully";
        },

        function (error) {

            let message;

            if (error.code === 1) {
                message = currentLanguage === "ar"
                    ? "يرجى السماح للموقع بالوصول إلى GPS"
                    : "Please allow location permission";
            } else {
                message = currentLanguage === "ar"
                    ? "تعذر تحديد الموقع، حاول مرة أخرى"
                    : "Unable to get location. Try again";
            }

            status.textContent = message;
        },

        {
            enableHighAccuracy: true,
            timeout: 15000
        }
    );
});
