
const langBtn = document.getElementById("langBtn");

let currentLang = "ar";

langBtn.addEventListener("click", () => {
    currentLang = currentLang === "ar" ? "en" : "ar";

    document.documentElement.lang = currentLang;
    document.documentElement.dir =
        currentLang === "ar" ? "rtl" : "ltr";

    document.body.dir =
        currentLang === "ar" ? "rtl" : "ltr";

    document.querySelectorAll("[data-ar]").forEach(element => {
        element.innerHTML = element.getAttribute(`data-${currentLang}`);
    });

    langBtn.textContent = currentLang === "ar" ? "EN" : "AR";
});
