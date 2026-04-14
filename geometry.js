window.currentShaderFill = 1.0;
window.shaderZoom = typeof window.shaderZoom === 'number' ? window.shaderZoom : 11.0;
window.currentShaderStyle = 'Style 1'; // Dropdown switches this

// --- 3D GEOMETRY MODE: Uniform voxel grid — logo mask, stepped Z depth; flat fill + ink outlines ---
// Use `var` for UI-tuned globals so toolbar / ui.js assignments hit the same bindings (not separate `let` lexicals).
var shaderBgColor = '#F7F6F2';
let maxDepth = 8;
let gapScale = 0.92;

var shaderBaseColor = '#FFFFFF';
var shaderAccentColor = '#8C89E7';
/** Outline on voxel edges (toolbar swatch 3 / harmony). */
var shaderAccentColor2 = '#121211';

var shaderTimeMult = 0.2;
var shaderBrickScale = 1.75;
var shaderBrickGap = 0.95;
/** Scales Z stack range (≈ baseline → `maxDepth`); 1 = full, lower = flatter terrain. */
var shaderExtrusion = 1.0;
var shaderFluidityFade = 0.0;
var shaderSparsity = 0.0;

var shaderCanvas;
var shaderBlocks = [];

const LOGO_MIN_CUBES = 2;
/** More stairs → sharper stepped extrusion bands. */
const DEPTH_STAIRS = 14;
/** Above this percentile of tier counts, squash spikes (homepage logo only). */
const EXTRUSION_OUTLIER_PERCENTILE = 0.92;
/** Hard cap on voxel columns to avoid GPU / memory failures on large canvases. */
const SHADER_MAX_VOXEL_COLUMNS = 16000;

let _qtHrX;
let _qtHrY;
let _qtHrW;
let _qtHrH;
let _qtImgW;
let _qtImgH;
let _qtRefStep;
/** Set during rebuild: sample ink from uploaded photo for extrusion depths (mask still drives voxels). */
let _shaderUseUploadSource = false;

let _shaderBuildPending = false;
let _lastShaderWidth = 0;
let _lastShaderHeight = 0;
let _lastShaderUpload = null;
let _lastShaderWholePage = null;

/** Call when switching into shader mode so geometry rebuilds (avoids stale partial grids). */
window.invalidateShaderGeometryCache = function () {
  _lastShaderWidth = 0;
  _lastShaderHeight = 0;
  if (typeof shaderBlocks !== 'undefined') shaderBlocks.length = 0;
  _shaderBuildPending = true;
};

function getShaderFluidityScale(x, y) {
  if (typeof shaderFluidityFade === 'undefined' || shaderFluidityFade <= 0.01) return 1.0;
  var n = noise(x * 0.003, y * 0.003);
  var minScale = 1.0 - shaderFluidityFade;
  var scale = map(n, 0.2, 0.8, minScale, 1.1);
  return constrain(scale, 0.0, 1.0);
}

/** Effective max stacked cubes after extrusion slider (`maxDepth` × multiplier, clamped). */
function shaderExtrudeCapCubes() {
  const ext = typeof shaderExtrusion === 'number' ? constrain(shaderExtrusion, 0.12, 1.85) : 1;
  return constrain(round(LOGO_MIN_CUBES + (maxDepth - LOGO_MIN_CUBES) * ext), LOGO_MIN_CUBES, 32);
}

/** sRGB #RRGGBB → 0–255 channels (string math only; no `color()` / global colorMode). */
function shaderParseHexRgb(hex) {
  const h = String(hex || '#000000')
    .replace('#', '')
    .trim();
  const full =
    h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0
  };
}

