/**
 * Shaders mode — inverted x-ray look + DOF (GPU).
 * Depth from luma; color from inverted RGB graded by toolbar swatches (quadratic blend, not muddy scalar × tone).
 * Style 1: blurred silhouette of the upload (subject shape) + soft metaball merge inside it; swatch gradient + glow; no photo texture in the fill.
 * Style 2: inverted x-ray + isotropic DOF + white plate.
 * Upload: image is cover-scaled to fill the canvas (edges crop) so it bleeds edge-to-edge.
 */

window.dofBgColor = '#F7F6F2';
window.dofBokehTint = '#FFFFFF';
window.dofFocusTint = '#121211';
window.dofVignetteTint = '#000000';

window.dofFocusDepth = 0.18;
window.dofBlurStrength = 1.45;
window.dofDepthMix = 0.62;
window.dofBokehBoost = 0.5;

window.dofWebglCanvas = null;
window.currentShadersStyle = 'Style 1';

let _dofShader = null;
let _dofBufW = 0;
let _dofBufH = 0;
window._dofPlaceholderTex = null;
/** Full-viewport 2D buffer: upload scaled with “cover” so Shaders mode bleeds edge-to-edge (no letterbox). */
let _dofBleedPg = null;

function dofParseHexRgb(hex) {
  const h = String(hex || '#000000')
    .replace('#', '')
    .trim();
  const full =
    h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return {
    r: (parseInt(full.slice(0, 2), 16) || 0) / 255,
    g: (parseInt(full.slice(2, 4), 16) || 0) / 255,
    b: (parseInt(full.slice(4, 6), 16) || 0) / 255
  };
}

function dofRgbCssFromFloats(r, g, b) {
  return (
    'rgb(' +
    Math.round(constrain(r * 255, 0, 255)) +
    ',' +
    Math.round(constrain(g * 255, 0, 255)) +
    ',' +
    Math.round(constrain(b * 255, 0, 255)) +
    ')'
  );
}

/** CSS `background` string for page chrome (letterbox outside canvas). */
window.getShadersDomGradientCss = function () {
  const base = dofParseHexRgb(typeof dofBgColor !== 'undefined' ? dofBgColor : '#F7F6F2');
  const mixTowardBase = function (t) {
    return {
      r: 1 * (1 - t) + base.r * t,
      g: 1 * (1 - t) + base.g * t,
      b: 1 * (1 - t) + base.b * t
    };
  };
  const mid = mixTowardBase(0.2);
  const bot = mixTowardBase(0.38);
  return (
    'linear-gradient(165deg, #ffffff 0%, #ffffff 28%, ' +
    dofRgbCssFromFloats(mid.r, mid.g, mid.b) +
    ' 55%, ' +
    dofRgbCssFromFloats(bot.r, bot.g, bot.b) +
    ' 100%)'
  );
}

/** White-forward gradient on the p5 canvas (both styles). */
function dofDrawMainGradient() {
  const base = dofParseHexRgb(typeof dofBgColor !== 'undefined' ? dofBgColor : '#F7F6F2');
  const mixTowardBase = function (t) {
    return {
      r: Math.round(255 * (1 - t) + base.r * 255 * t),
      g: Math.round(255 * (1 - t) + base.g * 255 * t),
      b: Math.round(255 * (1 - t) + base.b * 255 * t)
    };
  };
  const mid = mixTowardBase(0.18);
  const bot = mixTowardBase(0.36);
  const ctx = drawingContext;
  const grd = ctx.createLinearGradient(0, 0, width * 0.9, height * 1.08);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.3, '#ffffff');
  grd.addColorStop(0.52, 'rgb(' + mid.r + ',' + mid.g + ',' + mid.b + ')');
  grd.addColorStop(1, 'rgb(' + bot.r + ',' + bot.g + ',' + bot.b + ')');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, width, height);
}

function dofVertSrc() {
  return `
attribute vec3 aPosition;
attribute vec2 aTexCoord;
uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
varying vec2 vTexCoord;
void main() {
  vTexCoord = aTexCoord;
  gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(aPosition, 1.0);
}
`;
}

