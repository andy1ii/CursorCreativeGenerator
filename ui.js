// --- ui.js : Handles global interface, variables, scaling and exporting ---

window.currentMode = 'linework'; 
window.currentMeshStyle = 'Style 1'; 
window.meshGridSizeCache = 15; // Safely stores resolution to prevent NaN crashes
let exportScaleVal = 1;
let exportFmtVal = 'png';
let exportRatioVal = 'screen';

const dummyPresets = [
  { label: 'Style 1', value: 'Style 1' },
  { label: 'Style 2', value: 'Style 2' },
  { label: 'Style 3', value: 'Style 3' },
  { label: 'Style 4', value: 'Style 4' },
  { label: 'Style 5', value: 'Style 5' }
];
const dummyPresetFn = (v) => { /* Ignored for now */ };

// Dynamic UI Configs
const toolbarConfigs = {
  cube: {
    dyn1: {
      type: 'select', label: "Circle Size", items: [{ label: 'Small', value: 10 }, { label: 'Medium', value: 20 }, { label: 'Large', value: 40 }], val: 10,
      onChange: (v) => { try{ cubeGridSpacing = parseFloat(v); }catch(e){} }
    },
    dyn2: {
      type: 'slider', label: "Density", min: 0.6, max: 1.4, step: 0.1, val: 1.4, 
      onChange: (v) => { try{ densityBoost = parseFloat(v); }catch(e){} }
    },
    dyn3: {
      type: 'slider', label: "Fluidity Fade", min: 0.0, max: 1.0, step: 0.05, val: 0.0, 
      onChange: (v) => { try{ cubeFluidityFade = parseFloat(v); }catch(e){} }
    },
    dynPreset: { 
      type: 'select', label: "Preset", items: dummyPresets.slice(0, 3), val: 'Style 1', 
      onChange: (v) => { 
        window.currentCubeStyle = v; 
        
        let newSize = (v === 'Style 2') ? 40 : 10; 
        
        cubeGridSpacing = newSize;
        toolbarConfigs.cube.dyn1.val = newSize;
        
        if (document.getElementById('select-dyn1')) {
          applyDropdown('select-dyn1', toolbarConfigs.cube.dyn1.items, newSize, (newVal) => {
            toolbarConfigs.cube.dyn1.val = newVal;
            toolbarConfigs.cube.dyn1.onChange(newVal);
          });
        }

        triggerCanvasUpdate(); 
      } 
    }
  },
  linework: {
    dyn1: { 
      type: 'slider', label: "Grid Scale", min: 10, max: 60, step: 1, val: 25, 
      onChange: (v) => { try { lineworkGridSize = parseFloat(v); _lwPendingBuild = true; } catch(e){} } 
    },
    dyn2: { 
      type: 'slider', label: "Line Density", min: 0.2, max: 1.0, step: 0.1, val: 1.0, 
      onChange: (v) => { try { lineworkDensity = parseFloat(v); _lwPendingBuild = true; } catch(e){} } 
    },
    dyn3: {
      type: 'select', label: "Line Stroke",
      items: [
        { label: 'Thin', value: 0.2 },
        { label: 'Regular', value: 0.6 },
        { label: 'Thick', value: 1.5 }
      ],
      val: 0.6,
      onChange: (v) => {
        try {
          lineworkLineWeight = parseFloat(v);
          triggerCanvasUpdate();
        } catch(e) {}
      }
    },
    dynPreset: {
      type: 'select', label: 'Preset',
      items: [
        { label: 'Style 1', value: 'Style 1' },
        { label: 'Style 2', value: 'Style 2' }
      ],
      val: 'Style 1',
      onChange: (v) => {
        try {
          window.currentLineworkStyle = v;
          if (v === 'Style 1') {
            lineworkGridSize = 25;
            lineworkDensity = 1.0;
            lineworkLineWeight = 0.6;
          } else {
            lineworkGridSize = 25;
            lineworkDensity = 0.6;
            lineworkLineWeight = 1.5;
          }
          
          toolbarConfigs.linework.dyn1.val = lineworkGridSize;
          toolbarConfigs.linework.dyn2.val = lineworkDensity;
          toolbarConfigs.linework.dyn3.val = lineworkLineWeight;
          
          updateToolbar('linework');
          _lwPendingBuild = true;
          triggerCanvasUpdate();
        } catch (e) {}
      }
    }
  },
  mesh: {
    dyn1: { 
      type: 'text', 
      label: "Text & Symbols", 
      val: typeof window.meshText !== 'undefined' ? window.meshText : " ,  , ., -, :, ;, =, +, <, >, /, \\, (), {}, [], 0, 1, =>, &&, ||, #, @", 
      onChange: (v) => { 
        try { window.meshText = v; } catch(e){} 
      } 
    },
    dyn2: { 
      type: 'select', 
      label: "Grid Resolution", 
      items: [{ label: 'Fine', value: 15 }, { label: 'Standard', value: 30 }, { label: 'Coarse', value: 60 }], 
      val: 15, 
      onChange: (v) => { 
          try { 
              let parsed = parseFloat(v);
              if (!isNaN(parsed)) {
                  meshGridSize = parsed; 
                  window.meshGridSizeCache = parsed;
              }
          } catch(e){}
          triggerCanvasUpdate();
      } 
    },
    dyn3: { type: 'slider', label: "Fluidity Fade", min: 0.0, max: 1.0, step: 0.05, val: 0.0, onChange: (v) => { try{ meshFluidityFade = parseFloat(v); }catch(e){} } },
    dynPreset: { 
      type: 'select', 
      label: "Preset", 
      items: dummyPresets, 
      val: 'Style 1', 
      onChange: (v) => {
        window.currentMeshStyle = v;
        updateToolbar('mesh');
        triggerCanvasUpdate();
      } 
    }
  },
  shader: {
    dyn1: {
      type: 'select',
      label: 'Brick Size',
      items: [
        { label: 'Small', value: 0.45 },
        { label: 'Medium', value: 1.0 },
        { label: 'Large', value: 1.75 }
      ],
      val: 1.75,
      onChange: (v) => {
        try {
          const next = parseFloat(v);
          if (
            typeof shaderBrickScale === 'number' &&
            !isNaN(next) &&
            Math.abs(shaderBrickScale - next) < 1e-5
          ) {
            return;
          }
          shaderBrickScale = next;
          if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0;
          _lastShaderWidth = 0;
          _shaderBuildPending = true;
        } catch (e) {}
      }
    },
    dyn2: { type: 'slider', label: "Extrusion Depth", min: 0.1, max: 2.0, step: 0.1, val: 1.5, onChange: (v) => { try { shaderExtrusion = parseFloat(v); if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0; _lastShaderWidth = 0; _shaderBuildPending = true; } catch(e){} } },
    dyn3: { type: 'slider', label: "Fluidity Fade", min: 0.0, max: 1.0, step: 0.05, val: 0.0, onChange: (v) => { try { shaderFluidityFade = parseFloat(v); if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0; _lastShaderWidth = 0; _shaderBuildPending = true; } catch(e){} } },
    dyn4: { type: 'slider', label: "Sparsity", min: 0.0, max: 0.95, step: 0.05, val: 0.0, onChange: (v) => { try { shaderSparsity = parseFloat(v); if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0; _lastShaderWidth = 0; _shaderBuildPending = true; } catch(e){} } }, 
    dynPreset: {
      type: 'select',
      label: 'Preset',
      items: [{ label: 'Style 1', value: 'Style 1' }, { label: 'Style 2', value: 'Style 2' }],
      val: 'Style 1',
      onChange: (v) => {
        try {
          window.currentShaderStyle = v;
          const newBrick = v === 'Style 2' ? 0.45 : 1.75;
          shaderBrickScale = newBrick;
          toolbarConfigs.shader.dyn1.val = newBrick;
          if (document.getElementById('select-dyn1')) {
            applyDropdown('select-dyn1', toolbarConfigs.shader.dyn1.items, newBrick, (newVal) => {
              toolbarConfigs.shader.dyn1.val = newVal;
              toolbarConfigs.shader.dyn1.onChange(newVal);
            });
          }
          if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0;
          _lastShaderWidth = 0;
          _shaderBuildPending = true;
          triggerCanvasUpdate();
        } catch (e) {}
      }
    }
  },
  shaders: {
    dyn1: {
      type: 'slider',
      label: 'Focal depth',
      min: 0,
      max: 1,
      step: 0.02,
      val: 0.18,
      onChange: (v) => {
        try {
          dofFocusDepth = parseFloat(v);
        } catch (e) {}
      }
    },
    dyn2: {
      type: 'slider',
      label: 'Blur strength',
      min: 0.15,
      max: 3.5,
      step: 0.05,
      val: 1.45,
      onChange: (v) => {
        try {
          dofBlurStrength = parseFloat(v);
        } catch (e) {}
      }
    },
    dyn3: {
      type: 'slider',
      label: 'Luma depth mix',
      min: 0,
      max: 1,
      step: 0.02,
      val: 0.62,
      onChange: (v) => {
        try {
          dofDepthMix = parseFloat(v);
        } catch (e) {}
      }
    },
    dyn4: {
      type: 'slider',
      label: 'Bokeh boost',
      min: 0,
      max: 1,
      step: 0.05,
      val: 0.5,
      onChange: (v) => {
        try {
          dofBokehBoost = parseFloat(v);
        } catch (e) {}
      }
    },
    dynPreset: {
      type: 'select',
      label: 'Preset',
      items: [
        { label: 'Style 1', value: 'Style 1' },
        { label: 'Style 2', value: 'Style 2' }
      ],
      val: 'Style 1',
      onChange: (v) => {
        try {
          window.currentShadersStyle = v;
          if (v === 'Style 1') {
            dofFocusDepth = 0.18;
            dofBlurStrength = 1.45;
            dofDepthMix = 0.62;
            dofBokehBoost = 0.5;
          } else {
            dofFocusDepth = 0.4;
            dofBlurStrength = 1.2;
            dofDepthMix = 0.38;
            dofBokehBoost = 0.35;
          }
          toolbarConfigs.shaders.dyn1.val = dofFocusDepth;
          toolbarConfigs.shaders.dyn2.val = dofBlurStrength;
          toolbarConfigs.shaders.dyn3.val = dofDepthMix;
          toolbarConfigs.shaders.dyn4.val = dofBokehBoost;
          updateToolbar('shaders');
          triggerCanvasUpdate();
        } catch (e) {}
      }
    }
  },
  flow: {
    dyn1: { type: 'select', label: "Hatch Precision", items: [{ label: 'Fine', value: 0.001 }, { label: 'Medium', value: 0.0022 }, { label: 'Coarse', value: 0.005 }], val: 0.001, onChange: (v) => { try{ flowCurveScale = parseFloat(v); compilePlotterTopology(); }catch(e){} } },
    dyn2: { type: 'slider', label: "Line Thickness", min: 0.5, max: 3.0, step: 0.1, val: 1.2, onChange: (v) => { try{ flowLineWeight = parseFloat(v); compilePlotterTopology(); }catch(e){} } },
    dyn3: { type: 'slider', label: "Fluidity Fade", min: 0.0, max: 1.0, step: 0.05, val: 0.0, onChange: (v) => { try{ flowFluidityFade = parseFloat(v); compilePlotterTopology(); }catch(e){} } },
    dynPreset: { 
      type: 'select', 
      label: "Preset", 
      items: [
        { label: 'Style 1', value: 'Style 1' },
        { label: 'Style 2', value: 'Style 2' }
      ], 
      val: 'Style 1', 
      onChange: (v) => { 
        window.currentFlowStyle = v; 
        if (typeof compilePlotterTopology === 'function') {
            compilePlotterTopology();
        }
        triggerCanvasUpdate(); 
      } 
    }
  }
};