function sampleInkAtCell(px, py, hrX, hrY, hrW, hrH, imgW, imgH) {
  const src = _shaderUseUploadSource ? uploadedSourceImg : logoImg;
  if (
    (!_shaderUseUploadSource && isWholePageMode) ||
    !src ||
    !src.pixels ||
    src.pixels.length < imgW * imgH * 4
  ) {
    return 0.45;
  }
  let u = (px - hrX) / max(hrW, 1);
  let v = (py - hrY) / max(hrH, 1);
  u = constrain(u, 0, 1);
  v = constrain(v, 0, 1);
  const ix = constrain(floor(u * (imgW - 1e-6)), 0, imgW - 1);
  const iy = constrain(floor(v * (imgH - 1e-6)), 0, imgH - 1);
  const o = (ix + iy * imgW) * 4;
  const lum =
    (0.2126 * src.pixels[o] + 0.7152 * src.pixels[o + 1] + 0.0722 * src.pixels[o + 2]) / 255;
  const al = src.pixels[o + 3] / 255;
  return constrain((1 - lum) * 0.78 + al * 0.22, 0, 1);
}

function maskPixelIsLogo(maskPx, mw, mh, ix, iy) {
  const xi = constrain(ix, 0, mw - 1);
  const yi = constrain(iy, 0, mh - 1);
  const o = (xi + yi * mw) * 4;
  const a = maskPx[o + 3];
  if (a >= 100) return true;
  const r = maskPx[o];
  const g = maskPx[o + 1];
  const b = maskPx[o + 2];
  return a > 20 && (r + g + b) / 3 > 200;
}

function distToTransparentEdge(px, py, maskPixels, mw, mh, maxR) {
  for (let r = 0; r <= maxR; r++) {
    const qh = floor(px - r);
    const qj = floor(px + r);
    const qk = floor(py - r);
    const qm = floor(py + r);
    if (qh >= 0) {
      const yi = constrain(floor(py), 0, mh - 1);
      if (!maskPixelIsLogo(maskPixels, mw, mh, qh, yi)) return r;
    }
    if (qj < mw) {
      const yi = constrain(floor(py), 0, mh - 1);
      if (!maskPixelIsLogo(maskPixels, mw, mh, qj, yi)) return r;
    }
    if (qk >= 0) {
      const xi = constrain(floor(px), 0, mw - 1);
      if (!maskPixelIsLogo(maskPixels, mw, mh, xi, qk)) return r;
    }
    if (qm < mh) {
      const xi = constrain(floor(px), 0, mw - 1);
      if (!maskPixelIsLogo(maskPixels, mw, mh, xi, qm)) return r;
    }
    if (r > 0) {
      const c4 = [
        [floor(px - r), floor(py - r)],
        [floor(px + r), floor(py - r)],
        [floor(px - r), floor(py + r)],
        [floor(px + r), floor(py + r)]
      ];
      for (let c = 0; c < 4; c++) {
        const xi = constrain(c4[c][0], 0, mw - 1);
        const yi = constrain(c4[c][1], 0, mh - 1);
        if (!maskPixelIsLogo(maskPixels, mw, mh, xi, yi)) return r;
      }
    }
  }
  return maxR;
}

function numCubesForMaskCell(px, py, refStep, ink01, maskPixels, mw, mh) {
  const cap = shaderExtrudeCapCubes();
  const maxR = floor(min(mw, mh) * 0.5);
  const edgeDist = distToTransparentEdge(px, py, maskPixels, mw, mh, maxR);
  const normSpan = max(refStep * 22, LOGO_MIN_CUBES * 4);
  const dN = constrain(edgeDist / normSpan, 0, 1);
  const stepped = constrain(floor(dN * DEPTH_STAIRS) / max(1, DEPTH_STAIRS - 1), 0, 1);
  let n = round(cap - stepped * (cap - LOGO_MIN_CUBES));
  n -= floor(pow(ink01, 0.9) * 3);
  n = LOGO_MIN_CUBES + round((n - LOGO_MIN_CUBES) * 0.72);
  return constrain(n, LOGO_MIN_CUBES, cap);
}

/**
 * Removes tall extrusion outliers: global percentile cap + max 1 tier above any 3×3 neighbor in (gx,gy).
 * Runs for centered default logo only so whole-page / uploads keep full depth range.
 */
