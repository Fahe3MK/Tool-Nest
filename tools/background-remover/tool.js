(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var items = [], cur = -1, busy = false, bg = "none", bgImage = null, brush = "off";
  var stage = $("#stage"), status = function (m) { $("#status").textContent = m || ""; };
  var KEYS = ["edge", "brightness", "contrast", "saturation"];

  /* mask with the chosen edge hardness, then manual erase/restore strokes on top */
  function alpha(it) {
    var c = TN.canvas(it.src.width, it.src.height), x = c.getContext("2d");
    x.drawImage(it.mask, 0, 0);
    if (it.edge) {
      var img = x.getImageData(0, 0, c.width, c.height), d = img.data, g = 1 + it.edge / 25;
      for (var i = 3; i < d.length; i += 4) d[i] = (d[i] - 128) * g + 128;
      x.putImageData(img, 0, 0);
    }
    it.strokes.forEach(function (s) {
      x.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
      x.fillStyle = "#000"; x.beginPath(); x.arc(s.x, s.y, s.r, 0, 7); x.fill();
    });
    return c;
  }
  function subject(it) {
    var key = [it.edge, it.brightness, it.contrast, it.saturation, it.filter, it.strokes.length].join();
    if (it.key !== key) {
      var c = TN.canvas(it.src.width, it.src.height), x = c.getContext("2d");
      x.drawImage(it.src, 0, 0);
      TN.adjust(c, it);
      x.globalCompositeOperation = "destination-in"; x.drawImage(alpha(it), 0, 0);
      it.cut = c; it.key = key;
    }
    return it.cut;
  }
  function render(it, opaque) {
    var w = it.src.width, h = it.src.height, c = TN.canvas(w, h), x = c.getContext("2d");
    if (bg === "blur") {
      var small = TN.canvas(w / 24, h / 24), mid = TN.canvas(w / 8, h / 8);
      small.getContext("2d").drawImage(it.src, 0, 0, small.width, small.height);
      mid.getContext("2d").drawImage(small, 0, 0, mid.width, mid.height);
      x.imageSmoothingQuality = "high"; x.drawImage(mid, 0, 0, w, h);
    } else if (bg === "image" && bgImage) {
      var k = Math.max(w / bgImage.width, h / bgImage.height);
      x.drawImage(bgImage, (w - bgImage.width * k) / 2, (h - bgImage.height * k) / 2, bgImage.width * k, bgImage.height * k);
    } else if (bg === "color" || opaque) {
      x.fillStyle = bg === "color" ? $("#color").value : "#ffffff"; x.fillRect(0, 0, w, h);
    }
    x.drawImage(subject(it), 0, 0);
    return c;
  }
  function draw() {
    var it = items[cur]; if (!it) return;
    stage.width = it.src.width; stage.height = it.src.height;
    stage.getContext("2d").drawImage(render(it), 0, 0);
  }
  function select(i) {
    cur = i; var it = items[i];
    KEYS.forEach(function (k) { $("#" + k).value = it[k]; });
    $("#filter").value = it.filter;
    Array.prototype.forEach.call($("#thumbs").children, function (b, n) { b.setAttribute("aria-current", n === i); });
    draw();
  }
  async function add(files) {
    if (busy) return;
    busy = true; $("#file").disabled = true;
    var failed = [];
    for (var i = 0; i < files.length; i++) {
      try {
        status("Photo " + (i + 1) + "/" + files.length + " process ho rahi hai… (pehli dafa model download hoga)");
        var src = await TN.load(files[i]);
        items.push({ src: src, file: files[i], mask: await TN.mask(src, $("#mode").value), name: files[i].name.replace(/\.\w+$/, ""),
          edge: 0, brightness: 100, contrast: 100, saturation: 100, filter: "none", strokes: [] });
        var b = document.createElement("button"), im = new Image();
        b.type = "button"; b.setAttribute("aria-label", "Photo " + items.length);
        var t = TN.canvas(128, 128 * src.height / src.width); t.getContext("2d").drawImage(src, 0, 0, t.width, t.height);
        im.src = t.toDataURL("image/jpeg", 0.7); b.appendChild(im); b.onclick = select.bind(null, items.length - 1);
        $("#thumbs").appendChild(b);
        $("#editor").hidden = false;
        select(items.length - 1);
        status("Ho gaya.");
      } catch (e) { failed.push(e.message); }
    }
    if (failed.length) status(failed.join(" "));
    busy = false; $("#file").disabled = false; $("#file").value = "";
  }
  async function save(type) {
    var list = $("#all").checked ? items : [items[cur]];
    try {
      status("File ban rahi hai…");
      if (type === "pdf") {
        TN.download(await TN.pdf(list.map(function (it) { return { canvas: render(it, true), width: it.src.width * 0.48, height: it.src.height * 0.48 }; })), "no-background.pdf");
      } else {
        for (var i = 0; i < list.length; i++) {
          TN.download(await TN.blob(render(list[i], type === "jpg"), type === "jpg" ? "image/jpeg" : "image/png"), list[i].name + "-nobg." + type);
          await new Promise(function (r) { setTimeout(r, 350); });
        }
      }
      status("Download ho gaya.");
    } catch (e) { status(e.message); }
  }

  $("#file").onchange = function () { add(Array.from(this.files)); };
  $("#mode").onchange = async function () {
    if (busy || !items.length) return;
    busy = true;
    try {
      for (var i = 0; i < items.length; i++) {
        status("Dobara process ho raha hai " + (i + 1) + "/" + items.length);
        items[i].mask = await TN.mask(items[i].src, this.value); items[i].key = ""; items[i].strokes = [];
      }
      draw(); status("Ho gaya.");
    } catch (e) { status(e.message); }
    busy = false;
  };
  KEYS.forEach(function (k) { $("#" + k).onchange = function () { items[cur][k] = +this.value; draw(); }; });
  $("#filter").onchange = function () { items[cur].filter = this.value; draw(); };
  $("#bg").onchange = function () { bg = this.value; $("#colorWrap").hidden = bg !== "color"; $("#bgWrap").hidden = bg !== "image"; draw(); };
  $("#color").oninput = draw;
  $("#bgfile").onchange = async function () { try { bgImage = await TN.load(this.files[0]); draw(); } catch (e) { status(e.message); } };
  $("#brush").onchange = function () { brush = this.value; stage.classList.toggle("drag", brush !== "off"); };
  $("#undo").onclick = function () {
    var it = items[cur], s = it.strokes; if (!s.length) return;
    var g = s[s.length - 1].g; while (s.length && s[s.length - 1].g === g) s.pop();
    it.key = ""; draw();
  };
  ["png", "jpg", "pdf"].forEach(function (t) { $("#" + t).onclick = function () { save(t); }; });
  $("#share").onclick = async function () { TN.share(await TN.blob(render(items[cur]), "image/png"), items[cur].name + "-nobg.png", status); };

  var painting = 0, group = 0, pending = false;
  function paint(e) {
    var r = stage.getBoundingClientRect(), k = stage.width / r.width;
    items[cur].strokes.push({ x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, r: $("#brushSize").value * k, erase: brush === "erase", g: group });
    if (!pending) { pending = true; requestAnimationFrame(function () { pending = false; draw(); }); }
  }
  stage.onpointerdown = function (e) { if (brush === "off") return; painting = 1; group++; stage.setPointerCapture(e.pointerId); paint(e); };
  stage.onpointermove = function (e) { if (painting) paint(e); };
  stage.onpointerup = stage.onpointercancel = function () { painting = 0; };
})();
