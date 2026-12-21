/* ============================================================
   ToolNest — Smart File Converter
   File: tools/file-coverter/tool.js
   ============================================================ */

(function () {
    "use strict";

    const $ = id => document.getElementById(id);
    const input = $("files");
    const drop = $("drop");
    const fileList = $("fileList");
    const status = $("status");
    const progressWrap = $("progressWrap");
    const bar = $("bar");
    const pctLabel = $("pctLabel");
    const conversionSelect = $("conversion");
    const imgOptions = $("imgOptions");

    let files = [];
    let busy = false;

    /* ---------- Library init ---------- */
    if (window.pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc =
            "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    /* ---------- Theme + menu + year ---------- */
    (function initTheme() {
        const root = document.documentElement;
        const btn = $("themeToggle");
        let saved = null;
        try { saved = localStorage.getItem("toolnest-theme"); } catch (e) {}
        if (saved === "light") root.setAttribute("data-theme", "light");
        else if (saved === "dark") root.removeAttribute("data-theme");
        if (!btn) return;
        const sync = () => { btn.textContent = root.getAttribute("data-theme") === "light" ? "☾" : "☀"; };
        sync();
        btn.addEventListener("click", () => {
            const isLight = root.getAttribute("data-theme") === "light";
            if (isLight) root.removeAttribute("data-theme");
            else root.setAttribute("data-theme", "light");
            try { localStorage.setItem("toolnest-theme", isLight ? "dark" : "light"); } catch (e) {}
            sync();
        });
    })();

    (function initMenu() {
        const btn = $("menuToggle");
        const nav = $("navLinks");
        if (!btn || !nav) return;
        btn.addEventListener("click", () => {
            nav.classList.toggle("open");
            btn.setAttribute("aria-expanded", nav.classList.contains("open") ? "true" : "false");
        });
    })();

    const yearEl = $("year");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    /* ---------- Status helpers ---------- */
    function say(s, type = "") {
        status.textContent = s;
        status.className = "status " + type;
    }

    function pct(n) {
        const val = Math.max(0, Math.min(100, Math.round(n)));
        progressWrap.style.display = "block";
        bar.style.width = val + "%";
        pctLabel.textContent = val + "%";
    }

    function size(n) {
        return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
    }

    /* ---------- File list ---------- */
    function renderFiles() {
        fileList.replaceChildren();
        files.forEach((f, idx) => {
            const row = document.createElement("div");
            row.className = "file";

            const name = document.createElement("span");
            name.className = "file-name";
            name.textContent = "📄 " + f.name;

            const meta = document.createElement("span");
            meta.className = "file-meta";

            const sz = document.createElement("span");
            sz.className = "file-size";
            sz.textContent = size(f.size);

            const rm = document.createElement("button");
            rm.type = "button";
            rm.className = "file-remove";
            rm.setAttribute("aria-label", "Remove " + f.name);
            rm.textContent = "×";
            rm.addEventListener("click", e => {
                e.preventDefault();
                e.stopPropagation();
                if (busy) return;
                files.splice(idx, 1);
                renderFiles();
                say(files.length ? files.length + " file(s) selected." : "Ready. Upload a file and select a conversion.");
            });

            meta.append(sz, rm);
            row.append(name, meta);
            fileList.append(row);
        });
    }

    function addFiles(list) {
        if (busy) return;
        const arr = Array.from(list || []);
        if (!arr.length) return;
        files.push(...arr);
        renderFiles();
        say(files.length + " file(s) selected.");
    }

    input.addEventListener("change", e => {
        addFiles(e.target.files);
        input.value = "";
    });

    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("drag"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
    drop.addEventListener("drop", e => {
        e.preventDefault();
        drop.classList.remove("drag");
        addFiles(e.dataTransfer.files);
    });

    $("clear").onclick = () => {
        if (busy) return;
        files = [];
        input.value = "";
        renderFiles();
        progressWrap.style.display = "none";
        bar.style.width = "0%";
        pctLabel.textContent = "0%";
        say("Ready. Upload a file and select a conversion.");
    };

    conversionSelect.addEventListener("change", () => {
        imgOptions.style.display = conversionSelect.value === "images-pdf" ? "grid" : "none";
    });

    /* ---------- File helpers ---------- */
    function ext(f) { return (f.name.split(".").pop() || "").toLowerCase(); }
    function stem(f) { return f.name.replace(/\.[^.]+$/, ""); }

    function need(f, arr) {
        if (!arr.includes(ext(f))) {
            throw Error("This conversion requires " + arr.join(", ").toUpperCase() + " file(s). Selected: " + f.name);
        }
    }

    function download(blob, name) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    function requireLib(ok, msg) {
        if (!ok) throw Error(msg + " Library failed to load. Check your internet connection, refresh, and try again.");
    }

    /* ============================================================
       PDF utilities
       ============================================================ */
    async function getPdf(f) {
        requireLib(window.pdfjsLib, "PDF.js");
        return pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
    }

    async function pageCanvas(page, scale = 1.8) {
        const vp = page.getViewport({ scale });
        const c = document.createElement("canvas");
        c.width = Math.ceil(vp.width);
        c.height = Math.ceil(vp.height);
        await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        return c;
    }

    async function ocrCanvas(canvas) {
        requireLib(window.Tesseract, "OCR (Tesseract.js)");
        const r = await Tesseract.recognize(canvas, "eng", {
            logger: m => {
                if (m.status === "recognizing text" && typeof m.progress === "number") {
                    pct(m.progress * 100);
                }
            }
        });
        return r.data;
    }

    /* ============================================================
       SMART TABLE EXTRACTION
       ============================================================ */
    function extractTextItems(textContent) {
        const items = [];
        const list = textContent.items || [];
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (!it || !it.str || !it.str.trim()) continue;
            const tx = it.transform || [12, 0, 0, 12, 0, 0];
            const fontSize = Math.hypot(tx[0], tx[1]) || 12;
            const width = it.width || it.str.length * fontSize * 0.5;
            const x = tx[4] || 0;
            const y = tx[5] || 0;
            items.push({
                text: it.str.trim(),
                x,
                y,
                right: x + width,
                width,
                fontSize
            });
        }
        return items;
    }

    function median(arr) {
        if (!arr.length) return 0;
        const s = arr.slice().sort((a, b) => a - b);
        const mid = Math.floor(s.length / 2);
        return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }

    /**
     * Adaptive table reconstruction:
     * 1. Group text items into rows by Y (adaptive tolerance).
     * 2. Merge horizontally adjacent items.
     * 3. Cluster left X positions into columns (adaptive tolerance).
     * 4. Map each cell to its nearest column.
     */
    function smartExtractTable(items) {
        if (!items.length) return null;

        const fontSizes = items.map(it => it.fontSize).filter(Boolean);
        const medianFont = median(fontSizes) || 12;

        // --- Row grouping ---
        const yTol = Math.max(2.5, medianFont * 0.45);
        const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
        const rowMap = [];
        for (const it of sorted) {
            let row = rowMap.find(r => Math.abs(r.y - it.y) <= yTol);
            if (!row) {
                row = { y: it.y, items: [] };
                rowMap.push(row);
            }
            row.items.push(it);
        }
        rowMap.sort((a, b) => b.y - a.y);

        // --- Merge adjacent items into cells ---
        const rows = rowMap.map(row => {
            row.items.sort((a, b) => a.x - b.x);
            const cells = [];
            let cur = null;
            for (const it of row.items) {
                if (cur && it.x - cur.right <= medianFont * 0.25) {
                    cur.text += " " + it.text;
                    cur.right = Math.max(cur.right, it.right);
                } else {
                    if (cur) cells.push(cur);
                    cur = { text: it.text, x: it.x, right: it.right };
                }
            }
            if (cur) cells.push(cur);
            return { y: row.y, cells };
        }).filter(r => r.cells.length);

        if (rows.length < 2) return null;

        // --- Column clustering ---
        const allX = [];
        rows.forEach(r => r.cells.forEach(c => allX.push(c.x)));

        const cellWidths = [];
        rows.forEach(r => r.cells.forEach(c => cellWidths.push(c.right - c.x)));
        const medianCellWidth = median(cellWidths) || 40;

        const xTol = Math.max(12, medianCellWidth * 0.55);

        const clusters = [];
        for (const x of allX) {
            let found = clusters.find(c => Math.abs(c.mean - x) <= xTol);
            if (!found) {
                found = { sum: 0, n: 0, mean: x };
                clusters.push(found);
            }
            found.sum += x;
            found.n++;
            found.mean = found.sum / found.n;
        }

        const minColCount = Math.max(2, Math.floor(rows.length * 0.12));
        let columns = clusters
            .filter(c => c.n >= minColCount)
            .sort((a, b) => a.mean - b.mean)
            .map(c => c.mean);

        // Merge very close columns
        const merged = [];
        for (const x of columns) {
            if (!merged.length || x - merged[merged.length - 1] > xTol * 0.9) {
                merged.push(x);
            }
        }
        columns = merged;

        if (columns.length < 2) return null;

        // --- Map rows to columns ---
        const table = rows.map(row => {
            const out = new Array(columns.length).fill("");
            for (const cell of row.cells) {
                const center = (cell.x + cell.right) / 2;
                let best = 0;
                let bestDist = Infinity;
                columns.forEach((colX, i) => {
                    const d = Math.abs(center - colX);
                    if (d < bestDist) { bestDist = d; best = i; }
                });
                if (out[best]) out[best] += " " + cell.text;
                else out[best] = cell.text;
            }
            return out;
        });

        return { rows: table, columns: columns.length };
    }

    /* ============================================================
       PDF → Excel / CSV
       ============================================================ */
    async function pdfToTable(f, format) {
        const pdf = await getPdf(f);
        let allItems = [];

        for (let p = 1; p <= pdf.numPages; p++) {
            say("Reading PDF page " + p + " of " + pdf.numPages + "…");
            pct((p - 1) / pdf.numPages * 100);
            const page = await pdf.getPage(p);

            const textContent = await page.getTextContent({ includeMarkedContent: false });
            let items = extractTextItems(textContent);

            // OCR fallback if page has almost no text
            if (items.length < 4 || $("ocrAlways").checked) {
                say("Running OCR on page " + p + "…");
                const canvas = await pageCanvas(page, 2.0);
                const data = await ocrCanvas(canvas);
                const h = canvas.height;
                items = (data.words || [])
                    .filter(w => w.text && w.text.trim())
                    .map(w => ({
                        text: w.text.trim(),
                        x: w.bbox.x0 / 2,
                        y: (h - w.bbox.y1) / 2,
                        right: w.bbox.x1 / 2,
                        fontSize: 12
                    }));
            }

            allItems.push(...items);
        }

        const table = smartExtractTable(allItems);
        if (!table || !table.rows.length) {
            throw Error("No readable table structure was found. Try enabling OCR for scanned PDFs, or use PDF → Text instead.");
        }

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(table.rows);

        // Auto column widths
        ws["!cols"] = table.rows[0].map((_, i) => ({
            wch: Math.max(
                12,
                Math.min(
                    40,
                    ...table.rows.slice(0, 50).map(r => String(r[i] || "").length + 2)
                )
            )
        }));

        XLSX.utils.book_append_sheet(wb, ws, "Extracted Table");

        const info = [
            ["Source file", f.name],
            ["Pages", pdf.numPages],
            ["Detected rows", table.rows.length],
            ["Detected columns", table.columns],
            ["Important", "Table layout is reconstructed from text positions. Verify figures and totals against the source PDF."]
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), "Extraction Info");

        if (format === "csv") {
            const csv = XLSX.utils.sheet_to_csv(ws);
            download(new Blob([csv], { type: "text/csv;charset=utf-8" }), stem(f) + ".csv");
        } else {
            XLSX.writeFile(wb, stem(f) + ".xlsx");
        }
    }

    /* ============================================================
       PDF → Text
       ============================================================ */
    async function pdfToText(f) {
        const pdf = await getPdf(f);
        let text = "";

        for (let p = 1; p <= pdf.numPages; p++) {
            say("Extracting text from page " + p + " of " + pdf.numPages + "…");
            pct((p - 1) / pdf.numPages * 100);
            const page = await pdf.getPage(p);
            const textContent = await page.getTextContent({ includeMarkedContent: false });
            let items = extractTextItems(textContent);

            if (items.length < 4 || $("ocrAlways").checked) {
                say("Running OCR on page " + p + "…");
                const canvas = await pageCanvas(page, 2.0);
                const data = await ocrCanvas(canvas);
                text += (p > 1 ? "\n\n" : "") + (data.text || "").trim();
                continue;
            }

            const fontSizes = items.map(it => it.fontSize);
            const medianFont = median(fontSizes) || 12;
            const yTol = Math.max(2, medianFont * 0.4);

            const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
            const rows = [];
            for (const it of sorted) {
                let row = rows.find(r => Math.abs(r.y - it.y) <= yTol);
                if (!row) { row = { y: it.y, items: [] }; rows.push(row); }
                row.items.push(it);
            }
            rows.sort((a, b) => b.y - a.y);

            const lines = rows.map(r => {
                r.items.sort((a, b) => a.x - b.x);
                return r.items.map(x => x.text).join(" ").replace(/\s+/g, " ").trim();
            }).filter(Boolean);

            text += (p > 1 ? "\n\n" : "") + "--- Page " + p + " ---\n" + lines.join("\n");
        }

        return text.trim();
    }

    /* ============================================================
       PDF → Word (structured)
       ============================================================ */
    async function pdfToDocx(f) {
        requireLib(window.docx, "DOCX");
        const { Document, Packer, Paragraph, HeadingLevel } = docx;

        const pdf = await getPdf(f);
        const children = [];

        for (let p = 1; p <= pdf.numPages; p++) {
            say("Structuring page " + p + " of " + pdf.numPages + "…");
            pct((p - 1) / pdf.numPages * 100);

            const page = await pdf.getPage(p);
            const textContent = await page.getTextContent({ includeMarkedContent: false });
            let items = extractTextItems(textContent);

            if (items.length < 4 || $("ocrAlways").checked) {
                say("Running OCR on page " + p + "…");
                const canvas = await pageCanvas(page, 2.0);
                const data = await ocrCanvas(canvas);
                const ocrLines = (data.text || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
                ocrLines.forEach(line => {
                    children.push(new Paragraph({ text: line, spacing: { after: 120 } }));
                });
                if (p < pdf.numPages) children.push(new Paragraph({ text: "" }));
                continue;
            }

            const fontSizes = items.map(it => it.fontSize).filter(Boolean);
            const medianFont = median(fontSizes) || 12;
            const yTol = Math.max(2, medianFont * 0.4);

            // Group rows
            const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
            const rowMap = [];
            for (const it of sorted) {
                let row = rowMap.find(r => Math.abs(r.y - it.y) <= yTol);
                if (!row) { row = { y: it.y, items: [] }; rowMap.push(row); }
                row.items.push(it);
            }
            rowMap.sort((a, b) => b.y - a.y);

            const lines = rowMap.map(row => {
                row.items.sort((a, b) => a.x - b.x);
                const text = row.items.map(x => x.text).join(" ").replace(/\s+/g, " ").trim();
                const fontSize = Math.max(...row.items.map(x => x.fontSize || medianFont));
                return { text, fontSize, y: row.y };
            }).filter(l => l.text);

            // Detect paragraph breaks by Y gaps
            const gaps = [];
            for (let i = 1; i < lines.length; i++) {
                const gap = lines[i - 1].y - lines[i].y;
                if (gap > 0) gaps.push(gap);
            }
            const medianGap = median(gaps) || medianFont;

            let paragraph = "";
            const flush = () => {
                if (paragraph.trim()) {
                    children.push(new Paragraph({ text: paragraph.trim(), spacing: { after: 160 } }));
                }
                paragraph = "";
            };

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const isHeading = line.fontSize >= medianFont * 1.25 && line.text.length < 120;
                const gap = i > 0 ? lines[i - 1].y - line.y : 0;
                const breakBefore = !i || gap > medianGap * 1.6 || isHeading;

                if (breakBefore) flush();

                if (isHeading) {
                    children.push(new Paragraph({
                        text: line.text,
                        heading: HeadingLevel.HEADING_2,
                        spacing: { before: 200, after: 120 }
                    }));
                } else {
                    paragraph = paragraph ? paragraph + " " + line.text : line.text;
                }
            }
            flush();
        }

        if (!children.length) {
            throw Error("No readable text was found in this PDF. Try enabling OCR.");
        }

        const doc = new Document({ sections: [{ children }] });
        download(await Packer.toBlob(doc), stem(f) + ".docx");
    }

    /* ============================================================
       PDF → JPG
       ============================================================ */
    async function pdfToJpg(f) {
        const pdf = await getPdf(f);
        const quality = Number($("quality").value);
        const images = [];

        for (let p = 1; p <= pdf.numPages; p++) {
            say("Rendering PDF page " + p + " of " + pdf.numPages + "…");
            const canvas = await pageCanvas(await pdf.getPage(p), 1.8);
            const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", quality));
            images.push({ name: `${stem(f)}-page-${String(p).padStart(2, "0")}.jpg`, blob });
            pct(p / pdf.numPages * 100);
        }

        if (images.length === 1) {
            download(images[0].blob, images[0].name);
            return;
        }

        requireLib(window.JSZip, "JSZip");
        say("Packaging " + images.length + " JPG pages into a ZIP file…");
        const zip = new JSZip();
        images.forEach(img => zip.file(img.name, img.blob));
        download(await zip.generateAsync({ type: "blob" }), stem(f) + "-jpg-pages.zip");
    }

    /* ============================================================
       Images → PDF (with page size option)
       ============================================================ */
    async function imageFromFile(f) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(f);
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(Error("Could not open image: " + f.name)); };
            img.src = url;
        });
    }

    async function convertImagesToPdf(list) {
        requireLib(window.jspdf && window.jspdf.jsPDF, "jsPDF");
        const { jsPDF } = window.jspdf;
        const quality = Number($("quality").value);
        const pageMode = $("pageSize") ? $("pageSize").value : "original";

        let doc = null;

        for (let i = 0; i < list.length; i++) {
            const f = list[i];
            need(f, ["jpg", "jpeg", "png", "webp", "bmp"]);
            say("Adding image " + (i + 1) + " of " + list.length + ": " + f.name);
            pct((i / list.length) * 100);

            const img = await imageFromFile(f);
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            canvas.getContext("2d").drawImage(img, 0, 0);
            const dataUrl = canvas.toDataURL("image/jpeg", quality);

            if (pageMode === "original") {
                const orientation = img.width > img.height ? "landscape" : "portrait";
                if (!doc) {
                    doc = new jsPDF({ orientation, unit: "px", format: [img.width, img.height] });
                } else {
                    doc.addPage([img.width, img.height], orientation);
                }
                doc.addImage(dataUrl, "JPEG", 0, 0, img.width, img.height);
            } else {
                // A4 mode
                if (!doc) {
                    doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
                } else {
                    doc.addPage("a4", img.width > img.height ? "landscape" : "portrait");
                }
                const pageW = doc.internal.pageSize.getWidth();
                const pageH = doc.internal.pageSize.getHeight();
                const margin = 10;
                const maxW = pageW - margin * 2;
                const maxH = pageH - margin * 2;
                const ratio = Math.min(maxW / img.width, maxH / img.height);
                const drawW = img.width * ratio;
                const drawH = img.height * ratio;
                const x = (pageW - drawW) / 2;
                const y = (pageH - drawH) / 2;
                doc.addImage(dataUrl, "JPEG", x, y, drawW, drawH);
            }
        }

        const outName = list.length === 1
            ? stem(list[0]) + ".pdf"
            : "toolnest-images-" + Date.now() + ".pdf";
        doc.save(outName);
        pct(100);
    }

    /* ============================================================
       DOCX / TXT helpers
       ============================================================ */
    async function toDocx(text, name) {
        requireLib(window.docx, "DOCX");
        const { Document, Packer, Paragraph } = docx;
        const doc = new Document({
            sections: [{
                children: text.split(/\r?\n/).map(line => new Paragraph({ text: line }))
            }]
        });
        download(await Packer.toBlob(doc), name);
    }

    /* ============================================================
       Excel → PDF (formatted table)
       ============================================================ */
    function drawTablePdf(sheet) {
        requireLib(window.jspdf && window.jspdf.jsPDF, "jsPDF");
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
        if (!rows.length) throw Error("The spreadsheet appears to be empty.");

        const maxCols = Math.min(10, Math.max(...rows.map(r => r.length)));
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const margin = 10;
        const tableW = pageW - margin * 2;

        // Auto column widths based on content
        const colWidths = [];
        for (let c = 0; c < maxCols; c++) {
            let maxLen = 4;
            for (let r = 0; r < Math.min(rows.length, 80); r++) {
                const val = String(rows[r][c] ?? "");
                maxLen = Math.max(maxLen, val.length);
            }
            colWidths.push(Math.min(60, Math.max(14, maxLen * 2.2)));
        }

        // Scale to fit page
        const totalW = colWidths.reduce((a, b) => a + b, 0);
        if (totalW > tableW) {
            const scale = tableW / totalW;
            colWidths.forEach((w, i) => { colWidths[i] = w * scale; });
        }

        let y = margin + 6;

        const drawHeader = () => {
            doc.setFontSize(8);
            doc.setFont("helvetica", "bold");
            doc.setFillColor(220, 230, 241);
            doc.rect(margin, y - 5, tableW, 7, "F");
            let x = margin;
            for (let c = 0; c < maxCols; c++) {
                const text = String(rows[0][c] ?? "").slice(0, Math.floor(colWidths[c] / 2));
                doc.text(text, x + 1.5, y);
                x += colWidths[c];
            }
            y += 7;
            doc.setFont("helvetica", "normal");
        };

        drawHeader();

        for (let r = 1; r < rows.length; r++) {
            if (y > pageH - margin - 10) {
                doc.addPage();
                y = margin + 6;
                drawHeader();
            }

            doc.setFontSize(7.5);
            const row = rows[r];
            const linesPerCell = [];
            for (let c = 0; c < maxCols; c++) {
                const parts = doc.splitTextToSize(String(row[c] ?? ""), colWidths[c] - 3);
                linesPerCell.push(parts.slice(0, 3));
            }
            const maxLines = Math.max(...linesPerCell.map(l => l.length), 1);
            const rowH = maxLines * 3.8 + 2;

            if (y + rowH > pageH - margin) {
                doc.addPage();
                y = margin + 6;
                drawHeader();
            }

            doc.setDrawColor(203, 213, 225);
            let x = margin;
            for (let c = 0; c < maxCols; c++) {
                doc.rect(x, y - 4, colWidths[c], rowH);
                linesPerCell[c].forEach((line, li) => {
                    doc.text(line, x + 1.5, y + li * 3.8);
                });
                x += colWidths[c];
            }

            y += rowH;
        }

        return doc;
    }

    /* ============================================================
       Main conversion dispatcher
       ============================================================ */
    async function run(f, mode) {
        const base = stem(f);

        if (mode === "pdf-xlsx" || mode === "pdf-csv") {
            need(f, ["pdf"]);
            await pdfToTable(f, mode === "pdf-csv" ? "csv" : "xlsx");
            return;
        }

        if (mode === "pdf-jpg") {
            need(f, ["pdf"]);
            await pdfToJpg(f);
            return;
        }

        if (mode === "pdf-text") {
            need(f, ["pdf"]);
            const t = await pdfToText(f);
            download(new Blob([t], { type: "text/plain;charset=utf-8" }), base + ".txt");
            return;
        }

        if (mode === "pdf-docx") {
            need(f, ["pdf"]);
            await pdfToDocx(f);
            return;
        }

        if (mode === "image-text") {
            need(f, ["jpg", "jpeg", "png", "webp", "bmp"]);
            const img = await imageFromFile(f);
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            c.getContext("2d").drawImage(img, 0, 0);
            const d = await ocrCanvas(c);
            download(new Blob([d.text || ""], { type: "text/plain;charset=utf-8" }), base + ".txt");
            return;
        }

        if (mode === "docx-txt" || mode === "docx-pdf") {
            need(f, ["docx"]);
            requireLib(window.mammoth, "Mammoth");
            const r = await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() });
            const text = r.value || "";
            if (mode === "docx-txt") {
                download(new Blob([text], { type: "text/plain;charset=utf-8" }), base + ".txt");
            } else {
                requireLib(window.jspdf && window.jspdf.jsPDF, "jsPDF");
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF();
                const lines = doc.splitTextToSize(text, 180);
                let y = 15;
                lines.forEach(line => {
                    if (y > 280) { doc.addPage(); y = 15; }
                    doc.text(line, 15, y);
                    y += 7;
                });
                doc.save(base + ".pdf");
            }
            return;
        }

        if (mode === "txt-docx") {
            need(f, ["txt"]);
            await toDocx(await f.text(), base + ".docx");
            return;
        }

        if (mode === "xlsx-csv" || mode === "xlsx-pdf") {
            need(f, ["xlsx", "xls"]);
            const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
            const ws = wb.Sheets[wb.SheetNames[0]];
            if (mode === "xlsx-csv") {
                download(new Blob([XLSX.utils.sheet_to_csv(ws)], { type: "text/csv;charset=utf-8" }), base + ".csv");
                return;
            }
            const doc = drawTablePdf(ws);
            doc.save(base + ".pdf");
            return;
        }

        if (mode === "csv-xlsx") {
            need(f, ["csv"]);
            const text = await f.text();
            const wb = XLSX.read(text, { type: "string" });
            XLSX.writeFile(wb, base + ".xlsx");
            return;
        }

        if (mode === "pptx-text") {
            need(f, ["pptx"]);
            requireLib(window.JSZip, "JSZip");
            const zip = await JSZip.loadAsync(await f.arrayBuffer());
            const names = Object.keys(zip.files)
                .filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
                .sort((a, b) => Number(a.match(/slide(\d+)/)[1]) - Number(b.match(/slide(\d+)/)[1]));

            let text = "";
            for (let i = 0; i < names.length; i++) {
                const xml = await zip.files[names[i]].async("text");
                const d = new DOMParser().parseFromString(xml, "text/xml");
                const slideText = Array.from(d.getElementsByTagName("a:t")).map(n => n.textContent).join(" ");
                text += `Slide ${i + 1}\n${slideText}\n\n`;
            }

            download(new Blob([text], { type: "text/plain;charset=utf-8" }), base + ".txt");
            return;
        }

        throw Error("This conversion is not supported.");
    }

    /* ============================================================
       Convert button
       ============================================================ */
    $("convert").onclick = async () => {
        if (busy) return;
        if (!files.length) {
            say("Please upload at least one file.", "error");
            return;
        }

        const btn = $("convert");
        const clearBtn = $("clear");
        const mode = conversionSelect.value;

        busy = true;
        btn.disabled = true;
        clearBtn.disabled = true;
        pct(0);

        try {
            if (mode === "images-pdf") {
                await convertImagesToPdf(files);
                say("Conversion complete. Your PDF has been downloaded.", "ok");
            } else {
                for (let i = 0; i < files.length; i++) {
                    say(`Converting ${files[i].name} (${i + 1}/${files.length})…`);
                    pct(i / files.length * 100);
                    await run(files[i], mode);
                }
                pct(100);
                say("Conversion complete. Check your downloads. For PDF table extraction, verify the spreadsheet against the source document.", "ok");
            }
        } catch (e) {
            console.error(e);
            say(e.message || "Conversion failed. Check the file and try again.", "error");
        } finally {
            busy = false;
            btn.disabled = false;
            clearBtn.disabled = false;
        }
    };

})();
