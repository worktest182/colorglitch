(function (global) {
  'use strict';

  var ns = global.ColorGlitch = global.ColorGlitch || {};

  var app = {
    wall: null,
    lighting: null,
    colorPicker: null,
    imagePalette: null,
    currentColor: '#AABBCC',
    lightingState: { lighting: 'warm', intensity: 4500 },
    segmentState: {},

    init: function () {
      console.log("ColorGlitch: Начинаю инициализацию...");

      this.initWall();
      this.initOrchestrator();
      this.initLighting();
      this.initColorPicker();
      this.initImagePalette();
      this.bindEvents();
      this.ensureSegmentState();
      this.applyGlobalLighting();

      // Очищаем инпут после всей инициализации для показа placeholder
      var colorInput = document.getElementById('color-input');
      if (colorInput) {
        colorInput.value = '';
      }

      console.log('ColorGlitch: Инициализация завершена.');
    },

    initWall: function () {
      var wallMod = ns.Wall || global.ColorGlitchWall;
      if (wallMod && typeof wallMod.init === 'function') {
        this.wall = wallMod.init({
          onSegmentChange: function (_, index) {
            console.log('Main: Выбран сегмент №' + index);
            app.syncCurrentColorWithActiveSegment();
          }
        });
      } else {
        console.error('ColorGlitch: ОШИБКА! Модуль ColorGlitchWall не загружен.');
      }
    },

    initOrchestrator: function () {
      var orchestrator = ns.Orchestrator || global.ColorGlitchOrchestrator;
      if (!orchestrator || typeof orchestrator.init !== 'function') return;
      var result = orchestrator.init({
        colorScience: ns.colorScience || global.colorScience,
        harmony: ns.Harmony || global.ColorGlitchHarmony,
        lighting: ns.Lighting || global.ColorGlitchLighting
      });
      if (!result || !result.ok) {
        console.warn('Main: Orchestrator не инициализирован полностью.', result && result.errors);
      }
    },

    initLighting: function () {
      var lightingMod = ns.Lighting || global.ColorGlitchLighting;
      if (!lightingMod || typeof lightingMod.init !== 'function') return;
      this.lighting = lightingMod.init({
        initialState: { lighting: 'warm', intensity: 4500 },
        onStateChange: function (nextState) {
          app.applyLighting(nextState);
        }
      });
    },

    initImagePalette: function () {
      var imagePaletteMod = ns.ImagePalette || global.ColorGlitchImagePalette;
      if (!imagePaletteMod || typeof imagePaletteMod.init !== 'function') return;
      this.imagePalette = imagePaletteMod.init();
    },

    initColorPicker: function () {
      var pickerMod = ns.ColorPicker || global.ColorGlitchColorPicker;
      if (!pickerMod || typeof pickerMod.init !== 'function') return;
      this.colorPicker = pickerMod.init({
        initialColor: this.currentColor,
        onColorInput: function (hex) {
          app.currentColor = hex;
        },
        onApplyColor: function (hex) {
          var colorInput = document.getElementById('color-input');
          var rawInput = colorInput ? colorInput.value.trim() : hex;

          var activeSegment = app.wall ? app.wall.getActiveSegment() : null;
          if (activeSegment && rawInput) {
            activeSegment.setAttribute('data-original-id', rawInput);
          }

          app.currentColor = hex;
          app.applyColorToActiveSegment(hex);
          app.applyGlobalLighting();
          app.triggerGlitch();
        }
      });
    },

    bindEvents: function () {
      var applyBtn = document.getElementById('applyColorButton');
      var colorInput = document.getElementById('color-input');

      if (applyBtn && colorInput) {
        applyBtn.addEventListener('click', function () {
          var rawInput = colorInput.value.trim();
          var activeSegment = app.wall ? app.wall.getActiveSegment() : null;
          if (activeSegment && rawInput) {
            activeSegment.setAttribute('data-original-id', rawInput);
          }
        });
      }

      var lightIntensity = document.getElementById('lightIntensity');
      if (!lightIntensity) {
        console.warn('Main: Элемент #lightIntensity не найден (событие не назначено)');
      }

      // Сброс цвета сегмента по правой кнопке мыши (ПКМ)
      var container = document.querySelector('.wall-segments-container');
      if (container) {
        container.addEventListener('contextmenu', function (e) {
          var segment = e.target.closest('[data-segment]');
          if (segment) {
            e.preventDefault(); // блокируем вызов системного меню браузера
            app.resetSegment(segment);
          }
        });
      }
    },

    resetSegment: function (segmentEl) {
      if (!segmentEl) return;
      var segId = segmentEl.getAttribute('data-segment');

      segmentEl.removeAttribute('data-original-id');
      segmentEl.removeAttribute('data-hex');
      segmentEl.removeAttribute('title');
      delete segmentEl.dataset.appliedColorId;
      delete segmentEl.dataset.appliedColorName;
      delete segmentEl.dataset.appliedColorCatalog;
      delete segmentEl.dataset.appliedColorHex;

      if (segId !== null && this.segmentState[segId]) {
        this.segmentState[segId].baseHex = '#AABBCC'; // дефолтный серый
        this.segmentState[segId].appliedHex = null;
        this.segmentState[segId].appliedMeta = null;
      }

      this.applyGlobalLighting();
    },

    getAllSegments: function () {
      return this.wall && typeof this.wall.getSegments === 'function' ? this.wall.getSegments() : [];
    },

    ensureSegmentState: function () {
      var segments = this.getAllSegments();
      for (var i = 0; i < segments.length; i += 1) {
        var segment = segments[i];
        var segmentId = segment.getAttribute('data-segment') || String(i);
        if (!this.segmentState[segmentId]) {
          this.segmentState[segmentId] = {
            id: segmentId,
            element: segment,
            baseHex: this.currentColor,
            appliedHex: null,
            appliedMeta: null
          };
        } else {
          this.segmentState[segmentId].element = segment;
          if (!this.segmentState[segmentId].baseHex) {
            this.segmentState[segmentId].baseHex = this.currentColor;
          }
        }
        this.attachSegmentHoverHandlers(segment);
      }
    },

    applyColorToActiveSegment: function (val) {
      if (!this.wall) return;
      this.ensureSegmentState();

      var activeIndex = this.wall.getActiveSegmentIndex();
      var activeSegment = this.getAllSegments()[activeIndex];
      if (!activeSegment) return;

      var colorInput = document.getElementById('color-input');
      var rawInput = colorInput ? colorInput.value.trim() : '';
      var pickerColor = this.colorPicker && typeof this.colorPicker.getColor === 'function'
        ? this.colorPicker.getColor()
        : null;
      var displayId = rawInput
        || (pickerColor && (pickerColor.original_id || pickerColor.name || pickerColor.hex))
        || val;

      activeSegment.setAttribute('data-original-id', displayId);
      activeSegment.setAttribute('data-hex', val);
      activeSegment.dataset.appliedColorId = displayId;
      activeSegment.dataset.appliedColorName = (pickerColor && pickerColor.name) ? pickerColor.name : '';
      activeSegment.dataset.appliedColorCatalog = (pickerColor && pickerColor.catalog) ? pickerColor.catalog : '';
      activeSegment.dataset.appliedColorHex = val;
      activeSegment.removeAttribute('title');

      var segmentId = activeSegment.getAttribute('data-segment') || String(activeIndex);
      if (this.segmentState[segmentId]) {
        this.segmentState[segmentId].baseHex = val;
        this.segmentState[segmentId].appliedHex = null;
        this.segmentState[segmentId].appliedMeta = pickerColor ? {
          id: pickerColor.id || displayId,
          original_id: displayId,
          name: pickerColor.name || '',
          catalog: pickerColor.catalog || '',
          hex: val
        } : null;
      }
    },

    attachSegmentHoverHandlers: function (segmentElement) {
      if (!segmentElement || segmentElement.dataset.hoverBound === 'true') return;
      segmentElement.dataset.hoverBound = 'true';

      segmentElement.addEventListener('mouseenter', function (e) {
        var target = e.currentTarget;
        var rawSegmentId = target.getAttribute('data-segment') || '0';
        var id = parseInt(rawSegmentId, 10) + 1;

        var stateItem = app.segmentState[rawSegmentId];
        var meta = stateItem && stateItem.appliedMeta ? stateItem.appliedMeta : null;
        var colorLabel = target.getAttribute('data-original-id')
          || target.dataset.appliedColorId
          || (meta && (meta.original_id || meta.name || meta.id))
          || target.dataset.appliedColorName;

        var hex = target.style.backgroundColor || '#CCCCCC';
        if (stateItem) {
          hex = stateItem.appliedHex || stateItem.baseHex || hex;
        }

        var tooltip = document.getElementById('wallColorIndicator');
        if (tooltip) {
          tooltip.textContent = "Сегмент " + id + ": " + (colorLabel ? colorLabel : hex);
          tooltip.classList.remove('hidden');
        }
      });

      segmentElement.addEventListener('mouseleave', function () {
        var tooltip = document.getElementById('wallColorIndicator');
        if (tooltip) {
          tooltip.classList.add('hidden');
        }
      });
    },

    getActiveSegmentId: function () {
      if (!this.wall) return null;
      var active = this.wall.getActiveSegment();
      return active ? (active.getAttribute('data-segment') || String(this.wall.getActiveSegmentIndex())) : null;
    },

    setSegmentColor: function (segmentId, hex) {
      var segmentInfo = this.segmentState[segmentId];
      if (!segmentInfo || !segmentInfo.element) return;

      segmentInfo.appliedHex = hex;
      segmentInfo.element.setAttribute('data-hex', hex);
      segmentInfo.element.dataset.appliedColorHex = hex;

      var simMod = ns.Simulation || global.ColorGlitchSimulation;
      if (simMod && typeof simMod.renderToElement === 'function') {
        simMod.renderToElement(hex, { element: segmentInfo.element });
      }
      if (this.wall && typeof this.wall.render === 'function') {
        this.wall.render();
      }
    },

    updateSegmentMeta: function (segmentId, meta) {
      var segmentInfo = this.segmentState[segmentId];
      if (!segmentInfo) return;
      segmentInfo.appliedMeta = meta || null;
      if (segmentInfo.element && meta) {
        var metaLabel = meta.original_id || meta.name || meta.id || '';
        if (metaLabel) {
          segmentInfo.element.setAttribute('data-original-id', metaLabel);
          segmentInfo.element.dataset.appliedColorId = metaLabel;
        }
        if (meta.hex) {
          segmentInfo.element.setAttribute('data-hex', meta.hex);
          segmentInfo.element.dataset.appliedColorHex = meta.hex;
        }
        segmentInfo.element.dataset.appliedColorName = meta.name || '';
        segmentInfo.element.dataset.appliedColorCatalog = meta.catalog || '';
      }
    },

    setBaseColorForActiveSegment: function (hex) {
      if (!this.wall) return;
      this.ensureSegmentState();
      var activeIndex = this.wall.getActiveSegmentIndex();
      var activeSegment = this.getAllSegments()[activeIndex];
      if (!activeSegment) return;
      var segmentId = activeSegment.getAttribute('data-segment') || String(activeIndex);
      if (!this.segmentState[segmentId]) return;
      this.segmentState[segmentId].baseHex = hex;
      this.segmentState[segmentId].appliedHex = null;
      this.segmentState[segmentId].appliedMeta = null;

      activeSegment.removeAttribute('title');
      delete activeSegment.dataset.appliedColorId;
      delete activeSegment.dataset.appliedColorName;
      delete activeSegment.dataset.appliedColorCatalog;
      delete activeSegment.dataset.appliedColorHex;
    },

    syncCurrentColorWithActiveSegment: function () {
      if (!this.wall) return;
      this.ensureSegmentState();
      var activeIndex = this.wall.getActiveSegmentIndex();
      var activeSegment = this.getAllSegments()[activeIndex];
      if (!activeSegment) return;
      var segmentId = activeSegment.getAttribute('data-segment') || String(activeIndex);
      var stateItem = this.segmentState[segmentId];
      if (stateItem && (stateItem.appliedHex || stateItem.baseHex)) {
        this.currentColor = stateItem.appliedHex || stateItem.baseHex;
      }
    },

    applyLighting: function (lightingState) {
      this.lightingState = {
        lighting: lightingState.lighting,
        intensity: lightingState.intensity
      };

      this.applyGlobalLighting();
    },

    applyGlobalLighting: function () {
      this.ensureSegmentState();

      var lightingMode = this.lightingState && this.lightingState.lighting ? this.lightingState.lighting : 'warm';
      var kelvin = this.lightingState && typeof this.lightingState.intensity === 'number' ? this.lightingState.intensity : 4500;
      var intensity = lightingMode === 'off' ? 0 : 1;
      var allSegments = this.getAllSegments();
      var simMod = ns.Simulation || global.ColorGlitchSimulation;

      for (var i = 0; i < allSegments.length; i += 1) {
        var segment = allSegments[i];
        var segmentId = segment.getAttribute('data-segment') || String(i);
        var segmentInfo = this.segmentState[segmentId];
        var baseHex = segmentInfo && segmentInfo.appliedHex ? segmentInfo.appliedHex : (segmentInfo && segmentInfo.baseHex ? segmentInfo.baseHex : this.currentColor);
        var finalHex = baseHex;

        if (lightingMode !== 'off' && simMod && typeof simMod.simulate === 'function') {
          var sim = simMod.simulate(baseHex, { kelvin: kelvin, intensity: intensity });
          if (sim && sim.ok && sim.result && sim.result.simulatedHex) {
            finalHex = sim.result.simulatedHex;
          }
        }

        if (segment) {
          segment.style.backgroundColor = finalHex;

          var span = segment.querySelector('span');
          if (span) {
            var meta = segmentInfo && segmentInfo.appliedMeta ? segmentInfo.appliedMeta : null;
            var appliedColorId = segment.getAttribute('data-original-id')
              || segment.dataset.appliedColorId
              || (meta && (meta.original_id || meta.name || meta.id))
              || segment.dataset.appliedColorName;

            if (appliedColorId) {
              span.textContent = appliedColorId;
            } else {
              span.textContent = 'Сегмент ' + (parseInt(segmentId, 10) + 1);
            }
          }
        }
      }

      if (this.wall && typeof this.wall.render === 'function') {
        this.wall.render();
      }
    },

    triggerGlitch: function () {
      if (!this.wall) return;
      var activeEl = this.wall.getActiveSegment();
      if (!activeEl) return;

      var glitch = ns.GlitchEffect || global.ColorGlitchGlitchEffect;
      if (glitch && typeof glitch.applyGlitch === 'function') {
        glitch.applyGlitch(activeEl);
      }
    }
  };

  var stateApi = {
    getActiveSegmentId: function () { return app.getActiveSegmentId(); },
    updateSegmentMeta: function (segmentId, meta) { app.updateSegmentMeta(segmentId, meta); }
  };

  var rendererApi = {
    setSegmentColor: function (segmentId, hex) { app.setSegmentColor(segmentId, hex); }
  };

  ns.State = stateApi;
  ns.Renderer = rendererApi;
  ns.Main = app;

  global.ColorGlitchState = stateApi;
  global.ColorGlitchRenderer = rendererApi;
  global.ColorGlitchMain = app;

  document.addEventListener('DOMContentLoaded', function () {
    app.init();
  });

  // Обработчик применения дизайнерских пресетов (с приведением 1-based к 0-based индексам)
  document.addEventListener('preset:applied', function (e) {
    var data = e.detail;
    if (!data || !data.segments) return;

    console.log('[Preset] Применение пресета:', data.title || data.presetId);

    app.ensureSegmentState();
    var allSegments = app.getAllSegments();

    data.segments.forEach(function (item, idx) {
      // Приводим 1-based индекс пресета к 0-based индексу DOM
      var domIndex = (typeof item.segment === 'number') ? item.segment - 1 : idx;
      var originalId = item.originalId;
      var hex = item.hex;

      // Ищем DOM-элемент по data-segment="0", "1", "2", "3"
      var segmentEl = document.querySelector('[data-segment="' + domIndex + '"]') || allSegments[domIndex];

      if (segmentEl) {
        segmentEl.setAttribute('data-original-id', originalId);
        segmentEl.setAttribute('data-hex', hex);
        segmentEl.dataset.appliedColorId = originalId;
        segmentEl.dataset.appliedColorName = item.name || '';
        segmentEl.dataset.appliedColorCatalog = '';
        segmentEl.dataset.appliedColorHex = hex;
        segmentEl.removeAttribute('title');

        var segId = segmentEl.getAttribute('data-segment') || String(domIndex);
        if (app.segmentState[segId]) {
          app.segmentState[segId].baseHex = hex;
          app.segmentState[segId].appliedHex = null;
          app.segmentState[segId].appliedMeta = {
            id: originalId,
            original_id: originalId,
            name: item.name || '',
            catalog: '',
            hex: hex
          };
        }
      }
    });

    if (data.lighting) {
      app.lightingState.intensity = data.lighting;
      if (app.lighting && typeof app.lighting.sync === 'function') {
        app.lighting.sync({
          lighting: data.lighting > 4500 ? 'cool' : 'warm',
          intensity: data.lighting
        });
      }
    }

    // Запускаем симуляцию освещения и рендер
    app.applyGlobalLighting();
  });
})(typeof window !== 'undefined' ? window : globalThis);
