/* ============================================================
   ToolNest — Loan Calculator Script
   File: tools/loan-calculator/tool.js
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

    /* ---------- 4. Loan Calculator ---------- */
    (function initLoan() {
        var amountEl = document.getElementById("amount");
        var rateEl = document.getElementById("rate");
        var yearsEl = document.getElementById("years");
        var monthsEl = document.getElementById("months");
        var runBtn = document.getElementById("run");
        var resetBtn = document.getElementById("reset");
        var output = document.getElementById("output");

        if (!amountEl || !rateEl || !yearsEl || !monthsEl || !runBtn || !output) return;

        function fmt(n) {
            return Number(n).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }

        function showError(msg) {
            output.innerHTML = "<strong>" + msg + "</strong>";
            output.className = "output show error";
        }

        function clearOutput() {
            output.textContent = "";
            output.className = "output";
        }

        /**
         * Build yearly amortization summary.
         * @param {number} principal
         * @param {number} monthlyRate
         * @param {number} emi
         * @param {number} n total number of months
         * @returns {Array<{year:number, principalPaid:number, interestPaid:number, balance:number}>}
         */
        function buildYearlySchedule(principal, monthlyRate, emi, n) {
            var rows = [];
            var balance = principal;
            var curYearPrincipal = 0;
            var curYearInterest = 0;

            for (var i = 1; i <= n; i++) {
                var interest = balance * monthlyRate;
                var principalPart = emi - interest;

                // Final payment: clear remaining balance (fixes rounding drift)
                if (i === n) {
                    principalPart = balance;
                }

                if (principalPart < 0) principalPart = 0;

                balance -= principalPart;
                if (balance < 0.005) balance = 0;

                curYearPrincipal += principalPart;
                curYearInterest += interest;

                var endOfYear = (i % 12 === 0) || (i === n);
                if (endOfYear) {
                    rows.push({
                        year: Math.ceil(i / 12),
                        principalPaid: curYearPrincipal,
                        interestPaid: curYearInterest,
                        balance: balance
                    });
                    curYearPrincipal = 0;
                    curYearInterest = 0;
                }
            }

            return rows;
        }

        function renderResult(emi, totalInterest, totalPayment, schedule) {
            var interestPct = totalPayment > 0 ? (totalInterest / totalPayment) * 100 : 0;
            var principalPct = 100 - interestPct;

            var tableRows = schedule.map(function (row) {
                return (
                    "<tr>" +
                    "<td>Year " + row.year + "</td>" +
                    "<td>" + fmt(row.principalPaid) + "</td>" +
                    "<td>" + fmt(row.interestPaid) + "</td>" +
                    "<td>" + fmt(row.balance) + "</td>" +
                    "</tr>"
                );
            }).join("");

            output.className = "output show";
            output.innerHTML =
                '<div class="loan-result-head">' +
                    '<div>' +
                        '<div class="loan-payment">' + fmt(emi) + '</div>' +
                        '<small style="color:var(--muted)">Monthly payment (EMI)</small>' +
                    '</div>' +
                '</div>' +

                '<div class="loan-summary-grid">' +
                    '<div class="loan-summary-card">' +
                        '<span class="loan-label">Total Interest</span>' +
                        '<strong>' + fmt(totalInterest) + '</strong>' +
                    '</div>' +
                    '<div class="loan-summary-card">' +
                        '<span class="loan-label">Total Payment</span>' +
                        '<strong>' + fmt(totalPayment) + '</strong>' +
                    '</div>' +
                '</div>' +

                '<div class="loan-ratio-title">Principal vs Interest</div>' +
                '<div class="loan-ratio-bar" aria-hidden="true">' +
                    '<div class="loan-ratio-principal" style="width:' + principalPct.toFixed(2) + '%"></div>' +
                    '<div class="loan-ratio-interest" style="width:' + interestPct.toFixed(2) + '%"></div>' +
                '</div>' +
                '<div class="loan-ratio-legend">' +
                    '<span><i class="dot principal"></i> Principal ' + principalPct.toFixed(1) + '%</span>' +
                    '<span><i class="dot interest"></i> Interest ' + interestPct.toFixed(1) + '%</span>' +
                '</div>' +

                '<div class="loan-table-wrap">' +
                    '<table class="loan-table">' +
                        '<thead>' +
                            '<tr><th>Year</th><th>Principal Paid</th><th>Interest Paid</th><th>Remaining Balance</th></tr>' +
                        '</thead>' +
                        '<tbody>' + tableRows + '</tbody>' +
                    '</table>' +
                '</div>' +

                '<p class="loan-note">Estimates only. Actual payments may differ due to fees, taxes, insurance, or lender-specific rounding.</p>';
        }

        function calculate() {
            var principal = parseFloat(amountEl.value);
            var annualRate = parseFloat(rateEl.value);
            var yearsVal = parseFloat(yearsEl.value) || 0;
            var monthsVal = parseFloat(monthsEl.value) || 0;

            if (!isFinite(principal) || principal <= 0) {
                showError("Please enter a valid loan amount greater than 0.");
                return;
            }
            if (principal > 100000000000) {
                showError("Loan amount is too large. Please enter a realistic value.");
                return;
            }
            if (!isFinite(annualRate) || annualRate < 0 || annualRate > 100) {
                showError("Please enter an annual interest rate between 0 and 100.");
                return;
            }
            if (yearsVal < 0 || yearsVal > 50 || monthsVal < 0 || monthsVal > 11) {
                showError("Please enter a valid loan term (years 0–50, months 0–11).");
                return;
            }

            var n = Math.round(yearsVal * 12 + monthsVal);
            if (n < 1 || n > 600) {
                showError("Loan term must be between 1 month and 50 years.");
                return;
            }

            var monthlyRate = annualRate / 100 / 12;
            var emi;

            if (monthlyRate === 0) {
                emi = principal / n;
            } else {
                var factor = Math.pow(1 + monthlyRate, n);
                emi = principal * monthlyRate * factor / (factor - 1);
            }

            var totalPayment = emi * n;
            var totalInterest = totalPayment - principal;
            if (totalInterest < 0) totalInterest = 0;

            var schedule = buildYearlySchedule(principal, monthlyRate, emi, n);
            renderResult(emi, totalInterest, totalPayment, schedule);
        }

        runBtn.addEventListener("click", calculate);

        if (resetBtn) {
            resetBtn.addEventListener("click", function () {
                amountEl.value = "";
                rateEl.value = "";
                yearsEl.value = "";
                monthsEl.value = "";
                clearOutput();
                amountEl.focus();
            });
        }

        // Enter key support on all inputs
        [amountEl, rateEl, yearsEl, monthsEl].forEach(function (el) {
            el.addEventListener("keydown", function (e) {
                if (e.key === "Enter") calculate();
            });
        });
    })();

})();
