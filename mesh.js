// --- KINETIC (MESH) MODE VARIABLES ---
let meshGridSize = 15; 
let meshFluidityFade = 0.0; 
let meshBgColor = '#121211'; 
let meshAlphaMask;
let meshPg;
/** Per logical pixel, for Style 1 upload trace (no Perlin): luminance 0–255 and mask alpha 0–255. */
let meshTraceLuma = null;
let meshTraceAlpha = null;
let meshSnippetSizes = []; 

// This stores the currently active symbols/words to draw
let activeMeshRamp = [
  " ", " ", ".", "-", ":", ";", "=", "+", "<", ">", "/", "\\",
  "()", "{}", "[]", "0", "1", "=>", "&&", "||", "#", "@"
];

let _lastMeshText = undefined;

// --- SMART TEXT PARSER ---
function checkAndUpdateMeshRamp() {
  let currentText = typeof window.meshText !== 'undefined' ? window.meshText : _lastMeshText;
  
  if (currentText !== _lastMeshText) {
      _lastMeshText = currentText;
      
      const defaultString = " ,  , ., -, :, ;, =, +, <, >, /, \\, (), {}, [], 0, 1, =>, &&, ||, #, @";
      
      if (currentText === null || currentText.trim() === '' || currentText === defaultString) {
          activeMeshRamp = [
            " ", " ", ".", "-", ":", ";", "=", "+", "<", ">", "/", "\\",
            "()", "{}", "[]", "0", "1", "=>", "&&", "||", "#", "@"
          ];
      } else {
          let parts;
          if (!currentText.includes(',') && currentText.length > 1) {
              if (currentText.includes(' ')) parts = currentText.split(' ');
              else parts = currentText.split('');
          } else {
              parts = currentText.split(',');
          }
          activeMeshRamp = parts.map(p => {
              let t = p.trim();
              return t === '' ? ' ' : t;
          }).filter(p => p.length > 0);
      }
      updateMeshTextSizes();
  }
}

function getMeshFluidityScale(x, y) {
  if (typeof meshFluidityFade === 'undefined' || meshFluidityFade <= 0.01) return 1.0;
  var n = noise(x * 0.003, y * 0.003);
  var minScale = 1.0 - meshFluidityFade;
  var scale = map(n, 0.2, 0.8, minScale, 1.1); 
  return constrain(scale, 0.05, 1.0); 
}

function updateMeshTextSizes() {
  meshSnippetSizes = [];
  // noprotect
  for (let i = 0; i < activeMeshRamp.length; i++) {
    let snippet = activeMeshRamp[i];
    let snippetLength = max(1, snippet.length);
    let maxAllowedSize = (meshGridSize * 0.95) / (0.6 * snippetLength);
    meshSnippetSizes.push(min(meshGridSize * 0.85, maxAllowedSize));
  }
}

function setupMesh() {
  if (typeof cursorFont !== 'undefined') { textFont(cursorFont); } else { textFont('monospace'); }
  textAlign(CENTER, CENTER);
  noStroke();
  
  checkAndUpdateMeshRamp();
  updateMeshTextSizes();
  processMeshMask();
}

function windowResizedMesh() {
  if (meshPg) { meshPg.resizeCanvas(width, height); }
  checkAndUpdateMeshRamp();
  updateMeshTextSizes();
  processMeshMask();
}

