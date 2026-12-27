/* ToolNest — one shared light/dark theme for every page (light by default) */
(function () {
    "use strict";
    var KEY = "toolnest-theme";
    var root = document.documentElement;
    var theme = "light";

    function saved() {
        try { return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; } catch (e) { return theme; }
    }

    function apply(value) {
        theme = value;
        root.setAttribute("data-theme", theme);
        var btn = document.getElementById("themeToggle");
        if (btn) btn.textContent = theme === "dark" ? "☀" : "☾";
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", theme === "dark" ? "#0b1220" : "#ffffff");
    }

    // Dark logo text is unreadable on a dark header
    var style = document.createElement("style");
    style.textContent = 'html[data-theme="dark"] .site-header .brand img{filter:brightness(0) invert(1)}';
    document.head.appendChild(style);

    apply(saved());

    // Runs before any older per-page toggle code, so the theme flips only once
    document.addEventListener("click", function (e) {
        if (!e.target.closest || !e.target.closest("#themeToggle")) return;
        e.stopImmediatePropagation();
        apply(theme === "dark" ? "light" : "dark");
        try { localStorage.setItem(KEY, theme); } catch (err) {}
    }, true);

    document.addEventListener("DOMContentLoaded", function () { apply(saved()); });
    window.addEventListener("pageshow", function () { apply(saved()); });
    window.addEventListener("storage", function () { apply(saved()); });
})();
