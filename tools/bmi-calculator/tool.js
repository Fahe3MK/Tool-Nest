/* ============================================================
   ToolNest — BMI Calculator Script
   File: tools/bmi-calculator/tool.js
   ============================================================ */

(function () {
    "use strict";

    /* ---------- 1. Footer Year ---------- */
    document.querySelectorAll(".year").forEach(function (el) {
        el.textContent = new Date().getFullYear();
    });

    /* ---------- 2. Theme Toggle ---------- */
    (function initTheme() {
        var root = document.documentElement;
        var btn = document.getElementById("themeToggle");
        var saved = null;
        try { saved = localStorage.getItem("toolnest-theme"); } catch (e) {}

        if (saved === "light") root.setAttribute("data-theme", "light");
        else if (saved === "dark") root.removeAttribute("data-theme");

        if (!btn) return;

        function syncIcon() {
            btn.textContent = root.getAttribute("data-theme") === "light" ? "☾" : "☀";
        }
        syncIcon();

        btn.addEventListener("click", function () {
            var isLight = root.getAttribute("data-theme") === "light";
            if (isLight) root.removeAttribute("data-theme");
            else root.setAttribute("data-theme", "light");
            try {
                localStorage.setItem("toolnest-theme", isLight ? "dark" : "light");
            } catch (e) {}
            syncIcon();
        });
    })();

    /* ---------- 3. Mobile Menu Toggle ---------- */
    (function initMenu() {
        var btn = document.getElementById("menuToggle");
        var nav = document.getElementById("navLinks");
        if (!btn || !nav) return;

        btn.addEventListener("click", function () {
            nav.classList.toggle("open");
            btn.setAttribute("aria-expanded", nav.classList.contains("open") ? "true" : "false");
        });
    })();

    /* ---------- 4. BMI Calculator ---------- */
    (function initBMI() {
        var unitSelect = document.getElementById("unit");
        var metricFields = document.getElementById("metricFields");
        var imperialFields = document.getElementById("imperialFields");
        var heightCmEl = document.getElementById("heightCm");
        var weightKgEl = document.getElementById("weightKg");
        var heightFtEl = document.getElementById("heightFt");
        var heightInEl = document.getElementById("heightIn");
        var weightLbsEl = document.getElementById("weightLbs");
        var runBtn = document.getElementById("run");
        var resetBtn = document.getElementById("reset");
        var output = document.getElementById("output");

        if (!unitSelect || !runBtn || !output) return;

        function toggleUnits() {
            var isMetric = unitSelect.value === "metric";
            if (metricFields) metricFields.hidden = !isMetric;
            if (imperialFields) imperialFields.hidden = isMetric;
            clearOutput();
        }

        function clearOutput() {
            output.textContent = "";
            output.className = "output";
        }

        function showError(msg) {
            output.innerHTML = '<strong>' + msg + '</strong>';
            output.className = "output show error";
        }

        function getCategory(bmi) {
            if (bmi < 16) return { label: "Severe Thinness", cls: "underweight" };
            if (bmi < 17) return { label: "Moderate Thinness", cls: "underweight" };
            if (bmi < 18.5) return { label: "Underweight", cls: "underweight" };
            if (bmi < 25) return { label: "Normal Weight", cls: "normal" };
            if (bmi < 30) return { label: "Overweight", cls: "overweight" };
            if (bmi < 35) return { label: "Obesity Class I", cls: "obese" };
            if (bmi < 40) return { label: "Obesity Class II", cls: "obese" };
            return { label: "Obesity Class III", cls: "obese" };
        }

        function renderResult(bmi, heightMeters, unit) {
            var cat = getCategory(bmi);
            var minBmi = 18.5;
            var maxBmi = 24.9;

            var healthyMin, healthyMax, weightUnit;
            if (unit === "metric") {
                healthyMin = (minBmi * heightMeters * heightMeters).toFixed(1) + " kg";
                healthyMax = (maxBmi * heightMeters * heightMeters).toFixed(1) + " kg";
                weightUnit = "kg";
            } else {
                var hInches = heightMeters / 0.0254;
                var minLbs = (minBmi * hInches * hInches) / 703;
                var maxLbs = (maxBmi * hInches * hInches) / 703;
                healthyMin = minLbs.toFixed(1) + " lbs";
                healthyMax = maxLbs.toFixed(1) + " lbs";
                weightUnit = "lbs";
            }

            // Gauge marker position (15 to 40 mapped to 0%–100%)
            var clamped = Math.max(15, Math.min(40, bmi));
            var markerPos = ((clamped - 15) / (40 - 15)) * 100;

            output.className = "output show";
            output.innerHTML =
                '<div class="bmi-result-head">' +
                    '<div><div class="bmi-value">' + bmi.toFixed(1) + '</div>' +
                    '<small style="color:var(--muted)">Body Mass Index (kg/m²)</small></div>' +
                    '<span class="bmi-badge ' + cat.cls + '">' + cat.label + '</span>' +
                '</div>' +
                '<div class="bmi-gauge" aria-hidden="true">' +
                    '<div class="bmi-marker" style="left:' + markerPos + '%"></div>' +
                '</div>' +
                '<div class="bmi-gauge-labels">' +
                    '<span>15</span><span>18.5</span><span>25</span><span>30</span><span>40+</span>' +
                '</div>' +
                '<ul class="bmi-details">' +
                    '<li><strong>Category:</strong> ' + cat.label + ' (WHO adult scale)</li>' +
                    '<li><strong>Healthy weight range for your height:</strong> ' + healthyMin + ' – ' + healthyMax + '</li>' +
                    '<li><strong>Note:</strong> BMI is a screening tool, not a diagnosis. Consult a healthcare professional for personalized advice.</li>' +
                '</ul>';
        }

        function calculate() {
            var unit = unitSelect.value;

            if (unit === "metric") {
                var cm = parseFloat(heightCmEl.value);
                var kg = parseFloat(weightKgEl.value);

                if (!isFinite(cm) || cm < 50 || cm > 250) {
                    showError("Please enter a valid height between 50 and 250 cm.");
                    return;
                }
                if (!isFinite(kg) || kg < 10 || kg > 300) {
                    showError("Please enter a valid weight between 10 and 300 kg.");
                    return;
                }

                var heightM = cm / 100;
                var bmi = kg / (heightM * heightM);
                renderResult(bmi, heightM, "metric");
            } else {
                var ft = parseFloat(heightFtEl.value) || 0;
                var inch = parseFloat(heightInEl.value) || 0;
                var lbs = parseFloat(weightLbsEl.value);

                if (!isFinite(ft) || ft < 2 || ft > 8 || !isFinite(inch) || inch < 0 || inch > 11) {
                    showError("Please enter a valid height (feet 2–8, inches 0–11).");
                    return;
                }
                if (!isFinite(lbs) || lbs < 20 || lbs > 700) {
                    showError("Please enter a valid weight between 20 and 700 lbs.");
                    return;
                }

                var totalInches = ft * 12 + inch;
                if (totalInches <= 0) {
                    showError("Height must be greater than zero.");
                    return;
                }

                var bmiImperial = 703 * lbs / (totalInches * totalInches);
                var heightMeters = totalInches * 0.0254;
                renderResult(bmiImperial, heightMeters, "imperial");
            }
        }

        unitSelect.addEventListener("change", toggleUnits);

        runBtn.addEventListener("click", calculate);

        if (resetBtn) {
            resetBtn.addEventListener("click", function () {
                heightCmEl.value = "";
                weightKgEl.value = "";
                heightFtEl.value = "";
                heightInEl.value = "";
                weightLbsEl.value = "";
                clearOutput();
                if (unitSelect.value === "metric") heightCmEl.focus();
                else heightFtEl.focus();
            });
        }

        // Enter key support
        [heightCmEl, weightKgEl, heightFtEl, heightInEl, weightLbsEl].forEach(function (el) {
            if (!el) return;
            el.addEventListener("keydown", function (e) {
                if (e.key === "Enter") calculate();
            });
        });

        toggleUnits();
    })();

})();