function processMeshMask() {
  if (typeof logoImg === 'undefined' || !logoImg || (logoImg.width === 2 && logoImg.height === 2)) {
    isWholePageMode = true;
    meshTraceLuma = null;
    meshTraceAlpha = null;
    return;
  }
  isWholePageMode = false;

  /* Logical 1:1 mask (width × height). Style 1 samples this per cell instead of destination-in
     so glyphs aren’t multiplied by a low-res mask upscaled on a high-DPI canvas (scratchy / “erased” look). */
  if (!meshPg) {
    meshPg = createGraphics(width, height);
    meshPg.pixelDensity(1);
  } else {
    if (meshPg.width !== width || meshPg.height !== height) meshPg.resizeCanvas(width, height);
    meshPg.pixelDensity(1);
  }

  const maskW = width | 0;
  const maskH = height | 0;

  if (!meshAlphaMask) {
    meshAlphaMask = createImage(maskW, maskH);
  } else if (meshAlphaMask.width !== maskW || meshAlphaMask.height !== maskH) {
    meshAlphaMask.resize(maskW, maskH);
  }

  let rect = getUploadDrawRect(logoImg);
  let hrW = rect.w;
  let hrH = rect.h;
  let hrX = rect.x;
  let hrY = rect.y;

  meshPg.clear();
  meshPg.background(0);
  meshPg.image(logoImg, hrX, hrY, hrW, hrH);
  meshPg.loadPixels();

  const src = meshPg.pixels;
  meshAlphaMask.loadPixels();
  const dst = meshAlphaMask.pixels;
  const totalPixels = maskW * maskH;
  if (!meshTraceLuma || meshTraceLuma.length !== totalPixels) {
    meshTraceLuma = new Uint8Array(totalPixels);
  }
  if (!meshTraceAlpha || meshTraceAlpha.length !== totalPixels) {
    meshTraceAlpha = new Uint8Array(totalPixels);
  }
  // noprotect
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const r = src[o];
    const g = src[o + 1];
    const b = src[o + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const onBlack = lum > 36;
    const a = onBlack ? 255 : 0;
    dst[o] = 255;
    dst[o + 1] = 255;
    dst[o + 2] = 255;
    dst[o + 3] = a;
    meshTraceLuma[i] = constrain(floor(lum), 0, 255) | 0;
    meshTraceAlpha[i] = a;
  }
  meshAlphaMask.updatePixels();
}

/** Sample upload mask at logical canvas coords (0…width/height). Returns 0–255 alpha. */
function meshMaskAlphaAtLogical(lx, ly) {
  if (meshTraceAlpha && meshTraceAlpha.length > 0) {
    const mw = meshAlphaMask ? meshAlphaMask.width : width | 0;
    const mh = meshAlphaMask ? meshAlphaMask.height : height | 0;
    const ix = constrain(floor(lx), 0, mw - 1);
    const iy = constrain(floor(ly), 0, mh - 1);
    return meshTraceAlpha[ix + iy * mw];
  }
  if (!meshAlphaMask || !meshAlphaMask.pixels || meshAlphaMask.pixels.length < 16) return 255;
  const mw = meshAlphaMask.width;
  const mh = meshAlphaMask.height;
  const ix = constrain(floor(lx), 0, mw - 1);
  const iy = constrain(floor(ly), 0, mh - 1);
  return meshAlphaMask.pixels[(ix + iy * mw) * 4 + 3];
}

function meshTraceLumaAt(lx, ly) {
  if (!meshTraceLuma || meshTraceLuma.length < 1) return 0;
  const mw = meshAlphaMask ? meshAlphaMask.width : width | 0;
  const mh = meshAlphaMask ? meshAlphaMask.height : height | 0;
  const ix = constrain(floor(lx), 0, mw - 1);
  const iy = constrain(floor(ly), 0, mh - 1);
  return meshTraceLuma[ix + iy * mw];
}

