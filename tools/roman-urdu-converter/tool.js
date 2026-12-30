(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var url = window.TN_TRANSLATE_URL, status = function (m) { $("#status").textContent = m || ""; };
  if (!url) { $("#setup").hidden = false; $("#run").disabled = true; }
  $("#in").oninput = function () { $("#count").textContent = this.value.length + " / 2000"; };
  $("#run").onclick = async function () {
    var text = $("#in").value.trim(), btn = this;
    if (!text) return status("Pehle Roman Urdu likhein.");
    btn.disabled = true; status("Convert ho raha hai…");
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 45000);
    try {
      var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, target: $("#target").value }), signal: ctl.signal });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.result) throw new Error(j.error || "Service se jawab nahi mila (" + r.status + ").");
      $("#out").value = j.result; status("Ho gaya. Zaroorat ho to text edit karein.");
    } catch (e) { status(e.name === "AbortError" ? "Waqt zyada lag gaya, dobara koshish karein." : e.message); }
    clearTimeout(timer); btn.disabled = false;
  };
  $("#copy").onclick = async function () {
    try { await navigator.clipboard.writeText($("#out").value); status("Copy ho gaya."); } catch (e) { $("#out").select(); status("Text select hai, khud copy karein."); }
  };
  $("#share").onclick = function () {
    if (!$("#out").value) return status("Share karne ke liye pehle convert karein.");
    window.open("https://wa.me/?text=" + encodeURIComponent($("#out").value), "_blank", "noopener");
  };
})();