function dofFragSrc() {
  return `
#ifdef GL_ES
precision mediump float;
#endif

uniform sampler2D tex0;
uniform vec2 uResolution;
uniform float uFocus;
uniform float uMaxBlurPx;
uniform float uDepthMix;
uniform float uBokehBoost;
uniform vec3 uShadowRgb;
uniform vec3 uMidRgb;
uniform vec3 uHiRgb;
uniform vec3 uGradTopRgb;
uniform vec3 uGradBotRgb;
uniform float uStyle;
uniform float uStyle2RefL;

varying vec2 vTexCoord;

vec3 rgbAt(vec2 uv) {
  return texture2D(tex0, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
}

float lumAt(vec2 uv) {
  return dot(rgbAt(uv), vec3(0.2126, 0.7152, 0.0722));
}

float alphaAt(vec2 uv) {
  return texture2D(tex0, clamp(uv, vec2(0.001), vec2(0.999))).a;
}

float depthAt(vec2 uv) {
  float lum = lumAt(uv);
  vec2 d = uv - vec2(0.5);
  float radial = clamp(length(d) * 2.25, 0.0, 1.0);
  return mix(radial, lum, uDepthMix);
}

float maskSample(vec2 tuv) {
  vec3 c = rgbAt(tuv);
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(c.r, max(c.g, c.b));
  float al = alphaAt(tuv);
  float lightBg = step(0.48, uStyle2RefL);
  float key = mix(L, 1.0 - L, lightBg);
  key = max(key, mx * mix(0.94, 0.62, lightBg));
  float mLo = 0.015 + (1.0 - uDepthMix) * 0.2;
  float mHi = 0.48 + uDepthMix * 0.42;
  float m = smoothstep(mLo, mHi, key) * smoothstep(0.0, 0.42, al + 0.1);
  return pow(clamp(m, 0.0, 1.0), 0.7 + uBokehBoost * 0.22);
}

float subjectSilhouette(vec2 uv) {
  vec2 px = vec2(1.0 / max(uResolution.x, 1.0), 1.0 / max(uResolution.y, 1.0));
  float rad = (0.65 + uBokehBoost * 4.2) * uMaxBlurPx;
  vec2 s = vec2(px.x * rad, px.y * rad);
  float acc = maskSample(uv) * 0.24;
  acc += maskSample(uv + vec2(s.x, 0.0)) * 0.07;
  acc += maskSample(uv - vec2(s.x, 0.0)) * 0.07;
  acc += maskSample(uv + vec2(0.0, s.y)) * 0.07;
  acc += maskSample(uv - vec2(0.0, s.y)) * 0.07;
  acc += maskSample(uv + vec2(s.x, s.y)) * 0.055;
  acc += maskSample(uv - vec2(s.x, s.y)) * 0.055;
  acc += maskSample(uv + vec2(s.x, -s.y)) * 0.055;
  acc += maskSample(uv + vec2(-s.x, s.y)) * 0.055;
  acc += maskSample(uv + vec2(s.x * 1.85, 0.0)) * 0.04;
  acc += maskSample(uv - vec2(s.x * 1.85, 0.0)) * 0.04;
  acc += maskSample(uv + vec2(0.0, s.y * 1.85)) * 0.04;
  acc += maskSample(uv - vec2(0.0, s.y * 1.85)) * 0.04;
  acc += maskSample(uv + vec2(s.x * 0.5, s.y * 0.5)) * 0.06;
  acc += maskSample(uv - vec2(s.x * 0.5, s.y * 0.5)) * 0.06;
  return clamp(acc * 1.02, 0.0, 1.0);
}

float metaField(vec2 q, float eps, float wt) {
  float F = 0.0;
  F += wt * 1.1 / (dot(q - vec2(0.38, 0.30), q - vec2(0.38, 0.30)) + eps);
  F += wt * 1.02 / (dot(q - vec2(0.55, 0.31), q - vec2(0.55, 0.31)) + eps);
  F += wt * 1.08 / (dot(q - vec2(0.46, 0.44), q - vec2(0.46, 0.44)) + eps);
  F += wt * 1.0 / (dot(q - vec2(0.58, 0.46), q - vec2(0.58, 0.46)) + eps);
  F += wt * 0.95 / (dot(q - vec2(0.42, 0.56), q - vec2(0.42, 0.56)) + eps);
  F += wt * 0.92 / (dot(q - vec2(0.56, 0.58), q - vec2(0.56, 0.58)) + eps);
  F += wt * 0.82 / (dot(q - vec2(0.48, 0.68), q - vec2(0.48, 0.68)) + eps);
  F += wt * 0.68 / (dot(q - vec2(0.72, 0.62), q - vec2(0.72, 0.62)) + eps);
  return F;
}

void main() {
  vec2 uv = vTexCoord;

  if (uStyle >= 0.5) {
    float sil = subjectSilhouette(uv);
    float silHard = maskSample(uv);

    vec2 p = uv - vec2(0.5);
    float ca = cos(uFocus * 6.2831853);
    float sa = sin(uFocus * 6.2831853);
    vec2 q = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca) + vec2(0.5);

    float eps = 0.00065 + uBokehBoost * 0.0038;
    float wt = 0.014 * uMaxBlurPx;
    float F = metaField(q, eps, wt);
    float mb = smoothstep(2.0, 11.0, F) * sil;
    float body = sil + mb * sil * 0.5;
    body = clamp(body, 0.0, 1.0);
    float edgeSoft = mix(0.04, 0.22, uDepthMix);
    body = smoothstep(edgeSoft, 0.97, body);
    body = pow(body, 0.9 + uBokehBoost * 0.08);

    float gx = uv.x * 0.58 + uv.y * 0.42;
    float gy = body * 0.48 + gx * 0.5 + silHard * 0.15;
    vec3 col = mix(uShadowRgb, uMidRgb, smoothstep(0.0, 0.58, gy));
    col = mix(col, uHiRgb, smoothstep(0.2, 1.0, gy + body * 0.2));
    col = clamp(col, 0.0, 1.0);

    float edge = body * (1.0 - body);
    col += uHiRgb * pow(edge, 0.78) * (0.32 + uBokehBoost * 0.5);
    col = clamp(col, 0.0, 1.0);

    vec3 plate = mix(uGradTopRgb, uGradBotRgb, uv.y);
    plate = mix(plate, vec3(0.93, 0.935, 0.95), 0.2);
    vec3 rgb = mix(plate, col, body);

    float a = alphaAt(uv);
    gl_FragColor = vec4(rgb, max(a, body));
  } else {
    float d = depthAt(uv);
    vec2 blurAx = vec2(1.0, 1.0);

    float coc = abs(d - uFocus);
    float blurPx = coc * uMaxBlurPx * (6.0 + uBokehBoost * 10.0);
    blurPx = clamp(blurPx, 0.0, uMaxBlurPx * 8.0);
    float blurUv = blurPx / max(uResolution.x, 1.0);

    vec3 cSharp = rgbAt(uv);
    vec3 accRgb = cSharp;
    
    vec2 offs[8];
    offs[0] = vec2(1.0, 0.0);
    offs[1] = vec2(-1.0, 0.0);
    offs[2] = vec2(0.0, 1.0);
    offs[3] = vec2(0.0, -1.0);
    offs[4] = vec2(0.707, 0.707);
    offs[5] = vec2(-0.707, 0.707);
    offs[6] = vec2(0.707, -0.707);
    offs[7] = vec2(-0.707, -0.707);

    // Unrolled loop to bypass p5.js FES injection
    accRgb += rgbAt(uv + offs[0] * blurAx * blurUv) + rgbAt(uv + offs[0] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[1] * blurAx * blurUv) + rgbAt(uv + offs[1] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[2] * blurAx * blurUv) + rgbAt(uv + offs[2] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[3] * blurAx * blurUv) + rgbAt(uv + offs[3] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[4] * blurAx * blurUv) + rgbAt(uv + offs[4] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[5] * blurAx * blurUv) + rgbAt(uv + offs[5] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[6] * blurAx * blurUv) + rgbAt(uv + offs[6] * blurAx * blurUv * 0.55);
    accRgb += rgbAt(uv + offs[7] * blurAx * blurUv) + rgbAt(uv + offs[7] * blurAx * blurUv * 0.55);
    
    vec3 cBlur = accRgb / 17.0; // 1 center tap + (8 offsets * 2 inner/outer) = 17

    float sharpW = 1.0 - smoothstep(0.0, 0.45, coc);
    vec3 cMix = mix(cBlur, cSharp, sharpW);

    vec3 plate = mix(uGradTopRgb, uGradBotRgb, uv.y);

    vec3 inv = vec3(1.0) - cMix;
    inv = clamp(inv * 1.06 - 0.02, 0.0, 1.0);
    float t = dot(inv, vec3(0.2126, 0.7152, 0.0722));
    t = clamp(t, 0.0, 1.0);
    float s = 1.0 - t;
    vec3 weightCol = uShadowRgb * s * s + uMidRgb * 2.0 * s * t + uHiRgb * t * t;
    vec3 rgb = inv * weightCol * 1.75;
    rgb = clamp(rgb, 0.0, 1.0);
    float clearAmt = smoothstep(0.58, 0.94, t);
    rgb = mix(rgb, plate, clearAmt * 0.88);

    float a = alphaAt(uv);
    gl_FragColor = vec4(rgb, a);
  }
}
`;
}