// --- STYLE 2 & 4: KINETIC TYPOGRAPHIC SHAPES (HOURGLASS & ZIG ZAG) ---
function drawTypographicWaveStyle(t, colorsToUse) {
  let numCols = 31; 
  let minStretch = 0.20; 
  let maxStretch = 1.75;  

  let maxAllowedGridByWidth = (width * 0.90) / (maxStretch * 0.62 * (numCols - 1)); 
  let activeGridSize = min(meshGridSize, maxAllowedGridByWidth); 
  
  let margin = activeGridSize * 8; 
  let xStep = activeGridSize * 0.62; 
  let yStep = activeGridSize * 0.62;

  let numRows = floor((height + margin * 2) / yStep);

  if (isNaN(numCols) || isNaN(numRows) || numCols < 1 || numRows < 1) return;

  let centerX = width / 2;
  let blockWidth = (numCols - 1) * xStep;
  let startX = centerX - (blockWidth / 2);

  let waveSpeed = t * 2.5;
  let minAllowedSpacing = activeGridSize * 0.48; 

  // noprotect
  for (let row = 0; row < numRows; row++) {
    let baseY = -margin + row * yStep;

    let stretchWave = 0;
    let rowStretch = 1.0;

    if (window.currentMeshStyle === 'Style 4') {
        let phase = (baseY / height) * 2.0 - (waveSpeed * 0.2);
        let fractPhase = ((phase % 1.0) + 1.0) % 1.0; 
        let rawWave = abs(fractPhase - 0.5) * 2.0; 
        
        rowStretch = map(rawWave, 0, 1, minStretch, maxStretch);
        stretchWave = rawWave * 2.0 - 1.0; 
    } 
    else {
        let yPhase = (baseY / height) * 1.5;
        stretchWave = sin((yPhase * PI * 2.0) - waveSpeed);
        
        let sharpWave = Math.sign(stretchWave) * Math.pow(Math.abs(stretchWave), 1.4);
        rowStretch = map(sharpWave, -1, 1, minStretch, maxStretch);
    }

    let lastDrawnX = -9999; 

    // noprotect
    for (let col = 0; col < numCols; col++) {
      let origX = startX + col * xStep;
      let distFromCenter = origX - centerX;
      
      let finalX = centerX + distFromCenter * rowStretch;
      let finalY = baseY;

      if (finalX - lastDrawnX < minAllowedSpacing) {
          continue; 
      }
      lastDrawnX = finalX;

      if (finalX < -activeGridSize || finalX > width + activeGridSize || finalY < -activeGridSize || finalY > height + activeGridSize) {
          continue;
      }

      let n = noise(origX * 0.005, baseY * 0.005, t * 1.5);
      let kineticPhase = fract(n + (stretchWave * 0.5)); 

      let snippetIndex = floor(map(kineticPhase, 0, 1, 0, activeMeshRamp.length));
      snippetIndex = constrain(snippetIndex, 0, activeMeshRamp.length - 1);
      let snippet = activeMeshRamp[snippetIndex];

      if (snippet === ' ') continue;

      let colorIndex = floor(map(kineticPhase, 0, 1, 0, colorsToUse.length));
      colorIndex = constrain(colorIndex, 0, colorsToUse.length - 1);
      let cc = color(colorsToUse[colorIndex]);

      let fScale = getMeshFluidityScale(finalX, finalY);
      let alphaVal = 255 * fScale;
      if (alphaVal < 5) continue;

      fill(red(cc), green(cc), blue(cc), alphaVal);

      let dynSize = activeGridSize * min(0.88, 1.15 / max(1, snippet.length));
      textSize(dynSize);
      text(snippet, finalX, finalY);
    }
  }
}

