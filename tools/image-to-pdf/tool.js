/* ============================================================
   ToolNest — Image to PDF Converter Script
   File: tools/image-to-pdf/tool.js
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

    /* ---------- 4. Image to PDF Converter ---------- */
    (function initImageToPdf() {
        var fileInput = document.getElementById("file");
        var dropZone = document.getElementById("dropZone");
        var fileListEl = document.getElementById("fileList");
        var pageSizeEl = document.getElementById("pageSize");
        var marginGroup = document.getElementById("marginGroup");
        var marginEl = document.getElementById("margin");
        var runBtn = document.getElementById("run");
        var resetBtn = document.getElementById("reset");
        var progressWrap = document.getElementById("progressWrap");
        var progressBar = document.getElementById("progressBar");
        var progressLabel = document.getElementById("progressLabel");
        var output = document.getElementById("output");

        if (!fileInput || !runBtn || !output) return;

        var MAX_FILES = 50;
        var MAX_SIZE_MB = 25;

        var files = [];
        var busy = false;

        /* ---------- UI helpers ---------- */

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

        function showStatus(msg, type) {
            output.className = "output show" + (type ? " " + type : "");
            output.innerHTML = escapeHtml(msg);
        }

        function clearOutput() {
            output.textContent = "";
            output.className = "output";
        }

        function setProgress(pct, label) {
            if (!progressWrap) return;
            progressWrap.style.display = "block";
            var value = Math.max(0, Math.min(100, pct));
            progressBar.style.width = value + "%";
            progressLabel.textContent = label || ("Working… " + Math.round(value) + "%");
        }

        function hideProgress() {
            if (!progressWrap) return;
            progressWrap.style.display = "none";
            progressBar.style.width = "0%";
            progressLabel.textContent = "Preparing…";
        }

        /* ---------- File handling ---------- */

        function getExt(name) {
            var parts = String(name || "").split(".");
            return parts.length > 1 ? parts.pop().toLowerCase() : "";
        }

        function isSupported(file) {
            var type = (file.type || "").toLowerCase();
            var ext = getExt(file.name);
            if (type === "image/jpeg" || type === "image/jpg" || type === "image/png" || type === "image/webp") return true;
            return ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp";
        }

        function addFiles(list) {
            if (busy) return;
            var incoming = Array.prototype.slice.call(list || []);
            if (!incoming.length) return;

            var added = 0;
            var skipped = 0;

            for (var i = 0; i < incoming.length; i++) {
                var file = incoming[i];

                if (files.length >= MAX_FILES) {
                    skipped++;
                    continue;
                }
                if (!isSupported(file)) {
                    skipped++;
                    continue;
                }
                if (file.size > MAX_SIZE_MB * 1024 * 1024) {
                    skipped++;
                    continue;
                }

                files.push(file);
                added++;
            }

            renderFileList();

            if (added > 0) {
                var msg = added + " image" + (added === 1 ? "" : "s") + " added. Total: " + files.length + " image" + (files.length === 1 ? "" : "s") + ".";
                if (skipped > 0) {
                    msg += " " + skipped + " file" + (skipped === 1 ? "" : "s") + " skipped (unsupported or larger than " + MAX_SIZE_MB + " MB).";
                }
                showStatus(msg, "");
            } else if (skipped > 0) {
                showStatus("No files added. Only JPG, PNG, or WebP images up to " + MAX_SIZE_MB + " MB each are supported (max " + MAX_FILES + " images).", "error");
            }
        }

        function renderFileList() {
            if (!fileListEl) return;
            fileListEl.innerHTML = "";

            files.forEach(function (file, idx) {
                var row = document.createElement("div");
                row.className = "file-row";

                var name = document.createElement("span");
                name.className = "file-name";
                name.textContent = (idx + 1) + ". " + file.name;

                var meta = document.createElement("span");
                meta.className = "file-meta";
                meta.textContent = formatSize(file.size);

                var actions = document.createElement("div");
                actions.className = "file-actions";

                var up = document.createElement("button");
                up.type = "button";
                up.className = "icon-btn";
                up.title = "Move up";
                up.setAttribute("aria-label", "Move " + file.name + " up");
                up.textContent = "↑";
                up.disabled = busy || idx === 0;
                up.addEventListener("click", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (busy || idx === 0) return;
                    var tmp = files[idx - 1];
                    files[idx - 1] = files[idx];
                    files[idx] = tmp;
                    renderFileList();
                });

                var down = document.createElement("button");
                down.type = "button";
                down.className = "icon-btn";
                down.title = "Move down";
                down.setAttribute("aria-label", "Move " + file.name + " down");
                down.textContent = "↓";
                down.disabled = busy || idx === files.length - 1;
                down.addEventListener("click", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (busy || idx === files.length - 1) return;
                    var tmp = files[idx + 1];
                    files[idx + 1] = files[idx];
                    files[idx] = tmp;
                    renderFileList();
                });

                var rm = document.createElement("button");
                rm.type = "button";
                rm.className = "icon-btn";
                rm.title = "Remove";
                rm.setAttribute("aria-label", "Remove " + file.name);
                rm.textContent = "×";
                rm.disabled = busy;
                rm.addEventListener("click", function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (busy) return;
                    files.splice(idx, 1);
                    renderFileList();
                    showStatus(files.length ? files.length + " image" + (files.length === 1 ? "" : "s") + " selected." : "No images selected.", "");
                });

                actions.appendChild(up);
                actions.appendChild(down);
                actions.appendChild(rm);

                row.appendChild(name);
                row.appendChild(meta);
                row.appendChild(actions);

                fileListEl.appendChild(row);
            });
        }

        /* ---------- Image processing ---------- */

        function loadImageElement(file) {
            return new Promise(function (resolve, reject) {
                var url = URL.createObjectURL(file);
                var img = new Image();
                img.onload = function () {
                    URL.revokeObjectURL(url);
                    resolve(img);
                };
                img.onerror = function () {
                    URL.revokeObjectURL(url);
                    reject(new Error("Could not read image: " + file.name));
                };
                img.src = url;
            });
        }

        function rasterize(file, mime, quality) {
            return loadImageElement(file).then(function (img) {
                var canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;

                var ctx = canvas.getContext("2d");
                if (mime === "image/jpeg") {
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                }
                ctx.drawImage(img, 0, 0);

                return new Promise(function (resolve, reject) {
                    canvas.toBlob(function (blob) {
                        if (!blob) {
                            reject(new Error("Could not convert image: " + file.name));
                            return;
                        }
                        resolve(blob);
                    }, mime, quality);
                });
            });
        }

        async function embedImage(pdfDoc, file) {
            var type = (file.type || "").toLowerCase();
            var ext = getExt(file.name);
            var isPng = type === "image/png" || ext === "png";
            var isJpg = type === "image/jpeg" || type === "image/jpg" || ext === "jpg" || ext === "jpeg";

            if (isPng) {
                try {
                    var pngBytes = await file.arrayBuffer();
                    return await pdfDoc.embedPng(pngBytes);
                } catch (e) {
                    var pngToJpg = await rasterize(file, "image/jpeg", 0.92);
                    return await pdfDoc.embedJpg(await pngToJpg.arrayBuffer());
                }
            }

            if (isJpg) {
                try {
                    var jpgBytes = await file.arrayBuffer();
                    return await pdfDoc.embedJpg(jpgBytes);
                } catch (e) {
                    var jpgToJpg = await rasterize(file, "image/jpeg", 0.92);
                    return await pdfDoc.embedJpg(await jpgToJpg.arrayBuffer());
                }
            }

            // WebP or other browser-supported image formats
            var pngBlob = await rasterize(file, "image/png");
            return await pdfDoc.embedPng(await pngBlob.arrayBuffer());
        }

        function makeFileName(list) {
            var firstBase = (list[0] && list[0].name ? list[0].name.replace(/\.[^.]+$/, "") : "images").slice(0, 60) || "images";
            if (list.length === 1) return firstBase + ".pdf";
            return firstBase + "-" + list.length + "-pages.pdf";
        }

        function triggerDownload(blob, name) {
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }

        /* ---------- Main convert ---------- */

        async function convert() {
            if (busy) return;

            if (!files.length) {
                showStatus("Please add at least one image (JPG, PNG, or WebP).", "error");
                return;
            }

            if (!window.PDFLib) {
                showStatus("PDF library failed to load. Check your internet connection, refresh the page, and try again.", "error");
                return;
            }

            busy = true;
            runBtn.disabled = true;
            if (resetBtn) resetBtn.disabled = true;
            clearOutput();
            setProgress(0, "Preparing PDF…");
            renderFileList();

            try {
                var PDFDocument = window.PDFLib.PDFDocument;
                var pdfDoc = await PDFDocument.create();

                var pageMode = pageSizeEl ? pageSizeEl.value : "original";
                var margin = (pageMode === "a4" && marginEl) ? Number(marginEl.value) || 0 : 0;

                var A4_W = 595.28;
                var A4_H = 841.89;

                for (var i = 0; i < files.length; i++) {
                    var file = files[i];
                    setProgress((i / files.length) * 95, "Processing image " + (i + 1) + " of " + files.length + "…");

                    var image = await embedImage(pdfDoc, file);
                    var imgW = image.width;
                    var imgH = image.height;

                    if (pageMode === "original") {
                        var page = pdfDoc.addPage([imgW, imgH]);
                        page.drawImage(image, { x: 0, y: 0, width: imgW, height: imgH });
                    } else {
                        var isLandscape = imgW > imgH;
                        var pageW = isLandscape ? A4_H : A4_W;
                        var pageH = isLandscape ? A4_W : A4_H;

                        var page2 = pdfDoc.addPage([pageW, pageH]);

                        var maxW = pageW - margin * 2;
                        var maxH = pageH - margin * 2;
                        var scale = Math.min(maxW / imgW, maxH / imgH);

                        var drawW = imgW * scale;
                        var drawH = imgH * scale;
                        var x = margin + (maxW - drawW) / 2;
                        var y = margin + (maxH - drawH) / 2;

                        page2.drawImage(image, { x: x, y: y, width: drawW, height: drawH });
                    }
                }

                setProgress(96, "Saving PDF…");
                var pdfBytes = await pdfDoc.save();
                var blob = new Blob([pdfBytes], { type: "application/pdf" });
                var outName = makeFileName(files);

                triggerDownload(blob, outName);

                setProgress(100, "Done");

                var url = URL.createObjectURL(blob);
                var marginNote = pageMode === "original"
                    ? "match image dimensions"
                    : "A4 with " + Math.round(margin / 72 * 25.4) + " mm margin";

                output.className = "output show success";
                output.innerHTML =
                    '<div class="summary-grid">' +
                        '<div class="summary-item"><span>Pages</span><strong>' + files.length + '</strong></div>' +
                        '<div class="summary-item"><span>PDF size</span><strong>' + formatSize(blob.size) + '</strong></div>' +
                    '</div>' +
                    '<div class="download-row">' +
                        '<a class="btn" href="' + url + '" download="' + escapeHtml(outName) + '">Download ' + escapeHtml(outName) + '</a>' +
                    '</div>' +
                    '<p class="note-box">PDF downloaded automatically. If it did not start, use the button above. Page size: ' + marginNote + '.</p>';

                setTimeout(function () { URL.revokeObjectURL(url); }, 60000);

            } catch (err) {
                console.error(err);
                showStatus(err && err.message ? err.message : "Could not create the PDF. Please try again.", "error");
                hideProgress();
            } finally {
                busy = false;
                runBtn.disabled = false;
                if (resetBtn) resetBtn.disabled = false;
                renderFileList();
            }
        }

        /* ---------- Events ---------- */

        fileInput.addEventListener("change", function (e) {
            addFiles(e.target.files);
            fileInput.value = "";
        });

        if (dropZone) {
            ["dragenter", "dragover"].forEach(function (evName) {
                dropZone.addEventListener(evName, function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.add("drag");
                });
            });

            ["dragleave", "drop"].forEach(function (evName) {
                dropZone.addEventListener(evName, function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.remove("drag");
                });
            });

            dropZone.addEventListener("drop", function (e) {
                if (e.dataTransfer && e.dataTransfer.files) {
                    addFiles(e.dataTransfer.files);
                }
            });
        }

        if (pageSizeEl) {
            pageSizeEl.addEventListener("change", function () {
                if (marginGroup) marginGroup.hidden = pageSizeEl.value !== "a4";
            });
            if (marginGroup) marginGroup.hidden = pageSizeEl.value !== "a4";
        }

        runBtn.addEventListener("click", convert);

        if (resetBtn) {
            resetBtn.addEventListener("click", function () {
                if (busy) return;
                files = [];
                renderFileList();
                clearOutput();
                hideProgress();
            });
        }
    })();

})();