/**
 * Measure toolbar height for every mode once (while hidden) and lock it. Otherwise
 * switching to a taller mode (e.g. shader’s 4th slider) grows _lockedMaxHeight and
 * the scale keeps changing — that reads as a glitch.
 */
function bootstrapToolbarMaxHeight() {
  const container = document.getElementById('ui-container');
  if (!container) return;

  const prevVisibility = container.style.visibility;
  container.style.visibility = 'hidden';
  window.__suppressCanvasForToolbarMeasure = true;

  const savedMode = window.currentMode;
  const savedMeshStyle = window.currentMeshStyle;
  let maxH = 0;
  const modes = ['cube', 'mesh', 'shader', 'shaders', 'flow', 'linework'];

  try {
    // noprotect
    for (const mode of modes) {
      window.currentMode = mode;
      if (mode === 'mesh') window.currentMeshStyle = 'Style 1';
      updateToolbar(mode);
      renderColorUI();
      container.style.transform = 'none';
      maxH = Math.max(maxH, container.scrollHeight);
    }

    window.currentMode = savedMode;
    window.currentMeshStyle = savedMeshStyle;
    window._lockedMaxHeight = maxH;
    window.__suppressCanvasForToolbarMeasure = false;

    updateToolbar(savedMode);
    renderColorUI();
  } catch (e) {
    console.warn('bootstrapToolbarMaxHeight', e);
    window._lockedMaxHeight = maxH > 0 ? maxH : window._lockedMaxHeight || 400;
    window.__suppressCanvasForToolbarMeasure = false;
    try {
      updateToolbar(savedMode);
      renderColorUI();
    } catch (e2) {
      console.warn('updateToolbar after bootstrap error', e2);
    }
  } finally {
    container.style.visibility = prevVisibility;
  }
}