function flattenShaderExtrusionOutliers(blocks) {
  const nb = blocks.length;
  if (nb < 2) return;

  const cap = shaderExtrudeCapCubes();
  const orig = [];
  for (let i = 0; i < nb; i++) {
    orig.push(constrain(floor(blocks[i].numCubes), LOGO_MIN_CUBES, cap));
  }

  const sorted = [...orig].sort((a, b) => a - b);
  const qi = constrain(floor(EXTRUSION_OUTLIER_PERCENTILE * (sorted.length - 1)), 0, sorted.length - 1);
  const globalCap = min(cap, sorted[qi] + 1);

  const grid = new Map();
  for (let i = 0; i < nb; i++) {
    const k = blocks[i].gx + ',' + blocks[i].gy;
    const v = orig[i];
    if (!grid.has(k) || grid.get(k) < v) grid.set(k, v);
  }

  for (let i = 0; i < nb; i++) {
    const gx = blocks[i].gx;
    const gy = blocks[i].gy;
    let neighMax = LOGO_MIN_CUBES;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const t = grid.get(gx + dx + ',' + (gy + dy));
        if (t !== undefined) neighMax = max(neighMax, t);
      }
    }
    const localCap = min(globalCap, neighMax + 1);
    blocks[i].numCubes = constrain(min(orig[i], localCap), LOGO_MIN_CUBES, cap);
  }
}

function cellIntersectsLogo(maskPx, mw, mh, x0, y0, x1, y1) {
  const w = x1 - x0;
  const h = y1 - y0;
  const nx = min(12, max(2, 2 + floor(w / 10)));
  const ny = min(12, max(2, 2 + floor(h / 10)));
  for (let j = 0; j < ny; j++) {
    const fy = y0 + floor(((j + 0.5) / ny) * (h - 1));
    for (let i = 0; i < nx; i++) {
      const fx = x0 + floor(((i + 0.5) / nx) * (w - 1));
      if (maskPixelIsLogo(maskPx, mw, mh, fx, fy)) return true;
    }
  }
  return false;
}