// --- STYLE 3: 3D DNA RIBBON TWIST ---
function drawRibbonTwistStyle(t, colorsToUse) {
  let numCols = 25; 
  let activeGridSize = min(meshGridSize, 45); 
  
  let margin = activeGridSize * 8; 
  let xStep = activeGridSize * 0.64; 
  let yStep = activeGridSize * 0.64;

  let numRows = floor((height + margin * 2) / yStep);

  if (isNaN(numCols) || isNaN(numRows) || numCols < 1 || numRows < 1) return;

  let centerX = width / 2;
  let blockWidth = (numCols - 1) * xStep;
  let startX = centerX - (blockWidth / 2);

  let waveSpeed = t * 1.5;
  let minAllowedSpacing = activeGridSize * 0.48;

  // noprotect
  for (let row = 0; row < numRows; row++) {
    let baseY = -margin + row * yStep;
    let yPhase = (baseY / height) * 1.25;

    let wave1 = sin((yPhase * PI * 2.0) - waveSpeed);
    let depth1 = cos((yPhase * PI * 2.0) - waveSpeed); 
    
    let wave2 = sin((yPhase * PI * 2.0) - waveSpeed + PI); 
    let depth2 = cos((yPhase * PI * 2.0) - waveSpeed + PI);

    let layers = [
      { w: wave1, d: depth1, offset: 0, isBack: false },
      { w: wave2, d: depth2, offset: activeMeshRamp.length / 2, isBack: false }
    ].sort((a, b) => a.d - b.d); 
    
    layers[0].isBack = true;  
    layers[1].isBack = false; 

    let fgStretch = map(layers[1].d, -1, 1, 0.35, 1.2);
    let fgShift = layers[1].w * (width * 0.18);
    let fgHalfWidth = (blockWidth / 2) * fgStretch;
    
    let cullLeft = centerX + fgShift - fgHalfWidth - (activeGridSize * 0.55);
    let cullRight = centerX + fgShift + fgHalfWidth + (activeGridSize * 0.55);

    // noprotect
    for (let layer of layers) {
      let rowShift = layer.w * (width * 0.18); 
      let rowStretch = map(layer.d, -1, 1, 0.35, 1.2); 
      
      let lastDrawnX = -9999;

      // noprotect
      for (let col = 0; col < numCols; col++) {
        let origX = startX + col * xStep;
        let distFromCenter = origX - centerX;
        
        let finalX = centerX + rowShift + (distFromCenter * rowStretch);
        let finalY = baseY;

        if (finalX - lastDrawnX < minAllowedSpacing) continue;
        lastDrawnX = finalX;

        if (layer.isBack && finalX >= cullLeft && finalX <= cullRight) {
            continue;
        }

        if (finalX < -activeGridSize || finalX > width + activeGridSize || finalY < -activeGridSize || finalY > height + activeGridSize) {
            continue;
        }

        let n = noise(origX * 0.005, baseY * 0.005, t * 1.0);
        let kineticPhase = fract(n + layer.w * 0.5 + layer.offset); 

        let snippetIndex = floor(map(kineticPhase, 0, 1, 0, activeMeshRamp.length));
        snippetIndex = constrain(snippetIndex, 0, activeMeshRamp.length - 1);
        let snippet = activeMeshRamp[snippetIndex];

        if (snippet === ' ') continue;

        let colorIndex = floor(map(kineticPhase, 0, 1, 0, colorsToUse.length));
        colorIndex = constrain(colorIndex, 0, colorsToUse.length - 1);
        let cc = color(colorsToUse[colorIndex]);

        let fScale = getMeshFluidityScale(finalX, finalY);
        let alphaVal = 255 * fScale;
        if (alphaVal < 5) continue;

        fill(red(cc), green(cc), blue(cc), alphaVal);

        let dynSize = activeGridSize * min(0.88, 1.15 / max(1, snippet.length));
        textSize(dynSize);
        text(snippet, finalX, finalY);
      }
    }
  }
}