window.fitToolbarToScreen = function() {
  const container = document.getElementById('ui-container');
  if (!container) return;

  const h = window._lockedMaxHeight;
  if (!h || h <= 0) return;

  const topGap = 20;
  const bottomGap = 40;
  const availableHeight = window.innerHeight - topGap - bottomGap;

  let scale = 1;
  if (h > availableHeight) {
    scale = availableHeight / h;
  }

  const prev = container.dataset.appliedToolbarScale;
  const scaleStr = String(scale);
  if (prev === scaleStr) return;
  container.dataset.appliedToolbarScale = scaleStr;
  container.style.transform = `scale(${scale})`;
};

function triggerCanvasUpdate() {
  if (window.__suppressCanvasForToolbarMeasure) return;
  if (typeof constrain !== 'function') return; 
  if (typeof clear === 'function') clear();
  if (window.currentMode === 'cube' && typeof generateQuadtreePattern === 'function') generateQuadtreePattern();
  if (window.currentMode === 'flow' && typeof compilePlotterTopology === 'function') compilePlotterTopology();
  if (window.currentMode === 'mesh') { try { if (typeof setupMesh === 'function') setupMesh(); if (typeof processMeshMask === 'function') processMeshMask(); } catch(e){} }
  if (typeof draw === 'function') draw();
}

function getBrandPalette() {
  if (typeof window.getBrandPaletteHexCatalog === 'function') {
    return window.getBrandPaletteHexCatalog();
  }
  const colors = [];
  const pushHex = (val) => {
    if (typeof val === 'string' && /^#([0-9A-F]{3}){1,2}$/i.test(val)) colors.push(val.toUpperCase());
  };
  const scanObject = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const cKey in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, cKey)) continue;
      const val = obj[cKey];
      if (typeof val === 'string') pushHex(val);
      else if (val && typeof val === 'object' && typeof val.paper === 'string') {
        pushHex(val.paper);
        pushHex(val.ink);
      } else if (Array.isArray(val)) {
        val.forEach(pushHex);
      }
    }
  };
  if (typeof BRAND_NEUTRAL !== 'undefined') scanObject(BRAND_NEUTRAL);
  if (typeof BRAND_EXTENDED !== 'undefined') scanObject(BRAND_EXTENDED);
  if (typeof BRAND_RASTER_NEUTRAL !== 'undefined') scanObject(BRAND_RASTER_NEUTRAL);
  if (typeof BRAND_KINETIC_SYNTAX !== 'undefined') scanObject(BRAND_KINETIC_SYNTAX);
  if (typeof BRAND_ORANGE === 'string') pushHex(BRAND_ORANGE);
  if (colors.length === 0) {
    return ['#000000', '#121211', '#F44E00', '#F7F6F2', '#FFFFFF', '#2268FF', '#2C9F28', '#31A8BF', '#8C89E7', '#916031', '#A88D02', '#EC77BF', '#FF7433'];
  }
  return [...new Set(colors)];
}

window.updateGlobalColor = function(type, index, hex) {
    const mode = window.currentMode;
    window.__rasterCubeUserCustomPaint = true; 

    try {
        if (mode === 'cube') {
            if (type === 'bg') { try { bgColor = hex; } catch(e){} }
            if (type === 'fg') {
               if(index === 0) { try { lineColor = hex; } catch(e){} }
               if(index === 1) { try { fillColor = hex; } catch(e){} }
               if(index === 2) { try { accentColor = hex; } catch(e){} }
               if(index === 3) { try { innerColor = hex; } catch(e){} } 
            }
        } else if (mode === 'linework') {
            if (type === 'bg') { try { bgColor = hex; } catch(e){} }
            if (type === 'fg') {
               if(index === 0) { try { lineColor = hex; } catch(e){} }
               if(index === 1) { try { window.lineworkAccentColor = hex; } catch(e){} }
            }
        } else if (mode === 'shader') {
            if (type === 'bg') { try { shaderBgColor = hex; } catch(e){} }
            if (type === 'fg') {
               if(index === 0) { try { shaderBaseColor = hex; } catch(e){} }
               if(index === 1) { try { shaderAccentColor = hex; } catch(e){} }
               if(index === 2) { try { shaderAccentColor2 = hex; } catch(e){} }
            }
        } else if (mode === 'shaders') {
            if (type === 'bg') { try { dofBgColor = hex; } catch(e){} }
            if (type === 'fg') {
              if (index === 0) { try { dofBokehTint = hex; } catch(e){} }
              if (index === 1) { try { dofFocusTint = hex; } catch(e){} }
              if (index === 2) { try { dofVignetteTint = hex; } catch(e){} }
            }
        } else if (mode === 'flow') {
            if (type === 'bg') { try { flowBgColor = hex; } catch(e){} }
            if (type === 'fg') {
              if (index === 0) { try { flowColor1 = hex; } catch(e){} }
              if (index === 1) { try { flowColor2 = hex; } catch(e){} }
            }
        } else if (mode === 'mesh') {
            if (type === 'bg') { try { meshBgColor = hex; } catch(e){} }
            if (type === 'fg') { try { window.artColors = window.artColors || []; window.artColors[index] = hex; } catch(e){} }
        }
    } catch(e) {}

    const labelSpan = document.getElementById(`swatch-label-${type}-${index}`);
    if (labelSpan) labelSpan.innerText = hex.toUpperCase().replace('#', '');
    const swatch = document.getElementById(`swatch-color-${type}-${index}`);
    if(swatch) { swatch.style.background = hex; }
    triggerCanvasUpdate();
}

