(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var SCALE = [["A", 4], ["A-", 3.67], ["B+", 3.33], ["B", 3], ["B-", 2.67], ["C+", 2.33], ["C", 2], ["C-", 1.67], ["D+", 1.33], ["D", 1], ["F", 0]];
  var store;
  try { store = JSON.parse(localStorage.getItem("tn-scale")); } catch (e) {}
  if (!Array.isArray(store) || store.length !== SCALE.length) store = SCALE.map(function (g) { return g[1]; });

  function el(tag, attrs) { var x = document.createElement(tag); for (var k in attrs) x.setAttribute(k, attrs[k]); return x; }
  function cell(tr, child) { var td = el("td"); td.appendChild(child); tr.appendChild(td); return child; }
  function num(label, value) { return el("input", { type: "number", min: "0", step: "any", inputmode: "decimal", "aria-label": label, placeholder: label, value: value || "" }); }
  function row(body, fields) {
    var tr = el("tr");
    fields.forEach(function (f) { cell(tr, f); });
    var del = cell(tr, el("button", { type: "button", class: "tn-btn", "aria-label": "Row hatayein" }));
    del.textContent = "✕"; del.onclick = function () { tr.remove(); calc(); };
    body.appendChild(tr);
  }
  var add = {
    marks: function () { row($("#marksBody"), [el("input", { type: "text", placeholder: "Subject", "aria-label": "Subject" }), num("Obtained"), num("Total", 100)]); },
    gpa: function () {
      var s = el("select", { "aria-label": "Grade" });
      SCALE.forEach(function (g, i) { s.add(new Option(g[0], i)); });
      row($("#gpaBody"), [el("input", { type: "text", placeholder: "Course", "aria-label": "Course" }), num("Credit hrs", 3), s]);
    },
    cgpa: function () { row($("#cgpaBody"), [num("GPA"), num("Credit hrs")]); }
  };
  function grade(p) { return p >= 80 ? "A-1" : p >= 70 ? "A" : p >= 60 ? "B" : p >= 50 ? "C" : p >= 40 ? "D" : p >= 33 ? "E" : "F"; }
  function rows(id) { return Array.from($(id).rows).map(function (tr) { return Array.from(tr.querySelectorAll("input,select")); }); }
  function calc() {
    var o = 0, t = 0, bad = false;
    rows("#marksBody").forEach(function (r) {
      if (r[1].value === "") return;
      var a = +r[1].value, b = +r[2].value;
      if (!(b > 0) || a < 0 || a > b) { bad = true; return; }
      o += a; t += b;
    });
    $("#marksOut").textContent = bad ? "Obtained marks total se zyada ya ghalat hain." : t ? "Percentage: " + (o / t * 100).toFixed(2) + "%\nMarks: " + o + " / " + t + " · Grade: " + grade(o / t * 100) : "";
    var q = 0, h = 0;
    rows("#gpaBody").forEach(function (r) { var c = +r[1].value; if (c > 0) { q += c * store[r[2].value]; h += c; } });
    $("#gpaOut").textContent = h ? "GPA: " + (q / h).toFixed(2) + "\nCredit hours: " + h : "";
    q = 0; h = 0; bad = false;
    var max = Math.max.apply(null, store);
    rows("#cgpaBody").forEach(function (r) {
      if (r[0].value === "" || !(+r[1].value > 0)) return;
      if (+r[0].value < 0 || +r[0].value > max) { bad = true; return; }
      q += r[0].value * r[1].value; h += +r[1].value;
    });
    $("#cgpaOut").textContent = bad ? "GPA 0 aur " + max + " ke darmiyan honi chahiye." : h ? "CGPA: " + (q / h).toFixed(2) + "\nTotal credit hours: " + h : "";
  }
  SCALE.forEach(function (g, i) {
    var w = el("label", { class: "tn-f" }), f = num(g[0], store[i]);
    w.append(g[0], f); $("#scale").appendChild(w);
    f.oninput = function () { store[i] = +f.value || 0; try { localStorage.setItem("tn-scale", JSON.stringify(store)); } catch (e) {} calc(); };
  });
  ["marks", "gpa", "cgpa"].forEach(function (k) {
    for (var i = 0; i < (k === "cgpa" ? 2 : 5); i++) add[k]();
    $("#" + k + "Add").onclick = add[k];
    $("#tab-" + k).onclick = function () {
      ["marks", "gpa", "cgpa"].forEach(function (n) { $("#pane-" + n).hidden = n !== k; $("#tab-" + n).setAttribute("aria-pressed", n === k); });
    };
  });
  $("#toolApp").addEventListener("input", calc);
  $("#toolApp").addEventListener("change", calc);
  $("#share").onclick = function () {
    var res = ["marks", "gpa", "cgpa"].filter(function (k) { return !$("#pane-" + k).hidden; }).map(function (k) { return $("#" + k + "Out").textContent; })[0];
    window.open("https://wa.me/?text=" + encodeURIComponent((res || "CGPA Calculator") + "\n" + location.origin + location.pathname), "_blank", "noopener");
  };
})();
