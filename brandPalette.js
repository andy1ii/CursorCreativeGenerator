/**
 * Cursor Creative Generator — design system colors (neutral + extended strips, 100% only).
 */
var BRAND_NEUTRAL = {
  PURE_BLACK: '#000000',
  CHARCOAL: '#121211',
  ORANGE: '#F44E00',
  OFF_WHITE: '#F7F6F2',
  PURE_WHITE: '#FFFFFF',
};

/** Primary brand orange (same as neutral strip). */
var BRAND_ORANGE = '#F44E00';

/**
 * Extended palette — nine swatches, 100% (left → right as in brand spec).
 * ROYAL_BLUE / FOREST_GREEN kept as aliases for flow defaults.
 */
var BRAND_EXTENDED = {
  ROYAL_BLUE: '#2268FF',
  FOREST_GREEN: '#2C9F28',
  TEAL: '#31A8BF',
  LAVENDER: '#8C89E7',
  BROWN: '#916031',
  OLIVE_GOLD: '#A88D02',
  PINK: '#EC77BF',
  ORANGE_RED: '#F44E00',
  ORANGE_LIGHT: '#FF7433',
};

/**
 * Raster (cube) logo defaults — charcoal field + brand orange fills; grid reads on bg.
 */
var BRAND_RASTER_NEUTRAL = {
  bg: '#121211',
  line: '#000000',
  fill: '#F44E00',
  accent: '#F44E00',
};

/**
 * Kinetic (mesh) — syntax + glyph accents use only canonical palette hex (opaque).
 */
var BRAND_KINETIC_SYNTAX = {
  stageBg: BRAND_NEUTRAL.PURE_WHITE,
  bg: BRAND_NEUTRAL.PURE_WHITE,
  comment: '#8C89E7',
  keyword: '#F44E00',
  func: '#2268FF',
  var: '#121211',
  num: '#FF7433',
  operator: '#A88D02',
  default: '#121211',
  lineNum: '#916031',
  cursor: '#000000',
  meshUiPrimary: '#121211',
  glyphAccents: [
    '#2268FF',
    '#2C9F28',
    '#31A8BF',
    '#8C89E7',
    '#916031',
    '#A88D02',
    '#EC77BF',
    '#F44E00',
    '#FF7433',
  ],
};

/** Flat list of every canonical hex (for snapping uploads of palette PNGs to spec values). */
function getBrandPaletteHexCatalog() {
  const out = [];
  const add = (h) => {
    if (h && typeof h === 'string') out.push(h);
  };
  Object.values(BRAND_NEUTRAL).forEach(add);
  Object.values(BRAND_RASTER_NEUTRAL).forEach(add);
  Object.keys(BRAND_KINETIC_SYNTAX).forEach(function (k) {
    const v = BRAND_KINETIC_SYNTAX[k];
    if (typeof v === 'string') add(v);
    else if (Array.isArray(v)) v.forEach(add);
  });
  add(BRAND_ORANGE);
  Object.values(BRAND_EXTENDED).forEach(add);
  const seen = new Set();
  return out.filter((h) => {
    const k = h.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

window.getBrandPaletteHexCatalog = getBrandPaletteHexCatalog;

// --- Brand color-combination rules (no near-black ink on chromatic fields) ---

function brandParseHexRgb(hex) {
  var h = String(hex == null ? '' : hex)
    .replace(/^#/, '')
    .trim();
  if (h.length === 3 && /^[0-9a-fA-F]{3}$/.test(h)) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  if (h.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16)
  };
}

function brandColorLum01(rgb) {
  if (!rgb) return 0;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

function brandColorChroma01(rgb) {
  if (!rgb) return 0;
  var r = rgb.r / 255;
  var g = rgb.g / 255;
  var b = rgb.b / 255;
  var mx = Math.max(r, g, b);
  var mn = Math.min(r, g, b);
  return mx - mn;
}

/**
 * Backgrounds where dark neutral ink is OK: light paper, near-black fields, or neutral grays.
 * Chromatic colors (orange, green, blue, brown, etc.) → use white/light ink, not black.
 */
function brandBackgroundAllowsDarkInk(bgHex) {
  var rgb = brandParseHexRgb(bgHex);
  if (!rgb) return true;
  var lum = brandColorLum01(rgb);
  var chr = brandColorChroma01(rgb);
  if (lum > 0.78 && chr < 0.09) return true;
  if (lum < 0.1) return true;
  if (chr < 0.055) return true;
  return false;
}

function brandIsNearBlackInk(hex) {
  var rgb = brandParseHexRgb(hex);
  if (!rgb) return false;
  return brandColorLum01(rgb) < 0.14 && brandColorChroma01(rgb) < 0.07;
}

/**
 * If ink is near-black and the field is chromatic, return white; otherwise return ink unchanged.
 */
function brandResolveInkForBackground(bgHex, inkHex) {
  if (inkHex == null || inkHex === '') return inkHex;
  if (brandBackgroundAllowsDarkInk(bgHex)) return inkHex;
  if (!brandIsNearBlackInk(inkHex)) return inkHex;
  return typeof BRAND_NEUTRAL !== 'undefined' ? BRAND_NEUTRAL.PURE_WHITE : '#FFFFFF';
}

window.brandResolveInkForBackground = brandResolveInkForBackground;
window.brandBackgroundAllowsDarkInk = brandBackgroundAllowsDarkInk;
window.brandIsNearBlackInk = brandIsNearBlackInk;
window.brandParseHexRgb = brandParseHexRgb;