window.invalidateDofShader = function () {
  _dofShader = null;
};

function ensureDofShader(pg) {
  if (_dofShader) return;
  try {
    _dofShader = pg.createShader(dofVertSrc(), dofFragSrc());
  } catch (e) {
    console.warn('DOF shader compile', e);
    _dofShader = null;
  }
}

function dofStyleUniform() {
  const s = typeof window.currentShadersStyle === 'string' ? window.currentShadersStyle : 'Style 1';
  return s === 'Style 1' ? 1.0 : 0.0;
}

function ensureDofBleedPg(w, h) {
  w = max(1, floor(w));
  h = max(1, floor(h));
  if (!_dofBleedPg) {
    _dofBleedPg = createGraphics(w, h);
    _dofBleedPg.pixelDensity(1);
  } else if (_dofBleedPg.width !== w || _dofBleedPg.height !== h) {
    _dofBleedPg.resizeCanvas(w, h);
  }
}

/** Scale image with aspect preserved so it covers dest (may crop); centered on dest. */
function dofCoverBlitUploadToPg(img, dest) {
  const iw = max(img.width, 1);
  const ih = max(img.height, 1);
  const cw = max(1, dest.width);
  const ch = max(1, dest.height);
  const scale = max(cw / iw, ch / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (cw - dw) * 0.5;
  const dy = (ch - dh) * 0.5;
  dest.image(img, dx, dy, dw, dh, 0, 0, iw, ih);
}

/** Center-pixel luma 0–1: Style 1 (metaball) uses it to tell light vs dark backgrounds for masking. */
function dofUploadCenterLuma(img) {
  if (!img || !img.width) return 0.5;
  try {
    img.loadPixels();
    const w = img.width;
    const h = img.height;
    const cx = constrain(floor(w * 0.5), 0, w - 1);
    const cy = constrain(floor(h * 0.5), 0, h - 1);
    const o = 4 * (cx + cy * w);
    const px = img.pixels;
    if (!px || px.length < o + 3) return 0.5;
    return constrain(
      (0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]) / 255,
      0,
      1
    );
  } catch (e) {
    return 0.5;
  }
}

