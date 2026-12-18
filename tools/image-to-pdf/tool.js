(() => {
  const app = document.getElementById("toolApp");
  if (!app) return;

  const $ = s => app.querySelector(s);
  const output = $("#output");
  const fileInput = $("#file");
  const runBtn = $("#run");

  const show = (msg, isErr = false) => {
    if (!output) return;
    output.textContent = msg;
    output.className = "output show " + (isErr ? "error" : "success");
  };

  const download = (blob, name) => {
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  // ---- Safety limits ----
  const MAX_FILE_MB = 25;
  const MAX_FILES = 30;

  const isSupported = f => /^image\/(jpe?g|png)$/i.test(f.type);

  const makeFilename = files => {
    if (!files.length) return "images.pdf";
    const base = files[0].name.replace(/\.[^.]+$/, "").slice(0, 50);
    return files.length === 1
      ? base + ".pdf"
      : base + "-" + files.length + "-pages.pdf";
  };

  // ---- Show summary when files are selected ----
  if (fileInput) {
    fileInput.addEventListener("change", () => {
      const files = [...fileInput.files];
      if (!files.length) return;
      const totalMB = (files.reduce((s, f) => s + f.size, 0) / 1048576).toFixed(2);
      show(`${files.length} image${files.length === 1 ? "" : "s"} selected (${totalMB} MB total). Click "Create PDF" to convert.`);
    });
  }

  // ---- Convert button ----
  if (runBtn) {
    runBtn.addEventListener("click", async () => {
      let originalText = runBtn.textContent;

      try {
        const files = [...(fileInput?.files || [])];

        if (!files.length) {
          throw new Error("Please choose at least one JPG or PNG image.");
        }

        if (files.length > MAX_FILES) {
          throw new Error(`Too many images selected (max ${MAX_FILES}). Please convert in smaller batches.`);
        }

        if (!window.PDFLib) {
          throw new Error("PDF library unavailable. Refresh the page and try again.");
        }

        const unsupported = files.filter(f => !isSupported(f));
        if (unsupported.length) {
          throw new Error(
            "Unsupported file type: " + unsupported.map(f => f.name).join(", ") +
            ". Only JPG and PNG images are supported."
          );
        }

        const oversized = files.filter(f => f.size > MAX_FILE_MB * 1048576);
        if (oversized.length) {
          throw new Error(
            `These files exceed ${MAX_FILE_MB} MB: ` + oversized.map(f => f.name).join(", ")
          );
        }

        // Disable button to prevent double-clicks
        runBtn.disabled = true;
        runBtn.textContent = "Creating PDF…";

        const { PDFDocument } = PDFLib;
        const pdf = await PDFDocument.create();

        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          show(`Processing image ${i + 1} of ${files.length}: ${f.name}`);

          const bytes = await f.arrayBuffer();
          let img;
          try {
            img = f.type === "image/png"
              ? await pdf.embedPng(bytes)
              : await pdf.embedJpg(bytes);
          } catch {
            throw new Error(
              `Could not read "${f.name}". The file may be corrupted or not a valid image.`
            );
          }

          const page = pdf.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        }

        show(`Building PDF from ${files.length} image${files.length === 1 ? "" : "s"}…`);
        const pdfBytes = await pdf.save();

        const filename = makeFilename(files);
        download(new Blob([pdfBytes], { type: "application/pdf" }), filename);

        show(
          `PDF created successfully — ${files.length} page${files.length === 1 ? "" : "s"}, saved as "${filename}".`
        );
      } catch (err) {
        console.error(err);
        show(err.message || "Something went wrong. Please try again.", true);
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = originalText || "Create PDF";
      }
    });
  }
})();