// --- STYLE 5: 3D HOLOGRAPHIC COIL (VORTEX) ---
function drawHolographicCoilStyle(t, colorsToUse) {
  let activeGridSize = min(meshGridSize, 45); 
  let yStep = activeGridSize * 0.64;
  let numRows = floor((height + activeGridSize * 4) / yStep);
  let centerX = width / 2;

  // We gather all characters in 3D space first
  let elements3D = [];
  let ringDensity = 82;

  // noprotect
  for (let row = -2; row < numRows + 2; row++) {
      let baseY = row * yStep;
      let yPhase = (baseY / height) * PI * 2.0;

      // Base radius of the cylinder with a pulsating sine wave to create the vase/lava-lamp shape
      let baseRadius = min(width, height) * 0.35;
      let radiusPulse = sin(yPhase * 1.5 - t * 2.5) * (baseRadius * 0.4);
      let radius = baseRadius + radiusPulse;

      // noprotect
      for (let col = 0; col < ringDensity; col++) {
          // Angle wraps around 360deg, twists as it goes down, and spins over time
          let angle = (col / ringDensity) * TWO_PI + (t * 1.5) + (yPhase * 1.2);

          let finalX = centerX + Math.cos(angle) * radius;
          let finalZ = Math.sin(angle) * radius;
          let finalY = baseY;

          if (finalX < -activeGridSize || finalX > width + activeGridSize || finalY < -activeGridSize || finalY > height + activeGridSize) continue;

          let n = noise(finalX * 0.005, baseY * 0.005, t * 1.0);
          let kineticPhase = fract(n + angle * 0.1);

          let snippetIndex = floor(map(kineticPhase, 0, 1, 0, activeMeshRamp.length));
          snippetIndex = constrain(snippetIndex, 0, activeMeshRamp.length - 1);
          let snippet = activeMeshRamp[snippetIndex];

          if (snippet === ' ') continue;

          let colorIndex = floor(map(kineticPhase, 0, 1, 0, colorsToUse.length));
          colorIndex = constrain(colorIndex, 0, colorsToUse.length - 1);

          elements3D.push({
              text: snippet,
              x: finalX,
              y: finalY,
              z: finalZ,
              rowKey: row,
              cc: colorsToUse[colorIndex],
              fScale: getMeshFluidityScale(finalX, finalY)
          });
      }
  }

  // --- Z-BUFFER COLLISION MAP (Front-to-Back Rendering) ---
  // Sort elements so the closest ones to the camera draw first
  elements3D.sort((a, b) => b.z - a.z);

  let rowOccupancy = {};
  let maxR = min(width, height) * 0.5;

  // noprotect
  for (let el of elements3D) {
      if (!rowOccupancy[el.rowKey]) rowOccupancy[el.rowKey] = [];

      let depthNorm = map(el.z, -maxR, maxR, -1, 1);
      // Front elements are slightly larger to enhance depth perspective
      let sizeScale = map(depthNorm, -1, 1, 0.65, 1.15); 
      
      let charScale = min(0.88, 1.15 / max(1, el.text.length));
      let finalTextSize = activeGridSize * charScale * sizeScale;

      // Calculate physical boundary box for this specific character
      let halfWidth = (activeGridSize * 0.48 * sizeScale);
      let left = el.x - halfWidth;
      let right = el.x + halfWidth;

      // Check if this physical space is already occupied by a closer character
      let collision = false;
      // noprotect
      for (let bounds of rowOccupancy[el.rowKey]) {
          if (!(right < bounds.left || left > bounds.right)) {
              collision = true;
              break;
          }
      }

      // If overlapped, cull it completely!
      if (collision) continue;

      // Register space as occupied for any background characters behind it
      rowOccupancy[el.rowKey].push({left: left, right: right});

      // Fade out characters deeper in the background
      let depthAlpha = map(depthNorm, -1, 1, 45, 255);
      let alphaVal = depthAlpha * el.fScale;

      if (alphaVal < 5) continue;

      let cc = color(el.cc);
      fill(red(cc), green(cc), blue(cc), alphaVal);
      textSize(finalTextSize);
      text(el.text, el.x, el.y);
  }
}

