// imagePalette.js
(function attachImagePaletteModule(global) {
  'use strict';

  var ns = global.ColorGlitch = global.ColorGlitch || {};

  var CANVAS_SIZE = 72;
  var MAX_COLORS = 5;
  var MIN_COLORS = 2;
  var DARK_LUMA_LIMIT = 14;
  var LIGHT_LUMA_LIMIT = 244;
  var MIN_USABLE_LIGHTNESS = 0.08;
  var MIN_DARK_MAX_CHANNEL = 18;
  var RELAXED_DARK_LUMA_LIMIT = 4;
  var RELAXED_DARK_MAX_CHANNEL = 6;
  var MIDTONE_LIGHTNESS_MIN = 0.20;
  var MIDTONE_LIGHTNESS_MAX = 0.72;
  var MIN_COLOR_MIDTONE_SATURATION = 0.12;
  var MIN_NEUTRAL_MIDTONE_SATURATION = 0.04;

  var MIN_ALPHA = 200;
  var MIN_BUCKET_SHARE = 0.018;
  var MIN_SECONDARY_BUCKET_SHARE = 0.009;
  var DISTINCT_HUE_GAP = 16;
  var DISTINCT_RGB_DISTANCE = 34;
  var SWATCH_HUE_STEP = 10;
  var SWATCH_SATURATION_STEP = 0.08;
  var SWATCH_LIGHTNESS_STEP = 0.08;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function componentToHex(value) {
    var hex = clamp(Math.round(value), 0, 255).toString(16).toUpperCase();
    return hex.length === 1 ? '0' + hex : hex;
  }

  function rgbToHex(r, g, b) {
    return '#' + componentToHex(r) + componentToHex(g) + componentToHex(b);
  }

  function getLuma(r, g, b) {
    return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
  }

  function getDistance(a, b) {
    var dr = a.r - b.r;
    var dg = a.g - b.g;
    var db = a.b - b.b;
    return Math.sqrt((dr * dr) + (dg * dg) + (db * db));
  }

  function getHueDistance(a, b) {
    var distance = Math.abs(a - b) % 360;
    return Math.min(distance, 360 - distance);
  }

  function rgbToHsl(r, g, b) {
    var red = r / 255;
    var green = g / 255;
    var blue = b / 255;
    var max = Math.max(red, green, blue);
    var min = Math.min(red, green, blue);
    var delta = max - min;
    var hue = 0;
    var saturation = 0;
    var lightness = (max + min) / 2;

    if (delta !== 0) {
      saturation = delta / (1 - Math.abs((2 * lightness) - 1));

      if (max === red) {
        hue = 60 * (((green - blue) / delta) % 6);
      } else if (max === green) {
        hue = 60 * (((blue - red) / delta) + 2);
      } else {
        hue = 60 * (((red - green) / delta) + 4);
      }
    }

    if (hue < 0) hue += 360;

    return {
      h: hue,
      s: saturation,
      l: lightness
    };
  }

  function isTooDark(r, g, b, luma, hsl) {
    return luma < DARK_LUMA_LIMIT || hsl.l < MIN_USABLE_LIGHTNESS || Math.max(r, g, b) < MIN_DARK_MAX_CHANNEL;
  }

  function isTooBright(r, g, b, luma, hsl) {
    var darkestChannel = Math.min(r, g, b);
    var brightestChannel = Math.max(r, g, b);
    var channelSpread = brightestChannel - darkestChannel;

    return luma > LIGHT_LUMA_LIMIT || hsl.l > 0.94 ||
      (darkestChannel > 232 && channelSpread < 20);
  }

  function isUsableInteriorColor(r, g, b, alpha, hsl) {
    if (alpha < MIN_ALPHA) return false;

    var luma = getLuma(r, g, b);
    return !isTooDark(r, g, b, luma, hsl) && !isTooBright(r, g, b, luma, hsl);
  }

  function getHueBucket(sample) {
    var h = sample.h;
    var s = sample.s;
    var l = sample.l;
    var warmBias = (sample.r - sample.b) / 255;

    if (s < 0.12) {
      if (warmBias > 0.08 || (h >= 32 && h < 82)) return 'warm-neutrals';
      return 'grays';
    }

    if (h >= 72 && h < 168) return 'greens';
    if (h >= 168 && h < 205) return 'cyans';
    if (h >= 205 && h < 260) return 'blues';
    if (h >= 260 && h < 322) return 'violets';
    if (h >= 322 && h < 350) return 'roses';
    if (h >= 350 || h < 15) return 'reds-browns';

    if (h >= 15 && h < 45 && l < 0.68) return 'woods';
    if (h >= 15 && h < 82) return 'yellows-beiges';

    return 'earth-tones';
  }

  function getSwatchKey(sample) {
    var hue = Math.round(sample.h / SWATCH_HUE_STEP) * SWATCH_HUE_STEP;
    var saturation = Math.round(sample.s / SWATCH_SATURATION_STEP) * SWATCH_SATURATION_STEP;
    var lightness = Math.round(sample.l / SWATCH_LIGHTNESS_STEP) * SWATCH_LIGHTNESS_STEP;

    return [hue % 360, saturation.toFixed(2), lightness.toFixed(2)].join('|');
  }

  function createBucket(name) {
    return {
      name: name,
      count: 0,
      swatches: {}
    };
  }

  function addSampleToSwatch(bucket, sample) {
    var key = getSwatchKey(sample);
    var swatch = bucket.swatches[key];

    if (!swatch) {
      swatch = bucket.swatches[key] = {
        count: 0,
        r: 0,
        g: 0,
        b: 0,
        hX: 0,
        hY: 0,
        s: 0,
        l: 0,
        luma: 0
      };
    }

    swatch.count += 1;
    swatch.r += sample.r;
    swatch.g += sample.g;
    swatch.b += sample.b;
    swatch.hX += Math.cos(sample.h * Math.PI / 180);
    swatch.hY += Math.sin(sample.h * Math.PI / 180);
    swatch.s += sample.s;
    swatch.l += sample.l;
    swatch.luma += sample.luma;
  }

  function makePixelSample(r, g, b, hsl, luma) {
    return {
      r: r,
      g: g,
      b: b,
      h: hsl.h,
      s: hsl.s,
      l: hsl.l,
      luma: luma
    };
  }

  function extractPixels(data) {
    var pixels = [];
    var relaxedDarkPixels = [];
    var allOpaquePixels = [];
    var opaqueCount = 0;

    for (var i = 0; i < data.length; i += 4) {
      var r = data[i];
      var g = data[i + 1];
      var b = data[i + 2];
      var alpha = data[i + 3];
      if (alpha < MIN_ALPHA) continue;

      opaqueCount += 1;
      var hsl = rgbToHsl(r, g, b);
      var luma = getLuma(r, g, b);
      var tooBright = isTooBright(r, g, b, luma, hsl);

      if (!tooBright && !isTooDark(r, g, b, luma, hsl)) {
        pixels.push(makePixelSample(r, g, b, hsl, luma));
      } else if (!tooBright && luma >= RELAXED_DARK_LUMA_LIMIT && Math.max(r, g, b) >= RELAXED_DARK_MAX_CHANNEL) {
        relaxedDarkPixels.push(makePixelSample(r, g, b, hsl, luma));
      } else {
        allOpaquePixels.push(makePixelSample(r, g, b, hsl, luma));
      }
    }

    if (!opaqueCount) return [];

    // If usable interior pixels are very sparse (e.g., heavily shadowed/dark photo),
    // merge in relaxed dark samples while still excluding harsh window glare/clipping.
    var minPreferredPixels = Math.min(24, Math.max(6, Math.floor(opaqueCount * 0.03)));
    if (pixels.length < minPreferredPixels && relaxedDarkPixels.length) {
      pixels = pixels.concat(relaxedDarkPixels);
    }

    // Last-resort graceful fallback for completely dark/near-white uniform images.
    if (!pixels.length && allOpaquePixels.length) {
      return allOpaquePixels;
    }

    return pixels;
  }

  function buildHueBuckets(pixels) {
    var buckets = {};

    pixels.forEach(function (sample) {
      var name = getHueBucket(sample);
      if (!buckets[name]) buckets[name] = createBucket(name);
      buckets[name].count += 1;
      addSampleToSwatch(buckets[name], sample);
    });

    return Object.keys(buckets).map(function (key) {
      return buckets[key];
    });
  }

  function normalizeSwatch(swatch) {
    var count = Math.max(1, swatch.count);
    var hue = Math.atan2(swatch.hY / count, swatch.hX / count) * 180 / Math.PI;
    if (hue < 0) hue += 360;

    return {
      count: swatch.count,
      r: swatch.r / count,
      g: swatch.g / count,
      b: swatch.b / count,
      h: hue,
      s: swatch.s / count,
      l: swatch.l / count,
      luma: swatch.luma / count
    };
  }

  function getMidtoneScore(lightness) {
    return 1 - clamp(Math.abs(lightness - 0.50) / 0.45, 0, 0.55);
  }

  function getMidtoneSaturationFloor(bucketName) {
    if (bucketName === 'grays') return 0;
    if (bucketName === 'warm-neutrals') return MIN_NEUTRAL_MIDTONE_SATURATION;
    return MIN_COLOR_MIDTONE_SATURATION;
  }

  function isGoodMidtoneSwatch(swatch, bucketName) {
    return swatch.l >= MIDTONE_LIGHTNESS_MIN &&
      swatch.l <= MIDTONE_LIGHTNESS_MAX &&
      swatch.s >= getMidtoneSaturationFloor(bucketName);
  }

  function getLeaderScore(swatch) {
    return swatch.count * (1 + (swatch.s * 1.9)) * getMidtoneScore(swatch.l);
  }

  function getBucketLeader(bucket) {
    var swatches = Object.keys(bucket.swatches).map(function (key) {
      return normalizeSwatch(bucket.swatches[key]);
    });

    if (!swatches.length) return null;

    var candidateSwatches = swatches.filter(function (swatch) {
      return isGoodMidtoneSwatch(swatch, bucket.name);
    });

    var candidateCount = candidateSwatches.reduce(function (sum, swatch) {
      return sum + swatch.count;
    }, 0);

    // Restrict to midtone swatches only when they represent a substantial part of the bucket;
    // otherwise preserve the true darker/muted majority instead of falling back to stray highlights.
    if (!candidateSwatches.length || candidateCount < (bucket.count * 0.25)) {
      candidateSwatches = swatches;
    }

    candidateSwatches.sort(function (a, b) {
      return getLeaderScore(b) - getLeaderScore(a);
    });

    var leader = candidateSwatches[0];
    leader.bucketName = bucket.name;
    leader.bucketCount = bucket.count;
    return leader;
  }

  function isDistinctColor(candidate, palette) {
    for (var i = 0; i < palette.length; i += 1) {
      var existing = palette[i];
      var hueGap = getHueDistance(candidate.h, existing.h);
      var rgbGap = getDistance(candidate, existing);
      var differentNeutralGroup = candidate.bucketName !== existing.bucketName &&
        (candidate.bucketName === 'warm-neutrals' || candidate.bucketName === 'grays' ||
          existing.bucketName === 'warm-neutrals' || existing.bucketName === 'grays');

      if (!differentNeutralGroup && hueGap < DISTINCT_HUE_GAP && rgbGap < DISTINCT_RGB_DISTANCE) {
        return false;
      }

      if (rgbGap < 24) return false;
    }

    return true;
  }

  function bucketsToPalette(buckets, totalPixels) {
    if (!buckets.length || !totalPixels) return [];

    var minimumShare = totalPixels * MIN_BUCKET_SHARE;
    var fallbackShare = totalPixels * MIN_SECONDARY_BUCKET_SHARE;
    var leaders = [];

    buckets.forEach(function (bucket) {
      var leader = getBucketLeader(bucket);
      if (!leader) return;
      if (bucket.count < fallbackShare) return;

      leader.dominance = bucket.count / totalPixels;
      leader.score = bucket.count * (1 + (leader.s * 0.9)) * getMidtoneScore(leader.l);
      leaders.push(leader);
    });

    if (!leaders.length) {
      buckets.forEach(function (bucket) {
        var leader = getBucketLeader(bucket);
        if (!leader) return;
        leader.dominance = bucket.count / totalPixels;
        leader.score = bucket.count;
        leaders.push(leader);
      });
    }

    leaders.sort(function (a, b) {
      var aSignificant = a.bucketCount >= minimumShare ? 1 : 0;
      var bSignificant = b.bucketCount >= minimumShare ? 1 : 0;
      if (aSignificant !== bSignificant) return bSignificant - aSignificant;
      return b.score - a.score;
    });

    var palette = [];
    leaders.forEach(function (leader) {
      if (palette.length >= MAX_COLORS) return;
      if (leader.bucketCount < minimumShare && palette.length >= MIN_COLORS) return;
      if (!isDistinctColor(leader, palette)) return;
      palette.push(leader);
    });

    if (palette.length < MIN_COLORS) {
      leaders.forEach(function (leader) {
        if (palette.length >= MIN_COLORS) return;
        if (!isDistinctColor(leader, palette)) return;
        palette.push(leader);
      });
    }

    if (!palette.length && leaders.length) {
      palette.push(leaders[0]);
    }

    return palette
      .sort(function (a, b) { return b.dominance - a.dominance; })
      .map(function (color) { return rgbToHex(color.r, color.g, color.b); });
  }

  function extractPaletteFromPixelData(data) {
    if (!data || !data.length) return [];
    var pixels = extractPixels(data);
    if (!pixels.length) return [];
    return bucketsToPalette(buildHueBuckets(pixels), pixels.length);
  }

  function tryExtractPalette(image) {
    var canvas = document.createElement('canvas');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;

    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { colors: [], tainted: false };

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    try {
      ctx.drawImage(image, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      var data = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
      return {
        colors: extractPaletteFromPixelData(data),
        tainted: false
      };
    } catch (err) {
      var isSecurityError = err && (err.name === 'SecurityError' || /tainted|insecure/i.test(err.message || ''));
      console.warn('imagePalette: Не удалось прочитать пиксели изображения:', err && err.message ? err.message : err);
      return { colors: [], tainted: Boolean(isSecurityError) };
    }
  }

  function extractPaletteFromImage(image) {
    return tryExtractPalette(image).colors;
  }

  function computeImageSampleCoords(img, clientX, clientY) {
    if (!img || typeof img.getBoundingClientRect !== 'function') return null;

    var rect = img.getBoundingClientRect();
    var natW = img.naturalWidth || img.width || 0;
    var natH = img.naturalHeight || img.height || 0;
    if (!rect || rect.width <= 0 || rect.height <= 0 || natW <= 0 || natH <= 0) {
      return null;
    }

    var objectFit = 'contain';
    if (typeof global.getComputedStyle === 'function') {
      try {
        var computed = global.getComputedStyle(img);
        if (computed && computed.objectFit) {
          objectFit = computed.objectFit;
        }
      } catch (_err) {
        objectFit = 'contain';
      }
    }

    var drawnWidth = rect.width;
    var drawnHeight = rect.height;
    var offsetX = 0;
    var offsetY = 0;
    var scale;

    if (objectFit === 'contain' || objectFit === 'scale-down') {
      scale = Math.min(rect.width / natW, rect.height / natH);
      if (objectFit === 'scale-down') {
        scale = Math.min(1, scale);
      }
      drawnWidth = natW * scale;
      drawnHeight = natH * scale;
      offsetX = (rect.width - drawnWidth) / 2;
      offsetY = (rect.height - drawnHeight) / 2;
    } else if (objectFit === 'cover') {
      scale = Math.max(rect.width / natW, rect.height / natH);
      drawnWidth = natW * scale;
      drawnHeight = natH * scale;
      offsetX = (rect.width - drawnWidth) / 2;
      offsetY = (rect.height - drawnHeight) / 2;
    }

    var localX = clientX - rect.left;
    var localY = clientY - rect.top;
    if (localX < 0 || localX > rect.width || localY < 0 || localY > rect.height) {
      return null;
    }

    var imgX = localX - offsetX;
    var imgY = localY - offsetY;
    if (imgX < 0 || imgX > drawnWidth || imgY < 0 || imgY > drawnHeight) {
      return null;
    }

    return {
      x: clamp(Math.floor((imgX / drawnWidth) * natW), 0, natW - 1),
      y: clamp(Math.floor((imgY / drawnHeight) * natH), 0, natH - 1),
      naturalWidth: natW,
      naturalHeight: natH
    };
  }

  function samplePixelAt(image, x, y) {
    if (!image) return null;

    var natW = Math.max(1, image.naturalWidth || image.width || 1);
    var natH = Math.max(1, image.naturalHeight || image.height || 1);
    var cx = clamp(Math.floor(x), 0, natW - 1);
    var cy = clamp(Math.floor(y), 0, natH - 1);

    var minX = clamp(cx - 3, 0, natW - 1);
    var maxX = clamp(cx + 3, 0, natW - 1);
    var minY = clamp(cy - 3, 0, natH - 1);
    var maxY = clamp(cy + 3, 0, natH - 1);
    var sampleW = (maxX - minX) + 1;
    var sampleH = (maxY - minY) + 1;

    var canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;

    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.clearRect(0, 0, sampleW, sampleH);
    if ('imageSmoothingEnabled' in ctx) {
      ctx.imageSmoothingEnabled = false;
    }

    try {
      ctx.drawImage(image, minX, minY, sampleW, sampleH, 0, 0, sampleW, sampleH);
      var data = ctx.getImageData(0, 0, sampleW, sampleH).data;
      if (!data || data.length < 4) return null;

      var rSum = 0;
      var gSum = 0;
      var bSum = 0;
      var count = 0;

      for (var dy = -3; dy <= 3; dy += 1) {
        var py = clamp(cy + dy, 0, natH - 1);
        var rowOffset = (py - minY) * sampleW;

        for (var dx = -3; dx <= 3; dx += 1) {
          var px = clamp(cx + dx, 0, natW - 1);
          var idx = (rowOffset + (px - minX)) * 4;
          if (idx + 3 >= data.length) continue;
          if (data[idx + 3] === 0) continue;

          rSum += data[idx];
          gSum += data[idx + 1];
          bSum += data[idx + 2];
          count += 1;
        }
      }

      if (count > 0) {
        return rgbToHex(rSum / count, gSum / count, bSum / count);
      }

      var centerIdx = (((cy - minY) * sampleW) + (cx - minX)) * 4;
      if (centerIdx + 3 >= data.length) return null;
      return rgbToHex(data[centerIdx], data[centerIdx + 1], data[centerIdx + 2]);
    } catch (err) {
      console.warn('imagePalette: Не удалось считать цвет пикселя:', err && err.message ? err.message : err);
      return null;
    }
  }

  function callGenerateVariations(hex) {
    if (typeof global.generateVariations === 'function') {
      global.generateVariations(hex);
      return;
    }

    var harmony = ns.Harmony || global.ColorGlitchHarmony;
    if (harmony && typeof harmony.generateVariations === 'function') {
      harmony.generateVariations(hex);
    }
  }

  function clearSwatchSelection(mainColorBar) {
    if (!mainColorBar) return;

    Array.prototype.forEach.call(mainColorBar.querySelectorAll('.color-segment'), function (segment) {
      segment.classList.remove('active');
      segment.setAttribute('aria-pressed', 'false');
    });
  }

  function activateColor(hex, activeHexValue, mainColorBar, options) {
    var normalizedHex = String(hex || '').toUpperCase();
    var isCustomPick = Boolean(options && options.isCustomPick);

    activeHexValue.textContent = normalizedHex;

    if (isCustomPick) {
      clearSwatchSelection(mainColorBar);
    } else {
      Array.prototype.forEach.call(mainColorBar.querySelectorAll('.color-segment'), function (segment) {
        var isMatch = segment.dataset.hex === normalizedHex;
        segment.classList.toggle('active', isMatch);
        segment.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      });
    }

    var picker = ns.ColorPicker || global.ColorGlitchColorPicker;
    if (picker && typeof picker.updateColorFromOutside === 'function') {
      picker.updateColorFromOutside(normalizedHex);
    }

    callGenerateVariations(normalizedHex);
  }

  function renderPalette(colors, elements) {
    elements.mainColorBar.innerHTML = '';
    if (!colors.length) return;

    colors.forEach(function (hex) {
      var segment = document.createElement('button');
      segment.type = 'button';
      segment.className = 'color-segment';
      segment.dataset.hex = hex;
      segment.style.backgroundColor = hex;
      segment.setAttribute('aria-label', 'Выбрать цвет ' + hex);
      segment.setAttribute('aria-pressed', 'false');

      segment.addEventListener('click', function () {
        activateColor(hex, elements.activeHexValue, elements.mainColorBar);
      });

      elements.mainColorBar.appendChild(segment);
    });

    activateColor(colors[0], elements.activeHexValue, elements.mainColorBar);
  }

  function unbindPreviewImages(elements) {
    if (!elements || !elements.imagePreview) return;
    var existingImgs = elements.imagePreview.querySelectorAll ? elements.imagePreview.querySelectorAll('img') : [];
    Array.prototype.forEach.call(existingImgs, function (img) {
      if (typeof img._colorGlitchClickHandler === 'function') {
        img.removeEventListener('click', img._colorGlitchClickHandler);
        img._colorGlitchClickHandler = null;
      }
    });
  }

  function bindPreviewImageClick(imageEl, elements) {
    if (!imageEl || !elements) return;

    if (typeof imageEl._colorGlitchClickHandler === 'function') {
      imageEl.removeEventListener('click', imageEl._colorGlitchClickHandler);
    }

    var onPreviewClick = function (event) {
      if (!imageEl.complete || !(imageEl.naturalWidth || imageEl.width)) return;

      var coords = computeImageSampleCoords(imageEl, event.clientX, event.clientY);
      if (!coords) return;

      var hex = samplePixelAt(imageEl, coords.x, coords.y);
      if (!hex) return;

      activateColor(hex, elements.activeHexValue, elements.mainColorBar, { isCustomPick: true });
    };

    imageEl._colorGlitchClickHandler = onPreviewClick;
    imageEl.addEventListener('click', onPreviewClick);
  }

  function mountPreviewImage(elements, imageEl) {
    unbindPreviewImages(elements);
    elements.imagePreview.innerHTML = '';
    elements.imagePreview.appendChild(imageEl);
  }

  function revokeActiveObjectUrl(elements) {
    if (elements && elements._activeObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(elements._activeObjectUrl);
      elements._activeObjectUrl = null;
    }
  }

  function loadViaDataUrl(file, elements, loadToken) {
    if (typeof FileReader !== 'function') return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      if (loadToken !== undefined && loadToken !== elements._loadToken) return;
      var dataUrl = ev && ev.target && ev.target.result;
      if (!dataUrl) return;
      var img = new Image();
      img.alt = 'Загруженное интерьерное фото';
      img.title = 'Нажмите на фото, чтобы выбрать цвет точки';
      img.className = 'image-preview-photo';
      img.addEventListener('load', function () {
        if (loadToken !== undefined && loadToken !== elements._loadToken) return;
        var result = tryExtractPalette(img);
        renderPalette(result.colors, elements);
        bindPreviewImageClick(img, elements);
      }, { once: true });
      img.src = dataUrl;
      mountPreviewImage(elements, img);
    };
    reader.readAsDataURL(file);
  }

  function isSupportedImageFile(file) {
    if (!file) return false;
    if (file.type) return file.type.indexOf('image/') === 0;
    return /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name || '');
  }

  // Shared handler for both file input and drag-and-drop uploads.
  function handleFile(file, elements) {
    if (!isSupportedImageFile(file)) return;

    elements._loadToken = (elements._loadToken || 0) + 1;
    var currentToken = elements._loadToken;

    revokeActiveObjectUrl(elements);

    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      loadViaDataUrl(file, elements, currentToken);
      return;
    }

    var image = new Image();
    var objectUrl = URL.createObjectURL(file);
    elements._activeObjectUrl = objectUrl;

    image.alt = 'Загруженное интерьерное фото';
    image.title = 'Нажмите на фото, чтобы выбрать цвет точки';
    image.className = 'image-preview-photo';

    image.addEventListener('load', function () {
      if (currentToken !== elements._loadToken) {
        URL.revokeObjectURL(objectUrl);
        return;
      }

      var result = tryExtractPalette(image);
      if (result.tainted) {
        revokeActiveObjectUrl(elements);
        loadViaDataUrl(file, elements, currentToken);
        return;
      }

      renderPalette(result.colors, elements);
      bindPreviewImageClick(image, elements);
    }, { once: true });

    image.addEventListener('error', function () {
      if (elements._activeObjectUrl === objectUrl) {
        revokeActiveObjectUrl(elements);
      } else {
        URL.revokeObjectURL(objectUrl);
      }
      if (currentToken !== elements._loadToken) return;
      loadViaDataUrl(file, elements, currentToken);
    }, { once: true });

    image.src = objectUrl;
    mountPreviewImage(elements, image);
  }

  function init() {
    var imageInput = document.getElementById('imageInput');
    var imagePreview = document.getElementById('imagePreview');
    var mainColorBar = document.getElementById('mainColorBar');
    var activeHexValue = document.getElementById('activeHexValue');
    var dropzone = document.getElementById('colorDropzone');

    if (!imageInput || !imagePreview || !mainColorBar || !activeHexValue || !dropzone) return null;

    var elements = {
      imageInput: imageInput,
      imagePreview: imagePreview,
      mainColorBar: mainColorBar,
      activeHexValue: activeHexValue,
      dropzone: dropzone,
      _activeObjectUrl: null,
      _loadToken: 0
    };

    imageInput.addEventListener('change', function (event) {
      handleFile(event.target.files && event.target.files[0], elements);
    });

    ['dragenter', 'dragover'].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (event) {
        event.preventDefault();
        dropzone.classList.add('dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (event) {
        event.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });

    dropzone.addEventListener('drop', function (event) {
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file) return;
      handleFile(file, elements);
    });

    return {
      extractPaletteFromImage: extractPaletteFromImage,
      renderPalette: function (colors) { renderPalette(colors, elements); },
      handleFile: function (file) { handleFile(file, elements); }
    };
  }

  var api = {
    init: init,
    extractPaletteFromImage: extractPaletteFromImage,
    extractPaletteFromPixelData: extractPaletteFromPixelData,
    extractPixels: extractPixels,
    computeImageSampleCoords: computeImageSampleCoords,
    samplePixelAt: samplePixelAt,
    bindPreviewImageClick: bindPreviewImageClick
  };

  ns.ImagePalette = api;
  global.ColorGlitchImagePalette = api;
})(typeof window !== 'undefined' ? window : globalThis);
