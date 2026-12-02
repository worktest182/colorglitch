// orchestrator.js
console.log("ORCHESTRATOR API EXECUTED");

(function (global) {
  'use strict';

  var ns = global.ColorGlitch = global.ColorGlitch || {};

  // Подвязываем актуальные модули
  const state = { colorScience: null, harmony: null, lighting: null, viewMode: 'schematic' };
  const ok = (result) => ({ ok: true, result });
  const fail = (message) => ({ ok: false, errors: [message] });

  // Строгий контроль формата для движка
  function isHex(hex) {
    return typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/i.test(hex);
  }

  function init({ colorScience, harmony, lighting } = {}) {
    if (!colorScience || !harmony || !lighting) return fail('Отсутствуют необходимые модули');
    state.colorScience = colorScience;
    state.harmony = harmony;
    state.lighting = lighting;
    return { ok: true };
  }

  // Управление режимом отображения (Схема / Фото)
  function setViewMode(mode) {
    if (mode !== 'schematic' && mode !== 'photo') return fail('Неизвестный режим отображения');
    state.viewMode = mode;

    const wall = ns.Wall || global.ColorGlitchWall;
    if (wall && typeof wall.render === 'function') {
      wall.render();
    }
    return ok({ viewMode: state.viewMode });
  }

  function getViewMode() {
    return state.viewMode;
  }

  // Программный вызов генерации дизайнерских палитр
  function recommendAccent(hex) {
    if (!isHex(hex)) return fail('Ошибка: Движок принимает только HEX значения (напр. #AABBCC)');

    if (state.harmony && typeof state.harmony.generateVariations === 'function') {
      state.harmony.generateVariations(hex);
      return ok({ message: "Интерьерные палитры успешно пересчитаны", baseHex: hex });
    }
    return fail('Модуль Harmony не готов');
  }

  // Прямой поиск ближайших красок по всем загруженным каталогам
  function findSimilar(hex, k = 5) {
    if (!isHex(hex)) return fail('Ошибка: Движок принимает только HEX значения');
    if (!state.colorScience) return fail('Каталог красок (colorScience) не загружен');

    return state.colorScience.findNearest(hex, k);
  }

  // Программное переключение температуры света в Кельвинах
  function simulateLighting(kelvin) {
    if (typeof kelvin !== 'number') return fail('Кельвины должны быть числом');
    if (state.lighting && typeof state.lighting.sync === 'function') {
      state.lighting.sync({ lighting: kelvin > 4500 ? 'cool' : 'warm', intensity: kelvin });
      return ok({ message: "Освещение обновлено", kelvin: kelvin });
    }
    return fail('Модуль освещения не готов');
  }

  const api = { init, recommendAccent, findSimilar, simulateLighting, setViewMode, getViewMode };

  // Автоматическая подвязка при загрузке страницы
  function autoInit() {
    const cs = ns.colorScience || global.colorScience;
    const harmony = ns.Harmony || global.ColorGlitchHarmony;
    const lighting = ns.Lighting || global.ColorGlitchLighting;

    if (!cs || !harmony || !lighting) {
      console.warn("Orchestrator API: Ожидание загрузки модулей...");
      return;
    }
    init({
      colorScience: cs,
      harmony: harmony,
      lighting: lighting
    });

    // Авто-подписка на кнопки тумблера режимов
    var modeButtons = document.querySelectorAll('.mode-btn');
    modeButtons.forEach(function (btn) {
      if (btn.dataset.modeBound === 'true') return;
      btn.dataset.modeBound = 'true';
      btn.addEventListener('click', function (e) {
        const mode = e.currentTarget.dataset.mode;
        if (!mode) return;

        document.querySelectorAll('.mode-btn').forEach(function (b) {
          var isMatch = b === e.currentTarget;
          b.classList.toggle('active', isMatch);
          b.setAttribute('aria-pressed', String(isMatch));
        });

        setViewMode(mode);
      });
    });

    console.log("Orchestrator API успешно инициализирован. Доступен глобально как window.ColorGlitchOrchestrator");
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoInit);
    } else {
      setTimeout(autoInit, 100);
    }
  }

  ns.Orchestrator = api;
  global.ColorGlitchOrchestrator = api;
})(typeof window !== 'undefined' ? window : globalThis);
