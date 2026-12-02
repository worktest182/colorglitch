'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadBrowserScripts(files) {
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Promise,
    CustomEvent: function CustomEvent(type, init) {
      this.type = type;
      this.detail = init ? init.detail : undefined;
    },
    dispatchEvent: function () {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  for (const relPath of files) {
    const absPath = path.resolve(__dirname, '..', relPath);
    const code = fs.readFileSync(absPath, 'utf8');
    vm.runInContext(code, context, { filename: relPath });
  }
  return context;
}

test('static catalog and core offline modules load without fetch or ES modules', async () => {
  const ctx = loadBrowserScripts([
    'data/final_catalog.js',
    'js/colorScience.js',
    'js/harmony.js',
    'js/simulation.js',
    'js/color-matcher.js',
    'js/orchestrator.js'
  ]);

  assert.ok(Array.isArray(ctx.window.COLORGLITCH_CATALOG), 'COLORGLITCH_CATALOG should be an array');
  assert.ok(ctx.window.COLORGLITCH_CATALOG.length > 0, 'COLORGLITCH_CATALOG should not be empty');
  assert.equal(ctx.window.ColorGlitch.catalog, ctx.window.COLORGLITCH_CATALOG);

  const csInit = await ctx.window.ColorGlitch.colorScience.init({ cacheLab: true });
  assert.equal(csInit.ok, true);
  assert.equal(csInit.result.catalogSize, ctx.window.COLORGLITCH_CATALOG.length);

  const lab = ctx.window.colorScience.toLab('#F4F0DF');
  assert.equal(lab.ok, true);
  assert.ok(lab.result.L > 90);

  const de = ctx.window.colorScience.deltaE('#F4F0DF', '#F2E0CC');
  assert.equal(de.ok, true);
  assert.ok(de.result > 0);

  const nearest = ctx.window.colorScience.findNearest('#FB8E3D', 3);
  assert.equal(nearest.ok, true);
  assert.ok(nearest.result.length >= 1);

  const variations = ctx.window.ColorGlitchHarmony.generateVariations('#F4F0DF');
  assert.equal(variations.ok, true);
  assert.ok(Array.isArray(variations.result.monochrome));
  assert.ok(Array.isArray(variations.result.harmony));
  assert.ok(Array.isArray(variations.result.contrast));

  const warmSim = ctx.window.ColorGlitchSimulation.simulate('#AABBCC', { kelvin: 2800, intensity: 1 });
  const coolSim = ctx.window.ColorGlitchSimulation.simulate('#AABBCC', { kelvin: 6000, intensity: 1 });
  assert.equal(warmSim.ok, true);
  assert.equal(coolSim.ok, true);
  assert.notEqual(warmSim.result.simulatedHex, coolSim.result.simulatedHex);

  const preset = {
    id: 'test_preset',
    title: 'Test Preset',
    category: 'Test',
    lighting: 3000,
    hexes: ['#F4F0DF', '#CBD3D2', '#61646B', '#FB8E3D']
  };
  const matched = ctx.window.ColorMatcher.mapPresetToCatalog(preset, ctx.window.COLORGLITCH_CATALOG);
  assert.equal(matched.segments.length, 4);
  assert.equal(matched.segments[0].originalId, 'VN2042');
  assert.equal(matched.segments[3].originalId, 'VN2119');
});

