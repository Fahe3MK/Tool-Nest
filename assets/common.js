/* ToolNest common: mobile menu, footer year, PWA install, WhatsApp share, tool request */
(function () {
  "use strict";
  if (window.__tnCommon) return;
  window.__tnCommon = true;
  var WA = "923166563864";
  var deferred = null;
  var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  /* must be registered as early as possible */
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; });
  window.addEventListener("appinstalled", function () { deferred = null; hideInstall(); });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(function (err) { console.warn("SW:", err); });
  }

  function el(tag, cls, text) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text) x.textContent = text;
    return x;
  }
  function hideInstall() {
    document.querySelectorAll(".install-btn,.tn-install").forEach(function (b) { b.style.display = "none"; });
  }
  function steps() {
    var ua = navigator.userAgent;
    if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua))
      return ["Aap kisi app ke andar wale browser mein hain.", "Menu (⋮) se “Open in Chrome / Safari” dabayein.", "Phir Install button dobara dabayein."];
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
      return ["Safari mein Share button (□↑) dabayein.", "“Add to Home Screen” chunein.", "“Add” dabayein."];
    return ["Browser menu (⋮) kholein.", "“Install app” ya “Add to Home screen” dabayein.", "Agar option nahi to site Chrome mein kholein (ya app pehle se installed hai)."];
  }
  function showHelp() {
    var back = el("div", "tn-modal"), box = el("div", "tn-box"), ol = el("ol");
    box.setAttribute("role", "dialog");
    box.appendChild(el("h3", "", "ToolNest install karein"));
    steps().forEach(function (s) { ol.appendChild(el("li", "", s)); });
    var close = el("button", "tn-b", "Theek hai");
    close.type = "button";
    close.onclick = function () { back.remove(); };
    back.onclick = function (e) { if (e.target === back) back.remove(); };
    box.appendChild(ol); box.appendChild(close); back.appendChild(box); document.body.appendChild(back);
  }
  function install() {
    if (!deferred) return showHelp();
    var p = deferred; deferred = null;
    p.prompt();
  }

  /* capture phase: replaces older per-page menu/install handlers, so nothing fires twice */
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (e.target.closest(".install-btn,.tn-install,#installBtn")) {
      e.preventDefault(); e.stopImmediatePropagation(); install(); return;
    }
    var m = e.target.closest("#menuToggle");
    if (m) {
      e.stopImmediatePropagation();
      var nav = document.getElementById("navLinks");
      if (nav) m.setAttribute("aria-expanded", nav.classList.toggle("open") ? "true" : "false");
    }
  }, true);

  function css() {
    var s = el("style");
    s.textContent =
      ".tn-install{font:600 13px system-ui,sans-serif;border:0;border-radius:10px;padding:9px 12px;background:#5c5ee5;color:#fff;cursor:pointer;white-space:nowrap}" +
      ".nav-right .install-btn{display:inline-flex!important}" +
      "@media(max-width:650px){.nav-right .install-btn{font-size:0;gap:0}}" +
      ".tn-bar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:26px auto;padding:0 16px}" +
      ".tn-b{font:600 14px system-ui,sans-serif;border:1px solid var(--line,#8884);border-radius:12px;padding:11px 18px;cursor:pointer;background:var(--surface,var(--card,#fff));color:var(--text,var(--tx,#172033))}" +
      ".tn-wa{background:#128c4a;border-color:#128c4a;color:#fff}" +
      ".tn-modal{position:fixed;inset:0;background:#0009;z-index:99;display:grid;place-items:center;padding:16px}" +
      ".tn-box{background:#fff;color:#172033;border-radius:16px;padding:20px;max-width:380px;width:100%;font:15px/1.6 system-ui,sans-serif}" +
      ".tn-box h3{margin:0 0 8px}";
    document.head.appendChild(s);
  }
  function wa(number, text) {
    window.open("https://wa.me/" + number + "?text=" + encodeURIComponent(text), "_blank", "noopener");
  }

  function init() {
    css();
    document.querySelectorAll(".year").forEach(function (x) { x.textContent = new Date().getFullYear(); });

    /* one visible install button in the header of every page */
    var old = document.querySelector(".nav-links .install-btn");
    var slot = document.querySelector(".nav-right") || document.querySelector("header .r") || document.querySelector("header");
    if (old && slot) slot.insertBefore(old, slot.firstChild);
    else if (slot && !document.querySelector(".install-btn,.tn-install")) {
      var b = el("button", "tn-install", "⬇ Install");
      b.type = "button";
      slot.insertBefore(b, slot.firstChild);
    }
    if (standalone) hideInstall();

    /* share + request */
    var path = location.pathname;
    if (path === "/" || /\/(tools|all-tools)(\/|$)/.test(path)) {
      var bar = el("div", "tn-bar");
      var share = el("button", "tn-b tn-wa", "🟢 Share on WhatsApp");
      var req = el("button", "tn-b", "💡 Naya tool request karein");
      share.type = req.type = "button";
      share.onclick = function () { wa("", document.title + "\n" + location.origin + location.pathname); };
      req.onclick = function () { wa(WA, "ToolNest tool request:\n\nMujhe ye tool chahiye: "); };
      bar.appendChild(share); bar.appendChild(req);
      var foot = document.querySelector("footer");
      if (foot) foot.parentNode.insertBefore(bar, foot);
      else (document.querySelector("main") || document.body).appendChild(bar);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