window.openCustomColorPicker = function(e, type, index, currentHex) {
  e.stopPropagation();
  closeAllDropdowns();

  let picker = document.getElementById('custom-color-picker');
  if (!picker) {
    picker = document.createElement('div');
    picker.id = 'custom-color-picker';
    picker.style.position = 'absolute';
    picker.style.top = 'calc(100% + 4px)';
    picker.style.left = '0px';
    picker.style.zIndex = '9999';
    picker.addEventListener('click', (ev) => ev.stopPropagation());
  }

  e.currentTarget.appendChild(picker);
  picker.style.display = '';

  const parentPanel = e.currentTarget.closest('.ui-panel');
  if (parentPanel) parentPanel.style.zIndex = '999';

  const palette = getBrandPalette();
  let gridHTML = '<div class="custom-picker-grid">';
  palette.forEach(hex => {
    gridHTML += `<div 
        class="custom-picker-swatch"
        style="background: ${hex};"
        onclick="window.updateGlobalColor('${type}', ${index}, '${hex}'); closeAllDropdowns();"
        title="${hex}"
    ></div>`;
  });
  gridHTML += '</div>';

  let hexValue = currentHex.replace('#', '');
  let hexInputHTML = `
    <div class="custom-picker-footer">
      <div id="custom-picker-preview" class="custom-picker-preview" style="background: ${currentHex};"></div>
      <span class="custom-picker-hex-prefix">#</span>
      <input type="text" class="custom-picker-input" value="${hexValue}" maxlength="6"
          oninput="
            let val = this.value.replace(/[^0-9A-Fa-f]/g, '');
            this.value = val;
            if(val.length === 6 || val.length === 3) {
              window.updateGlobalColor('${type}', ${index}, '#' + val);
              document.getElementById('custom-picker-preview').style.background = '#' + val;
            }
          "
      >
    </div>
  `; 

  picker.innerHTML = gridHTML + hexInputHTML;
};

function renderColorUI() {
  let bg = '#000000';
  let fgColors = [];
  const mode = window.currentMode;
  
  try {
    if (mode === 'cube') {
      bg = typeof bgColor !== 'undefined' ? bgColor : '#121211';
      fgColors = [
        typeof lineColor !== 'undefined' ? lineColor : '#000000',
        typeof fillColor !== 'undefined' ? fillColor : '#F44E00',
        typeof accentColor !== 'undefined' ? accentColor : '#F44E00',
        typeof innerColor !== 'undefined' ? innerColor : '#FFFFFF'
      ];
    } else if (mode === 'linework') {
      bg = typeof bgColor !== 'undefined' ? bgColor : '#F7F6F2';
      fgColors = [
        typeof lineColor !== 'undefined' ? lineColor : '#916031',
        typeof window.lineworkAccentColor !== 'undefined' ? window.lineworkAccentColor : '#2268FF'
      ];
    } else if (mode === 'mesh') {
      bg = typeof meshBgColor !== 'undefined' ? meshBgColor : '#121211';
      let defaultMeshColors = ['#2268FF', '#2C9F28', '#31A8BF', '#8C89E7'];
      fgColors = [];
      for(let i=0; i<4; i++) {
         fgColors.push((window.artColors && window.artColors[i]) ? window.artColors[i] : defaultMeshColors[i]);
      }
    } else if (mode === 'shader') {
      bg = typeof shaderBgColor !== 'undefined' ? shaderBgColor : '#F7F6F2';
      // Swatch 1–2: voxel fill mix; swatch 3: edge stroke (see geometry.js shaderBrickFaceRgb / drawShader).
      fgColors = [
        typeof shaderBaseColor !== 'undefined' ? shaderBaseColor : '#FFFFFF',
        typeof shaderAccentColor !== 'undefined' ? shaderAccentColor : '#8C89E7',
        typeof shaderAccentColor2 !== 'undefined' ? shaderAccentColor2 : '#121211'
      ];
    } else if (mode === 'shaders') {
      bg = typeof dofBgColor !== 'undefined' ? dofBgColor : '#F7F6F2';
      fgColors = [
        typeof dofBokehTint !== 'undefined' ? dofBokehTint : '#FFFFFF',
        typeof dofFocusTint !== 'undefined' ? dofFocusTint : '#121211',
        typeof dofVignetteTint !== 'undefined' ? dofVignetteTint : '#000000'
      ];
    } else if (mode === 'flow') {
      bg = typeof flowBgColor !== 'undefined' ? flowBgColor : '#F7F6F2';
      fgColors = [
        typeof flowColor1 !== 'undefined' ? flowColor1 : '#2268FF',
        typeof flowColor2 !== 'undefined' ? flowColor2 : '#2C9F28'
      ];
    }
  } catch (e) {}

  const createSwatchHTML = (hex, type, index) => {
    let h = (hex || '#000000').toUpperCase();
    if(!h.startsWith('#')) h = '#' + h;
    return `
      <div class="color-row" onclick="window.openCustomColorPicker(event, '${type}', ${index}, '${h}')">
        <div class="color-left">
          <span class="swatch" id="swatch-color-${type}-${index}" style="background:${h};"></span>
          <span id="swatch-label-${type}-${index}">${h.replace('#','')}</span>
        </div>
        <span class="pct">100%</span>
      </div>
    `; 
  };

  const swatchesContainer = document.getElementById('ui-color-swatches');
  const bgContainer = document.getElementById('ui-bg-swatch');

  if (swatchesContainer) { 
      swatchesContainer.innerHTML = fgColors.map((c, i) => createSwatchHTML(c, 'fg', i)).join(''); 
      // OVERRIDE CSS: Allow the container to shrink if there are fewer colors
      swatchesContainer.style.minHeight = 'auto'; 
  }
  if (bgContainer) { bgContainer.innerHTML = createSwatchHTML(bg, 'bg', 0); }
}