function maskBoundingBox(maskPx, mw, mh) {
  let minX = mw;
  let minY = mh;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (maskPixelIsLogo(maskPx, mw, mh, x, y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { minX, minY, maxX: maxX + 1, maxY: maxY + 1 };
}

/**
 * Fill `outBlocks` with one column per grid cell (fixed footprint `cellPx`); only Z stack count varies.
 * `region`: pixel bounds { x0, y0, x1, y1 } in mask space (x1/y1 exclusive upper bounds via loop).
 * `fillAllCells`: when true (uploads), emit every cell in region — outside-logo cells use baseline height
 * so the canvas is fully tiled with bricks; logo cells still use mask/ink extrusion.
 */
function emitUniformVoxelGridBlocks(maskPx, mw, mh, region, cellPx, outBlocks, fillAllCells) {
  const g = max(6, floor(cellPx));
  const xStart = floor(region.x0 / g) * g;
  const yStart = floor(region.y0 / g) * g;
  const tileAll = fillAllCells === true;
  for (let y0 = yStart; y0 < region.y1; y0 += g) {
    for (let x0 = xStart; x0 < region.x1; x0 += g) {
      const x1 = min(mw, x0 + g);
      const y1 = min(mh, y0 + g);
      if (x1 <= x0 || y1 <= y0) continue;

      const touchesLogo = cellIntersectsLogo(maskPx, mw, mh, x0, y0, x1, y1);
      if (!touchesLogo && !tileAll) continue;

      const cwCell = x1 - x0;
      const chCell = y1 - y0;
      const pxGeo = x0 + cwCell * 0.5;
      const pyGeo = y0 + chCell * 0.5;

      let numCubes;
      if (!touchesLogo && tileAll) {
        numCubes = LOGO_MIN_CUBES;
      } else {
        let anchorPx = pxGeo;
        let anchorPy = pyGeo;
        let cxi = floor(constrain(anchorPx, x0, x1 - 1));
        let cyi = floor(constrain(anchorPy, y0, y1 - 1));

        if (!maskPixelIsLogo(maskPx, mw, mh, cxi, cyi)) {
          let found = false;
          const nx = 8;
          const ny = 8;
          outer: for (let j = 0; j < ny; j++) {
            const fy = y0 + floor((j / max(1, ny - 1)) * max(0, chCell - 1));
            for (let ii = 0; ii < nx; ii++) {
              const fx = x0 + floor((ii / max(1, nx - 1)) * max(0, cwCell - 1));
              if (maskPixelIsLogo(maskPx, mw, mh, fx, fy)) {
                anchorPx = fx + 0.5;
                anchorPy = fy + 0.5;
                found = true;
                break outer;
              }
            }
          }
          if (!found) {
            if (tileAll) numCubes = LOGO_MIN_CUBES;
            else continue;
          }
        }

        if (numCubes === undefined) {
          cxi = floor(constrain(anchorPx, x0, x1 - 1));
          cyi = floor(constrain(anchorPy, y0, y1 - 1));
          const ink =
            isWholePageMode && !_shaderUseUploadSource
              ? noise(floor(cxi / max(8, _qtRefStep)) * 0.17, floor(cyi / max(8, _qtRefStep)) * 0.19) * 0.55 +
                0.28
              : sampleInkAtCell(anchorPx, anchorPy, _qtHrX, _qtHrY, _qtHrW, _qtHrH, _qtImgW, _qtImgH);
          numCubes = numCubesForMaskCell(anchorPx, anchorPy, _qtRefStep, ink, maskPx, mw, mh);
        }
      }

      if (
        tileAll &&
        typeof window.uploadSparsitySkipCell === 'function' &&
        window.uploadSparsitySkipCell(floor(x0 / g), floor(y0 / g), 11)
      ) {
        continue;
      }

      if (typeof shaderSparsity === 'number' && shaderSparsity > 0.01) {
        let hash = Math.sin(floor(x0 / g) * 12.9898 + floor(y0 / g) * 78.233) * 43758.5453;
        hash = hash - Math.floor(hash);
        if (hash < shaderSparsity) continue;
      }

      outBlocks.push({
        cx: pxGeo - mw * 0.5,
        cy: pyGeo - mh * 0.5,
        cell: g,
        numCubes,
        gx: floor(x0 / g),
        gy: floor(y0 / g)
      });
    }
  }
}

function rebuildShaderGeometry() {
  if (!logoImg || logoImg.width < 1) return;
  if (typeof width !== 'number' || width < 32) return;

  const useUploadMask =
    typeof usingCustomSourceImage !== 'undefined' &&
    usingCustomSourceImage &&
    typeof uploadedSourceImg !== 'undefined' &&
    uploadedSourceImg &&
    uploadedSourceImg.width > 0;
  _shaderUseUploadSource = useUploadMask;

  if (
    _lastShaderWidth === width &&
    _lastShaderHeight === height &&
    _lastShaderUpload === uploadedSourceImg &&
    _lastShaderWholePage === isWholePageMode &&
    shaderBlocks.length > 0
  ) {
    return;
  }

  _lastShaderWidth = width;
  _lastShaderHeight = height;
  _lastShaderUpload = uploadedSourceImg;
  _lastShaderWholePage = isWholePageMode;
  shaderBlocks = [];

  if (!isWholePageMode || useUploadMask) {
    logoImg.loadPixels();
    if (useUploadMask) uploadedSourceImg.loadPixels();
  }

  const area = width * height;
  const basePerf = area > 2200000 ? 20 : area > 1300000 ? 16 : 12;
  const scale =
    typeof shaderBrickScale === 'number' ? constrain(shaderBrickScale, 0.45, 2.35) : 1.2;
  let step = max(5, floor(basePerf * scale));
  if (isWholePageMode) step = max(floor(20 * scale), step + 2);

  if (useUploadMask && typeof getUploadIllustrationSimplify === 'function') {
    const tu = getUploadIllustrationSimplify();
    step = max(5, min(200, floor(step * (1 + tu * 1.5))));
  }

  let imgW = max(logoImg.width, 1);
  let imgH = max(logoImg.height, 1);
  let hrW, hrH, hrX, hrY;
  if (
    useUploadMask &&
    typeof getUploadDrawRect === 'function' &&
    typeof uploadedSourceImg !== 'undefined' &&
    uploadedSourceImg &&
    uploadedSourceImg.width > 0
  ) {
    const r = getUploadDrawRect(uploadedSourceImg);
    hrX = r.x;
    hrY = r.y;
    hrW = r.w;
    hrH = r.h;
  } else {
    let baseScale = min(width / imgW, height / imgH) * 0.55;
    let minScale = 280 / imgW;
    let scaleFactor = max(baseScale, minScale);
    hrW = floor(imgW * scaleFactor);
    hrH = floor(imgH * scaleFactor);
    hrX = floor((width - hrW) / 2);
    hrY = floor((height - hrH) / 2);
  }

  const mask = createGraphics(width, height);
  mask.pixelDensity(1);
  mask.clear();
  if (!isWholePageMode || useUploadMask) {
    mask.image(logoImg, hrX, hrY, hrW, hrH);
  } else {
    mask.fill(255);
    mask.noStroke();
    mask.ellipse(width * 0.42, height * 0.32, width * 0.33, height * 0.28);
    mask.rect(width * 0.4, height * 0.36, width * 0.16, height * 0.28, width * 0.08);
  }
  mask.loadPixels();
  const maskPx = mask.pixels;
  const mw = width;
  const mh = height;

  const brickGap =
    typeof shaderBrickGap === 'number' ? constrain(shaderBrickGap, 0.78, 0.995) : 0.97;
  const refStep = step * brickGap;

  _qtHrX = hrX;
  _qtHrY = hrY;
  _qtHrW = hrW;
  _qtHrH = hrH;
  _qtImgW = imgW;
  _qtImgH = imgH;
  _qtRefStep = refStep;

  const bb = maskBoundingBox(maskPx, mw, mh);
  if (!bb) {
    mask.remove();
    return;
  }

  let gridCell = max(6, floor(refStep));
  // noprotect
  for (let guard = 0; guard < 28; guard++) {
    const cols = ceil(mw / gridCell) * ceil(mh / gridCell);
    if (cols <= SHADER_MAX_VOXEL_COLUMNS) break;
    gridCell = min(mw, max(gridCell + 1, floor(gridCell * 1.085)));
  }

  /* Full canvas + fillAllCells: baseline stacks outside the mask so voxels always cover the viewport. */
  emitUniformVoxelGridBlocks(
    maskPx,
    mw,
    mh,
    { x0: 0, y0: 0, x1: mw, y1: mh },
    gridCell,
    shaderBlocks,
    true
  );

  if (!useUploadMask && !isWholePageMode && shaderBlocks.length > 0) {
    flattenShaderExtrusionOutliers(shaderBlocks);
  }

  mask.remove();
}

function setupShader() {
  if (!shaderCanvas) {
    shaderCanvas = createGraphics(width, height, WEBGL);
  }
  _shaderBuildPending = true;
}

function windowResizedShader() {
  if (shaderCanvas) {
    shaderCanvas.resizeCanvas(width, height);
  } else {
    setupShader();
  }
  _shaderBuildPending = true;
}

/**
 * Face fill: two toolbar inks (Base / Accent) mixed by stable hash — matches the two foreground swatches.
 * Swatch 3 (Accent 2) is reserved for voxel outlines in drawShader.
 */
function shaderBrickFaceRgb(b, z) {
  const bgHex = typeof shaderBgColor !== 'undefined' ? shaderBgColor : '#F7F6F2';
  const resolve = (hx) =>
    typeof window.brandResolveInkForBackground === 'function'
      ? window.brandResolveInkForBackground(bgHex, hx)
      : hx;
  const h0 = typeof shaderBaseColor !== 'undefined' ? shaderBaseColor : '#FFFFFF';
  const h1 = typeof shaderAccentColor !== 'undefined' ? shaderAccentColor : '#8C89E7';
  const palette = [shaderParseHexRgb(resolve(h0)), shaderParseHexRgb(resolve(h1))];
  const gx = typeof b.gx === 'number' ? b.gx | 0 : 0;
  const gy = typeof b.gy === 'number' ? b.gy | 0 : 0;
  const zi = z | 0;
  let hh = Math.imul(gx, 374761393) + Math.imul(gy, 668265263) + Math.imul(zi, 1274126177);
  hh = (hh ^ (hh >>> 13)) | 0;
  hh = Math.imul(hh, 1274126177);
  const idx = ((hh ^ (hh >>> 16)) >>> 0) % 2;
  const c = palette[idx];
  return [c.r, c.g, c.b];
}

function drawShader() {
  if (!shaderCanvas) {
    setupShader();
    if (!shaderCanvas) return;
  }

  if (_shaderBuildPending) {
    rebuildShaderGeometry();
    _shaderBuildPending = false;
  }
  background(shaderBgColor);
  shaderCanvas.clear();

  const bgHexShader = typeof shaderBgColor !== 'undefined' ? shaderBgColor : '#F7F6F2';
  let strokeHexShader = typeof shaderAccentColor2 !== 'undefined' ? shaderAccentColor2 : '#121211';
  if (typeof window.brandResolveInkForBackground === 'function') {
    strokeHexShader = window.brandResolveInkForBackground(bgHexShader, strokeHexShader);
  }
  const bgRgb = shaderParseHexRgb(bgHexShader);
  const strokeRgb = shaderParseHexRgb(strokeHexShader);
  shaderCanvas.background(bgRgb.r, bgRgb.g, bgRgb.b, 255);

  const cw = max(shaderCanvas.width, 1);
  const ch = max(shaderCanvas.height, 1);
  const sz = typeof window.shaderZoom === 'number' ? window.shaderZoom : 11;
  const zf = map(constrain(sz, 2.0, 20.0), 2.0, 20.0, 0.78, 1.12);

  const fov = PI / 3.0;
  const cameraZ = (ch / 2.0) / tan(fov / 2.0);

  shaderCanvas.perspective(fov, cw / ch, cameraZ * 0.01, cameraZ * 10);
  shaderCanvas.camera(0, 0, cameraZ * zf, 0, 0, 0, 0, 1, 0);

  shaderCanvas.push();
  shaderCanvas.rotateX(0);
  shaderCanvas.rotateY(0);

  for (let i = 0; i < shaderBlocks.length; i++) {
    const b = shaderBlocks[i];

    const screenX = b.cx + cw * 0.5;
    const screenY = b.cy + ch * 0.5;
    let fScale = getShaderFluidityScale(screenX, screenY);
    if (fScale < 0.05) continue;

    const cell = b.cell;
    const s = cell * gapScale;
    const n = constrain(floor(b.numCubes), LOGO_MIN_CUBES, shaderExtrudeCapCubes());

    shaderCanvas.push();
    shaderCanvas.translate(b.cx, b.cy - cell * 0.5, 0);

    const drawS = s * map(fScale, 0.0, 1.0, 0.1, 1.0);

    for (let z = 0; z < n; z++) {
      shaderCanvas.push();
      shaderCanvas.translate(0, 0, z * cell + cell * 0.5);

      const fr = shaderBrickFaceRgb(b, z);
      shaderCanvas.fill(fr[0], fr[1], fr[2], 255 * fScale);
      shaderCanvas.stroke(strokeRgb.r, strokeRgb.g, strokeRgb.b, 255 * fScale);
      shaderCanvas.strokeWeight(1);

      shaderCanvas.box(drawS, drawS, drawS);
      shaderCanvas.pop();
    }

    shaderCanvas.pop();
  }

  shaderCanvas.pop();

  imageMode(CORNER);
  image(shaderCanvas, 0, 0);
}