test('runtime files contain zero fetch(), XMLHttpRequest, ES import/export, or module script tags', () => {
  const root = path.resolve(__dirname, '..');
  const runtimeFiles = [
    'index.html',
    'script.js',
    'data/final_catalog.js',
    'js/colorScience.js',
    'js/harmony.js',
    'js/lighting.js',
    'js/simulation.js',
    'js/wall.js',
    'js/orchestrator.js',
    'js/colorPicker.js',
    'js/glitchEffect.js',
    'js/imagePalette.js',
    'js/color-matcher.js',
    'js/design_presets.js',
    'js/main.js'
  ];

  for (const rel of runtimeFiles) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.equal(/\bfetch\s*\(/.test(content), false, `Found fetch() in ${rel}`);
    assert.equal(/\bXMLHttpRequest\b/.test(content), false, `Found XMLHttpRequest in ${rel}`);
    assert.equal(/type\s*=\s*["']module["']/i.test(content), false, `Found type="module" in ${rel}`);
    assert.equal(/^\s*(import|export)\b/m.test(content), false, `Found ES import/export in ${rel}`);
  }
});

test('clicking a recommendation swatch updates segment bottom label, tooltip, and state after catalog apply', async () => {
  function makeMockElement(tagName, attrs = {}) {
    const attributes = new Map(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
    const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    const listeners = new Map();
    const children = [];

    const dataset = new Proxy({}, {
      get(_target, prop) {
        const attrKey = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
        return attributes.get(attrKey);
      },
      set(_target, prop, value) {
        const attrKey = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
        attributes.set(attrKey, String(value));
        return true;
      },
      deleteProperty(_target, prop) {
        const attrKey = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
        attributes.delete(attrKey);
        return true;
      }
    });

    const el = {
      tagName: tagName.toUpperCase(),
      style: {},
      value: attrs.value || '',
      textContent: '',
      children,
      dataset,
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        toggle: (name, force) => {
          if (force === undefined) {
            if (classes.has(name)) classes.delete(name);
            else classes.add(name);
          } else if (force) classes.add(name);
          else classes.delete(name);
        },
        contains: (name) => classes.has(name)
      },
      setAttribute: (k, v) => {
        if (k === 'class') {
          classes.clear();
          String(v).split(/\s+/).filter(Boolean).forEach((n) => classes.add(n));
        }
        attributes.set(k, String(v));
      },
      getAttribute: (k) => (attributes.has(k) ? attributes.get(k) : null),
      removeAttribute: (k) => { attributes.delete(k); },
      appendChild: (child) => {
        children.push(child);
        return child;
      },
      querySelector: (sel) => {
        if (sel === 'span') return children.find((c) => c.tagName === 'SPAN') || null;
        return null;
      },
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent: (evt) => {
        const eventObj = Object.assign({ currentTarget: el, target: el, preventDefault() {} }, evt);
        const list = listeners.get(eventObj.type) || [];
        list.forEach((fn) => fn(eventObj));
      },
      set innerHTML(val) {
        if (val === '') children.length = 0;
      },
      get innerHTML() {
        return '';
      },
      getContext: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
      closest: () => null
    };
    return el;
  }

  const seg0 = makeMockElement('button', { class: 'wall-segment active', 'data-segment': '0', 'aria-pressed': 'true' });
  const seg0Span = makeMockElement('span');
  seg0Span.textContent = 'Сегмент 1';
  seg0.appendChild(seg0Span);

  const seg1 = makeMockElement('button', { class: 'wall-segment', 'data-segment': '1', 'aria-pressed': 'false' });
  const seg1Span = makeMockElement('span');
  seg1Span.textContent = 'Сегмент 2';
  seg1.appendChild(seg1Span);

  const elementsById = {
    'color-input': makeMockElement('input'),
    'applyColorButton': makeMockElement('button'),
    'recommendationsButton': makeMockElement('button', { 'aria-expanded': 'false' }),
    'recommendationsArea': makeMockElement('div', { class: 'recommendations-area hidden' }),
    'mono-list': makeMockElement('div'),
    'harmony-list': makeMockElement('div'),
    'contrast-list': makeMockElement('div'),
    'wallColorIndicator': makeMockElement('div', { class: 'wall-tooltip hidden' }),
    'visualizerCanvas': makeMockElement('canvas')
  };

  const docListeners = new Map();
  const winListeners = new Map();

  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    Image: function Image() { return { src: '', complete: false, naturalWidth: 0, naturalHeight: 0 }; },
    CustomEvent: function CustomEvent(type, init) {
      this.type = type;
      this.detail = init ? init.detail : undefined;
    },
    dispatchEvent: (evt) => {
      const list = winListeners.get(evt.type) || [];
      list.forEach((fn) => fn(evt));
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    document: {
      readyState: 'loading',
      fullscreenEnabled: false,
      getElementById: (id) => elementsById[id] || null,
      querySelector: (sel) => {
        if (sel === '.wall-panel') return makeMockElement('section', { class: 'wall-panel' });
        if (sel === '.wall-segments-container') return makeMockElement('div', { class: 'wall-segments-container' });
        const segMatch = sel.match(/\[data-segment="(\d+)"\]/);
        if (segMatch) return segMatch[1] === '0' ? seg0 : (segMatch[1] === '1' ? seg1 : null);
        return null;
      },
      querySelectorAll: (sel) => {
        if (sel === '.wall-segment') return [seg0, seg1];
        return [];
      },
      createElement: (tag) => makeMockElement(tag),
      addEventListener: (type, fn) => {
        if (!docListeners.has(type)) docListeners.set(type, []);
        docListeners.get(type).push(fn);
      },
      dispatchEvent: (evt) => {
        const list = docListeners.get(evt.type) || [];
        list.forEach((fn) => fn(evt));
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  const root = path.resolve(__dirname, '..');
  const orderedScripts = [
    'data/final_catalog.js',
    'js/colorScience.js',
    'js/harmony.js',
    'js/lighting.js',
    'js/simulation.js',
    'js/wall.js',
    'js/orchestrator.js',
    'js/colorPicker.js',
    'js/glitchEffect.js',
    'script.js'
  ];

  for (const relPath of orderedScripts) {
    const code = fs.readFileSync(path.join(root, relPath), 'utf8');
    vm.runInContext(code, ctx, { filename: relPath });
  }

  // Trigger DOMContentLoaded
  (docListeners.get('DOMContentLoaded') || []).forEach((fn) => fn());
  await new Promise((r) => setTimeout(r, 20));

  // Step 1: Apply catalog color VN2119 to segment 0
  elementsById['color-input'].value = 'VN2119';
  elementsById['applyColorButton'].dispatchEvent({ type: 'click' });

  assert.equal(seg0.getAttribute('data-original-id'), 'VN2119');
  assert.equal(seg0Span.textContent, 'VN2119');

  // Step 2: Emit harmony recommendations containing both original_id and name-only entries
  sandbox.dispatchEvent(new sandbox.CustomEvent('colorGlitchHarmonyGenerated', {
    detail: {
      monochrome: [{ id: 'dufa_vision_2.0_VN2516', original_id: 'VN2516', name: '', hex: '#D9E1D7', source: 'Dufa_vision_2.0' }],
      harmony: [{ id: 'custom_warm_clay', original_id: '', name: 'Warm Clay', hex: '#C8A98E', source: 'Custom' }],
      contrast: []
    }
  }));

  assert.equal(elementsById['mono-list'].children.length, 1);
  assert.equal(elementsById['harmony-list'].children.length, 1);

  // Step 3: Click monochrome swatch VN2516
  elementsById['mono-list'].children[0].dispatchEvent({ type: 'click' });
  assert.equal(seg0.getAttribute('data-original-id'), 'VN2516');
  assert.equal(seg0.dataset.appliedColorId, 'VN2516');
  assert.equal(seg0Span.textContent, 'VN2516');
  assert.equal(ctx.window.ColorGlitchMain.segmentState['0'].appliedHex, '#D9E1D7');

  // Verify hover tooltip updates to VN2516
  seg0.dispatchEvent({ type: 'mouseenter' });
  assert.equal(elementsById['wallColorIndicator'].textContent, 'Сегмент 1: VN2516');

  // Step 4: Click name-only harmony swatch 'Warm Clay'
  elementsById['harmony-list'].children[0].dispatchEvent({ type: 'click' });
  assert.equal(seg0.getAttribute('data-original-id'), 'Warm Clay');
  assert.equal(seg0Span.textContent, 'Warm Clay');
  assert.equal(ctx.window.ColorGlitchMain.segmentState['0'].appliedHex, '#C8A98E');

  // Step 5: Applying another catalog color clears stale recommendation metadata
  elementsById['color-input'].value = 'VN2042';
  elementsById['applyColorButton'].dispatchEvent({ type: 'click' });
  assert.equal(seg0.getAttribute('data-original-id'), 'VN2042');
  assert.equal(seg0Span.textContent, 'VN2042');
  assert.equal(ctx.window.ColorGlitchMain.segmentState['0'].appliedHex, null);
});