function ensureDofBuffer(w, h) {
  w = max(1, floor(w));
  h = max(1, floor(h));
  if (!window.dofWebglCanvas) {
    window.dofWebglCanvas = createGraphics(w, h, WEBGL);
    window.dofWebglCanvas.pixelDensity(1);
    _dofBufW = w;
    _dofBufH = h;
    ensureDofShader(window.dofWebglCanvas);
    return;
  }
  if (w !== _dofBufW || h !== _dofBufH) {
    window.dofWebglCanvas.resizeCanvas(w, h);
    _dofBufW = w;
    _dofBufH = h;
  }
}

function setupShadersMode() {
  if (typeof width === 'number' && typeof height === 'number') {
    ensureDofBuffer(width, height);
  }
}

function windowResizedShaders() {
  if (typeof width === 'number' && typeof height === 'number') {
    ensureDofBuffer(width, height);
  }
}

function drawShadersPlaceholder() {
  if (typeof window.getShadersDomGradientCss === 'function') {
    try {
      const css = window.getShadersDomGradientCss();
      document.documentElement.style.background = css;
      document.documentElement.style.backgroundColor = '';
      document.body.style.background = css;
      document.body.style.backgroundColor = '';
    } catch (e) {}
  }

  // 1. Create or resize the procedural graphics buffer
  // Use a lower resolution (15%) for extremely fast CPU pixel math; 
  // WebGL's interpolation will smoothly upscale it, adding to the glassy blur effect.
  const pw = max(1, floor(width * 0.15));
  const ph = max(1, floor(height * 0.15));

  if (!window._dofPlaceholderTex) {
    window._dofPlaceholderTex = createGraphics(pw, ph);
    window._dofPlaceholderTex.pixelDensity(1);
  } else if (window._dofPlaceholderTex.width !== pw || window._dofPlaceholderTex.height !== ph) {
    window._dofPlaceholderTex.resizeCanvas(pw, ph);
  }

  const pg = window._dofPlaceholderTex;
  const t = frameCount * 0.008; // Smooth, dramatic speed

  // 2. Generate Domain-Warped "Rifts and Waves" purely in Grayscale
  pg.loadPixels();
  const px = pg.pixels;
  
  // noprotect
  for (let y = 0; y < ph; y++) {
    // noprotect
    for (let x = 0; x < pw; x++) {
      // Base coordinates
      let nx = x * 0.02;
      let ny = y * 0.02;
      
      // First layer of warp
      let qx = noise(nx, ny, t) * 2.0 - 1.0;
      let qy = noise(nx + 5.2, ny + 1.3, t) * 2.0 - 1.0;
      
      // Second layer of warp (recursive distortion for fluid complexity)
      let rx = noise(nx + 4.0 * qx, ny + 4.0 * qy, t * 1.2) * 2.0 - 1.0;
      let ry = noise(nx + 2.3 * qx, ny + 2.8 * qy, t * 1.1) * 2.0 - 1.0;
      
      // Generate dramatic sweeping waves using sine interference
      let wave = sin(nx * 5.0 + rx * 5.0 + ny * 4.0 + ry * 5.0);
      
      // Create sharp rifts using power/abs
      // This creates wide smooth peaks and incredibly sharp, deep valleys (rifts)
      let rifts = pow(abs(wave), 0.25); 
      
      // Add underlying fluid body variation
      let body = noise(nx + rx * 1.5, ny + ry * 1.5);
      
      // Mix together into a grayscale luminance map (The shader will color this)
      let luma = (rifts * 0.8 + body * 0.2) * 255;
      
      let idx = (x + y * pw) * 4;
      px[idx] = luma;
      px[idx + 1] = luma;
      px[idx + 2] = luma;
      px[idx + 3] = 255;
    }
  }
  pg.updatePixels();

  // 3. Ensure the shader and main buffer are ready
  ensureDofBuffer(width, height);

  // If shader compilation fails, fallback to drawing the raw texture
  if (!_dofShader || !window.dofWebglCanvas) {
    dofDrawMainGradient();
    image(pg, 0, 0, width, height);
    return;
  }

  // 4. Setup colors and uniforms to match current UI values
  const base = dofParseHexRgb(typeof dofBgColor !== 'undefined' ? dofBgColor : '#F7F6F2');
  const gradBot = {
    r: 0.55 + base.r * 0.45,
    g: 0.55 + base.g * 0.45,
    b: 0.55 + base.b * 0.45
  };

  const shadow = dofParseHexRgb(typeof dofVignetteTint !== 'undefined' ? dofVignetteTint : '#000000');
  const mid = dofParseHexRgb(typeof dofFocusTint !== 'undefined' ? dofFocusTint : '#121211');
  const hi = dofParseHexRgb(typeof dofBokehTint !== 'undefined' ? dofBokehTint : '#FFFFFF');

  // Animate the focus depth slightly around its UI value for a breathing motion effect
  let baseFocus = constrain(typeof dofFocusDepth === 'number' ? dofFocusDepth : 0.42, 0, 1);
  let animatedFocus = constrain(baseFocus + sin(t * 2.0) * 0.1, 0, 1); 

  const blurBase = map(constrain(typeof dofBlurStrength === 'number' ? dofBlurStrength : 1.15, 0.15, 3.5), 0.15, 3.5, 0.8, 6.5);
  const maxBlurPx = blurBase;
  const depthMix = constrain(typeof dofDepthMix === 'number' ? dofDepthMix : 0.38, 0, 1);
  const bokehBoost = constrain(typeof dofBokehBoost === 'number' ? dofBokehBoost : 0.35, 0, 1);

  // 5. Render the procedural texture through the WebGL shader
  const webglPg = window.dofWebglCanvas;
  webglPg.push();
  webglPg.clear();
  webglPg.shader(_dofShader);
  _dofShader.setUniform('tex0', pg);
  _dofShader.setUniform('uResolution', [width, height]);
  _dofShader.setUniform('uFocus', animatedFocus); 
  _dofShader.setUniform('uMaxBlurPx', maxBlurPx);
  _dofShader.setUniform('uDepthMix', depthMix);
  _dofShader.setUniform('uBokehBoost', bokehBoost);
  _dofShader.setUniform('uShadowRgb', [shadow.r, shadow.g, shadow.b]);
  _dofShader.setUniform('uMidRgb', [mid.r, mid.g, mid.b]);
  _dofShader.setUniform('uHiRgb', [hi.r, hi.g, hi.b]);
  _dofShader.setUniform('uGradTopRgb', [1, 1, 1]);
  _dofShader.setUniform('uGradBotRgb', [gradBot.r, gradBot.g, gradBot.b]);
  _dofShader.setUniform('uStyle', dofStyleUniform());
  _dofShader.setUniform('uStyle2RefL', 0.6); // Mock center luma for the mask
  
  webglPg.noStroke();
  webglPg.rectMode(CENTER);
  webglPg.rect(0, 0, width, height);
  webglPg.resetShader();
  webglPg.pop();

  // 6. Draw the stylized result to the main canvas
  dofDrawMainGradient();
  imageMode(CORNER);
  image(webglPg, 0, 0, width, height);
}

