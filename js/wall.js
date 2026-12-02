(function attachWallModule(global) {
  'use strict';

  var ns = global.ColorGlitch = global.ColorGlitch || {};

  var state = {
    activeSegmentIndex: 0,
    hoveredSegmentIndex: null,
    segmentButtons: [],
    wallPanel: null,
    canvas: null,
    ctx: null,
    wallImage: null,
    fallbackCanvas: null,
    useFallbackCanvas: false
  };

  function getImageDimensions(image) {
    if (state.useFallbackCanvas && state.fallbackCanvas) {
      return {
        width: state.fallbackCanvas.width || 1200,
        height: state.fallbackCanvas.height || 800
      };
    }
    if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
      return {
        width: image.naturalWidth,
        height: image.naturalHeight
      };
    }
    return null;
  }

  function getCanvasCoordinates(e, canvas, image) {
    var dims = getImageDimensions(image);
    if (!dims || !canvas) {
      return { x: 0, y: 0, inside: false };
    }

    var rect = canvas.getBoundingClientRect();
    var canvasWidth = rect.width;
    var canvasHeight = rect.height;
    if (canvasWidth <= 0 || canvasHeight <= 0) {
      return { x: 0, y: 0, inside: false };
    }

    var imageRatio = dims.width / dims.height;
    var canvasRatio = canvasWidth / canvasHeight;

    var drawWidth, drawHeight;
    var offsetX = 0, offsetY = 0;

    if (canvasRatio > imageRatio) {
      drawWidth = canvasWidth;
      drawHeight = drawWidth / imageRatio;
      offsetY = (canvasHeight - drawHeight) / 2;
    } else {
      drawHeight = canvasHeight;
      drawWidth = drawHeight * imageRatio;
      offsetX = (canvasWidth - drawWidth) / 2;
    }

    var clientX = e.clientX - rect.left - offsetX;
    var clientY = e.clientY - rect.top - offsetY;

    var scaleX = dims.width / drawWidth;
    var scaleY = dims.height / drawHeight;

    var targetX = clientX * scaleX;
    var targetY = clientY * scaleY;

    return {
      x: targetX,
      y: targetY,
      inside: (targetX >= 0 && targetX <= dims.width && targetY >= 0 && targetY <= dims.height)
    };
  }

  function initWall(options) {
    var config = options || {};
    state.segmentButtons = Array.prototype.slice.call(
      document.querySelectorAll('.wall-segment')
    );
    var fullscreenButton = document.getElementById('fullscreenButton');
    state.wallPanel = document.querySelector('.wall-panel');
    state.canvas = document.getElementById('visualizerCanvas');

    if (state.segmentButtons.length === 0) {
      console.warn("ColorGlitchWall: Сегменты стены (.wall-segment) не найдены.");
      return null;
    }

    state.activeSegmentIndex = state.segmentButtons.findIndex(function (button) {
      return button.classList.contains('active');
    });

    if (state.activeSegmentIndex < 0) state.activeSegmentIndex = 0;

    initCanvasEngine();

    function updateSegmentState(index) {
      state.segmentButtons.forEach(function (button, buttonIndex) {
        var isActive = buttonIndex === index;
        button.classList.toggle('active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
      });

      state.activeSegmentIndex = index;

      if (typeof config.onSegmentChange === 'function') {
        config.onSegmentChange(state.segmentButtons[index], index);
      }

      renderWall();
    }

    if (state.canvas) {
      state.canvas.addEventListener('click', function (e) {
        var dims = getImageDimensions(state.wallImage);
        if (!state.canvas || !dims) return;

        var coords = getCanvasCoordinates(e, state.canvas, state.wallImage);
        if (!coords.inside) return;

        var w = dims.width;
        var h = dims.height;
        var ceilingY = h * 0.065;
        var floorY = h * 0.838;
        var leftX = w * 0.118;
        var rightX = w * 1.000;

        if (coords.x >= leftX && coords.x <= rightX && coords.y >= ceilingY && coords.y <= floorY) {
          var wallWidth = rightX - leftX;
          var numSegments = state.segmentButtons.length || 4;
          var segmentWidth = wallWidth / numSegments;
          var clickedIndex = Math.floor((coords.x - leftX) / segmentWidth);

          if (clickedIndex >= 0 && clickedIndex < numSegments) {
            updateSegmentState(clickedIndex);
          }
        }
      });

      state.canvas.addEventListener('mousemove', function (e) {
        var dims = getImageDimensions(state.wallImage);
        if (!state.canvas || !dims) return;

        var coords = getCanvasCoordinates(e, state.canvas, state.wallImage);
        var label = document.getElementById('wallColorIndicator');

        if (coords.inside) {
          var w = dims.width;
          var h = dims.height;
          var ceilingY = h * 0.065;
          var floorY = h * 0.838;
          var leftX = w * 0.118;
          var rightX = w * 1.000;

          if (coords.x >= leftX && coords.x <= rightX && coords.y >= ceilingY && coords.y <= floorY) {
            var wallWidth = rightX - leftX;
            var numSegments = state.segmentButtons.length || 4;
            var segmentWidth = wallWidth / numSegments;
            var hoveredIndex = Math.floor((coords.x - leftX) / segmentWidth);

            if (hoveredIndex >= 0 && hoveredIndex < numSegments) {
              if (state.hoveredSegmentIndex !== hoveredIndex) {
                state.hoveredSegmentIndex = hoveredIndex;
                renderWall();
              }

              var btn = state.segmentButtons[hoveredIndex];
              if (btn && label) {
                var segmentId = btn.getAttribute('data-segment') || String(hoveredIndex);
                var segmentNum = parseInt(segmentId, 10) + 1;

                var mainModule = ns.Main || global.ColorGlitchMain;
                var segState = (mainModule && mainModule.segmentState && mainModule.segmentState[segmentId]) || null;
                var segMeta = segState && segState.appliedMeta ? segState.appliedMeta : null;
                var colorLabel = btn.getAttribute('data-original-id')
                  || btn.dataset.appliedColorId
                  || (segMeta && (segMeta.original_id || segMeta.name || segMeta.id))
                  || btn.dataset.appliedColorName;

                var hex = btn.style.backgroundColor || '#CCCCCC';
                if (segState) {
                  hex = segState.appliedHex || segState.baseHex || hex;
                }

                label.textContent = "Сегмент " + segmentNum + ": " + (colorLabel ? colorLabel : hex);
                label.classList.remove('hidden');
              }
              return;
            }
          }
        }

        if (state.hoveredSegmentIndex !== null) {
          state.hoveredSegmentIndex = null;
          renderWall();
        }
        if (label) {
          label.classList.add('hidden');
        }
      });

      state.canvas.addEventListener('mouseleave', function () {
        state.hoveredSegmentIndex = null;
        renderWall();
        var label = document.getElementById('wallColorIndicator');
        if (label) {
          label.classList.add('hidden');
        }
      });
    }

    state.segmentButtons.forEach(function (button, index) {
      button.addEventListener('click', function () {
        updateSegmentState(index);
      });
    });

    function updateFullscreenButton(isFullscreen) {
      if (!fullscreenButton) return;
      fullscreenButton.setAttribute('aria-pressed', String(isFullscreen));
      fullscreenButton.setAttribute('aria-label', isFullscreen ? 'Свернуть' : 'Развернуть');
      fullscreenButton.textContent = isFullscreen ? '🗗' : '⛶';
    }

    function toggleFullscreen() {
      if (!state.wallPanel || !document.fullscreenEnabled) return;
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        state.wallPanel.requestFullscreen();
      }
    }

    if (fullscreenButton) {
      fullscreenButton.addEventListener('click', toggleFullscreen);
    }

    document.addEventListener('fullscreenchange', function () {
      var isFullscreen = document.fullscreenElement === state.wallPanel;
      updateFullscreenButton(isFullscreen);
      if (typeof config.onFullscreenToggle === 'function') {
        config.onFullscreenToggle(isFullscreen, state.wallPanel);
      }
    });

    updateSegmentState(state.activeSegmentIndex);

    return {
      getActiveSegmentIndex: function () { return state.activeSegmentIndex; },
      getActiveSegment: function () { return state.segmentButtons[state.activeSegmentIndex] || null; },
      getSegments: function () { return state.segmentButtons.slice(); },
      setActiveSegment: function (index) {
        if (index >= 0 && index < state.segmentButtons.length) {
          updateSegmentState(index);
        }
      },
      render: renderWall
    };
  }

  function initCanvasEngine() {
    if (!state.canvas && state.wallPanel) {
      state.canvas = document.createElement('canvas');
      state.canvas.id = 'visualizerCanvas';
      state.wallPanel.appendChild(state.canvas);
    }
    if (state.canvas) {
      state.ctx = state.canvas.getContext('2d');
    }

    state.wallImage = new Image();
    // Do NOT set crossOrigin on local file:// images (Chromium blocks local images with crossOrigin)
    state.wallImage.onload = function () {
      state.useFallbackCanvas = false;
      if (state.canvas && state.wallImage.naturalWidth > 0 && state.wallImage.naturalHeight > 0) {
        state.canvas.width = state.wallImage.naturalWidth;
        state.canvas.height = state.wallImage.naturalHeight;
      }
      renderWall();
    };

    state.wallImage.onerror = function () {
      console.warn("base_wall.png не найден. Генерируется резервный интерактивный шаблон.");
      generateFallbackWall();
    };

    state.wallImage.src = 'base_wall.png';
  }

  function generateFallbackWall() {
    var fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.width = 1200;
    fallbackCanvas.height = 800;
    var fCtx = fallbackCanvas.getContext('2d');
    if (!fCtx) return;

    fCtx.fillStyle = '#EBEBEB';
    fCtx.fillRect(0, 0, 1200, 52);

    fCtx.fillStyle = '#CCCCCC';
    fCtx.fillRect(0, 52, 1200, 618);

    var wallGlow = fCtx.createLinearGradient(0, 0, 142, 0);
    wallGlow.addColorStop(0, '#555555');
    wallGlow.addColorStop(1, '#CCCCCC');
    fCtx.fillStyle = wallGlow;
    fCtx.fillRect(0, 0, 142, 800);

    var floorGlow = fCtx.createLinearGradient(0, 670, 0, 800);
    floorGlow.addColorStop(0, '#8B8070');
    floorGlow.addColorStop(1, '#4A3E38');
    fCtx.fillStyle = floorGlow;
    fCtx.fillRect(0, 670, 1200, 130);

    var shadowGlow = fCtx.createLinearGradient(0, 52, 0, 120);
    shadowGlow.addColorStop(0, 'rgba(0,0,0,0.4)');
    shadowGlow.addColorStop(1, 'rgba(0,0,0,0)');
    fCtx.fillStyle = shadowGlow;
    fCtx.fillRect(142, 52, 1058, 68);

    state.fallbackCanvas = fallbackCanvas;
    state.useFallbackCanvas = true;

    if (state.canvas) {
      state.canvas.width = fallbackCanvas.width;
      state.canvas.height = fallbackCanvas.height;
    }

    try {
      var dataUrl = fallbackCanvas.toDataURL();
      if (state.wallImage) {
        state.wallImage.onerror = null;
        state.wallImage.src = dataUrl;
      }
    } catch (err) {
      // Safe fallback under strict canvas security policies: draw directly from fallbackCanvas
      renderWall();
    }
  }

  function renderWall() {
    var viewMode = 'schematic';
    var orchestrator = ns.Orchestrator || global.ColorGlitchOrchestrator;
    if (orchestrator && typeof orchestrator.getViewMode === 'function') {
      viewMode = orchestrator.getViewMode();
    }

    var schematicContainer = document.querySelector('.wall-segments-container');

    if (viewMode === 'schematic') {
      if (state.canvas) state.canvas.style.display = 'none';
      if (schematicContainer) schematicContainer.style.display = 'flex';
    } else {
      if (schematicContainer) schematicContainer.style.display = 'none';
      if (state.canvas) {
        state.canvas.style.display = 'block';
        drawPhotoCanvas();
      }
    }
  }

  function getDrawableWallSource() {
    if (state.useFallbackCanvas && state.fallbackCanvas) {
      return state.fallbackCanvas;
    }
    if (state.wallImage && state.wallImage.complete && state.wallImage.naturalWidth > 0) {
      return state.wallImage;
    }
    if (state.fallbackCanvas) {
      return state.fallbackCanvas;
    }
    return null;
  }

  function drawPhotoCanvas() {
    var source = getDrawableWallSource();
    if (!state.ctx || !state.canvas || !source) return;

    var w = state.canvas.width;
    var h = state.canvas.height;
    if (!w || !h) return;

    try {
      state.ctx.clearRect(0, 0, w, h);
      state.ctx.globalCompositeOperation = 'source-over';
      state.ctx.drawImage(source, 0, 0, w, h);

      var ceilingY = h * 0.065;
      var floorY = h * 0.838;
      var leftX = w * 0.118;
      var rightX = w * 1.000;
      var wallWidth = rightX - leftX;
      var wallHeight = floorY - ceilingY;

      state.ctx.save();
      state.ctx.beginPath();
      state.ctx.rect(leftX, ceilingY, wallWidth, wallHeight);
      state.ctx.clip();

      var numSegments = state.segmentButtons.length || 4;
      var segmentWidth = wallWidth / numSegments;

      for (var i = 0; i < numSegments; i++) {
        var btn = state.segmentButtons[i];
        var color = btn ? (btn.style.backgroundColor || '#CCCCCC') : '#CCCCCC';
        state.ctx.fillStyle = color;
        state.ctx.fillRect(leftX + i * segmentWidth, ceilingY, segmentWidth, wallHeight);
      }

      if (state.hoveredSegmentIndex !== null && state.hoveredSegmentIndex < numSegments) {
        state.ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        state.ctx.fillRect(
          leftX + state.hoveredSegmentIndex * segmentWidth,
          ceilingY,
          segmentWidth,
          wallHeight
        );
      }

      if (state.activeSegmentIndex < numSegments) {
        state.ctx.lineWidth = 3;
        state.ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        state.ctx.strokeRect(
          leftX + state.activeSegmentIndex * segmentWidth + 1.5,
          ceilingY + 1.5,
          segmentWidth - 3,
          wallHeight - 3
        );
      }

      state.ctx.restore();

      state.ctx.save();
      state.ctx.globalCompositeOperation = 'multiply';
      state.ctx.drawImage(source, 0, 0, w, h);
      state.ctx.restore();
    } catch (err) {
      console.warn('ColorGlitchWall: Ошибка отрисовки холста:', err && err.message ? err.message : err);
    }
  }

  var api = {
    init: initWall,
    render: renderWall
  };

  ns.Wall = api;
  global.ColorGlitchWall = api;
})(typeof window !== 'undefined' ? window : globalThis);