function drawMesh() {
  clear();
  let speed = 0.005; 
  let t = frameCount * speed;
  
  checkAndUpdateMeshRamp();
  
  // Set up standard colors
  let defaultMeshColors = ['#2268FF', '#2C9F28', '#31A8BF', '#8C89E7'];
  let bgMesh = typeof meshBgColor !== 'undefined' ? meshBgColor : '#121211';
  let resolveMeshInk = function (h) {
    if (typeof window.brandResolveInkForBackground === 'function') {
      return window.brandResolveInkForBackground(bgMesh, h);
    }
    return h;
  };
  let colorsToUse = [];
  // noprotect
  for (let i = 0; i < 4; i++) {
      let raw = (typeof window.artColors !== 'undefined' && window.artColors[i]) ? window.artColors[i] : defaultMeshColors[i];
      colorsToUse.push(resolveMeshInk(raw));
  }

  if (meshSnippetSizes.length !== activeMeshRamp.length) { updateMeshTextSizes(); }

  // --- STYLE ROUTING ---
  if (window.currentMeshStyle === 'Style 2' || window.currentMeshStyle === 'Style 4') {
      drawTypographicWaveStyle(t, colorsToUse);
  } else if (window.currentMeshStyle === 'Style 3') {
      drawRibbonTwistStyle(t, colorsToUse);
  } else if (window.currentMeshStyle === 'Style 5') {
      drawHolographicCoilStyle(t, colorsToUse);
  } else {
      // Style 1: whole-page = Perlin + fluidity; upload trace = static glyphs from image luma (no noise).
      const baseGrid = max(4, Number(meshGridSize) > 0 ? meshGridSize : 15);
      const traceUpload =
        typeof isWholePageMode !== 'undefined' &&
        !isWholePageMode &&
        meshAlphaMask &&
        meshTraceLuma &&
        meshTraceLuma.length > 0;
      /* Cell step: smaller = glyphs closer (horizontal + vertical padding). */
      const gStep = max(
        3,
        traceUpload ? max(3, round(baseGrid * 0.34)) : max(3, round(baseGrid * 0.62))
      );
      const cxOfs = gStep * 0.5;
      const cyOfs = gStep * 0.5;
      const nRamp = max(1, activeMeshRamp.length);
      const nCol = max(1, colorsToUse.length);
      // noprotect
      for (let x = 0; x < width; x += gStep) {
        // noprotect
        for (let y = 0; y < height; y += gStep) {
          const cx = x + cxOfs;
          const cy = y + cyOfs;
          let edgeA = 255;
          if (traceUpload) {
            edgeA = meshMaskAlphaAtLogical(cx, cy);
            if (edgeA < 96) continue;
          }

          let charIndex;
          let colorIndex;
          let fScale;
          if (traceUpload) {
            const lum = meshTraceLumaAt(cx, cy);
            charIndex = constrain(floor(map(lum, 0, 255, 0, nRamp)), 0, nRamp - 1);
            colorIndex = constrain(floor(map(lum, 0, 255, 0, nCol)), 0, nCol - 1);
            fScale = 1.0;
          } else {
            let n = noise(x * 0.004, y * 0.004, t);
            charIndex = constrain(floor(map(n, 0, 1, 0, nRamp)), 0, nRamp - 1);
            let colorNoise = noise(x * 0.015, y * 0.015, t * 0.5);
            colorIndex = constrain(floor(map(colorNoise, 0, 1, 0, nCol)), 0, nCol - 1);
            fScale = getMeshFluidityScale(x, y);
          }

          let snippet = activeMeshRamp[charIndex];
          if (snippet === ' ') continue;

          let alphaVal = 255 * fScale;
          if (alphaVal < 5) continue;

          if (traceUpload) {
            alphaVal *= constrain((edgeA / 255) * 1.12, 0, 1);
            if (alphaVal < 8) continue;
          }

          let cc = color(colorsToUse[colorIndex]);
          fill(red(cc), green(cc), blue(cc), alphaVal);

          let dynSize = traceUpload
            ? gStep * 0.82
            : gStep * 0.88 * map(fScale, 0.05, 1.0, 0.4, 1.0);
          textSize(dynSize);

          text(snippet, cx, cy);
        }
      }
  }

  drawingContext.globalCompositeOperation = 'destination-over';
  background(typeof meshBgColor !== 'undefined' ? meshBgColor : '#121211');
  drawingContext.globalCompositeOperation = 'source-over';
}