function closeAllDropdowns() {
  document.querySelectorAll('.select-items').forEach(item => item.classList.add('select-hide'));
  document.querySelectorAll('.select-selected').forEach(btn => btn.classList.remove('active'));
  const picker = document.getElementById('custom-color-picker');
  if (picker) picker.style.display = 'none';
  
  document.querySelectorAll('.ui-panel').forEach(panel => {
      panel.style.zIndex = '';
  });
}

function applyDropdown(selectId, items, defaultVal, callback) {
  const select = document.getElementById(selectId);
  if(!select) return;
  let btn = select.querySelector('.select-selected');
  let dropdown = select.querySelector('.select-items');
  if(!btn || !dropdown) return;
  
  const newBtn = btn.cloneNode(true);
  btn.replaceWith(newBtn);
  btn = newBtn;
  
  btn.addEventListener('click', function(e) {
    e.stopPropagation();
    const isOpening = dropdown.classList.contains('select-hide');
    closeAllDropdowns();
    if (isOpening) {
      btn.classList.add('active');
      dropdown.classList.remove('select-hide');
      dropdown.style.position = 'absolute';
      dropdown.style.top = 'calc(100% + 4px)'; 
      dropdown.style.left = '0px';
      dropdown.style.width = '100%';

      const parentPanel = select.closest('.ui-panel');
      if (parentPanel) parentPanel.style.zIndex = '999';
    }
  });

  dropdown.innerHTML = '';
  items.forEach(item => {
    const div = document.createElement('div');
    div.innerText = item.label;
    div.addEventListener('click', function(e) {
      e.stopPropagation();
      btn.innerText = item.label;
      btn.dataset.value = item.value;
      callback(item.value);
      dropdown.classList.add('select-hide');
      btn.classList.remove('active');
      
      const parentPanel = select.closest('.ui-panel');
      if (parentPanel) parentPanel.style.zIndex = '';
      
      triggerCanvasUpdate();
    });
    dropdown.appendChild(div);
  });
  
  const defItem = items.find(i => i.value == defaultVal) || items[0];
  if (defItem) {
    btn.innerText = defItem.label;
    btn.dataset.value = defItem.value;
  }
}

