/* Image Resizer Logic — tools/image-resizer/tool.js */
(function () {
    "use strict";

    var fileInput = document.getElementById("file");
    var widthInput = document.getElementById("width");
    var heightInput = document.getElementById("height");
    var ratioCheck = document.getElementById("ratio");
    var runBtn = document.getElementById("run");
    var output = document.getElementById("output");

    if (!fileInput || !widthInput || !heightInput || !runBtn || !output) return;

    var img = null;
    var loadedUrl = null;
    var resultUrl = null;

    // The result box is hidden by CSS until it gets the "show" class
    function showResult(html) {
        output.innerHTML = html;
        output.className = "output show";
    }

    fileInput.addEventListener("change", function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;

        if (loadedUrl) URL.revokeObjectURL(loadedUrl);
        loadedUrl = URL.createObjectURL(file);

        img = new Image();
        img.onload = function () {
            widthInput.value = img.naturalWidth;
            heightInput.value = img.naturalHeight;
            showResult( "<p>Image loaded: " + img.naturalWidth + " × " + img.naturalHeight + " px. Enter new dimensions and click Resize image.</p>");
        };
        img.onerror = function () {
            showResult( '<p style="color:#c00;"><strong>Could not read this image file. Try another image.</strong></p>');
            img = null;
        };
        img.src = loadedUrl;
    });

    widthInput.addEventListener("input", function () {
        if (!img || !ratioCheck.checked) return;
        var w = Number(widthInput.value);
        if (!w || w <= 0) return;
        heightInput.value = Math.round((w / img.naturalWidth) * img.naturalHeight);
    });

    heightInput.addEventListener("input", function () {
        if (!img || !ratioCheck.checked) return;
        var h = Number(heightInput.value);
        if (!h || h <= 0) return;
        widthInput.value = Math.round((h / img.naturalHeight) * img.naturalWidth);
    });

    runBtn.addEventListener("click", function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file || !img) {
            showResult( '<p style="color:#c00;"><strong>Please choose an image first.</strong></p>');
            return;
        }

        var w = Math.round(Number(widthInput.value));
        var h = Math.round(Number(heightInput.value));

        if (!w || !h || w < 1 || h < 1) {
            showResult( '<p style="color:#c00;"><strong>Please enter valid width and height values.</strong></p>');
            return;
        }

        if (w > 12000 || h > 12000) {
            showResult( '<p style="color:#c00;"><strong>Dimensions are too large. Use values below 12000 px.</strong></p>');
            return;
        }

        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        if (file.type !== "image/png" && file.type !== "image/webp") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(img, 0, 0, w, h);

        var mime = file.type === "image/png" ? "image/png" : (file.type === "image/webp" ? "image/webp" : "image/jpeg");
        var ext = mime === "image/png" ? "png" : (mime === "image/webp" ? "webp" : "jpg");

        canvas.toBlob(function (blob) {
            if (!blob) {
                showResult( '<p style="color:#c00;"><strong>Could not resize this image in your browser.</strong></p>');
                return;
            }
            var base = file.name.replace(/\.[^.]+$/, "");
            var outName = base + "-" + w + "x" + h + "." + ext;
            if (resultUrl) URL.revokeObjectURL(resultUrl);
            var url = resultUrl = URL.createObjectURL(blob);

            showResult(
                "<p><strong>Resized successfully:</strong> " + w + " × " + h + " px</p>" +
                '<p><a class="btn" download="' + outName + '" href="' + url + '">Download resized image</a></p>');

        }, mime, 0.92);
    });
})();
