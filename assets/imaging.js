/* On-device image engine: cut-out masks, face box, adjustments, export. Nothing is uploaded. */
window.TN = (function () {
  "use strict";
  var sessions = {}, scripts = {}, faceReady;

  function script(src) {
    return scripts[src] || (scripts[src] = new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = src; s.onload = ok;
      s.onerror = function () { delete scripts[src]; bad(new Error("File load nahi hui: " + src)); };
      document.head.appendChild(s);
    }));
  }
  function canvas(w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  function load(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        /* limit size so phones do not run out of memory */
        var k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
        var c = canvas(im.naturalWidth * k, im.naturalHeight * k);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c);
      };
      im.onerror = function () { URL.revokeObjectURL(url); bad(new Error(file.name + ": ye image format support nahi (HEIC ho to JPG banayein).")); };
      im.src = url;
    });
  }
  async function session(name) {
    await script("/assets/vendor/ort.wasm.min.js");
    ort.env.wasm.wasmPaths = "/assets/vendor/";
    ort.env.wasm.numThreads = 1;
    if (!sessions[name]) {
      sessions[name] = ort.InferenceSession.create("/assets/models/" + name + ".onnx");
      sessions[name].catch(function () { delete sessions[name]; });
    }
    return sessions[name];
  }
  /* returns a canvas the size of src whose alpha channel is the foreground mask */
  async function mask(src, kind) {
    var portrait = kind !== "object";
    var s = await session(portrait ? "modnet" : "u2netp");
    var w = 320, h = 320;
    if (portrait) {
      var k = 512 / Math.max(src.width, src.height);
      w = Math.max(32, Math.round(src.width * k / 32) * 32);
      h = Math.max(32, Math.round(src.height * k / 32) * 32);
    }
    var t = canvas(w, h), tx = t.getContext("2d");
    tx.fillStyle = "#fff"; tx.fillRect(0, 0, w, h); tx.drawImage(src, 0, 0, w, h);
    var d = tx.getImageData(0, 0, w, h).data, n = w * h, data = new Float32Array(3 * n);
    var mean = portrait ? [0.5, 0.5, 0.5] : [0.485, 0.456, 0.406];
    var std = portrait ? [0.5, 0.5, 0.5] : [0.229, 0.224, 0.225];
    var i, c, max = 255;
    if (!portrait) { max = 1; for (i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]); }
    for (i = 0; i < n; i++) for (c = 0; c < 3; c++) data[c * n + i] = (d[i * 4 + c] / max - mean[c]) / std[c];
    var feeds = {}; feeds[s.inputNames[0]] = new ort.Tensor("float32", data, [1, 3, h, w]);
    var out = (await s.run(feeds))[s.outputNames[0]].data;
    var lo = 0, hi = 1;
    if (!portrait) { lo = Infinity; hi = -Infinity; for (i = 0; i < n; i++) { lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); } }
    var img = tx.createImageData(w, h);
    for (i = 0; i < n; i++) img.data[i * 4 + 3] = Math.max(0, Math.min(255, (out[i] - lo) / (hi - lo || 1) * 255));
    tx.putImageData(img, 0, 0);
    var big = canvas(src.width, src.height);
    big.getContext("2d").drawImage(t, 0, 0, src.width, src.height);
    return big;
  }
  async function face(src) {
    await script("/assets/vendor/face-api.js");
    if (!faceReady) {
      faceReady = (async function () {
        if (faceapi.tf.setBackend) { await faceapi.tf.setBackend("webgl").catch(function () {}); await faceapi.tf.ready(); }
        await faceapi.nets.tinyFaceDetector.loadFromUri("/assets/models");
      })();
      faceReady.catch(function () { faceReady = null; });
    }
    await faceReady;
    var r = await faceapi.detectSingleFace(src, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }));
    return r ? r.box : null;
  }
  /* brightness/contrast/saturation as percentages (100 = unchanged); works on iOS too */
  function adjust(cv, o) {
    var x = cv.getContext("2d"), img = x.getImageData(0, 0, cv.width, cv.height), d = img.data;
    var b = (o.brightness || 100) / 100, k = (o.contrast || 100) / 100, s = (o.saturation === undefined ? 100 : o.saturation) / 100, f = o.filter || "none";
    if (b === 1 && k === 1 && s === 1 && f === "none") return cv;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i] * b, g = d[i + 1] * b, u = d[i + 2] * b;
      var l = 0.299 * r + 0.587 * g + 0.114 * u;
      r = l + (r - l) * s; g = l + (g - l) * s; u = l + (u - l) * s;
      r = (r - 128) * k + 128; g = (g - 128) * k + 128; u = (u - 128) * k + 128;
      if (f === "bw") r = g = u = 0.299 * r + 0.587 * g + 0.114 * u;
      else if (f === "sepia") { var R = r, G = g, B = u; r = 0.393 * R + 0.769 * G + 0.189 * B; g = 0.349 * R + 0.686 * G + 0.168 * B; u = 0.272 * R + 0.534 * G + 0.131 * B; }
      else if (f === "warm") { r += 18; u -= 18; }
      else if (f === "cool") { r -= 18; u += 18; }
      else if (f === "vivid") { var m = 0.299 * r + 0.587 * g + 0.114 * u; r = m + (r - m) * 1.35; g = m + (g - m) * 1.35; u = m + (u - m) * 1.35; }
      d[i] = r; d[i + 1] = g; d[i + 2] = u;
    }
    x.putImageData(img, 0, 0);
    return cv;
  }
  function blob(cv, type, dpi) {
    return new Promise(function (ok, bad) {
      cv.toBlob(async function (b) {
        if (!b) return bad(new Error("Image ban nahi saki."));
        if (dpi && type === "image/jpeg") {
          var a = new Uint8Array(await b.arrayBuffer());
          if (a[2] === 0xff && a[3] === 0xe0) { a[13] = 1; a[14] = dpi >> 8; a[15] = dpi & 255; a[16] = dpi >> 8; a[17] = dpi & 255; b = new Blob([a], { type: type }); }
        }
        ok(b);
      }, type, 0.94);
    });
  }
  function download(b, name) {
    var a = document.createElement("a"), u = URL.createObjectURL(b);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }
  async function share(b, name, status) {
    var f = new File([b], name, { type: b.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== "AbortError") status("Share nahi ho saka: " + e.message); }
    } else { download(b, name); status("Is browser mein direct share nahi. File download ho gayi, WhatsApp mein attach karein."); }
  }
  /* pages: [{canvas, width(pt), height(pt)}] */
  async function pdf(pages) {
    await script("/assets/vendor/pdf-lib.min.js");
    var doc = await PDFLib.PDFDocument.create();
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i], type = p.png ? "image/png" : "image/jpeg";
      var bytes = await (await blob(p.canvas, type)).arrayBuffer();
      var im = p.png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      doc.addPage([p.width, p.height]).drawImage(im, { x: 0, y: 0, width: p.width, height: p.height });
    }
    return new Blob([await doc.save()], { type: "application/pdf" });
  }
  return { canvas: canvas, load: load, mask: mask, face: face, adjust: adjust, blob: blob, download: download, share: share, pdf: pdf };
})();
