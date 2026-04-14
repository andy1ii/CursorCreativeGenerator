// --- linework.js ---

window.lineworkGridSize = 25;
window.lineworkDensity = 1.0;
window.lineworkLineWeight = 0.6; // Base default weight
/** Second structural ink (mixed into edges + labels). */
window.lineworkAccentColor = '#2268FF';

let _lwPendingBuild = true;
let _lwNodes = [];
let _lwEdges = [];
let _lwLabels = [];
let _lwLastPlaceholderState = null;

function setupLinework() {
  _lwPendingBuild = true;
}

function windowResizedLinework() {
  _lwPendingBuild = true;
}

// Maps canvas coordinates to the smart mask image (or mathematical placeholder) to determine inside/outside
function _checkMaskLw(x, y, img, rect, isPlaceholder) {
  // 1. Procedural Placeholder Shape: Fill the entire screen
  if (isPlaceholder) {
    return true; 
  }

  // 2. Uploaded Image Mask Checking
  if (!img || !img.pixels || img.pixels.length === 0) return false;
  if (x < rect.x || x >= rect.x + rect.w || y < rect.y || y >= rect.y + rect.h) return false;
  
  const ix = floor(map(x, rect.x, rect.x + rect.w, 0, img.width));
  const iy = floor(map(y, rect.y, rect.y + rect.h, 0, img.height));
  const idx = (ix + iy * img.width) * 4;
  
  // Check the alpha channel created by buildMaskImageFromSource
  return img.pixels[idx + 3] > 128; 
}

function buildLinework(isPlaceholder) {
  _lwNodes = [];
  _lwEdges = [];
  _lwLabels = [];
  
  let rect = { x: 0, y: 0, w: width, h: height };
  
  if (!isPlaceholder) {
    if (!logoImg || !logoImg.width) return;
    logoImg.loadPixels();
    rect = getUploadDrawRect(logoImg);
  }

  const step = window.lineworkGridSize || 25;
  const cols = floor(width / step) + 2;
  const rows = floor(height / step) + 2;
  const startX = (width - cols * step) / 2;
  const startY = (height - rows * step) / 2;

  let grid = [];
  let activeNodes = [];

  // 1. Generate regular grid nodes inside the mask (or full screen)
  for (let j = 0; j < rows; j++) {
    grid[j] = [];
    for (let i = 0; i < cols; i++) {
      let x = startX + i * step;
      let y = startY + j * step;
      let active = _checkMaskLw(x, y, logoImg, rect, isPlaceholder);
      let node = { i, j, x, y, active };
      grid[j][i] = node;
      
      if (active) {
        _lwNodes.push(node);
        activeNodes.push(node);
      }
    }
  }

  // 2. Connect grid nodes (Strictly Horizontal, Vertical, and 45-degree)
  const density = window.lineworkDensity || 1.0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      let n1 = grid[j][i];
      if (!n1.active) continue;

      let nRight = grid[j][i + 1];
      let nDown = grid[j + 1][i];
      let nDiag1 = grid[j + 1][i + 1];
      let nDiag2 = i > 0 ? grid[j + 1][i - 1] : null;

      if (nRight && nRight.active && random() < density) _lwEdges.push([n1, nRight, random() < 0.42]);
      if (nDown && nDown.active && random() < density) _lwEdges.push([n1, nDown, random() < 0.42]);
      if (nDiag1 && nDiag1.active && random() < density * 0.8) _lwEdges.push([n1, nDiag1, random() < 0.42]);
      if (nDiag2 && nDiag2.active && random() < density * 0.8) _lwEdges.push([n1, nDiag2, random() < 0.42]);
    }
  }

  // 3. Add clean technical labels
  for (let node of activeNodes) {
    if (random() < 0.04) {
      let degText = [45, 90, 135, 180][floor(random(4))] + "°";
      _lwLabels.push({ x: node.x + 4, y: node.y - 4, text: degText });
    }
  }

  _lwPendingBuild = false;
}

function drawLinework() {
  const bgHex = typeof bgColor !== 'undefined' ? bgColor : '#121211';
  const rawFg = typeof lineColor !== 'undefined' ? lineColor : '#F7F6F2';
  const fgHex =
    typeof window.brandResolveInkForBackground === 'function'
      ? window.brandResolveInkForBackground(bgHex, rawFg)
      : rawFg;
  const rawAccent =
    typeof window.lineworkAccentColor !== 'undefined' ? window.lineworkAccentColor : '#2268FF';
  const accentHex =
    typeof window.brandResolveInkForBackground === 'function'
      ? window.brandResolveInkForBackground(bgHex, rawAccent)
      : rawAccent;

  // Sync DOM background so the letterbox area matches
  if (document.documentElement.style.backgroundColor !== bgHex) {
    document.documentElement.style.background = '';
    document.documentElement.style.backgroundColor = bgHex;
    document.body.style.background = '';
    document.body.style.backgroundColor = bgHex;
  }

  background(bgHex);

  let isPlaceholder = !usingCustomSourceImage || !uploadedSourceImg;

  // Rebuild the geometry if we just swapped between placeholder and image
  if (_lwLastPlaceholderState !== isPlaceholder) {
    _lwPendingBuild = true;
    _lwLastPlaceholderState = isPlaceholder;
  }

  if (_lwPendingBuild) {
    buildLinework(isPlaceholder);
  }

  // Define dynamic weights based on UI variable
  const dynamicLineWeight = window.lineworkLineWeight || 0.6;
  const vertexWeight = dynamicLineWeight * 0.8;
  const vertexRadius = max(2.5, dynamicLineWeight * 2.5);

  // Draw Structural Lines (primary + accent)
  strokeWeight(dynamicLineWeight);
  for (let edge of _lwEdges) {
    const useAccent = edge.length > 2 && edge[2] === true;
    stroke(useAccent ? accentHex : fgHex);
    line(edge[0].x, edge[0].y, edge[1].x, edge[1].y);
  }

  // Draw Vertices (Scaled slightly with line weight)
  fill(bgHex);
  stroke(fgHex);
  strokeWeight(vertexWeight);
  for (let node of _lwNodes) {
    circle(node.x, node.y, vertexRadius);
  }

  // Draw Engineering Labels
  fill(accentHex);
  noStroke();
  textSize(6.5);
  textAlign(LEFT, CENTER);
  if (typeof cursorFont !== 'undefined' && cursorFont) {
    textFont(cursorFont);
  } else {
    textFont('monospace');
  }
  for (let lbl of _lwLabels) {
    text(lbl.text, lbl.x, lbl.y);
  }
}