(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var SIZES = { passport: [35, 45], stamp: [25, 30], square: [51, 51] };
  var items = [], cur = -1, busy = false, color = "#ffffff";
  var stage = $("#stage"), status = function (m) { $("#status").textContent = m || ""; };

  function size() { var mm = SIZES[$("#size").value]; return { mm: mm, w: Math.round(mm[0] / 25.4 * 300), h: Math.round(mm[1] / 25.4 * 300) }; }

  /* place crown near the top and chin so that the head fills about two thirds of the photo */
  function autoCrop(it) {
    var s = size(), src = it.src, box = it.face;
    var m = it.mask.getContext("2d").getImageData(0, 0, src.width, src.height).data;
    function topRow(x0, x1) {
      for (var y = 0; y < src.height; y += 2) {
        var hits = 0;
        for (var x = x0; x < x1; x += 2) if (m[(y * src.width + x) * 4 + 3] > 128 && ++hits > 3) return y;
      }
      return -1;
    }
    if (box) {
      var x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(src.width, Math.ceil(box.x + box.width));
      var chin = box.y + box.height, crown = topRow(x0, x1);
      var guess = box.y - box.height * 0.3;
      if (crown < 0 || crown > box.y || chin - crown > box.height * 1.9) crown = guess;
      it.k = 0.66 * s.h / (chin - crown);
      it.cx = box.x + box.width / 2;
      it.cy = crown + (s.h / 2 - 0.08 * s.h) / it.k;
      it.found = true;
    } else {
      var t = Math.max(0, topRow(0, src.width));
      it.k = Math.max(s.w / src.width, s.h / src.height);
      it.cx = src.width / 2;
      it.cy = t + (s.h / 2 - 0.08 * s.h) / it.k;
      it.found = false;
    }
    it.base = it.k; it.zoom = 1; it.rot = 0;
  }

  /* cut-out (or original) with brightness/contrast, cached per item */
  function prepared(it) {
    var key = [it.bright, it.contrast, color === "original"].join();
    if (it.key !== key) {
      var c = TN.canvas(it.src.width, it.src.height), x = c.getContext("2d");
      x.drawImage(it.src, 0, 0);
      TN.adjust(c, { brightness: it.bright, contrast: it.contrast });
      if (color !== "original") { x.globalCompositeOperation = "destination-in"; x.drawImage(it.mask, 0, 0); }
      it.prep = c; it.key = key;
    }
    return it.prep;
  }
  function render(it) {
    var s = size(), c = TN.canvas(s.w, s.h), x = c.getContext("2d");
    x.fillStyle = color === "original" ? "#ffffff" : color; x.fillRect(0, 0, s.w, s.h);
    x.translate(s.w / 2, s.h / 2); x.rotate(it.rot * Math.PI / 180); x.scale(it.base * it.zoom, it.base * it.zoom);
    x.translate(-it.cx, -it.cy); x.drawImage(prepared(it), 0, 0);
    return c;
  }
  function draw() {
    var it = items[cur]; if (!it) return;
    var c = render(it);
    stage.width = c.width; stage.height = c.height; stage.getContext("2d").drawImage(c, 0, 0);
  }
  function select(i) {
    cur = i; var it = items[i];
    ["zoom", "rot", "bright", "contrast"].forEach(function (k) { $("#" + k).value = it[k]; });
    Array.prototype.forEach.call($("#thumbs").children, function (b, n) { b.setAttribute("aria-current", n === i); });
    draw();
    status(it.found ? "Auto crop ho gaya. Zaroorat ho to photo ko ungli se hilayein." : "Chehra detect nahi hua. Photo ko khud hila kar aur zoom se set karein.");
  }

  async function add(files) {
    if (busy) return;
    busy = true; $("#file").disabled = true;
    var failed = [];
    for (var i = 0; i < files.length; i++) {
      try {
        status("Photo " + (i + 1) + "/" + files.length + " process ho rahi hai… (pehli dafa model download hoga, ~20 MB)");
        var src = await TN.load(files[i]);
        var it = { src: src, mask: await TN.mask(src, "portrait"), bright: 100, contrast: 100, name: files[i].name.replace(/\.\w+$/, "") };
        try { it.face = await TN.face(src); } catch (e) { it.face = null; }
        autoCrop(it);
        items.push(it);
        var b = document.createElement("button"), im = new Image();
        b.type = "button"; b.setAttribute("aria-label", "Photo " + items.length);
        im.src = render(it).toDataURL("image/jpeg", 0.7); b.appendChild(im);
        b.onclick = select.bind(null, items.length - 1);
        $("#thumbs").appendChild(b);
        $("#editor").hidden = false;
        select(items.length - 1);
      } catch (e) { failed.push(e.message); }
    }
    if (failed.length) status(failed.join(" "));
    busy = false; $("#file").disabled = false; $("#file").value = "";
  }

  /* many copies on one paper, with thin cut lines */
  function sheets(list, paper) {
    var P = paper === "a4" ? [2480, 3508, 595.28, 841.89] : [1800, 1200, 432, 288];
    var s = size(), gap = 24, cols = Math.floor((P[0] - gap) / (s.w + gap)), rows = Math.floor((P[1] - gap) / (s.h + gap));
    var per = cols * rows, copies = +$("#copies").value, all = [], pages = [];
    list.forEach(function (it) { var c = render(it); for (var i = 0; i < copies; i++) all.push(c); });
    for (var p = 0; p < all.length; p += per) {
      var page = TN.canvas(P[0], P[1]), x = page.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, P[0], P[1]); x.strokeStyle = "#999";
      var mx = (P[0] - cols * s.w - (cols - 1) * gap) / 2, my = (P[1] - rows * s.h - (rows - 1) * gap) / 2;
      all.slice(p, p + per).forEach(function (c, i) {
        var px = Math.round(mx + (i % cols) * (s.w + gap)), py = Math.round(my + Math.floor(i / cols) * (s.h + gap));
        x.drawImage(c, px, py); x.strokeRect(px - 0.5, py - 0.5, s.w + 1, s.h + 1);
      });
      pages.push({ canvas: page, width: P[2], height: P[3] });
    }
    return pages;
  }
  async function save(type) {
    var list = $("#all").checked ? items : [items[cur]];
    try {
      if (type === "pdf") {
        status("PDF ban rahi hai…");
        TN.download(await TN.pdf(sheets(list, $("#paper").value)), "passport-photos.pdf");
      } else {
        for (var i = 0; i < list.length; i++) {
          TN.download(await TN.blob(render(list[i]), type === "jpg" ? "image/jpeg" : "image/png", 300), list[i].name + "-" + size().mm.join("x") + "." + type);
          await new Promise(function (r) { setTimeout(r, 350); });
        }
      }
      status("Download ho gaya.");
    } catch (e) { status(e.message); }
  }

  $("#file").onchange = function () { add(Array.from(this.files)); };
  $("#size").onchange = function () { items.forEach(autoCrop); if (items[cur]) select(cur); };
  ["zoom", "rot", "bright", "contrast"].forEach(function (k) { $("#" + k).oninput = function () { items[cur][k] = +this.value; draw(); }; });
  function setColor(c, btn) {
    color = c;
    document.querySelectorAll(".tn-sw").forEach(function (b) { b.setAttribute("aria-pressed", b === btn); });
    $("#orig").setAttribute("aria-pressed", c === "original");
    draw();
  }
  document.querySelectorAll(".tn-sw").forEach(function (b) { b.style.background = b.dataset.c; b.onclick = function () { setColor(b.dataset.c, b); }; });
  $("#custom").oninput = function () { setColor(this.value); };
  $("#orig").onclick = function () { setColor("original"); };
  $("#reset").onclick = function () { var it = items[cur]; it.bright = it.contrast = 100; autoCrop(it); select(cur); };
  ["jpg", "png", "pdf"].forEach(function (t) { $("#" + t).onclick = function () { save(t); }; });
  $("#share").onclick = async function () { TN.share(await TN.blob(render(items[cur]), "image/jpeg", 300), "passport-photo.jpg", status); };

  var last = null;
  stage.onpointerdown = function (e) { last = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); };
  stage.onpointerup = stage.onpointercancel = function () { last = null; };
  stage.onpointermove = function (e) {
    var it = items[cur]; if (!last || !it) return;
    var r = stage.width / stage.getBoundingClientRect().width / (it.base * it.zoom), a = -it.rot * Math.PI / 180;
    var dx = (e.clientX - last[0]) * r, dy = (e.clientY - last[1]) * r;
    it.cx -= dx * Math.cos(a) - dy * Math.sin(a); it.cy -= dx * Math.sin(a) + dy * Math.cos(a);
    last = [e.clientX, e.clientY]; draw();
  };
})();
