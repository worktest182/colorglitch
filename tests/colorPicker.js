(function attachColorPickerModule(global) {
 'use strict';

 var ns = global.ColorGlitch = global.ColorGlitch || {};

 // --- СЛУЖЕБНЫЕ ФУНКЦИИ ---
 function normalizeHex(value) {
  if (!value) return null;
  var clean = value.trim().replace('#', '');
  /^[\da-f]{3}$/i.test(clean) && (clean = clean.split('').map(function (c) { return c + c; }).join(''));
  if (!/^[\da-f]{6}$/i.test(clean)) return null;
  return '#' + clean.toUpperCase();
 }

 function normalizeCatalogCode(v) {
  return v ? String(v).trim().toLowerCase().replace(/\s+/g, ' ') : '';
 }

 function normalizeSeparators(v) {
  return normalizeCatalogCode(v)
   .replace(/[\s\-_\/\\–—]+/g, ' ')
   .trim();
 }

 function normalizeToken(v) {
  return normalizeCatalogCode(v).replace(/[\s\-_\/\\–—]+/g, '');
 }

 function isNcsNotation(text) {
  var compact = normalizeToken(text);
  return /^(?:ncs)?s?\d{4}(?:[rgby](?:\d{2}[rgby])?|n)$/.test(compact);
 }

 function extractCatalogVariants(rawCode, catalogName, rawId) {
  var variants = [];
  var seen = {};
  function pushVariant(v) {
   if (v && !seen[v]) {
    seen[v] = true;
    variants.push(v);
   }
  }

  var compact = normalizeToken(rawCode);
  if (!compact) return variants;

  var catalogLower = String(catalogName || '').toLowerCase();
  var idLower = String(rawId || '').toLowerCase();
  var isRalSource = catalogLower.indexOf('ral') !== -1 || /^ral[\s\-_\/]/i.test(idLower);
  var isNcsSource = catalogLower.indexOf('ncs') !== -1 || /^ncs[\s\-_\/]/i.test(idLower);

  // RAL prefix variants: "RAL 9005" <-> "9005", "RAL 080 50 20" <-> "0805020"
  var ralMatch = normalizeSeparators(rawCode).match(/^ral\s+(.+)$/);
  if (ralMatch && ralMatch[1]) {
   var ralCore = normalizeToken(ralMatch[1]);
   pushVariant(ralCore);
   pushVariant('ral' + ralCore);
  } else if (isRalSource && /^\d/.test(compact)) {
   pushVariant('ral' + compact);
  }

  // NCS prefix variants: "NCS S 1050-B40G" / "NCS S 0502-Y" <-> "S 1050-B40G" <-> "S1050-B40G" <-> "1050-B40G" <-> "1050B40G"
  var ncsMatch = compact.match(/^(?:ncs)?(s?)(\d{4}(?:[rgby](?:\d{2}[rgby])?|n))$/);
  if (ncsMatch) {
   var ncsCore = ncsMatch[2];
   pushVariant(ncsCore);
   pushVariant('s' + ncsCore);
   pushVariant('ncss' + ncsCore);
   pushVariant('ncs' + ncsCore);
  } else if (isNcsSource || /^ncs/.test(compact)) {
   var strippedNcs = compact.replace(/^ncs/, '');
   if (strippedNcs && strippedNcs !== compact) pushVariant(strippedNcs);
   var strippedNcsS = strippedNcs.replace(/^s(?=\d)/, '');
   if (strippedNcsS) {
    pushVariant(strippedNcsS);
    pushVariant('s' + strippedNcsS);
    pushVariant('ncss' + strippedNcsS);
   }
  }

  // Tikkurila TVT prefix support without altering non-TVT codes like S340 / F487
  var tvtMatch = normalizeSeparators(rawCode).match(/^tvt\s+(.+)$/);
  if (tvtMatch && tvtMatch[1]) {
   pushVariant(normalizeToken(tvtMatch[1]));
  }

  return variants;
 }

 function detectBrandHint(query, compactQuery) {
  if (/^ral(?:[\s\-_\/]|$)/i.test(query) || /^ral\d/.test(compactQuery)) return 'ral';
  if (/^ncs(?:[\s\-_\/]|$)/i.test(query) || isNcsNotation(compactQuery)) return 'ncs';
  if (/^vn[\s\-_\/]?\d/i.test(compactQuery)) return 'dufa';
  return '';
 }

 function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(function (x) {
   var hex = parseInt(x, 10).toString(16);
   return hex.length === 1 ? '0' + hex : hex;
  }).join('').toUpperCase();
 }

 function parseRgbInput(value) {
  if (!value) return null;
  var trimmed = String(value).trim();
  if (!trimmed) return null;

  var isRgbWrapper = /^rgb\s*\(/i.test(trimmed);
  var body = trimmed;
  if (isRgbWrapper) {
   var wrapperMatch = trimmed.match(/^rgb\s*\(\s*([^)]*)\s*\)$/i);
   if (!wrapperMatch) {
    return {
     ok: false,
     isRgbAttempt: true,
     error: 'RGB: используйте формат rgb(R, G, B) со значениями от 0 до 255'
    };
   }
   body = wrapperMatch[1].trim();
  }

  // Строго 3 числовых канала, разделённых запятой, точкой с запятой или пробелом
  var channelsMatch = body.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*[,;]\s*|\s+)([+-]?\d+(?:\.\d+)?)(?:\s*[,;]\s*|\s+)([+-]?\d+(?:\.\d+)?)$/);
  if (!channelsMatch) {
   if (isRgbWrapper) {
    return {
     ok: false,
     isRgbAttempt: true,
     error: 'RGB: укажите 3 целых числа от 0 до 255'
    };
   }
   return null;
  }

  var rawChannels = [channelsMatch[1], channelsMatch[2], channelsMatch[3]];
  var parsed = [];
  for (var i = 0; i < rawChannels.length; i += 1) {
   if (!/^[+-]?\d+$/.test(rawChannels[i])) {
    return {
     ok: false,
     isRgbAttempt: true,
     error: 'RGB: значения каналов должны быть целыми числами от 0 до 255'
    };
   }
   var num = parseInt(rawChannels[i], 10);
   if (isNaN(num) || num < 0 || num > 255) {
    return {
     ok: false,
     isRgbAttempt: true,
     error: 'RGB: значения каналов должны быть от 0 до 255'
    };
   }
   parsed.push(num);
  }

  return {
   ok: true,
   r: parsed[0],
   g: parsed[1],
   b: parsed[2],
   hex: rgbToHex(parsed[0], parsed[1], parsed[2])
  };
 }

 function parseRgbString(value) {
  var parsed = parseRgbInput(value);
  return parsed && parsed.ok ? parsed.hex : null;
 }

 function hexToRgb(hex) {
  var clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  var num = parseInt(clean, 16);
  return {
   r: (num >> 16) & 255,
   g: (num >> 8) & 255,
   b: num & 255
  };
 }

 function getStaticCatalog() {
  if (Array.isArray(global.COLORGLITCH_CATALOG)) return global.COLORGLITCH_CATALOG;
  if (ns && Array.isArray(ns.catalog)) return ns.catalog;
  if (Array.isArray(global.catalog)) return global.catalog;
  return [];
 }

 function addIndexBucket(bucketMap, key, entry) {
  if (!key) return;
  if (!bucketMap[key]) {
   bucketMap[key] = [entry];
  } else {
   bucketMap[key].push(entry);
  }
 }

 function pickBestCandidate(candidates, brandHint) {
  if (!candidates || !candidates.length) return null;
  if (!brandHint || candidates.length === 1) return candidates[0].color;
  for (var i = 0; i < candidates.length; i += 1) {
   if (candidates[i].brand === brandHint) {
    return candidates[i].color;
   }
  }
  return candidates[0].color;
 }

 function createCatalogIndex(items) {
  var index = {};
  var byHex = {};
  var exactByCode = {};
  var sepByCode = {};
  var compactByCode = {};
  var prefixByCode = {};
  var exactByName = {};
  var compactByName = {};
  var entries = [];

  if (!Array.isArray(items)) {
   return {
    byId: index,
    byHex: byHex,
    exactByCode: exactByCode,
    sepByCode: sepByCode,
    compactByCode: compactByCode,
    prefixByCode: prefixByCode,
    exactByName: exactByName,
    compactByName: compactByName,
    entries: entries
   };
  }

  items.forEach(function (item) {
   if (!item || !item.id || !item.hex) return;
   var hex = normalizeHex(item.hex);
   if (!hex) return;

   var cleanId = (item.original_id && String(item.original_id).trim())
    || (item.name && String(item.name).trim())
    || String(item.id).replace(/^dufa_vision_2\.0_/i, '')
    || hex;
   var catalogName = item.source || 'Catalog';
   if (catalogName.toLowerCase().indexOf('dufa') !== -1) {
    catalogName = 'Dufa Vision 2.0';
   }

   var colorObj = {
    id: item.id || cleanId,
    original_id: cleanId,
    name: item.name || '',
    catalog: catalogName,
    hex: hex
   };

   var sourceLower = String(item.source || '').toLowerCase();
   var idLower = String(item.id || '').toLowerCase();
   var brand = '';
   if (sourceLower.indexOf('ral') !== -1 || /^ral[\s\-_\/]/i.test(cleanId) || /^ral[\s\-_\/]/i.test(idLower)) {
    brand = 'ral';
   } else if (sourceLower.indexOf('ncs') !== -1 || isNcsNotation(cleanId)) {
    brand = 'ncs';
   } else if (sourceLower.indexOf('dufa') !== -1) {
    brand = 'dufa';
   }

   var basicClean = normalizeCatalogCode(cleanId);
   var basicOrig = normalizeCatalogCode(item.original_id || '');
   var basicId = normalizeCatalogCode(item.id);
   var basicName = normalizeCatalogCode(item.name || '');

   var sepClean = normalizeSeparators(cleanId);
   var sepOrig = normalizeSeparators(item.original_id || '');
   var sepId = normalizeSeparators(item.id);
   var sepName = normalizeSeparators(item.name || '');

   var compactClean = normalizeToken(cleanId);
   var compactOrig = normalizeToken(item.original_id || '');
   var compactId = normalizeToken(item.id);
   var compactName = normalizeToken(item.name || '');

   var variantKeys = [];
   var variantSeen = {};
   function addVariantKey(k) {
    if (k && !variantSeen[k]) {
     variantSeen[k] = true;
     variantKeys.push(k);
    }
   }

   extractCatalogVariants(cleanId, catalogName, item.id).forEach(addVariantKey);
   if (item.original_id && item.original_id !== cleanId) {
    extractCatalogVariants(item.original_id, catalogName, item.id).forEach(addVariantKey);
   }
   // Strip catalog-id prefix such as dufa_vision_2.0_VN2119 or brand_code
   var strippedFromId = String(item.id).replace(/^dufa_vision_2\.0_/i, '');
   if (strippedFromId && strippedFromId !== item.id) {
    addVariantKey(normalizeToken(strippedFromId));
   }

   var entry = {
    color: colorObj,
    brand: brand,
    basicClean: basicClean,
    basicOrig: basicOrig,
    basicId: basicId,
    basicName: basicName,
    sepClean: sepClean,
    sepOrig: sepOrig,
    sepId: sepId,
    sepName: sepName,
    compactClean: compactClean,
    compactOrig: compactOrig,
    compactId: compactId,
    compactName: compactName,
    variantKeys: variantKeys
   };
   entries.push(entry);

   addIndexBucket(exactByCode, basicClean, entry);
   addIndexBucket(exactByCode, basicOrig, entry);
   addIndexBucket(exactByCode, basicId, entry);

   addIndexBucket(sepByCode, sepClean, entry);
   addIndexBucket(sepByCode, sepOrig, entry);
   addIndexBucket(sepByCode, sepId, entry);

   addIndexBucket(compactByCode, compactClean, entry);
   addIndexBucket(compactByCode, compactOrig, entry);
   addIndexBucket(compactByCode, compactId, entry);

   variantKeys.forEach(function (vk) {
    addIndexBucket(prefixByCode, vk, entry);
   });

   if (basicName) {
    addIndexBucket(exactByName, basicName, entry);
    addIndexBucket(exactByName, sepName, entry);
    addIndexBucket(compactByName, compactName, entry);
   }

   if (!index[basicClean]) index[basicClean] = colorObj;
   if (!index[basicId]) index[basicId] = colorObj;
   if (compactClean && !index[compactClean]) index[compactClean] = colorObj;
   if (item.original_id && !index[basicOrig]) index[basicOrig] = colorObj;
   if (item.name && !index[basicName]) index[basicName] = colorObj;
   if (!byHex[hex]) byHex[hex] = colorObj;
  });

  return {
   byId: index,
   byHex: byHex,
   exactByCode: exactByCode,
   sepByCode: sepByCode,
   compactByCode: compactByCode,
   prefixByCode: prefixByCode,
   exactByName: exactByName,
   compactByName: compactByName,
   entries: entries
  };
 }

 function findClosestColorInCatalogMap(targetHex, catalogByHex) {
  if (!catalogByHex) return null;
  var hexKeys = Object.keys(catalogByHex);
  if (!hexKeys.length) return null;

  var cs = (ns && ns.colorScience) || global.colorScience;
  var usePerceptual = Boolean(
   cs &&
   typeof cs._getLab === 'function' &&
   typeof cs._deltaE2000Lab === 'function'
  );

  var minDistance = Infinity;
  var closestColor = null;

  if (usePerceptual) {
   try {
    var targetLab = cs._getLab(targetHex);
    for (var i = 0; i < hexKeys.length; i += 1) {
     var hexKey = hexKeys[i];
     var lab = cs._getLab(hexKey);
     var delta = cs._deltaE2000Lab(targetLab, lab);
     if (delta < minDistance) {
      minDistance = delta;
      closestColor = catalogByHex[hexKey];
     }
    }
    if (closestColor) return closestColor;
   } catch (err) {
    minDistance = Infinity;
    closestColor = null;
   }
  }

  var targetRgb = hexToRgb(targetHex);
  if (!targetRgb) return null;

  for (var j = 0; j < hexKeys.length; j += 1) {
   var key = hexKeys[j];
   var catalogColor = catalogByHex[key];
   var catRgb = hexToRgb(key);
   if (!catRgb) continue;

   var dist = Math.sqrt(
    Math.pow(targetRgb.r - catRgb.r, 2) +
    Math.pow(targetRgb.g - catRgb.g, 2) +
    Math.pow(targetRgb.b - catRgb.b, 2)
   );

   if (dist < minDistance) {
    minDistance = dist;
    closestColor = catalogColor;
   }
  }

  return closestColor;
 }

 function resolveHexColor(targetHex, catalogByHex) {
  if (catalogByHex && catalogByHex[targetHex]) {
   return catalogByHex[targetHex];
  }
  var closest = findClosestColorInCatalogMap(targetHex, catalogByHex);
  if (closest) {
   return closest;
  }
  return { id: targetHex, original_id: targetHex, name: '', catalog: '', hex: targetHex };
 }

 function inspectCatalogQuery(value, indexData, catalogByHex) {
  if (!value) return { status: 'empty', color: null };
  var trimmed = String(value).trim();
  if (!trimmed) return { status: 'empty', color: null };

  var byHex = catalogByHex || (indexData && indexData.byHex) || {};

  // 1. Явный HEX (#...) имеет безусловный приоритет
  if (trimmed.charAt(0) === '#') {
   var hashHex = normalizeHex(trimmed);
   return {
    status: hashHex ? 'hex' : 'not-found',
    color: hashHex ? resolveHexColor(hashHex, byHex) : null
   };
  }

  // 2. Строгий разбор RGB: R,G,B | R G B | R;G;B | rgb(R,G,B)
  var rgbParsed = parseRgbInput(trimmed);
  if (rgbParsed) {
   if (!rgbParsed.ok) {
    return {
     status: 'invalid-rgb',
     error: rgbParsed.error,
     color: null
    };
   }
   return {
    status: 'rgb',
    rgbHex: rgbParsed.hex,
    color: resolveHexColor(rgbParsed.hex, byHex)
   };
  }

  var qBasic = normalizeCatalogCode(trimmed);
  var qSep = normalizeSeparators(trimmed);
  var qCompact = normalizeToken(trimmed);
  var brandHint = detectBrandHint(trimmed, qCompact);

  if (indexData && indexData.entries) {
   // Tier 1: Точное регистронезависимое совпадение кода
   var exactMatch = pickBestCandidate(indexData.exactByCode[qBasic], brandHint);
   if (exactMatch) return { status: 'matched', color: exactMatch };

   // Tier 2: Точное совпадение кода с нормализацией пробелов, дефисов и слэшей
   var sepMatch = pickBestCandidate(indexData.sepByCode[qSep], brandHint);
   if (sepMatch) return { status: 'matched', color: sepMatch };

   var compactMatch = pickBestCandidate(indexData.compactByCode[qCompact], brandHint);
   if (compactMatch) return { status: 'matched', color: compactMatch };

   // Tier 3: Нормализованные префиксы RAL / NCS / TVT
   var queryVariants = [qCompact].concat(extractCatalogVariants(trimmed, '', ''));
   for (var i = 0; i < queryVariants.length; i += 1) {
    var qVar = queryVariants[i];
    var varMatch = pickBestCandidate(indexData.compactByCode[qVar] || indexData.prefixByCode[qVar], brandHint);
    if (varMatch) return { status: 'matched', color: varMatch };
   }
  } else if (indexData && indexData.byId) {
   if (indexData.byId[qBasic]) return { status: 'matched', color: indexData.byId[qBasic] };
   if (indexData.byId[qCompact]) return { status: 'matched', color: indexData.byId[qCompact] };
  }

  // 4. 6-значный HEX без '#' (например, "FB8E3D"), если не совпал с кодом каталога
  if (/^[\da-f]{6}$/i.test(trimmed)) {
   var bareHex6 = normalizeHex(trimmed);
   if (bareHex6) return { status: 'hex', color: resolveHexColor(bareHex6, byHex) };
  }

  if (indexData && indexData.entries) {
   // Tier 4: Точное совпадение по названию цвета
   var nameExact = pickBestCandidate(
    indexData.exactByName[qBasic] || indexData.exactByName[qSep] || indexData.compactByName[qCompact],
    brandHint
   );
   if (nameExact) return { status: 'matched', color: nameExact };

   // Tier 5: Совпадение по префиксу / границе токена (сначала код, затем название)
   if (qCompact.length >= 2) {
    var bestPrefixEntry = null;
    var bestPrefixRank = Infinity;
    var bestPrefixLen = Infinity;

    for (var idx = 0; idx < indexData.entries.length; idx += 1) {
     var entry = indexData.entries[idx];
     var rank = Infinity;
     var matchedStrLen = Infinity;

     if (entry.sepClean.indexOf(qSep) === 0 || entry.compactClean.indexOf(qCompact) === 0) {
      rank = 1;
      matchedStrLen = entry.compactClean.length;
     } else {
      for (var vkIdx = 0; vkIdx < entry.variantKeys.length; vkIdx += 1) {
       if (entry.variantKeys[vkIdx].indexOf(qCompact) === 0) {
        rank = 2;
        matchedStrLen = entry.variantKeys[vkIdx].length;
        break;
       }
      }
     }

     if (rank === Infinity && entry.sepClean && (' ' + entry.sepClean + ' ').indexOf(' ' + qSep + ' ') !== -1) {
      rank = 3;
      matchedStrLen = entry.compactClean.length;
     } else if (rank === Infinity && entry.sepName && (entry.sepName.indexOf(qSep) === 0 || entry.compactName.indexOf(qCompact) === 0)) {
      rank = 4;
      matchedStrLen = entry.compactName.length;
     }

     if (rank !== Infinity) {
      var effectiveRank = rank * 10 + (brandHint && entry.brand !== brandHint ? 1 : 0);
      if (effectiveRank < bestPrefixRank || (effectiveRank === bestPrefixRank && matchedStrLen < bestPrefixLen)) {
       bestPrefixRank = effectiveRank;
       bestPrefixLen = matchedStrLen;
       bestPrefixEntry = entry;
      }
     }
    }

    if (bestPrefixEntry) return { status: 'matched', color: bestPrefixEntry.color };

    // Tier 6: Широкий поиск подстроки (только если точных/префиксных совпадений нет)
    if (qCompact.length >= 3) {
     var bestSubEntry = null;
     var bestSubRank = Infinity;
     var bestSubLen = Infinity;

     for (var sIdx = 0; sIdx < indexData.entries.length; sIdx += 1) {
      var subEntry = indexData.entries[sIdx];
      var subRank = Infinity;
      var subLen = Infinity;

      if (subEntry.compactClean.indexOf(qCompact) !== -1) {
       subRank = 1;
       subLen = subEntry.compactClean.length;
      } else if (subEntry.sepName && (' ' + subEntry.sepName + ' ').indexOf(' ' + qSep + ' ') !== -1) {
       subRank = 2;
       subLen = subEntry.compactName.length;
      } else if (subEntry.compactName && subEntry.compactName.indexOf(qCompact) !== -1) {
       subRank = 3;
       subLen = subEntry.compactName.length;
      }

      if (subRank !== Infinity) {
       var effSubRank = subRank * 10 + (brandHint && subEntry.brand !== brandHint ? 1 : 0);
       if (effSubRank < bestSubRank || (effSubRank === bestSubRank && subLen < bestSubLen)) {
        bestSubRank = effSubRank;
        bestSubLen = subLen;
        bestSubEntry = subEntry;
       }
      }
     }

     if (bestSubEntry) return { status: 'matched', color: bestSubEntry.color };
    }
   }
  }

  // 7. 3-значный HEX без '#' в самом конце (чтобы коды каталога и названия вроде "Bed"/"Fab" не путались с HEX)
  if (/^[\da-f]{3}$/i.test(trimmed)) {
   var bareHex3 = normalizeHex(trimmed);
   if (bareHex3) return { status: 'hex', color: resolveHexColor(bareHex3, byHex) };
  }

  return { status: 'not-found', color: null };
 }

 // Обёртка для обратной совместимости: сначала код/название, затем HEX
 function resolveCatalogQuery(value, indexData, catalogByHex) {
  var result = inspectCatalogQuery(value, indexData, catalogByHex);
  if (result && result.color) return result.color;
  return null;
 }

 // --- ИНИЦИАЛИЗАЦИЯ ИНТЕРФЕЙСА ---
 function initColorPicker(config) {
  config = config || {};

  var input = document.getElementById('color-input');
  var applyButton = document.getElementById('applyColorButton');

  var recommendationsButton = document.getElementById('recommendationsButton');
  var recommendationsArea = document.getElementById('recommendationsArea');
  var monoList = document.getElementById('mono-list');
  var harmonyList = document.getElementById('harmony-list');
  var contrastList = document.getElementById('contrast-list');

  if (!input || !applyButton) {
   return null;
  }

  var state = {
   catalogIndex: null,
   catalogById: {},
   catalogByHex: {},
   colorScienceReady: false,
   currentColor: {
    id: '',
    original_id: '',
    name: '',
    catalog: '',
    hex: normalizeHex(config.initialColor || input.value) || '#AABBCC'
   }
  };

  // Слушаем внешнее событие смены сегмента
  global.addEventListener('colorGlitchSegmentChanged', function (e) {
   if (e && e.detail && e.detail.hex) {
    api.updateColorFromOutside(e.detail.hex);
   }
  });

  api.updateColorFromOutside = function (hex) {
   var v = normalizeHex(hex);
   if (v) {
    var known = state.catalogByHex[v] || findClosestColorInCatalogMap(v, state.catalogByHex);
    var next = known ? known : { id: v, original_id: v, name: '', catalog: '', hex: v };

    input.value = next.original_id || next.hex;
    setColor(next);
   }
  };

  input.value = state.currentColor.hex;

  var inputHint = document.getElementById('color-input-hint');

  function updateInputHint(inspection, showNotFoundError) {
   if (!inputHint) return;
   inputHint.innerHTML = '';
   inputHint.classList.remove('is-error');

   if (inspection && inspection.status === 'invalid-rgb') {
    inputHint.textContent = inspection.error || 'RGB: укажите 3 целых числа от 0 до 255';
    inputHint.classList.add('is-error');
    inputHint.classList.remove('hidden');
    return;
   }

   if (inspection && inspection.status === 'rgb' && inspection.rgbHex) {
    var dot = document.createElement('span');
    dot.className = 'catalog-input-hint-swatch';
    dot.style.backgroundColor = inspection.rgbHex;

    var label = document.createElement('span');
    var matched = inspection.color;
    if (matched && matched.original_id && matched.original_id !== inspection.rgbHex) {
     label.textContent = 'HEX: ' + inspection.rgbHex + ' → ближайший: ' + matched.original_id + ' (' + matched.hex + ')';
    } else {
     label.textContent = 'HEX: ' + inspection.rgbHex;
    }

    inputHint.appendChild(dot);
    inputHint.appendChild(label);
    inputHint.classList.remove('hidden');
    return;
   }

   if (showNotFoundError) {
    inputHint.textContent = 'Цвет не найден в каталоге';
    inputHint.classList.add('is-error');
    inputHint.classList.remove('hidden');
    return;
   }

   inputHint.classList.add('hidden');
  }

  function resolve(value) {
   return resolveCatalogQuery(value, state.catalogIndex, state.catalogByHex);
  }

  function applyColorUI(hex) {
   if (applyButton) {
    applyButton.style.backgroundColor = hex;
   }
  }

  function ensureColorScienceReady() {
   var cs = ns.colorScience || global.colorScience;
   if (state.colorScienceReady) return Promise.resolve(true);
   if (!cs || typeof cs.init !== 'function') return Promise.resolve(false);

   return cs
    .init({ catalogData: getStaticCatalog(), cacheLab: true })
    .then(function () {
     state.colorScienceReady = true;
     return true;
    })
    .catch(function () {
     return false;
    });
  }

  function loadCatalog() {
   var data = getStaticCatalog();
   var catalogIndex = createCatalogIndex(data);
   state.catalogIndex = catalogIndex;
   state.catalogById = catalogIndex.byId;
   state.catalogByHex = catalogIndex.byHex;
   return Promise.resolve(data);
  }

  function setColor(colorObj) {
   state.currentColor = {
    id: colorObj.original_id || colorObj.id || colorObj.hex,
    original_id: colorObj.original_id || colorObj.id || colorObj.hex,
    name: colorObj.name || '',
    catalog: colorObj.catalog || '',
    hex: colorObj.hex
   };
   applyColorUI(state.currentColor.hex);
   if (config.onColorInput) config.onColorInput(state.currentColor.hex);
  }

  function validate() {
   var inspection = inspectCatalogQuery(input.value, state.catalogIndex, state.catalogByHex);
   if (!inspection || !inspection.color) {
    input.setAttribute('aria-invalid', 'true');
    updateInputHint(inspection, true);
    return false;
   }
   input.setAttribute('aria-invalid', 'false');
   updateInputHint(inspection, false);
   setColor(inspection.color);
   input.value = state.currentColor.original_id || state.currentColor.hex;
   return true;
  }

  function renderRecommendationList(container, items) {
   if (!container) return;
   container.innerHTML = '';
   (items || []).forEach(function (item) {
    var cleanId = (item.original_id && String(item.original_id).trim())
     || (item.name && String(item.name).trim())
     || (item.id ? String(item.id).replace(/^dufa_vision_2\.0_/i, '') : '')
     || normalizeHex(item.hex)
     || '';
    var catalogName = item.catalog || item.source || 'Catalog';
    if (catalogName.toLowerCase().indexOf('dufa') !== -1) {
     catalogName = 'Dufa Vision 2.0';
    }

    var swatchButton = document.createElement('button');
    swatchButton.type = 'button';
    swatchButton.className = 'color-swatch';
    swatchButton.title = [cleanId, (item.name && item.name !== cleanId) ? item.name : ''].filter(Boolean).join(' — ');

    var fill = document.createElement('span');
    fill.className = 'color-swatch-fill';
    fill.style.backgroundColor = item.hex || '#000000';

    var code = document.createElement('span');
    code.className = 'color-swatch-code';
    code.textContent = cleanId || item.hex || '';

    swatchButton.appendChild(fill);
    swatchButton.appendChild(code);

    if (item.name) {
     var name = document.createElement('span');
     name.className = 'color-swatch-name';
     name.textContent = item.name;
     swatchButton.appendChild(name);
    }

    swatchButton.addEventListener('click', function () {
     var nextHex = normalizeHex(item.hex);
     if (!nextHex) return;
     var displayLabel = cleanId || nextHex;
     var cgState = ns.State || global.ColorGlitchState;
     var cgRenderer = ns.Renderer || global.ColorGlitchRenderer;
     var cgMain = ns.Main || global.ColorGlitchMain;

     var activeSegmentId = cgState && typeof cgState.getActiveSegmentId === 'function'
      ? cgState.getActiveSegmentId()
      : null;
     if (!activeSegmentId) return;

     if (cgMain) {
      cgMain.currentColor = nextHex;
      if (cgMain.segmentState && cgMain.segmentState[activeSegmentId]) {
       cgMain.segmentState[activeSegmentId].appliedHex = nextHex;
      }
     }

     var segmentElement = document.querySelector('.wall-segment[data-segment="' + activeSegmentId + '"]') || document.getElementById(activeSegmentId);

     if (segmentElement) {
      segmentElement.setAttribute('data-original-id', displayLabel);
      segmentElement.setAttribute('data-hex', nextHex);
      segmentElement.dataset.appliedColorId = displayLabel;
      segmentElement.dataset.appliedColorName = item.name || '';
      segmentElement.dataset.appliedColorCatalog = catalogName;
      segmentElement.dataset.appliedColorHex = nextHex;

      var titleDetail = (item.name && item.name !== displayLabel) ? (' ' + item.name) : '';
      segmentElement.setAttribute('title', displayLabel + titleDetail + (catalogName ? ' [' + catalogName + ']' : ''));
     }

     if (cgState && typeof cgState.updateSegmentMeta === 'function') {
      cgState.updateSegmentMeta(activeSegmentId, {
       id: item.id || displayLabel,
       original_id: displayLabel,
       name: item.name || '',
       catalog: catalogName,
       hex: nextHex
      });
     }

     if (cgRenderer && typeof cgRenderer.setSegmentColor === 'function') {
      cgRenderer.setSegmentColor(activeSegmentId, nextHex);
     }

     if (cgMain && typeof cgMain.applyGlobalLighting === 'function') {
      cgMain.applyGlobalLighting();
     } else if (segmentElement) {
      var labelSpan = segmentElement.querySelector('span');
      if (labelSpan) {
       labelSpan.textContent = displayLabel;
      }
     }
     if (cgMain && typeof cgMain.triggerGlitch === 'function') {
      cgMain.triggerGlitch();
     }
    });

    container.appendChild(swatchButton);
   });
  }

  function handleHarmonyGenerated(event) {
   var detail = event && event.detail ? event.detail : {};
   renderRecommendationList(monoList, detail.monochrome);
   renderRecommendationList(harmonyList, detail.harmony);
   renderRecommendationList(contrastList, detail.contrast);
   if (recommendationsArea) recommendationsArea.classList.remove('hidden');
   if (recommendationsButton) {
    recommendationsButton.setAttribute('aria-expanded', 'true');
    recommendationsButton.textContent = 'Скрыть';
   }
  }

  function triggerRecommendations() {
   if (!validate()) return;

   var harmony = ns.Harmony || global.ColorGlitchHarmony;
   if (harmony && typeof harmony.generateVariations === 'function') {
    ensureColorScienceReady().then(function () {
     harmony.generateVariations(state.currentColor.hex);
    });
   }
  }

  applyButton.addEventListener('click', function () {
   var isValid = validate();
   if (!isValid) return;

   if (config.onApplyColor) {
    config.onApplyColor(state.currentColor.hex);
   }

   if (recommendationsButton && recommendationsButton.getAttribute('aria-expanded') === 'true') {
    var harmony = ns.Harmony || global.ColorGlitchHarmony;
    if (harmony && typeof harmony.generateVariations === 'function') {
     ensureColorScienceReady().then(function () {
      harmony.generateVariations(state.currentColor.hex);
     });
    }
   }
  });

  input.addEventListener('input', function () {
   var inspection = inspectCatalogQuery(input.value, state.catalogIndex, state.catalogByHex);
   if (inspection.status === 'invalid-rgb') {
    input.setAttribute('aria-invalid', 'true');
    updateInputHint(inspection, false);
    return;
   }
   input.setAttribute('aria-invalid', 'false');
   updateInputHint(inspection, false);
   if (inspection.color) setColor(inspection.color);
  });

  input.addEventListener('keydown', function (event) {
   if (event.key === 'Enter') {
    event.preventDefault();
    applyButton.click();
   }
  });

  if (recommendationsButton) {
   recommendationsButton.addEventListener('click', function () {
    var isExpanded = recommendationsButton.getAttribute('aria-expanded') === 'true';
    if (isExpanded && recommendationsArea) {
     recommendationsArea.classList.add('hidden');
     recommendationsButton.setAttribute('aria-expanded', 'false');
     recommendationsButton.textContent = 'Показать';
     return;
    }
    triggerRecommendations();
   });
  }
  window.addEventListener('colorGlitchHarmonyGenerated', handleHarmonyGenerated);

  loadCatalog().then(ensureColorScienceReady);

  return {
   getColor: function () { return state.currentColor; },
   resolveQuery: resolve,
   setExternalColor: function (displayCode, hex) {
    var validHex = normalizeHex(hex) || '#AABBCC';
    state.currentColor = {
     id: displayCode,
     original_id: displayCode,
     name: '',
     catalog: '',
     hex: validHex
    };
    applyColorUI(validHex);
    if (input) {
     input.value = displayCode;
     input.setAttribute('aria-invalid', 'false');
    }
    updateInputHint(null, false);
   },
   updateColorFromOutside: function (hex) {
    api.updateColorFromOutside(hex);
   }
  };
 }

 var api = {
  init: initColorPicker,
  normalizeHex: normalizeHex,
  normalizeCatalogCode: normalizeCatalogCode,
  normalizeToken: normalizeToken,
  parseRgbInput: parseRgbInput,
  createCatalogIndex: createCatalogIndex,
  inspectCatalogQuery: inspectCatalogQuery,
  resolveCatalogQuery: resolveCatalogQuery
 };

 ns.ColorPicker = api;
 global.ColorGlitchColorPicker = api;

})(typeof window !== 'undefined' ? window : globalThis);