function applyCustomSlider(slotId, cfg) {
  const container = document.getElementById('slider-container-' + slotId);
  if(!container) return;

  const newSliderEl = container.querySelector('.custom-slider').cloneNode(true);
  container.querySelector('.custom-slider').replaceWith(newSliderEl);

  const track = newSliderEl.querySelector('.custom-slider-track');
  const fill = newSliderEl.querySelector('.custom-slider-fill');
  const thumb = newSliderEl.querySelector('.custom-slider-thumb');
  const valDisplay = document.getElementById('val-' + slotId);

  let isDragging = false;
  const min = cfg.min;
  const max = cfg.max;
  const step = cfg.step || 0.1;

  function updateUI(val) {
    const pct = (val - min) / (max - min);
    fill.style.width = `calc(${pct * 100}% - ${pct * 14}px + 7px)`;
    thumb.style.left = `calc(${pct * 100}% - ${pct * 14}px)`;
    if (valDisplay) valDisplay.innerText = Number(val).toFixed(step < 1 ? 2 : 0);
  }

  function calculateValue(clientX) {
    const rect = track.getBoundingClientRect();
    let pct = (clientX - (rect.left + 7)) / (rect.width - 14);
    pct = Math.max(0, Math.min(1, pct));
    let rawVal = min + pct * (max - min);
    let snappedVal = Math.round(rawVal / step) * step;
    return Math.max(min, Math.min(max, snappedVal));
  }

  function onMove(e) {
    if (!isDragging) return;
    e.preventDefault(); 
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const v = calculateValue(clientX);
    updateUI(v);
    cfg.val = v;
    cfg.onChange(v);
    triggerCanvasUpdate();
  }

  function onUp() {
    isDragging = false;
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onUp);
  }

  newSliderEl.addEventListener('mousedown', (e) => {
    isDragging = true;
    const v = calculateValue(e.clientX);
    updateUI(v);
    cfg.val = v;
    cfg.onChange(v);
    triggerCanvasUpdate();
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  newSliderEl.addEventListener('touchstart', (e) => {
    isDragging = true;
    const v = calculateValue(e.touches[0].clientX);
    updateUI(v);
    cfg.val = v;
    cfg.onChange(v);
    triggerCanvasUpdate();
    document.addEventListener('touchmove', onMove, {passive: false});
    document.addEventListener('touchend', onUp);
  }, {passive: true});

  updateUI(cfg.val);
  cfg.onChange(cfg.val); 
}

function updateToolbar(mode) {
  // Dynamically inject a 4th setting slot if it hasn't been created yet
  if (!document.getElementById('control-group-dyn4')) {
    const dyn3 = document.getElementById('control-group-dyn3');
    const preset = document.getElementById('control-group-dyn-preset');
    if (dyn3 && preset) {
      const dyn4 = dyn3.cloneNode(true);
      dyn4.id = 'control-group-dyn4';
      dyn4.querySelector('#label-dyn3').id = 'label-dyn4';
      dyn4.querySelector('#select-dyn3').id = 'select-dyn4';
      dyn4.querySelector('#slider-container-dyn3').id = 'slider-container-dyn4';
      preset.parentNode.insertBefore(dyn4, preset);
    }
  }

  const cfg = toolbarConfigs[mode];
  if(!cfg) return;
  
  const slots = ['dyn1', 'dyn2', 'dyn3', 'dyn4', 'dynPreset'];
  
  slots.forEach(slot => {
    const DOM_ID_SUFFIX = slot === 'dynPreset' ? 'dyn-preset' : slot;
    const group = document.getElementById('control-group-' + DOM_ID_SUFFIX);
    const label = document.getElementById('label-' + DOM_ID_SUFFIX);
    const selectContainer = document.getElementById('select-' + DOM_ID_SUFFIX);
    const sliderContainer = document.getElementById('slider-container-' + DOM_ID_SUFFIX);
    
    let existingTextContainer = document.getElementById('text-container-' + DOM_ID_SUFFIX);
    if (existingTextContainer) {
      existingTextContainer.style.display = 'none';
    }
    
    if (cfg[slot]) {
      if (!group || !label) {
        return;
      }
      group.style.display = 'flex';
      
      if (cfg[slot].type === 'slider') {
        label.innerHTML = `${cfg[slot].label} <span id="val-${DOM_ID_SUFFIX}" style="margin-left: auto; opacity: 0.7; font-size: 11px;">${cfg[slot].val}</span>`;
        if (selectContainer) selectContainer.style.display = 'none';
        if (sliderContainer) sliderContainer.style.display = 'block';
        applyCustomSlider(DOM_ID_SUFFIX, cfg[slot]);
        
      } else if (cfg[slot].type === 'text') {
        label.innerHTML = cfg[slot].label;
        if (selectContainer) selectContainer.style.display = 'none';
        if (sliderContainer) sliderContainer.style.display = 'none';
        
        let textContainer = existingTextContainer;
        if (!textContainer) {
            textContainer = document.createElement('div');
            textContainer.id = 'text-container-' + DOM_ID_SUFFIX;
            textContainer.style.width = '100%';
            textContainer.style.marginTop = '6px';
            textContainer.innerHTML = '<input type="text" style="width: 100%; box-sizing: border-box; padding: 6px; border: 1px solid rgba(128,128,128,0.3); border-radius: 4px; font-family: monospace; font-size: 12px; outline: none; background: rgba(128,128,128,0.1); color: inherit;">';
            group.appendChild(textContainer);
        }
        textContainer.style.display = 'block';

        let inputEl = textContainer.querySelector('input');
        let newInputEl = inputEl.cloneNode(true);
        inputEl.replaceWith(newInputEl);
        inputEl = newInputEl;

        inputEl.value = cfg[slot].val;
        inputEl.addEventListener('input', (e) => {
            cfg[slot].val = e.target.value;
            if (cfg[slot].onChange) cfg[slot].onChange(e.target.value);
            triggerCanvasUpdate();
        });
        
      } else {
        label.innerHTML = cfg[slot].label;
        if (!selectContainer) return;
        selectContainer.style.display = 'block';
        if (sliderContainer) sliderContainer.style.display = 'none';
        applyDropdown(selectContainer.id, cfg[slot].items, cfg[slot].val, (v) => {
          cfg[slot].val = v;
          cfg[slot].onChange(v);
        });
        /* Sync cfg → globals when not measuring toolbar (avoids compilePlotterTopology etc. before p5 setup).
           Never sync dynPreset: mesh preset calls updateToolbar() and would recurse forever. */
        if (
          slot !== 'dynPreset' &&
          !window.__suppressCanvasForToolbarMeasure &&
          window.__p5SetupComplete &&
          typeof cfg[slot].onChange === 'function'
        ) {
          try {
            cfg[slot].onChange(cfg[slot].val);
          } catch (e) {
            console.warn('toolbar select sync', slot, e);
          }
        }
      }
    } else {
      if (group) group.style.display = 'none';
    }
  });

  // Toggle Image Panel visibility based on mode and preset
  const uploadBtn = document.getElementById('upload-btn');
  if (uploadBtn) {
      const uploadPanel = uploadBtn.closest('.ui-panel');
      if (uploadPanel) {
          if (mode === 'mesh' && window.currentMeshStyle !== 'Style 1') {
              uploadPanel.style.display = 'none';
          } else {
              uploadPanel.style.display = 'flex';
          }
      }
  }

  const formatItems = [ {label: 'PNG', value: 'png'}, {label: 'JPG', value: 'jpg'} ];
  if (mode === 'cube' || mode === 'flow') { formatItems.push({label: 'SVG', value: 'svg'}); }
  if (!formatItems.find(i => i.value === exportFmtVal)) { exportFmtVal = 'png'; }
  
  applyDropdown('select-export-fmt', formatItems, exportFmtVal, (v) => { exportFmtVal = v; });
}

function generateTrueVectorSVG(targetW, targetH, cropX, cropY) {
  let svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${targetW} ${targetH}" width="${targetW}" height="${targetH}">`;
  svgStr += `<g transform="translate(${-cropX}, ${-cropY})">`;

  if (window.currentMode === 'flow') {
      let bg = typeof flowBgColor !== 'undefined' ? flowBgColor : '#F7F6F2';
      svgStr += `<rect x="0" y="0" width="${width}" height="${height}" fill="${bg}" />`;
      
      if (typeof compilePlotterTopology === 'function') {
          compilePlotterTopology(); 
          // noprotect
          for (let path of plotterRenderQueue) {
              let c = path.color;
              let strokeStr = `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
              
              if (path.type === 'hLine' || path.type === 'vLine') {
                  let pts = path.vertices.map(v => `${v.x},${v.y}`).join(' ');
                  svgStr += `<polyline points="${pts}" fill="none" stroke="${strokeStr}" stroke-width="${path.weight}" opacity="1"/>`;
              } else if (path.type === 'dot') {
                  svgStr += `<circle cx="${path.vertices[0].x}" cy="${path.vertices[0].y}" r="${path.weight/2}" fill="${strokeStr}" opacity="1"/>`;
              }
          }
          setupFlow(); 
      }
  } 
  else if (window.currentMode === 'cube') {
      const parseColor = (args) => {
          if(args.length === 0) return {c: 'none', a: 1};
          let r=0, g=0, b=0, a=1;
          if(args.length === 1) {
              if(typeof args[0] === 'string') return {c: args[0], a: 1};
              if(args[0] && args[0].levels) {
                  r = args[0].levels[0]; g = args[0].levels[1]; b = args[0].levels[2]; a = args[0].levels[3]/255;
              }
          } else if(args.length >= 3) {
              r = args[0]; g = args[1]; b = args[2];
              if(args.length === 4) a = args[3]/255;
          }
          if(typeof args[0] === 'string') return {c: args[0], a: 1};
          return {c: `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`, a: a};
      };

      let fallbackBg = typeof bgColor !== 'undefined' ? bgColor : '#121211';
      let bgObj = parseColor([fallbackBg]);
      svgStr += `<rect x="0" y="0" width="${width}" height="${height}" fill="${bgObj.c}" fill-opacity="${bgObj.a}" />`;

      let cFill = {c: 'none', a: 1}, cStroke = {c: 'none', a: 1}, cStrokeWeight = 1;

      const orig = {
          background: window.background, stroke: window.stroke, noStroke: window.noStroke,
          strokeWeight: window.strokeWeight, fill: window.fill, noFill: window.noFill,
          line: window.line, ellipse: window.ellipse, circle: window.circle, ellipseMode: window.ellipseMode,
          rect: window.rect, rectMode: window.rectMode
      };

      try {
          window.background = function() { 
              let bgC = parseColor(arguments);
              svgStr += `<rect x="0" y="0" width="${width}" height="${height}" fill="${bgC.c}" fill-opacity="${bgC.a}" />`; 
          };
          window.stroke = function() { cStroke = parseColor(arguments); };
          window.noStroke = function() { cStroke = {c: 'none', a: 1}; };
          window.strokeWeight = function(w) { cStrokeWeight = w; };
          window.fill = function() { cFill = parseColor(arguments); };
          window.noFill = function() { cFill = {c: 'none', a: 1}; };
          window.line = function(x1, y1, x2, y2) {
              if (cStroke.c !== 'none') {
                  svgStr += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${cStroke.c}" stroke-opacity="${cStroke.a}" stroke-width="${cStrokeWeight}" />`;
              }
          };
          window.ellipse = function(x, y, w, h) {
              let fillAttr = cFill.c !== 'none' ? `fill="${cFill.c}" fill-opacity="${cFill.a}"` : `fill="none"`;
              let strAttr = cStroke.c !== 'none' ? `stroke="${cStroke.c}" stroke-opacity="${cStroke.a}" stroke-width="${cStrokeWeight}"` : ``;
              svgStr += `<ellipse cx="${x}" cy="${y}" rx="${w/2}" ry="${h/2}" ${fillAttr} ${strAttr} />`;
          };
          window.circle = function(x, y, d) {
              let fillAttr = cFill.c !== 'none' ? `fill="${cFill.c}" fill-opacity="${cFill.a}"` : `fill="none"`;
              let strAttr = cStroke.c !== 'none' ? `stroke="${cStroke.c}" stroke-opacity="${cStroke.a}" stroke-width="${cStrokeWeight}"` : ``;
              svgStr += `<circle cx="${x}" cy="${y}" r="${d/2}" ${fillAttr} ${strAttr} />`;
          };
          window.ellipseMode = function() {};

          let currentRectMode = 'CORNER';
          window.rectMode = function(m) { currentRectMode = m; };
          window.rect = function(x, y, w, h) {
              let fillAttr = cFill.c !== 'none' ? `fill="${cFill.c}" fill-opacity="${cFill.a}"` : `fill="none"`;
              let strAttr = cStroke.c !== 'none' ? `stroke="${cStroke.c}" stroke-opacity="${cStroke.a}" stroke-width="${cStrokeWeight}"` : ``;
              let rx = currentRectMode === 'CENTER' ? x - w/2 : x;
              let ry = currentRectMode === 'CENTER' ? y - h/2 : y;
              svgStr += `<rect x="${rx}" y="${ry}" width="${w}" height="${h}" ${fillAttr} ${strAttr} />`;
          };

          if (typeof drawCube === 'function') drawCube();

      } finally {
          Object.assign(window, orig); 
      }
  }

  svgStr += `</g></svg>`;

  const blob = new Blob([svgStr], {type: "image/svg+xml;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `CreativeGen_${window.currentMode}_${Math.floor(Date.now()/1000)}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

document.addEventListener('DOMContentLoaded', () => {

  const modeItems = document.querySelectorAll('#mode-selector li:not(.disabled)');
  modeItems.forEach(item => {
    item.addEventListener('click', function() {
      modeItems.forEach(i => i.classList.remove('active'));
      this.classList.add('active');
      window.currentMode = this.dataset.mode;
      
      updateToolbar(window.currentMode);
      setTimeout(renderColorUI, 50); 
    });
  });

  document.addEventListener("click", function(e) {
    if (!e.target.matches('.select-selected') && !e.target.closest('#custom-color-picker')) closeAllDropdowns();
  });
  
  window.addEventListener('resize', () => {
      closeAllDropdowns();
      window.fitToolbarToScreen();
  });

  bootstrapToolbarMaxHeight();
  window.fitToolbarToScreen();
  
  document.getElementById('shuffle-btn').addEventListener('click', () => {
    const palette = getBrandPalette();
    const mode = window.currentMode;
    const getLuma = (hex) => {
        const rgb = parseInt(hex.replace('#', ''), 16);
        let r, g, b;
        if (hex.length === 4) {
           r = parseInt(hex[1]+hex[1], 16);
           g = parseInt(hex[2]+hex[2], 16);
           b = parseInt(hex[3]+hex[3], 16);
        } else {
           r = (rgb >> 16) & 0xff; g = (rgb >> 8) & 0xff; b = (rgb >> 0) & 0xff;
        }
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    let shuffled = [...palette];
    // noprotect
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    let bg = shuffled[0] || '#000000';
    let bgLuma = getLuma(bg);
    let remaining = [];
    
    // noprotect
    for (let c of shuffled) {
        if (c === bg) continue;
        if (Math.abs(getLuma(c) - bgLuma) < 35) continue; 
        let isDistinct = true;
        // noprotect
        for (let r of remaining) {
            if (Math.abs(getLuma(c) - getLuma(r)) < 25) { isDistinct = false; break; }
        }
        if (isDistinct) remaining.push(c);
        if (remaining.length >= 4) break;
    }
    // noprotect
    for (let c of shuffled) {
        if (remaining.length >= 4) break;
        if (!remaining.includes(c) && c !== bg) remaining.push(c);
    }
    // noprotect
    while (remaining.length < 4) remaining.push('#FFFFFF');
    const getFg = (index) => remaining[index];

    window.__rasterCubeUserCustomPaint = true; 

    try {
        if (mode === 'cube') {
            try { bgColor = bg; } catch(e){} try { lineColor = getFg(0); } catch(e){}
            try { fillColor = getFg(1); } catch(e){} try { accentColor = getFg(2); } catch(e){}
            try { innerColor = getFg(3); } catch(e){} 
        } else if (mode === 'linework') {
            try { bgColor = bg; } catch(e){} try { lineColor = getFg(0); } catch(e){}
            try { window.lineworkAccentColor = getFg(1); } catch(e){}
        } else if (mode === 'shader') {
            try { shaderBgColor = bg; } catch(e){} try { shaderBaseColor = getFg(0); } catch(e){}
            try { shaderAccentColor = getFg(1); } catch(e){} try { shaderAccentColor2 = getFg(2); } catch(e){}
        } else if (mode === 'shaders') {
            try { dofBgColor = bg; } catch(e){}
            try { dofBokehTint = getFg(0); } catch(e){}
            try { dofFocusTint = getFg(1); } catch(e){}
            try { dofVignetteTint = getFg(2); } catch(e){}
        } else if (mode === 'flow') {
            try { flowBgColor = bg; } catch(e){}
            try { flowColor1 = getFg(0); } catch(e){}
            try { flowColor2 = getFg(1); } catch(e){}
        } else if (mode === 'mesh') {
            try { meshBgColor = bg; } catch(e){}
            try { window.artColors = window.artColors || []; window.artColors[0] = getFg(0); window.artColors[1] = getFg(1); window.artColors[2] = getFg(2); window.artColors[3] = getFg(3); } catch(e){}
        }
    } catch(e){}

    renderColorUI();
    triggerCanvasUpdate();
  });

  let initCount = 0;
  const initColors = setInterval(() => {
     renderColorUI(); initCount++; if(initCount > 10) clearInterval(initColors);
  }, 200);
  
  applyDropdown('select-export-scale', [{label:'1x', value: 1}, {label:'2x', value: 2}, {label:'4x', value: 4}], 1, (v) => { exportScaleVal = parseInt(v); });

  document.getElementById('export-btn').addEventListener('click', () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const filename = `CreativeGen_${window.currentMode}_${timestamp}`;

    let targetW = width; let targetH = height;
    
    let cropX = (width - targetW) / 2; let cropY = (height - targetH) / 2;

    if (exportFmtVal === 'svg') {
      generateTrueVectorSVG(targetW, targetH, cropX, cropY); 
      return;
    }

    const doExport = () => {
      saveCanvas(filename, exportFmtVal); 
    };

    if (exportScaleVal > 1) {
      const oldDensity = pixelDensity();
      pixelDensity(exportScaleVal);
      
      if (window.cubePg) window.cubePg.pixelDensity(exportScaleVal);
      if (window.meshPg) window.meshPg.pixelDensity(exportScaleVal);
      if (window.flowPg) window.flowPg.pixelDensity(exportScaleVal);
      if (window.plotterDrawingLayer) window.plotterDrawingLayer.pixelDensity(exportScaleVal);
      if (window.shaderCanvas) window.shaderCanvas.pixelDensity(exportScaleVal);
      if (window.dofWebglCanvas) window.dofWebglCanvas.pixelDensity(exportScaleVal);

      if (window.currentMode === 'flow' && typeof compilePlotterTopology === 'function') compilePlotterTopology();
      if (window.currentMode === 'cube' && typeof processCubeMask === 'function') processCubeMask();
      if (window.currentMode === 'mesh' && typeof processMeshMask === 'function') processMeshMask();

      if (typeof draw === 'function') draw();
      doExport();

      pixelDensity(oldDensity);
      if (window.cubePg) window.cubePg.pixelDensity(oldDensity);
      if (window.meshPg) window.meshPg.pixelDensity(oldDensity);
      if (window.flowPg) window.flowPg.pixelDensity(oldDensity);
      if (window.plotterDrawingLayer) window.plotterDrawingLayer.pixelDensity(oldDensity);
      if (window.shaderCanvas) window.shaderCanvas.pixelDensity(oldDensity);
      if (window.dofWebglCanvas) window.dofWebglCanvas.pixelDensity(oldDensity);
      
      if (window.currentMode === 'flow' && typeof compilePlotterTopology === 'function') compilePlotterTopology();
      if (window.currentMode === 'cube' && typeof processCubeMask === 'function') processCubeMask();
      if (window.currentMode === 'mesh' && typeof processMeshMask === 'function') processMeshMask();
      
      if (typeof draw === 'function') draw();
    } else {
      doExport();
    }
  });
});