function drawShadersMode() {
  if (typeof window.getShadersDomGradientCss === 'function') {
    try {
      const css = window.getShadersDomGradientCss();
      document.documentElement.style.background = css;
      document.documentElement.style.backgroundColor = '';
      document.body.style.background = css;
      document.body.style.backgroundColor = '';
    } catch (e) {}
  }

  if (
    typeof uploadedSourceImg === 'undefined' ||
    !uploadedSourceImg ||
    typeof usingCustomSourceImage === 'undefined' ||
    !usingCustomSourceImage
  ) {
    drawShadersPlaceholder();
    return;
  }

  ensureDofBleedPg(width, height);
  _dofBleedPg.clear();
  dofCoverBlitUploadToPg(uploadedSourceImg, _dofBleedPg);

  ensureDofBuffer(width, height);

  const base = dofParseHexRgb(typeof dofBgColor !== 'undefined' ? dofBgColor : '#F7F6F2');
  const gradBot = {
    r: 0.55 + base.r * 0.45,
    g: 0.55 + base.g * 0.45,
    b: 0.55 + base.b * 0.45
  };

  if (!_dofShader || !window.dofWebglCanvas) {
    dofDrawMainGradient();
    imageMode(CORNER);
    image(_dofBleedPg, 0, 0, width, height);
    return;
  }

  const pg = window.dofWebglCanvas;
  const shadow = dofParseHexRgb(
    typeof dofVignetteTint !== 'undefined' ? dofVignetteTint : '#000000'
  );
  const mid = dofParseHexRgb(
    typeof dofFocusTint !== 'undefined' ? dofFocusTint : '#121211'
  );
  const hi = dofParseHexRgb(
    typeof dofBokehTint !== 'undefined' ? dofBokehTint : '#FFFFFF'
  );

  const focus = constrain(
    typeof dofFocusDepth === 'number' ? dofFocusDepth : 0.42,
    0,
    1
  );
  const blurBase = map(
    constrain(typeof dofBlurStrength === 'number' ? dofBlurStrength : 1.15, 0.15, 3.5),
    0.15,
    3.5,
    0.8,
    6.5
  );
  const maxBlurPx = blurBase;
  const depthMix = constrain(
    typeof dofDepthMix === 'number' ? dofDepthMix : 0.38,
    0,
    1
  );
  const bokehBoost = constrain(
    typeof dofBokehBoost === 'number' ? dofBokehBoost : 0.35,
    0,
    1
  );

  pg.push();
  pg.clear();
  pg.shader(_dofShader);
  _dofShader.setUniform('tex0', _dofBleedPg);
  _dofShader.setUniform('uResolution', [width, height]);
  _dofShader.setUniform('uFocus', focus);
  _dofShader.setUniform('uMaxBlurPx', maxBlurPx);
  _dofShader.setUniform('uDepthMix', depthMix);
  _dofShader.setUniform('uBokehBoost', bokehBoost);
  _dofShader.setUniform('uShadowRgb', [shadow.r, shadow.g, shadow.b]);
  _dofShader.setUniform('uMidRgb', [mid.r, mid.g, mid.b]);
  _dofShader.setUniform('uHiRgb', [hi.r, hi.g, hi.b]);
  _dofShader.setUniform('uGradTopRgb', [1, 1, 1]);
  _dofShader.setUniform('uGradBotRgb', [gradBot.r, gradBot.g, gradBot.b]);
  _dofShader.setUniform('uStyle', dofStyleUniform());
  _dofShader.setUniform('uStyle2RefL', dofUploadCenterLuma(uploadedSourceImg));
  pg.noStroke();
  pg.rectMode(CENTER);
  pg.rect(0, 0, width, height);
  pg.resetShader();
  pg.pop();

  dofDrawMainGradient();
  imageMode(CORNER);
  image(pg, 0, 0, width, height);
}