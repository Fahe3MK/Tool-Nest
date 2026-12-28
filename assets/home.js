/* ============================================================
   ToolNest — Homepage Script
   File: assets/home.js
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


   let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
});

document.addEventListener('click', async e => {
  if (!e.target.closest('.install-btn, #installBtn')) return;
  if (!deferredPrompt) {
    alert('Install prompt abhi available nahi. Browser menu se "Install app" ya "Add to Home Screen" dabayein.');
    return;
  }
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(err => console.error('SW error:', err));
}

    /* ---------- 4. Tool Search + Category Filter ---------- */
    (function initToolFilter() {
        var grid = document.getElementById("toolGrid");
        var searchInput = document.getElementById("toolSearch");
        var toolsTitle = document.getElementById("toolsTitle");
        var toolsSubtitle = document.getElementById("toolsSubtitle");
        var clearBtn = document.getElementById("clearFilter");
        var categoryCards = document.querySelectorAll(".category-card");
        var quickLinks = document.querySelectorAll(".quick-links button");

        if (!grid) return;

        var cards = Array.prototype.slice.call(grid.querySelectorAll(".tool-card"));

        var CATEGORY_LABELS = {
            pdf: "PDF Tools",
            images: "Image Tools",
            developer: "Developer Tools",
            text: "Text Tools",
            calculators: "Calculators",
            security: "Security Tools",
            network: "Network Tools",
            generators: "Generators",
            office: "Office Tools"
        };

        var activeCategory = null;
        var activeQuery = "";

        function applyFilter() {
            var query = (activeQuery || "").trim().toLowerCase();
            var visible = 0;

            cards.forEach(function (card) {
                var text = (card.textContent || "").toLowerCase();
                var cat = (card.getAttribute("data-category") || "").toLowerCase();

                var matchCat = !activeCategory || cat === activeCategory;
                var matchQuery = !query || text.indexOf(query) !== -1;

                var show = matchCat && matchQuery;
                card.style.display = show ? "" : "none";
                if (show) visible++;
            });

            // Update title/subtitle
            if (toolsTitle) {
                if (activeCategory) {
                    toolsTitle.textContent = (CATEGORY_LABELS[activeCategory] || "Tools") + " — " + visible + " tool" + (visible === 1 ? "" : "s");
                } else if (query) {
                    toolsTitle.textContent = "Search results for \"" + activeQuery + "\" — " + visible + " tool" + (visible === 1 ? "" : "s");
                } else {
                    toolsTitle.textContent = "Explore all " + cards.length + " tools";
                }
            }

            if (toolsSubtitle) {
                toolsSubtitle.textContent = visible === 0
                    ? "No tools match your filter. Try a different search or show all tools."
                    : "Free utilities for everyday work — organized in one place.";
            }

            if (clearBtn) {
                clearBtn.style.display = (activeCategory || query) ? "" : "none";
            }

            // Highlight active category card
            categoryCards.forEach(function (c) {
                c.classList.toggle("active", c.getAttribute("data-cat") === activeCategory);
            });
        }

        // Category cards click
        categoryCards.forEach(function (card) {
            card.addEventListener("click", function () {
                var cat = card.getAttribute("data-cat");
                activeCategory = (activeCategory === cat) ? null : cat;
                activeQuery = "";
                if (searchInput) searchInput.value = "";
                applyFilter();
                // Scroll to tools section
                var toolsEl = document.getElementById("tools");
                if (toolsEl) toolsEl.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        });

        // Quick links (PDF, Image, Calculator...)
        quickLinks.forEach(function (btn) {
            btn.addEventListener("click", function () {
                var q = btn.getAttribute("data-q") || "";
                activeQuery = q;
                activeCategory = null;
                if (searchInput) searchInput.value = q;
                applyFilter();
                var toolsEl = document.getElementById("tools");
                if (toolsEl) toolsEl.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        });

        // Search input live filter
        if (searchInput) {
            searchInput.addEventListener("input", function () {
                activeQuery = searchInput.value || "";
                activeCategory = null;
                applyFilter();
            });
        }

        // Clear filter
        if (clearBtn) {
            clearBtn.addEventListener("click", function () {
                activeCategory = null;
                activeQuery = "";
                if (searchInput) searchInput.value = "";
                applyFilter();
            });
        }

        // Initial state
        applyFilter();
    })();

    /* ---------- 5. PWA: Service Worker Registration ---------- */
    if ("serviceWorker" in navigator) {
        window.addEventListener("load", function () {
            navigator.serviceWorker.register("/sw.js").catch(function (err) {
                console.warn("Service Worker registration failed:", err);
            });
        });
    }

    /* ---------- 6. PWA: Custom Install Prompt ---------- */
    (function initInstallPrompt() {
        var deferredPrompt = null;
        var installBtn = document.getElementById("installBtn");

        window.addEventListener("beforeinstallprompt", function (event) {
            event.preventDefault();
            deferredPrompt = event;
            if (installBtn) installBtn.hidden = false;
        });

        if (installBtn) {
            installBtn.addEventListener("click", async function () {
                if (!deferredPrompt) return;
                deferredPrompt.prompt();
                try {
                    var result = await deferredPrompt.userChoice;
                    if (result && result.outcome === "accepted") {
                        installBtn.hidden = true;
                    }
                } catch (e) {}
                deferredPrompt = null;
            });
        }

        window.addEventListener("appinstalled", function () {
            if (installBtn) installBtn.hidden = true;
        });
    })();

})();
