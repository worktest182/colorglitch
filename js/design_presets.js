(function attachDesignPresetsModule(global) {
  'use strict';

  var ns = global.ColorGlitch = global.ColorGlitch || {};

  function getStaticCatalog() {
    if (Array.isArray(global.COLORGLITCH_CATALOG)) return global.COLORGLITCH_CATALOG;
    if (ns && Array.isArray(ns.catalog)) return ns.catalog;
    if (Array.isArray(global.catalog)) return global.catalog;
    return [];
  }

  function renderDesignPresets(containerSelector) {
    var container = document.querySelector(containerSelector);
    var presets = (ns && ns.DesignPresets && ns.DesignPresets.presets) || global.DESIGN_PRESETS;
    var matcher = (ns && ns.ColorMatcher) || global.ColorMatcher;
    if (!container || !presets || !matcher) return;

    var catalog = getStaticCatalog();
    if (catalog.length && !global.catalog) {
      global.catalog = catalog;
    }

    container.innerHTML = '';

    presets.forEach(function (preset) {
      // Предварительно прогоняем пресет через каталог
      var matched = matcher.mapPresetToCatalog(preset, catalog);

      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.dataset.presetId = preset.id;

      // Генерируем плашки с цветами для превью
      var swatchesHtml = matched.segments.map(function (seg) {
        return '<div class="preset-swatch" style="background-color: ' + seg.hex + ';" title="' + seg.originalId + '"></div>';
      }).join('');

      card.innerHTML =
        '<div class="preset-title">' + preset.title + '</div>' +
        '<div class="preset-category">' + preset.category + '</div>' +
        '<div class="preset-swatches">' + swatchesHtml + '</div>';

      // Навешиваем клик для применения пресета на стену
      card.addEventListener('click', function () {
        applyPresetToRoom(matched);
      });

      container.appendChild(card);
    });
  }

  function applyPresetToRoom(matchedPreset) {
    matchedPreset.segments.forEach(function (seg, index) {
      var segmentEl = document.querySelector('[data-segment="' + index + '"]');

      if (segmentEl) {
        segmentEl.setAttribute('data-original-id', seg.originalId);
        segmentEl.setAttribute('data-hex', seg.hex);
      }
    });

    // Отправляем событие в главный движок
    var event = new CustomEvent('preset:applied', {
      detail: {
        presetId: matchedPreset.id,
        title: matchedPreset.title,
        lighting: matchedPreset.lighting,
        segments: matchedPreset.segments
      },
      bubbles: true
    });

    document.dispatchEvent(event);
    console.log('Событие preset:applied отправлено:', matchedPreset);
  }

  var DESIGN_PRESETS = [
    {
      id: "japandi_01",
      title: "Japandi Balance",
      category: "Гостиная",
      lighting: 3000,
      // 4 базовых дизайнерских оттенка для сегментов 1-4
      hexes: ["#E8E3D9", "#D0C8B8", "#A39B8B", "#3C3835"]
    },
    {
      id: "loft_01",
      title: "Industrial Loft",
      category: "Кабинет",
      lighting: 4000,
      hexes: ["#D5D5D5", "#8D99AE", "#2B2D42", "#B55A30"]
    },
    {
      id: "scandi_01",
      title: "Scandi Nature",
      category: "Спальня",
      lighting: 3500,
      hexes: ["#F7F4EF", "#E2D7C5", "#8F9E8B", "#4A5859"]
    }
  ];

  global.DESIGN_PRESETS = DESIGN_PRESETS;
  global.renderDesignPresets = renderDesignPresets;
  global.applyPresetToRoom = applyPresetToRoom;

  ns.DesignPresets = {
    presets: DESIGN_PRESETS,
    renderDesignPresets: renderDesignPresets,
    applyPresetToRoom: applyPresetToRoom
  };

  // Автоматический запуск при загрузке страницы без сетевых запросов
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var container = document.querySelector('.presets-container');
      if (!container) return;

      var catalog = getStaticCatalog();
      if (catalog.length && !global.catalog) {
        global.catalog = catalog;
      }
      renderDesignPresets('.presets-container');
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
