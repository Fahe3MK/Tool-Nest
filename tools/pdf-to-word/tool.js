/* ============================================================
   ToolNest — PDF to Word Converter Script
   File: tools/pdf-to-word/tool.js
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

    /* ---------- 4. PDF to Word Logic ---------- */
    (function initPdfToWord() {
        var fileInput = document.getElementById("file");
        var fileInfo = document.getElementById("fileInfo");
        var useOcrEl = document.getElementById("useOcr");
        var runBtn = document.getElementById("run");
        var resetBtn = document.getElementById("reset");
        var progressWrap = document.getElementById("progressWrap");
        var progressBar = document.getElementById("progressBar");
        var progressLabel = document.getElementById("progressLabel");
        var output = document.getElementById("output");

        if (!fileInput || !runBtn || !output) return;

        var MAX_FILE_MB = 50;
        var MAX_PAGES = 300;
        var MAX_OCR_PAGES = 50;
        var MIN_TEXT_CHARS = 20;

        var lastBlob = null;
        var lastFileName = null;
        var busy = false;

        if (window.pdfjsLib) {
            pdfjsLib.GlobalWorkerOptions.workerSrc =
                "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }

        /* -------- UI helpers -------- */

        function formatSize(bytes) {
            if (bytes < 1024) return bytes + " B";
            if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
            return (bytes / 1048576).toFixed(2) + " MB";
        }

        function escapeHtml(s) {
            return String(s)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;");
        }

        function showError(msg) {
            output.innerHTML = "<strong>" + escapeHtml(msg) + "</strong>";
            output.className = "output show error";
        }

        function clearOutput() {
            output.textContent = "";
            output.className = "output";
        }

        function setProgress(pct, label) {
            progressWrap.style.display = "block";
            var value = Math.max(0, Math.min(100, pct));
            progressBar.style.width = value + "%";
            progressLabel.textContent = label || ("Working… " + Math.round(value) + "%");
        }

        function downloadBlob(blob, name) {
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }

        /* -------- Text extraction helpers -------- */

        function extractItems(textContent) {
            var items = [];
            var list = textContent.items || [];
            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                if (!item || !item.str || !item.str.trim()) continue;
                var tx = item.transform || [12, 0, 0, 12, 0, 0];
                var fontSize = Math.hypot(tx[0], tx[1]) || 12;
                var width = item.width || (item.str.length * fontSize * 0.5);
                var x = tx[4] || 0;
                var y = tx[5] || 0;
                items.push({
                    text: item.str,
                    x: x,
                    y: y,
                    right: x + width,
                    fontSize: fontSize
                });
            }
            return items;
        }

        function groupRows(items, tolerance) {
            tolerance = tolerance || 2.5;
            var sorted = items.slice().sort(function (a, b) {
                return b.y - a.y || a.x - b.x;
            });
            var rows = [];
            for (var i = 0; i < sorted.length; i++) {
                var it = sorted[i];
                var row = null;
                for (var j = 0; j < rows.length; j++) {
                    if (Math.abs(rows[j].y - it.y) <= tolerance) {
                        row = rows[j];
                        break;
                    }
                }
                if (!row) {
                    row = { y: it.y, items: [] };
                    rows.push(row);
                }
                row.items.push(it);
            }
            return rows
                .sort(function (a, b) { return b.y - a.y; })
                .map(function (r) {
                    r.items.sort(function (a, b) { return a.x - b.x; });
                    return r;
                });
        }

        function rowToLine(row) {
            var items = row.items;
            var text = "";
            var prevRight = null;
            var fontSize = 0;
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                var fs = it.fontSize || 12;
                fontSize = Math.max(fontSize, fs);

                if (prevRight !== null) {
                    var gap = it.x - prevRight;
                    if (gap > fs * 0.18 && !/\s$/.test(text) && !/^\s/.test(it.text)) {
                        text += " ";
                    }
                }
                text += it.text;
                prevRight = it.right;
            }
            return {
                text: text.replace(/\s+/g, " ").trim(),
                fontSize: fontSize,
                y: row.y
            };
        }

        function median(arr) {
            if (!arr.length) return 0;
            var sorted = arr.slice().sort(function (a, b) { return a - b; });
            var mid = Math.floor(sorted.length / 2);
            return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        }

        function buildParagraphs(lines) {
            var nonEmpty = lines.filter(function (l) { return l.text; });
            if (!nonEmpty.length) return [];

            var fontSizes = nonEmpty.map(function (l) { return l.fontSize; });
            var medianFont = median(fontSizes) || 12;

            var gaps = [];
            for (var i = 1; i < nonEmpty.length; i++) {
                var gap = nonEmpty[i - 1].y - nonEmpty[i].y;
                if (gap > 0) gaps.push(gap);
            }
            var medianGap = median(gaps);

            var paragraphs = [];
            var current = "";
            var currentType = "body";

            function flush() {
                if (current.trim()) {
                    paragraphs.push({ text: current.trim(), type: currentType });
                }
                current = "";
                currentType = "body";
            }

            for (var i = 0; i < nonEmpty.length; i++) {
                var line = nonEmpty[i];
                var text = line.text;
                var prev = i > 0 ? nonEmpty[i - 1] : null;

                var isHeading =
                    line.fontSize >= medianFont * 1.2 && text.length < 120;

                var isListItem = /^([-•*●▪◦]|\d+[.)])\s/.test(text);

                var gap = prev ? prev.y - line.y : 0;

                var breakBefore = false;
                if (!prev) breakBefore = true;
                else if (isHeading) breakBefore = true;
                else if (isListItem) breakBefore = true;
                else if (medianGap > 0 && gap > medianGap * 1.6) breakBefore = true;

                if (breakBefore) flush();

                if (isHeading) {
                    paragraphs.push({ text: text, type: "heading" });
                    continue;
                }

                if (isListItem) {
                    paragraphs.push({ text: text, type: "list" });
                    continue;
                }

                if (current && /-$/.test(current) && /^[a-z]/.test(text)) {
                    current = current.slice(0, -1) + text;
                } else {
                    current = current ? current + " " + text : text;
                }
            }

            flush();
            return paragraphs;
        }

        function reconstructParagraphs(textContent) {
            var items = extractItems(textContent);
            if (!items.length) return [];
            var rows = groupRows(items, 2.5);
            var lines = rows.map(rowToLine).filter(function (l) { return l.text; });
            return buildParagraphs(lines);
        }

        function countNonSpace(s) {
            return (s || "").replace(/\s+/g, "").length;
        }

        function ocrTextToParagraphs(text) {
            var blocks = String(text || "")
                .split(/\n{2,}/)
                .map(function (b) { return b.replace(/\s+/g, " ").trim(); })
                .filter(Boolean);

            if (blocks.length) {
                return blocks.map(function (t) { return { text: t, type: "body" }; });
            }

            return String(text || "")
                .split(/\n/)
                .map(function (l) { return l.trim(); })
                .filter(Boolean)
                .map(function (t) { return { text: t, type: "body" }; });
        }

        /* -------- OCR -------- */

        async function runOcrOnPage(page, pageNumber, totalPages) {
            if (!window.Tesseract) {
                throw new Error("OCR library failed to load. Check your internet connection and try again.");
            }

            var scale = 2;
            var viewport = page.getViewport({ scale: scale });
            var canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);

            var ctx = canvas.getContext("2d");
            await page.render({ canvasContext: ctx, viewport: viewport }).promise;

            var basePct = 5 + ((pageNumber - 1) / totalPages) * 80;

            var result = await Tesseract.recognize(canvas, "eng", {
                logger: function (m) {
                    if (m && m.status === "recognizing text" && typeof m.progress === "number") {
                        var pct = basePct + (m.progress * (80 / totalPages));
                        setProgress(pct, "Running OCR on page " + pageNumber + "… " + Math.round(m.progress * 100) + "%");
                    }
                }
            });

            return (result.data && result.data.text) ? result.data.text : "";
        }

        /* -------- Build DOCX -------- */

        async function buildDocx(paragraphs) {
            if (!window.docx) {
                throw new Error("Word library failed to load. Refresh the page and try again.");
            }

            var docx = window.docx;
            var children = [];

            for (var i = 0; i < paragraphs.length; i++) {
                var p = paragraphs[i];

                if (p.type === "pagebreak") {
                    children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
                    continue;
                }

                if (p.type === "heading") {
                    children.push(new docx.Paragraph({
                        text: p.text,
                        heading: docx.HeadingLevel.HEADING_2
                    }));
                } else {
                    children.push(new docx.Paragraph({
                        text: p.text,
                        spacing: { after: 160 }
                    }));
                }
            }

            var doc = new docx.Document({
                sections: [{ children: children }]
            });

            return await docx.Packer.toBlob(doc);
        }

        /* -------- Exact copy: each page as a full-page picture -------- */

        async function buildExactDocx(pdf) {
            var docx = window.docx;
            var sections = [];

            for (var p = 1; p <= pdf.numPages; p++) {
                setProgress(5 + ((p - 1) / pdf.numPages) * 85, "Copying page " + p + " of " + pdf.numPages + "…");

                var page = await pdf.getPage(p);
                var size = page.getViewport({ scale: 1 });           // points
                var scale = Math.min(200 / 72, 4000 / Math.max(size.width, size.height)); // about 200 DPI
                var viewport = page.getViewport({ scale: scale });

                var canvas = document.createElement("canvas");
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                await page.render({ canvasContext: canvas.getContext("2d"), viewport: viewport }).promise;

                var png = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/png"); });
                if (!png) throw new Error("Page " + p + " is too large for this device.");

                sections.push({
                    properties: {
                        page: {
                            size: { width: Math.round(size.width * 20), height: Math.round(size.height * 20) },
                            margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 }
                        }
                    },
                    children: [new docx.Paragraph({
                        children: [new docx.ImageRun({
                            data: await png.arrayBuffer(),
                            transformation: { width: size.width * 96 / 72, height: size.height * 96 / 72 },
                            floating: {
                                horizontalPosition: { relative: "page", offset: 0 },
                                verticalPosition: { relative: "page", offset: 0 }
                            }
                        })]
                    })]
                });

                canvas.width = canvas.height = 0; // free memory
            }

            return await docx.Packer.toBlob(new docx.Document({ sections: sections }));
        }

        /* -------- Editable layout: editable text + separate picture blocks -------- */

        function makeCanvas(w, h) {
            var c = document.createElement("canvas");
            c.width = w; c.height = h;
            return c;
        }

        // Splits everything that is drawn on the layer into separate blocks (gaps separate them)
        function findBlocks(canvas, anyColour) {
            var cell = 4, w = canvas.width, h = canvas.height;
            var data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
            var cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
            var mask = new Uint8Array(cols * rows);
            for (var y = 0; y < h; y++) {
                for (var x = 0; x < w; x++) {
                    var i = (y * w + x) * 4;
                    if (data[i + 3] > 20 && (anyColour || data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250)) {
                        mask[Math.floor(y / cell) * cols + Math.floor(x / cell)] = 1;
                    }
                }
            }
            var blocks = [];
            for (var s = 0; s < mask.length; s++) {
                if (mask[s] !== 1) continue;
                var stack = [s], x0 = cols, y0 = rows, x1 = 0, y1 = 0;
                mask[s] = 2;
                while (stack.length) {
                    var n = stack.pop(), cx = n % cols, cy = (n - cx) / cols;
                    x0 = Math.min(x0, cx); x1 = Math.max(x1, cx);
                    y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
                    for (var dy = -1; dy <= 1; dy++) {
                        for (var dx = -1; dx <= 1; dx++) {
                            var nx = cx + dx, ny = cy + dy, m = ny * cols + nx;
                            if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && mask[m] === 1) {
                                mask[m] = 2;
                                stack.push(m);
                            }
                        }
                    }
                }
                blocks.push({ x: x0 * cell, y: y0 * cell,
                    w: Math.min(w, (x1 + 1) * cell) - x0 * cell,
                    h: Math.min(h, (y1 + 1) * cell) - y0 * cell });
            }
            return blocks;
        }

        async function pictureRun(source, box, scale, z) {
            var c = makeCanvas(box.w, box.h);
            c.getContext("2d").drawImage(source, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
            var png = await new Promise(function (resolve) { c.toBlob(resolve, "image/png"); });
            return new window.docx.ImageRun({
                data: await png.arrayBuffer(),
                transformation: { width: box.w / scale * 96 / 72, height: box.h / scale * 96 / 72 },
                floating: {
                    horizontalPosition: { relative: "page", offset: Math.round(box.x / scale * 12700) },
                    verticalPosition: { relative: "page", offset: Math.round(box.y / scale * 12700) },
                    behindDocument: true,
                    allowOverlap: true,
                    zIndex: z || 2
                }
            });
        }

        function textColour(full, bare, box) {
            var w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
            var a = full.getContext("2d").getImageData(box.x, box.y, w, h).data;
            var b = bare.getContext("2d").getImageData(box.x, box.y, w, h).data;
            var best = 0, colour = "000000";
            for (var i = 0; i < a.length; i += 4) {
                var alpha = b[i + 3] / 255;
                var diff = 0, k;
                for (k = 0; k < 3; k++) diff += Math.abs(a[i + k] - (b[i + k] * alpha + 255 * (1 - alpha)));
                if (diff > best) {
                    best = diff;
                    colour = [a[i], a[i + 1], a[i + 2]].map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("");
                }
            }
            return colour;
        }

        /* -------- Screenshot / scanned pages: OCR + separate picture blocks -------- */

        function hex(c) {
            return c.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("");
        }

        function distance(d, i, c) {
            return Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]);
        }

        // Most frequent colour among the given pixel offsets
        function mainColour(d, offsets) {
            var seen = {}, best = null;
            offsets.forEach(function (i) {
                var key = (d[i] >> 3) + "," + (d[i + 1] >> 3) + "," + (d[i + 2] >> 3);
                var e = seen[key] || (seen[key] = { n: 0, c: [d[i], d[i + 1], d[i + 2]] });
                if (!best || ++e.n > best.n) best = e;
            });
            return best ? best.c : [255, 255, 255];
        }

        async function ocrLayout(worker, page, size) {
            var scale = Math.min(200 / 72, 3000 / Math.max(size.width, size.height));
            var viewport = page.getViewport({ scale: scale });
            var W = Math.ceil(viewport.width), H = Math.ceil(viewport.height);
            var canvas = makeCanvas(W, H);
            var ctx = canvas.getContext("2d");
            await page.render({ canvasContext: ctx, viewport: viewport }).promise;

            var result = await worker.recognize(canvas);
            var segments = [];
            (result.data.lines || []).forEach(function (line) {
                var last = null;
                line.words.forEach(function (w) {
                    // Low-confidence results are usually icons: leave them in the picture
                    if (w.confidence < 60 || !/[A-Za-z0-9]/.test(w.text)) { last = null; return; }
                    var b = w.bbox, h = line.bbox.y1 - line.bbox.y0;
                    if (last && b.x0 - last.x1 < h) {
                        last.str += " " + w.text;
                        last.x1 = b.x1; last.y0 = Math.min(last.y0, b.y0); last.y1 = Math.max(last.y1, b.y1);
                    } else {
                        last = { str: w.text, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, h: h };
                        segments.push(last);
                    }
                });
            });

            // Read the colours, then erase the text from the picture
            segments.forEach(function (s) {
                var x = Math.max(0, s.x0 - 3), y = Math.max(0, s.y0 - 3);
                var w = Math.min(W, s.x1 + 3) - x, h = Math.min(H, s.y1 + 3) - y;
                var d = ctx.getImageData(x, y, w, h).data;
                var edge = [];
                for (var i = 0; i < w; i++) edge.push(i * 4, ((h - 1) * w + i) * 4);
                for (var j = 0; j < h; j++) edge.push(j * w * 4, (j * w + w - 1) * 4);
                var bg = mainColour(d, edge), far = 0, fg = [0, 0, 0];
                for (var k = 0; k < d.length; k += 4) {
                    var diff = distance(d, k, bg);
                    if (diff > far) { far = diff; fg = [d[k], d[k + 1], d[k + 2]]; }
                }
                s.colour = hex(fg);
                ctx.fillStyle = "#" + hex(bg);
                ctx.fillRect(x, y, w, h);
            });

            // Make the page background transparent so every object becomes its own block
            var image = ctx.getImageData(0, 0, W, H), data = image.data, sample = [];
            for (var n = 0; n < data.length; n += 4 * 97) sample.push(n);
            var pageBg = mainColour(data, sample);
            for (var m = 0; m < data.length; m += 4) {
                if (distance(data, m, pageBg) < 14) data[m + 3] = 0;
            }
            ctx.putImageData(image, 0, 0);

            var pictures = [];
            if (pageBg[0] + pageBg[1] + pageBg[2] < 750) {
                var back = makeCanvas(W, H), bctx = back.getContext("2d");
                bctx.fillStyle = "#" + hex(pageBg);
                bctx.fillRect(0, 0, W, H);
                pictures.push(await pictureRun(back, { x: 0, y: 0, w: W, h: H }, scale, 1));
            }
            var blocks = findBlocks(canvas, true);
            for (var q = 0; q < blocks.length; q++) pictures.push(await pictureRun(canvas, blocks[q], scale, q + 2));

            var frames = segments.map(function (s) {
                var pt = s.h / scale * 1.05;
                return textFrame({
                    x: s.x0 / scale, y: s.y0 / scale, w: (s.x1 - s.x0) / scale, pt: pt,
                    text: s.str, font: "Arial", colour: s.colour
                });
            });
            return [new window.docx.Paragraph({ children: pictures })].concat(frames);
        }

        // One editable piece of text at an exact position (all values in points)
        function textFrame(t) {
            var docx = window.docx;
            return new docx.Paragraph({
                frame: {
                    position: { x: Math.max(0, Math.round(t.x * 20)), y: Math.max(0, Math.round(t.y * 20)) },
                    width: Math.round((t.w * 1.12 + 4) * 20),
                    height: Math.round(t.pt * 1.25 * 20),
                    anchor: { horizontal: "page", vertical: "page" }
                },
                spacing: { before: 0, after: 0 },
                children: [new docx.TextRun({
                    text: t.text, font: t.font, bold: t.bold, italics: t.italics,
                    size: Math.max(2, Math.round(t.pt * 2)), color: t.colour
                })]
            });
        }

        async function buildLayoutDocx(pdf) {
            var ocrWorker = null;
            var docx = window.docx;
            var sections = [];

            for (var p = 1; p <= pdf.numPages; p++) {
                setProgress(5 + ((p - 1) / pdf.numPages) * 85, "Rebuilding page " + p + " of " + pdf.numPages + "…");

                var page = await pdf.getPage(p);
                var size = page.getViewport({ scale: 1 });
                var pageProps = {
                    page: {
                        size: { width: Math.round(size.width * 20), height: Math.round(size.height * 20) },
                        margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 }
                    }
                };

                var check = await page.getTextContent();
                if (countNonSpace(check.items.map(function (x) { return x.str; }).join("")) < MIN_TEXT_CHARS) {
                    if (!window.Tesseract) throw new Error("OCR library failed to load. Refresh the page and try again.");
                    setProgress(5 + ((p - 1) / pdf.numPages) * 85, "Reading text from picture, page " + p + "…");
                    if (!ocrWorker) ocrWorker = await Tesseract.createWorker("eng");
                    sections.push({ properties: pageProps, children: await ocrLayout(ocrWorker, page, size) });
                    continue;
                }

                var scale = Math.min(150 / 72, 3000 / Math.max(size.width, size.height));
                var viewport = page.getViewport({ scale: scale });
                var W = Math.ceil(viewport.width), H = Math.ceil(viewport.height);

                var full = makeCanvas(W, H);
                await page.render({ canvasContext: full.getContext("2d"), viewport: viewport }).promise;

                // Same page again, without any text
                var bare = makeCanvas(W, H);
                var bareCtx = bare.getContext("2d");
                bareCtx.fillText = function () {};
                bareCtx.strokeText = function () {};
                await page.render({ canvasContext: bareCtx, viewport: viewport, background: "rgba(0,0,0,0)" }).promise;

                var content = await page.getTextContent();
                var texts = [], icons = [];

                content.items.forEach(function (item) {
                    if (!item.str || !item.str.trim()) return;
                    var t = pdfjsLib.Util.transform(viewport.transform, item.transform);
                    var fs = Math.hypot(t[2], t[3]);
                    var box = { x: t[4], y: t[5] - fs * 0.9, w: item.width * scale, h: fs * 1.2 };
                    // Icon-font glyphs, symbols and rotated text stay as pictures
                    var isIcon = /^[\s\uE000-\uF8FF\u2190-\u2BFF\uFFFD\u0000-\u001F]+$/.test(item.str) || Math.abs(t[1]) > 0.01;
                    if (isIcon) { icons.push(box); return; }

                    var name = "";
                    try { name = page.commonObjs.get(item.fontName).name || ""; } catch (e) {}
                    var family = (content.styles[item.fontName] || {}).fontFamily;
                    texts.push({
                        str: item.str, box: box, base: t[5], fs: fs,
                        bold: /bold|black|heavy/i.test(name), italics: /italic|oblique/i.test(name),
                        font: family === "serif" ? "Times New Roman" : family === "monospace" ? "Courier New" : "Arial"
                    });
                });

                // Join pieces on one line; a wide gap or a style change starts a new block
                texts.sort(function (a, b) { return Math.abs(a.base - b.base) > 2 ? a.base - b.base : a.box.x - b.box.x; });
                var lines = [];
                texts.forEach(function (t) {
                    var last = lines[lines.length - 1];
                    var gap = last ? t.box.x - (last.box.x + last.box.w) : 0;
                    if (last && Math.abs(last.base - t.base) <= 2 && gap < t.fs && gap > -t.fs &&
                        Math.abs(last.fs - t.fs) < 1 && last.bold === t.bold && last.italics === t.italics) {
                        last.str += (gap > t.fs * 0.18 && !/\s$/.test(last.str) ? " " : "") + t.str;
                        last.box.w = t.box.x + t.box.w - last.box.x;
                    } else {
                        lines.push(t);
                    }
                });

                var pictures = [];
                var blocks = findBlocks(bare);
                for (var i = 0; i < blocks.length; i++) pictures.push(await pictureRun(bare, blocks[i], scale));
                for (var j = 0; j < icons.length; j++) {
                    var b = icons[j];
                    var box = { x: Math.max(0, Math.floor(b.x)), y: Math.max(0, Math.floor(b.y)), w: Math.ceil(b.w) + 2, h: Math.ceil(b.h) };
                    pictures.push(await pictureRun(full, box, scale));
                }

                var children = [new docx.Paragraph({ children: pictures })];

                lines.forEach(function (l) {
                    var pt = l.fs / scale;
                    children.push(new docx.Paragraph({
                        frame: {
                            position: { x: Math.max(0, Math.round(l.box.x / scale * 20)), y: Math.max(0, Math.round(l.box.y / scale * 20)) },
                            width: Math.round((l.box.w / scale * 1.12 + 4) * 20),
                            height: Math.round(pt * 1.25 * 20),
                            anchor: { horizontal: "page", vertical: "page" }
                        },
                        spacing: { before: 0, after: 0 },
                        children: [new docx.TextRun({
                            text: l.str, font: l.font, bold: l.bold, italics: l.italics,
                            size: Math.max(2, Math.round(pt * 2)),
                            color: textColour(full, bare, l.box)
                        })]
                    }));
                });

                sections.push({
                    properties: {
                        page: {
                            size: { width: Math.round(size.width * 20), height: Math.round(size.height * 20) },
                            margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 }
                        }
                    },
                    children: children
                });
            }

            if (ocrWorker) await ocrWorker.terminate();
            return await docx.Packer.toBlob(new docx.Document({ sections: sections }));
        }

        /* -------- Main conversion -------- */

        async function convert() {
            if (busy) return;

            var file = fileInput.files && fileInput.files[0];
            if (!file) {
                showError("Please choose a PDF file first.");
                return;
            }

            if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
                showError("Please select a valid PDF file.");
                return;
            }

            if (file.size > MAX_FILE_MB * 1024 * 1024) {
                showError("File is too large. Maximum recommended size is " + MAX_FILE_MB + " MB.");
                return;
            }

            if (!window.pdfjsLib) {
                showError("PDF library failed to load. Refresh the page and try again.");
                return;
            }

            var ocrEnabled = !!(useOcrEl && useOcrEl.checked);
            if (ocrEnabled && !window.Tesseract) {
                showError("OCR library failed to load. Refresh the page or disable OCR.");
                return;
            }

            busy = true;
            runBtn.disabled = true;
            resetBtn.disabled = true;
            clearOutput();
            progressWrap.style.display = "block";
            setProgress(0, "Reading PDF…");

            var pdf = null;

            try {
                var arrayBuffer = await file.arrayBuffer();

                try {
                    pdf = await pdfjsLib.getDocument({
                        data: arrayBuffer,
                        cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/",
                        cMapPacked: true,
                        standardFontDataUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/"
                    }).promise;
                } catch (err) {
                    if (err && (err.name === "PasswordException" || /password/i.test(err.message || ""))) {
                        throw new Error("This PDF is password-protected. Please remove the password and try again.");
                    }
                    if (err && (err.name === "InvalidPDFException" || /invalid/i.test(err.message || ""))) {
                        throw new Error("This file could not be read as a valid PDF.");
                    }
                    throw new Error("Could not open the PDF. It may be damaged or unsupported.");
                }

                var totalPages = pdf.numPages;

                if (totalPages > MAX_PAGES) {
                    throw new Error("This PDF has " + totalPages + " pages. The maximum supported is " + MAX_PAGES + " pages.");
                }

                if (ocrEnabled && totalPages > MAX_OCR_PAGES) {
                    throw new Error("OCR is limited to " + MAX_OCR_PAGES + " pages per conversion. Disable OCR or split the PDF.");
                }

                var modeEl = document.getElementById("mode");
                var mode = modeEl ? modeEl.value : "text";
                if (mode !== "text") {
                    if (!window.docx) throw new Error("Word library failed to load. Refresh the page and try again.");
                    if (totalPages > 100) throw new Error("This mode supports up to 100 pages. Please split the PDF.");

                    lastBlob = mode === "exact" ? await buildExactDocx(pdf) : await buildLayoutDocx(pdf);
                    lastFileName = file.name.replace(/\.pdf$/i, "") + ".docx";
                    downloadBlob(lastBlob, lastFileName);
                    setProgress(100, "Done");

                    output.className = "output show success";
                    output.innerHTML = "<strong>Word file created (" + totalPages + " pages).</strong>";
                    return;
                }

                var paragraphs = [];
                var ocrPages = [];
                var skippedPages = [];
                var totalChars = 0;

                for (var p = 1; p <= totalPages; p++) {
                    setProgress(
                        5 + ((p - 1) / totalPages) * 80,
                        "Extracting text from page " + p + " of " + totalPages + "…"
                    );

                    var page = await pdf.getPage(p);
                    var textContent = await page.getTextContent({ includeMarkedContent: false });
                    var pageParagraphs = reconstructParagraphs(textContent);
                    var pageText = pageParagraphs.map(function (x) { return x.text; }).join(" ");

                    if (countNonSpace(pageText) < MIN_TEXT_CHARS) {
                        if (ocrEnabled) {
                            setProgress(
                                5 + ((p - 1) / totalPages) * 80,
                                "Running OCR on page " + p + " of " + totalPages + "…"
                            );

                            var ocrText = await runOcrOnPage(page, p, totalPages);

                            if (countNonSpace(ocrText) > 0) {
                                pageParagraphs = ocrTextToParagraphs(ocrText);
                                pageText = pageParagraphs.map(function (x) { return x.text; }).join(" ");
                                ocrPages.push(p);
                            } else {
                                skippedPages.push(p);
                                pageParagraphs = [{
                                    text: "Page " + p + ": No readable text found, even with OCR.",
                                    type: "body"
                                }];
                            }
                        } else {
                            skippedPages.push(p);
                            pageParagraphs = [{
                                text: "Page " + p + ": No selectable text found. This looks like a scanned or image-only page. Enable OCR and convert again to include it.",
                                type: "body"
                            }];
                        }
                    }

                    for (var k = 0; k < pageParagraphs.length; k++) {
                        paragraphs.push(pageParagraphs[k]);
                        totalChars += pageParagraphs[k].text.length;
                    }

                    if (p < totalPages) {
                        paragraphs.push({ text: "", type: "pagebreak" });
                    }
                }

                var realParagraphs = paragraphs.filter(function (x) {
                    return x.type !== "pagebreak";
                });

                if (!realParagraphs.length) {
                    throw new Error("No selectable text was found in this PDF. It may be a scanned document — enable OCR and try again.");
                }

                setProgress(90, "Building Word document (.docx)…");
                var blob = await buildDocx(paragraphs);

                var baseName = file.name.replace(/\.pdf$/i, "");
                var outName = baseName + ".docx";

                lastBlob = blob;
                lastFileName = outName;

                downloadBlob(blob, outName);

                setProgress(100, "Done");

                /* -------- Render result -------- */
                var previewText = realParagraphs
                    .map(function (x) { return x.text; })
                    .join("\n\n")
                    .slice(0, 1800);

                var warningHtml = "";
                if (skippedPages.length) {
                    warningHtml =
                        '<div class="warning-box"><strong>Skipped pages:</strong> ' +
                        skippedPages.join(", ") +
                        ". These pages had no selectable text" +
                        (ocrEnabled ? " and OCR returned nothing." : ". Enable OCR to include scanned pages.") +
                        "</div>";
                }

                output.className = "output show success";
                output.innerHTML =
                    '<div class="summary-grid">' +
                        '<div class="summary-item"><span>Pages processed</span><strong>' + totalPages + '</strong></div>' +
                        '<div class="summary-item"><span>Paragraphs</span><strong>' + realParagraphs.length + '</strong></div>' +
                        '<div class="summary-item"><span>Characters</span><strong>' + totalChars.toLocaleString() + '</strong></div>' +
                        '<div class="summary-item"><span>OCR pages</span><strong>' + ocrPages.length + '</strong></div>' +
                    '</div>' +
                    warningHtml +
                    '<div class="preview-label">Preview of extracted text</div>' +
                    '<pre class="preview-box">' + escapeHtml(previewText) + '</pre>' +
                    '<div class="download-row">' +
                        '<button class="btn" id="downloadBtn">Download .docx</button>' +
                    '</div>' +
                    '<p class="note-box">Layout, images, tables, and complex formatting are not preserved. This is a text-based conversion.</p>';

                var downloadBtn = document.getElementById("downloadBtn");
                if (downloadBtn) {
                    downloadBtn.addEventListener("click", function () {
                        if (lastBlob && lastFileName) {
                            downloadBlob(lastBlob, lastFileName);
                        }
                    });
                }

            } catch (err) {
                console.error(err);
                showError(err.message || "Conversion failed. Please try again.");
                progressWrap.style.display = "none";
            } finally {
                busy = false;
                runBtn.disabled = false;
                resetBtn.disabled = false;
                if (pdf && typeof pdf.destroy === "function") {
                    try { pdf.destroy(); } catch (e) {}
                }
            }
        }

        /* -------- Events -------- */

        fileInput.addEventListener("change", function () {
            var file = fileInput.files && fileInput.files[0];
            clearOutput();
            progressWrap.style.display = "none";
            progressBar.style.width = "0%";

            if (file) {
                fileInfo.textContent = file.name + " · " + formatSize(file.size);
            } else {
                fileInfo.textContent = "Maximum recommended file size: 50 MB · Maximum 300 pages.";
            }
        });

        runBtn.addEventListener("click", convert);

        resetBtn.addEventListener("click", function () {
            if (busy) return;
            fileInput.value = "";
            fileInfo.textContent = "Maximum recommended file size: 50 MB · Maximum 300 pages.";
            clearOutput();
            progressWrap.style.display = "none";
            progressBar.style.width = "0%";
            if (useOcrEl) useOcrEl.checked = false;
            lastBlob = null;
            lastFileName = null;
        });

    })();

})();
