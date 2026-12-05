(() => {
  "use strict";
  const KEY = "izzy-feltclub-stock-planner-v1";
  const BACKUP = "izzy-feltclub-stock-planner";
  const SHAPES = ["circle", "heart", "star"];
  const CATEGORIES = ["ruffles", "felt", "tape"];
  const CATEGORY_LABELS = { ruffles: "Ruffles", felt: "Felt", tape: "Tape" };
  const DEFAULT_SHAPE_CM = { circle: 43, heart: 50, star: 57 };
  const BASE_BOUNDS = { circle: { width: 12, height: 12 }, heart: { width: 13.5, height: 14 }, star: { width: 13.5, height: 14 } };
  const HAT_BOUNDS = { width: 5, height: 7 };
  const COLLAR_CM = 10;
  const MAX_LAYOUT_PIECES = 500;
  const MAX_LAYOUT_TOLERANCE = 10;
  let state = { shapeCm: { ...DEFAULT_SHAPE_CM }, colors: [], toys: [], purchases: {}, layoutToleranceCm: 1 };
  let activeStockCategory = "ruffles";
  let loadWarning = "";
  let packingCacheKey = "";
  let packingCache = new Map();
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const id = () => window.crypto && crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const escape = (value) => String(value == null ? "" : value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const number = (value, fallback = 0) => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : fallback; };
  const cm = (value) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(Math.round(Number(value || 0) * 100) / 100);

  function normalize(raw) {
    if (!raw || typeof raw !== "object") throw new Error("The backup does not contain a planner.");
    const result = { shapeCm: {}, colors: [], toys: [], purchases: {}, layoutToleranceCm: Math.min(MAX_LAYOUT_TOLERANCE, number(raw.layoutToleranceCm, 1)) };
    SHAPES.forEach((shape) => {
      const value = raw.shapeCm && Object.prototype.hasOwnProperty.call(raw.shapeCm, shape) ? raw.shapeCm[shape] : DEFAULT_SHAPE_CM[shape];
      result.shapeCm[shape] = value === null || value === "" ? null : number(value, DEFAULT_SHAPE_CM[shape]);
    });
    const rawColors = Array.isArray(raw.colors) ? raw.colors : (Array.isArray(raw.materials) ? raw.materials : []);
    rawColors.forEach((color) => {
      if (!color || !String(color.name || "").trim()) return;
      const category = CATEGORIES.includes(color.category) ? color.category : "ruffles";
      const normalized = {
        id: String(color.id || id()),
        name: String(color.name).trim().slice(0, 50),
        category,
        stockCm: number(color.stockCm ?? color.stockAmount, 0),
        widthCm: number(color.widthCm, category === "felt" ? number(color.stockCm ?? color.stockAmount, 0) : 20),
        lengthCm: number(color.lengthCm, category === "felt" ? 20 : 0),
        hex: /^#[0-9a-fA-F]{6}$/.test(color.hex || "") ? color.hex : "#ff83c7"
      };
      result.colors.push(normalized);
    });
    const rawPurchases = raw.purchases && typeof raw.purchases === "object" ? raw.purchases : {};
    Object.entries(rawPurchases).forEach(([colorId, purchase]) => {
      const amount = number(purchase && purchase.amount, 0);
      if (amount > 0 && result.colors.some((color) => color.id === colorId)) result.purchases[colorId] = { amount };
    });
    const materialFor = (value, category) => {
      const materialId = String(value || "");
      return result.colors.some((color) => color.id === materialId && color.category === category) ? materialId : "";
    };
    if (Array.isArray(raw.toys)) raw.toys.forEach((toy) => {
      if (!toy) return;
      const oldRuffles = Array.isArray(toy.ruffles) ? toy.ruffles : [];
      const ruffles = oldRuffles.map((entry) => materialFor(typeof entry === "object" ? entry.colorId : entry, "ruffles"));
      const extras = (Array.isArray(toy.extras) ? toy.extras : []).map((entry) => materialFor(typeof entry === "object" ? (entry.tapeId || entry.colorId) : entry, "tape")).filter(Boolean);
      result.toys.push({
        id: String(toy.id || id()),
        name: String(toy.name || "").slice(0, 80),
        quantity: Math.max(1, Math.floor(number(toy.quantity, 1))),
        shape: SHAPES.includes(toy.shape) ? toy.shape : "circle",
        baseFelt: materialFor(toy.baseFelt || toy.baseColor || toy.baseColour, "felt"),
        hatFelt: materialFor(toy.hatFelt || toy.hatColor || toy.hatColour, "felt"),
        ruffles,
        collar: materialFor(toy.collar || toy.ruffleCollar, "ruffles"),
        extras
      });
    });
    return result;
  }

  try {
    const saved = localStorage.getItem(KEY);
    if (saved) state = normalize(JSON.parse(saved));
  } catch (error) {
    loadWarning = "Saved browser data could not be read. Import a backup if you have one; changes now will start a fresh plan.";
  }

  const saveStatus = $("#saveStatus");
  const saveWrap = $(".save-state");
  const stockRows = $("#stockRows");
  const toyRows = $("#toyRows");
  if (loadWarning) { $("#storageWarning").textContent = loadWarning; $("#storageWarning").hidden = false; }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      saveStatus.textContent = "Saved here";
      saveWrap.classList.remove("error");
      if (loadWarning) { loadWarning = ""; $("#storageWarning").hidden = true; }
    } catch (error) {
      saveStatus.textContent = "Could not save in this browser";
      saveWrap.classList.add("error");
    }
  }
  const findColor = (colorId, category) => state.colors.find((color) => color.id === colorId && (!category || color.category === category));
  const MATERIAL_FIELDS = {
    baseFelt: { category: "felt", label: "Base felt" },
    hatFelt: { category: "felt", label: "Hat felt" },
    ruffles: { category: "ruffles", label: "Ruffle", repeat: true },
    collar: { category: "ruffles", label: "Ruffle collar" },
    extras: { category: "tape", label: "Tape", repeat: true }
  };
  const swatch = (color) => '<span class="swatch" aria-hidden="true" style="--swatch:' + escape(color.hex) + '"></span>';

  function materialButton(toy, field, index) {
    const { category, label, repeat } = MATERIAL_FIELDS[field];
    const color = findColor(repeat ? toy[field][index] : toy[field], category);
    const adding = repeat && index === undefined;
    const icon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
    const action = color ? label + (repeat ? " " + (index + 1) : "") + ": " + color.name : "Add " + label.toLowerCase();
    return '<button class="material-trigger' + (color ? " has-material" : "") + '" type="button" data-material="' + field + '"' +
      (index === undefined ? "" : ' data-index="' + index + '"') +
      ' aria-label="' + escape(action) + '" aria-expanded="false" popovertarget="materialPicker">' +
      (color ? swatch(color) + '<span class="material-name">' + escape(color.name) + '</span>' : icon + ((field === "ruffles" && adding) || field === "collar" ? escape(label) : "")) + '</button>';
  }
  const shapeSvg = (shape) => {
    if (shape === "heart") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8.2-4.7-8.2-11A4.8 4.8 0 0 1 12 7.4 4.8 4.8 0 0 1 20.2 10C20.2 16.3 12 21 12 21Z"/></svg>';
    if (shape === "star") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.8 6.4 7 .7-5.3 4.6 1.6 7-6.1-3.7-6.1 3.7 1.6-7-5.3-4.6 7-.7Z"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>';
  };
  function shapePoints(shape, width, height) {
    if (shape === "hat") return [{ x: 0, y: height }, { x: width / 2, y: 0 }, { x: width, y: height }];
    if (shape === "star") {
      const points = [];
      for (let index = 0; index < 10; index += 1) {
        const angle = -Math.PI / 2 + index * Math.PI / 5;
        const radius = index % 2 ? .44 : 1;
        points.push({ x: width / 2 + Math.cos(angle) * width / 2 * radius, y: height / 2 + Math.sin(angle) * height / 2 * radius });
      }
      return points;
    }
    if (shape === "heart") {
      const raw = [];
      for (let index = 0; index < 64; index += 1) {
        const angle = index * Math.PI * 2 / 64;
        const sine = Math.sin(angle), cosine = Math.cos(angle);
        raw.push({ x: 16 * sine * sine * sine, y: 13 * cosine - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle) });
      }
      const xs = raw.map((point) => point.x), ys = raw.map((point) => point.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      return raw.map((point) => ({ x: (point.x - minX) / (maxX - minX) * width, y: (maxY - point.y) / (maxY - minY) * height }));
    }
    return Array.from({ length: 48 }, (_, index) => {
      const angle = -Math.PI / 2 + index * Math.PI * 2 / 48;
      return { x: width / 2 + Math.cos(angle) * width / 2, y: height / 2 + Math.sin(angle) * height / 2 };
    });
  }

  function polygonArea(points) {
    return Math.abs(points.reduce((area, point, index) => {
      const next = points[(index + 1) % points.length];
      return area + point.x * next.y - next.x * point.y;
    }, 0)) / 2;
  }

  function patternArea(shape) {
    const bounds = shape === "hat" ? HAT_BOUNDS : BASE_BOUNDS[shape];
    return polygonArea(shapePoints(shape, bounds.width, bounds.height));
  }

  const PATTERN_AREAS = Object.fromEntries([...SHAPES, "hat"].map((shape) => [shape, patternArea(shape)]));
  const patternSvg = (shape) => {
    const bounds = shape === "hat" ? HAT_BOUNDS : BASE_BOUNDS[shape];
    const points = shapePoints(shape, bounds.width, bounds.height).map((point) => point.x.toFixed(3) + "," + point.y.toFixed(3)).join(" ");
    return '<polygon points="' + points + '"/>';
  };

  function shapeButtons(toy) {
    const fill = (findColor(toy.baseFelt, "felt") || {}).hex || "#cad3ff";
    return '<div class="shape-choices" role="group" aria-label="Choose a shape" style="--shape-fill:' + escape(fill) + '">' + SHAPES.map((shape) => {
      const burst = shape === "heart" ? "♥" : shape === "star" ? "✦" : "●";
      return '<button class="shape-choice" type="button" data-shape-choice="' + shape + '" aria-label="' + shape[0].toUpperCase() + shape.slice(1) + '" aria-pressed="' + String(toy.shape === shape) + '"><span class="shape-mark">' + shapeSvg(shape) + '</span><span class="shape-label">' + shape + '</span><span class="shape-burst" aria-hidden="true"><i>' + burst + '</i><i>✦</i><i>' + burst + '</i><i>♡</i></span></button>';
    }).join("") + "</div>";
  }

  function renderMaterials(toy, field) {
    const { label } = MATERIAL_FIELDS[field];
    const entries = toy[field].map((colorId, index) => '<div class="material-entry">' + materialButton(toy, field, index) +
      '<button class="entry-remove" type="button" data-remove-material="' + field + '" data-index="' + index + '" aria-label="Remove ' +
      label.toLowerCase() + ' ' + (index + 1) + '">×</button></div>').join("");
    const collar = field === "ruffles" ? '<div class="collar-field">' +
      (toy.collar ? '<span>Ruffle collar</span>' : "") + materialButton(toy, "collar") + '</div>' : "";
    return '<div class="repeat-list">' + entries + materialButton(toy, field) + collar + '</div>';
  }

  function addCount(map, key, amount) { map.set(key, (map.get(key) || 0) + amount); }
  function addBound(demands, colorId, pattern, count) {
    if (!colorId || count <= 0) return;
    if (!demands.has(colorId)) demands.set(colorId, { circle: 0, heart: 0, star: 0, hat: 0 });
    const row = demands.get(colorId);
    row[pattern] += count;
  }

  function pointInPolygon(x, y, points) {
    let inside = false;
    for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
      const a = points[index], b = points[previous];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  function distanceToSegmentSquared(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
    const px = a.x + t * dx, py = a.y + t * dy;
    return (x - px) * (x - px) + (y - py) * (y - py);
  }

  function createShapeMask(shape, rotation, cellSize, tolerance) {
    const original = shape === "hat" ? HAT_BOUNDS : BASE_BOUNDS[shape];
    const width = rotation % 180 ? original.height : original.width;
    const height = rotation % 180 ? original.width : original.height;
    const points = shapePoints(shape, original.width, original.height).map((point) => {
      if (rotation === 90) return { x: original.height - point.y, y: point.x };
      if (rotation === 180) return { x: original.width - point.x, y: original.height - point.y };
      if (rotation === 270) return { x: point.y, y: original.width - point.x };
      return point;
    });
    const columns = Math.ceil(width / cellSize - 1e-9);
    const rows = Math.ceil(height / cellSize - 1e-9);
    const pad = Math.ceil(tolerance / cellSize) + 1;
    const edgeClearance = tolerance > 0 ? tolerance + cellSize * .36 : 0;
    const clearanceSquared = edgeClearance * edgeClearance;
    const rowBits = [];
    for (let row = 0; row < rows + pad * 2; row += 1) {
      let bits = 0n;
      for (let column = 0; column < columns + pad * 2; column += 1) {
        const x = (column - pad + .5) * cellSize;
        const y = (row - pad + .5) * cellSize;
        let covered = pointInPolygon(x, y, points);
        for (let edge = 0; !covered && edge < points.length; edge += 1) {
          if (distanceToSegmentSquared(x, y, points[edge], points[(edge + 1) % points.length]) <= clearanceSquared) covered = true;
        }
        if (covered) bits |= 1n << BigInt(column);
      }
      rowBits.push(bits);
    }
    let minColumn = columns + pad * 2, maxColumn = -1, minRow = rowBits.length, maxRow = -1;
    rowBits.forEach((bits, row) => {
      if (!bits) return;
      minRow = Math.min(minRow, row); maxRow = Math.max(maxRow, row);
      for (let column = 0; column < columns + pad * 2; column += 1) {
        if (bits & (1n << BigInt(column))) { minColumn = Math.min(minColumn, column); maxColumn = Math.max(maxColumn, column); }
      }
    });
    return {
      width, height, columns, rows, pad, rowBits,
      marginLeft: Math.max(0, pad - minColumn), marginRight: Math.max(0, maxColumn - (pad + columns - 1)),
      marginTop: Math.max(0, pad - minRow), marginBottom: Math.max(0, maxRow - (pad + rows - 1))
    };
  }

  function shiftedMaskRow(bits, offset, widthMask) {
    const shifted = offset >= 0 ? bits << BigInt(offset) : bits >> BigInt(-offset);
    return shifted & widthMask;
  }

  function candidatePack(items, width, length, sortMode, maskCache, cellSize, tolerance) {
    const ordered = items.slice().sort((a, b) => {
      const area = PATTERN_AREAS[b.shape] - PATTERN_AREAS[a.shape];
      const longest = Math.max(b.width, b.height) - Math.max(a.width, a.height);
      const height = b.height - a.height;
      return sortMode === "longest" ? longest || area : sortMode === "height" ? height || area : sortMode === "smallest" ? -area || longest : area || longest;
    });
    const widthCells = Math.floor(width / cellSize + 1e-9);
    const lengthCells = Math.floor(length / cellSize + 1e-9);
    if (!widthCells || !lengthCells) return { placed: [], usedLength: 0 };
    const widthMask = (1n << BigInt(widthCells)) - 1n;
    const occupied = new Map();
    const placed = [];
    let usedCrossCells = 0;
    for (const item of ordered) {
      let best = null;
      const rotations = item.shape === "circle" ? [0] : [0, 90, 180, 270];
      for (const rotation of rotations) {
        const key = item.shape + ":" + rotation;
        if (!maskCache.has(key)) maskCache.set(key, createShapeMask(item.shape, rotation, cellSize, tolerance));
        const mask = maskCache.get(key);
        if (mask.columns + mask.marginLeft + mask.marginRight > widthCells || mask.rows + mask.marginTop + mask.marginBottom > lengthCells) continue;
        const lastY = Math.min(lengthCells - mask.rows - mask.marginBottom, usedCrossCells + mask.marginTop);
        let rotationBest = null;
        for (let x = mask.marginLeft; x <= widthCells - mask.columns - mask.marginRight && !rotationBest; x += 1) {
          for (let y = mask.marginTop; y <= lastY; y += 1) {
            let overlaps = false;
            for (let row = 0; row < mask.rowBits.length; row += 1) {
              const globalY = y + row - mask.pad;
              if (globalY < 0 || globalY >= lengthCells) continue;
              const bits = shiftedMaskRow(mask.rowBits[row], x - mask.pad, widthMask);
              if (bits && ((occupied.get(globalY) || 0n) & bits)) { overlaps = true; break; }
            }
            if (!overlaps) { rotationBest = { x, y, mask, rotation, item }; break; }
          }
        }
        if (rotationBest) {
          const candidateRight = rotationBest.x + rotationBest.mask.columns + rotationBest.mask.marginRight;
          const candidateBottom = rotationBest.y + rotationBest.mask.rows + rotationBest.mask.marginBottom;
          const bestRight = best ? best.x + best.mask.columns + best.mask.marginRight : Infinity;
          const bestBottom = best ? best.y + best.mask.rows + best.mask.marginBottom : Infinity;
          if (candidateRight < bestRight || (candidateRight === bestRight && candidateBottom < bestBottom)) best = rotationBest;
        }
      }
      if (!best) continue;
      const { x, y, mask } = best;
      for (let row = 0; row < mask.rowBits.length; row += 1) {
        const globalY = y + row - mask.pad;
        if (globalY < 0 || globalY >= lengthCells) continue;
        const bits = shiftedMaskRow(mask.rowBits[row], x - mask.pad, widthMask);
        if (bits) occupied.set(globalY, (occupied.get(globalY) || 0n) | bits);
      }
      usedCrossCells = Math.max(usedCrossCells, y + mask.rows + mask.marginBottom);
      placed.push({ x: x * cellSize, y: y * cellSize, width: mask.width, height: mask.height, clearanceRight: mask.marginRight * cellSize, rotation: best.rotation, rotated: best.rotation === 90 || best.rotation === 270, item });
    }
    const usedLength = placed.reduce((max, item) => Math.max(max, item.x + item.width + item.clearanceRight), 0);
    return { placed, usedLength };
  }

  function packBest(items, width, length, fullCount = items.length, tolerance = state.layoutToleranceCm) {
    if (!(width > 0 && length > 0)) return { placed: [], usedLength: 0, required: fullCount, truncated: fullCount > 0 };
    const limited = items.slice(0, MAX_LAYOUT_PIECES);
    const cellSize = Math.max(.5, width / 512);
    const maskCache = new Map();
    let best = null;
    ["area", "longest", "height", "smallest"].forEach((sortMode) => {
      const result = candidatePack(limited, width, length, sortMode, maskCache, cellSize, tolerance);
      const better = !best || result.placed.length > best.placed.length || (result.placed.length === best.placed.length && result.usedLength < best.usedLength);
      if (better) best = result;
    });
    return { ...best, required: fullCount, truncated: fullCount > limited.length };
  }

  function buildItems(demand) {
    const items = [];
    const required = SHAPES.reduce((sum, shape) => sum + (demand[shape] || 0), demand.hat || 0);
    const add = (shape, bounds, count) => {
      const limit = Math.min(count, MAX_LAYOUT_PIECES - items.length);
      for (let i = 0; i < limit; i++) items.push({ shape, width: bounds.width, height: bounds.height });
    };
    SHAPES.forEach((shape) => add(shape, BASE_BOUNDS[shape], demand[shape] || 0));
    add("hat", HAT_BOUNDS, demand.hat || 0);
    return { items, required };
  }

  function estimateFeltLength(items, acrossWidth, fullCount, tolerance = state.layoutToleranceCm) {
    if (!items.length) return { estimatedLength: 0, requiredWidth: 0, estimateTruncated: fullCount > 0 };
    const cellSize = Math.max(.5, acrossWidth / 512);
    const maskCache = new Map();
    const dimensionsByShape = new Map();
    const dimensionsFor = (shape) => {
      if (dimensionsByShape.has(shape)) return dimensionsByShape.get(shape);
      const rotations = shape === "circle" ? [0] : [0, 90, 180, 270];
      const dimensions = rotations.map((rotation) => {
        const key = shape + ":" + rotation;
        if (!maskCache.has(key)) maskCache.set(key, createShapeMask(shape, rotation, cellSize, tolerance));
        const mask = maskCache.get(key);
        return {
          rollLength: (mask.columns + mask.marginLeft + mask.marginRight) * cellSize,
          acrossWidth: (mask.rows + mask.marginTop + mask.marginBottom) * cellSize
        };
      });
      dimensionsByShape.set(shape, dimensions);
      return dimensions;
    };
    const requiredWidth = items.reduce((maximum, item) => {
      const minimum = Math.min(...dimensionsFor(item.shape).map((size) => size.acrossWidth));
      return Math.max(maximum, minimum);
    }, 0);
    if (!(acrossWidth > 0) || acrossWidth + 1e-7 < requiredWidth) return { estimatedLength: null, requiredWidth, estimateTruncated: fullCount > items.length };
    const upperBound = items.reduce((sum, item) => sum + Math.min(...dimensionsFor(item.shape).filter((size) => size.acrossWidth <= acrossWidth + 1e-7).map((size) => size.rollLength)), 0);
    const estimate = packBest(items, Math.max(upperBound, .1), acrossWidth, fullCount, tolerance);
    const estimatedLength = estimate.placed.length === items.length ? estimate.usedLength : upperBound;
    return { estimatedLength, requiredWidth, estimateTruncated: fullCount > items.length };
  }

  function calculate() {
    const colorTotals = new Map(state.colors.map((color) => [color.id, { total: 0, units: 0, placements: 0 }]));
    const categoryTotals = {
      ruffles: { onHand: 0, committed: 0, remaining: 0 },
      felt: { onHand: 0, committedArea: 0, remainingArea: 0, required: 0, fitted: 0, strips: 0, truncated: false },
      tape: { onHand: 0, committed: 0, remaining: 0 }
    };
    const demands = new Map();
    const uncostedMaterials = new Set();
    let pieces = 0;
    let uncosted = 0;
    state.colors.forEach((color) => {
      if (color.category === "felt") {
        categoryTotals.felt.onHand += color.widthCm * color.lengthCm;
        categoryTotals.felt.strips += color.lengthCm > 0 && color.widthCm > 0 ? 1 : 0;
        demands.set(color.id, { circle: 0, heart: 0, star: 0, hat: 0 });
      } else categoryTotals[color.category].onHand += color.stockCm;
    });
    const colorUsedByToy = new Set();
    state.toys.forEach((toy) => {
      const qty = Math.max(1, Math.floor(Number(toy.quantity) || 1));
      pieces += qty;
      const usage = { shapeMissing: false };
      const base = findColor(toy.baseFelt, "felt");
      if (base) {
        const area = PATTERN_AREAS[toy.shape];
        addBound(demands, base.id, toy.shape, qty);
        const stats = colorTotals.get(base.id);
        stats.total += area * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + base.id)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + base.id); }
        categoryTotals.felt.committedArea += area * qty;
      }
      const hat = findColor(toy.hatFelt, "felt");
      if (hat) {
        const area = PATTERN_AREAS.hat;
        addBound(demands, hat.id, "hat", qty);
        const stats = colorTotals.get(hat.id);
        stats.total += area * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + hat.id)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + hat.id); }
        categoryTotals.felt.committedArea += area * qty;
      }
      const length = state.shapeCm[toy.shape];
      const rufflePatterns = new Map();
      toy.ruffles.forEach((materialId) => { if (findColor(materialId, "ruffles")) addCount(rufflePatterns, materialId, 1); });
      rufflePatterns.forEach((count, materialId) => {
        if (length == null) { usage.shapeMissing = true; uncostedMaterials.add(materialId); return; }
        const each = length * count;
        const stats = colorTotals.get(materialId); stats.total += each * qty; stats.placements += count * qty;
        if (!colorUsedByToy.has(toy.id + ":" + materialId)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + materialId); }
        categoryTotals.ruffles.committed += each * qty;
      });
      if (toy.collar && findColor(toy.collar, "ruffles")) {
        const stats = colorTotals.get(toy.collar); stats.total += COLLAR_CM * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + toy.collar)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + toy.collar); }
        categoryTotals.ruffles.committed += COLLAR_CM * qty;
      }
      const tapeCounts = new Map();
      toy.extras.forEach((materialId) => { if (findColor(materialId, "tape")) addCount(tapeCounts, materialId, 1); });
      tapeCounts.forEach((count, materialId) => {
        if (length == null) { usage.shapeMissing = true; uncostedMaterials.add(materialId); return; }
        const each = length * count;
        const stats = colorTotals.get(materialId); stats.total += each * qty; stats.placements += count * qty;
        if (!colorUsedByToy.has(toy.id + ":" + materialId)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + materialId); }
        categoryTotals.tape.committed += each * qty;
      });
      if (usage.shapeMissing) uncosted += qty;
    });
    categoryTotals.ruffles.remaining = categoryTotals.ruffles.onHand - categoryTotals.ruffles.committed;
    categoryTotals.tape.remaining = categoryTotals.tape.onHand - categoryTotals.tape.committed;
    const feltColors = state.colors.filter((color) => color.category === "felt");
    const nextPackingKey = JSON.stringify([state.layoutToleranceCm, feltColors.map((color) => [color.id, color.widthCm, color.lengthCm, demands.get(color.id) || {}])]);
    if (nextPackingKey !== packingCacheKey) {
      packingCache = new Map();
      feltColors.forEach((color) => {
        const demand = demands.get(color.id) || { circle: 0, heart: 0, star: 0, hat: 0 };
        const built = buildItems(demand);
        const result = packBest(built.items, color.widthCm, color.lengthCm, built.required, state.layoutToleranceCm);
        const estimate = estimateFeltLength(built.items, color.lengthCm, built.required, state.layoutToleranceCm);
        packingCache.set(color.id, { ...result, ...estimate, demand, color });
      });
      packingCacheKey = nextPackingKey;
    }
    const layouts = new Map(packingCache);
    feltColors.forEach((color) => {
      const layout = layouts.get(color.id);
      if (!layout) return;
      const result = layout;
      categoryTotals.felt.required += result.required;
      categoryTotals.felt.fitted += result.placed.length;
      categoryTotals.felt.truncated = categoryTotals.felt.truncated || result.truncated;
    });
    categoryTotals.felt.remainingArea = categoryTotals.felt.onHand - categoryTotals.felt.committedArea;
    return { colorTotals, categoryTotals, layouts, pieces, uncosted, uncostedMaterials };
  }

  function renderToys() {
    if (materialPicker.matches(":popover-open")) materialPicker.hidePopover();
    toyRows.innerHTML = state.toys.map((toy) => {
      return '<tr data-toy="' + escape(toy.id) + '">' +
        '<td data-label="Soft toy" data-col="name"><label class="sr" for="name-' + escape(toy.id) + '">Soft toy name</label><input id="name-' + escape(toy.id) + '" data-field="name" maxlength="80" placeholder="e.g. Red Cat" value="' + escape(toy.name) + '"></td>' +
        '<td data-label="Quantity" data-col="qty"><label class="sr" for="qty-' + escape(toy.id) + '">Quantity</label><input id="qty-' + escape(toy.id) + '" type="number" min="1" step="1" inputmode="numeric" value="' + escape(toy.quantity) + '" data-field="qty"></td>' +
        '<td data-label="Shape" data-col="shape">' + shapeButtons(toy) + '</td>' +
        '<td data-label="Base felt" data-col="base">' + materialButton(toy, "baseFelt") + '</td>' +
        '<td data-label="Hat felt" data-col="hat">' + materialButton(toy, "hatFelt") + '</td>' +
        '<td data-label="Ruffles &amp; collar" data-col="ruffles">' + renderMaterials(toy, "ruffles") + '</td>' +
        '<td data-label="Tape extras" data-col="extras">' + renderMaterials(toy, "extras") + '</td>' +
        '<td data-col="remove"><button class="remove" type="button" data-remove-toy aria-label="Remove soft toy">×</button></td></tr>';
    }).join("");
    $("#toyTableBox").hidden = !state.toys.length;
    $("#toyEmpty").hidden = Boolean(state.toys.length);
    $("#toyCountBadge").textContent = state.toys.length;
    updateTotals();
  }

  function renderStock() {
    const current = state.colors.filter((color) => color.category === activeStockCategory);
    const felt = activeStockCategory === "felt";
    const heads = felt
      ? { material: "Felt colour", onHand: "Roll dimensions", committed: "Patterns", perPiece: "Fit", remaining: "Length left", status: "Cut plan" }
      : { material: "Colour / tape", onHand: "On hand", committed: "Committed", perPiece: "Per used toy", remaining: "Remaining", status: "Status" };
    Object.entries(heads).forEach(([key, value]) => { const el = $('[data-stock-heading="' + key + '"]'); if (el) el.textContent = value; });
    stockRows.setAttribute("aria-labelledby", activeStockCategory + "StockTab");
    stockRows.innerHTML = current.map((color) => {
      const title = '<div class="stock-colour">' + swatch(color) + '<div><span class="stock-name">' + escape(color.name) + '</span><small class="stock-meta" data-placements>No planned use</small></div></div>';
      if (felt) return '<div class="stock-row felt-stock-row" data-stock="' + escape(color.id) + '" style="--stock-color:' + escape(color.hex) + '">' + title +
        '<div class="felt-dimensions"><label><span class="dimension-label">Along roll</span><input type="number" min="0" step="0.1" value="' + escape(color.widthCm) + '" data-stock-width aria-label="Felt length along roll for ' + escape(color.name) + ' in centimetres"><i>cm ×</i></label><label><span class="dimension-label">Across roll</span><input type="number" min="0" step="0.1" value="' + escape(color.lengthCm) + '" data-stock-length aria-label="Felt width across roll for ' + escape(color.name) + ' in centimetres"><small>cm</small></label></div>' +
        '<div class="amount" data-label="Patterns"><span data-committed>0 cuts</span><small data-pattern-note>planned</small></div>' +
        '<div class="amount" data-label="Fit"><span data-fit>0 / 0</span><small>fit from plan</small></div>' +
        '<div class="amount" data-label="Length left"><span data-remaining>0 cm</span><small>unused strip length</small></div>' +
        '<div class="stock-status"><button class="layout-button" type="button" data-open-layout>View layout <span aria-hidden="true">↗</span></button><button class="stock-remove" type="button" data-remove-stock aria-label="Remove ' + escape(color.name) + ' from stock">×</button></div></div>';
      const stockLabel = color.category === "tape" ? "Tape stock for " : "Ruffle stock for ";
      return '<div class="stock-row" data-stock="' + escape(color.id) + '" style="--stock-color:' + escape(color.hex) + '">' + title +
        '<label class="stock-cell" data-label="On hand"><span class="sr">' + stockLabel + escape(color.name) + ' in centimetres</span><span class="unit"><input class="stock-input" type="number" min="0" step="0.1" value="' + escape(color.stockCm) + '" data-stock-value aria-label="' + stockLabel + escape(color.name) + ' in centimetres"><i>cm</i></span></label>' +
        '<div class="amount" data-label="Committed"><span data-committed>0 cm</span><small>all toy runs</small></div>' +
        '<div class="amount" data-label="Per used toy"><span data-per-piece>—</span><small>per toy</small></div>' +
        '<div class="amount" data-label="Remaining"><span data-remaining>0 cm</span><small>after planned use</small></div>' +
        '<div class="stock-status"><span class="tag" data-tag>Ready to plan</span><button class="stock-remove" type="button" data-remove-stock aria-label="Remove ' + escape(color.name) + ' from stock">×</button></div></div>';
    }).join("");
    $("#stockEmpty").hidden = Boolean(current.length);
    $("#colourCount").textContent = state.colors.length;
    $$("[data-category-count]").forEach((el) => { el.textContent = state.colors.filter((color) => color.category === el.dataset.categoryCount).length; });
    updateTotals();
  }

  function setStockCategory(category) {
    if (!CATEGORIES.includes(category)) return;
    activeStockCategory = category;
    $$("[data-stock-category]").forEach((button) => {
      const selected = button.dataset.stockCategory === category;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    $("#newColourCategory").value = category;
    syncStockForm();
    renderStock();
  }

  function syncStockForm() {
    const felt = $("#newColourCategory").value === "felt";
    $("#addColourForm").classList.toggle("felt-category", felt);
    $$('[data-linear-stock]').forEach((el) => { el.hidden = felt; $("#newColourStock").disabled = felt; });
    $$('[data-felt-stock]').forEach((el) => { el.hidden = !felt; el.querySelector("input").disabled = !felt; });
  }

  function updateTotals() {
    const totals = calculate();
    ["ruffles", "tape"].forEach((category) => {
      const data = totals.categoryTotals[category];
      $("#" + category + "OnHand").textContent = cm(data.onHand);
      $("#" + category + "Committed").textContent = cm(data.committed);
      $("#" + category + "Remaining").textContent = cm(data.remaining);
    });
    const felt = totals.categoryTotals.felt;
    $("#feltFitSummary").textContent = (felt.truncated ? "≥" : "") + felt.fitted + " / " + felt.required;
    $("#feltStockSummary").textContent = felt.strips + (felt.strips === 1 ? " felt strip" : " felt strips") + " · " + felt.required + (felt.required === 1 ? " pattern planned" : " patterns planned");
    const category = totals.categoryTotals[activeStockCategory];
    if (activeStockCategory === "felt") {
      $('[data-category-label="onHand"]').textContent = "STRIPS TRACKED";
      $('[data-category-label="committed"]').textContent = "PATTERNS PLANNED";
      $('[data-category-label="remaining"]').textContent = "PATTERNS NOT FIT";
      $("#categoryOnHand").textContent = category.strips + (category.strips === 1 ? " strip" : " strips");
      $("#categoryCommitted").textContent = category.required + (category.required === 1 ? " cut" : " cuts");
      $("#categoryRemaining").textContent = category.truncated ? "Partial plan" : Math.max(0, category.required - category.fitted) + " cuts";
    } else {
      $('[data-category-label="onHand"]').textContent = "ON HAND";
      $('[data-category-label="committed"]').textContent = "COMMITTED";
      $('[data-category-label="remaining"]').textContent = "REMAINING";
      $("#categoryOnHand").textContent = cm(category.onHand) + " cm";
      $("#categoryCommitted").textContent = cm(category.committed) + " cm";
      $("#categoryRemaining").textContent = cm(category.remaining) + " cm";
    }
    $("#shapeNotice").hidden = totals.uncosted === 0;
    $$('[data-toy]').forEach((row) => {
      const base = state.toys.find((toy) => toy.id === row.dataset.toy);
      if (!base) return;
      const fill = (findColor(base.baseFelt, "felt") || {}).hex || "#cad3ff";
      row.querySelectorAll(".shape-choices").forEach((el) => el.style.setProperty("--shape-fill", fill));
    });
    $(".metric-left").classList.toggle("short", totals.categoryTotals.tape.remaining < 0 || totals.categoryTotals.ruffles.remaining < 0);
    state.colors.forEach((color) => {
      const row = $('[data-stock="' + CSS.escape(color.id) + '"]');
      if (!row) return;
      const usage = totals.colorTotals.get(color.id) || { total: 0, units: 0, placements: 0 };
      if (color.category === "felt") {
        const layout = totals.layouts.get(color.id) || { placed: [], required: 0, usedLength: 0 };
        const left = Math.max(0, color.widthCm - layout.usedLength);
        $("[data-committed]", row).textContent = layout.required + (layout.required === 1 ? " cut" : " cuts");
        $("[data-pattern-note]", row).textContent = cm(usage.total) + " cm² shape area";
        $("[data-fit]", row).textContent = (layout.truncated ? "≥" : "") + layout.placed.length + " / " + layout.required;
        $("[data-remaining]", row).textContent = cm(left) + " cm";
        $("[data-placements]", row).textContent = layout.required ? layout.required + " pattern pieces planned" : "No planned cuts";
        $("[data-open-layout]", row).disabled = !(color.widthCm > 0 && color.lengthCm > 0);
        return;
      }
      const remaining = Number(color.stockCm) - usage.total;
      $("[data-committed]", row).textContent = cm(usage.total) + " cm";
      $("[data-per-piece]", row).textContent = usage.units ? cm(usage.total / usage.units) + " cm" : "—";
      $("[data-remaining]", row).textContent = cm(remaining) + " cm";
      $("[data-remaining]", row).parentElement.classList.toggle("negative", remaining < 0);
      $("[data-tag]", row).textContent = remaining < 0 ? "Short " + cm(Math.abs(remaining)) + " cm" : usage.total ? "In stock" : "Ready to plan";
      $("[data-tag]", row).classList.toggle("short", remaining < 0);
      $("[data-placements]", row).textContent = usage.placements ? usage.placements + " placements planned" : "No planned use";
    });
    renderShoppingList(totals);
  }

  function renderShoppingList(totals) {
    const list = $("#shoppingList");
    const note = $("#shoppingListNote");
    const items = [];
    let hasFeltPlan = false;
    let feltNeedsWidth = false;
    let feltEstimateTruncated = false;
    const addCompleted = (color, suffix = "") => {
      const purchase = state.purchases[color.id];
      if (purchase) items.push({ color, completed: true, detail: "Added " + cm(purchase.amount) + " cm to stock" + suffix });
    };
    state.colors.forEach((color) => {
      const usage = totals.colorTotals.get(color.id) || { total: 0 };
      if (color.category === "felt") {
        const layout = totals.layouts.get(color.id);
        if (!layout || !layout.required) return;
        hasFeltPlan = true;
        if (layout.estimatedLength == null) {
          feltNeedsWidth = true;
          items.push({ color, detail: "Set width across the roll to at least " + cm(layout.requiredWidth) + " cm", blocked: true });
          return;
        }
        const shortage = Math.max(0, layout.estimatedLength - color.widthCm);
        feltEstimateTruncated = feltEstimateTruncated || layout.estimateTruncated;
        if (shortage > .01) items.push({ color, amount: shortage, detail: (layout.estimateTruncated ? "At least " : "Buy ") + cm(shortage) + " cm" });
        else if (layout.estimateTruncated) {
          if (state.purchases[color.id]) addCompleted(color, "; check beyond 500 cuts");
          else items.push({ color, detail: "Check beyond 500 cuts", blocked: true });
        } else addCompleted(color);
        return;
      }
      const shortage = Math.max(0, usage.total - color.stockCm);
      const hasUnknownUse = totals.uncostedMaterials.has(color.id);
      if (shortage > .01) items.push({ color, amount: shortage, detail: (hasUnknownUse ? "At least " : "Buy ") + cm(shortage) + " cm", blocked: hasUnknownUse });
      else if (hasUnknownUse) items.push({ color, detail: "Finish shape lengths to estimate", blocked: true });
      else addCompleted(color);
    });
    const openCount = items.filter((item) => !item.completed && item.amount > .01).length;
    const count = $("#shoppingCount");
    count.textContent = openCount;
    count.hidden = openCount === 0;
    $("#openShopping").setAttribute("aria-label", openCount ? "Shopping list, " + openCount + (openCount === 1 ? " item to buy" : " items to buy") : "Shopping list");
    $("#clearPurchases").hidden = !Object.keys(state.purchases).length;
    list.innerHTML = items.length ? items.map(({ color, detail, amount, completed, blocked }) => {
      const label = completed ? detail : amount ? "Buy " + cm(amount) + " centimetres of " + color.name + " and add it to stock" : "Shopping item for " + color.name;
      const checkbox = completed
        ? '<input class="shopping-check" type="checkbox" checked disabled aria-label="' + escape(label) + '">'
        : '<input class="shopping-check" type="checkbox" data-buy-material="' + escape(color.id) + '" data-buy-amount="' + (amount || 0) + '" aria-label="' + escape(label) + '"' + (blocked ? " disabled" : "") + '>';
      return '<li class="shopping-item' + (completed ? " shopping-complete" : "") + (blocked ? " shopping-blocked" : "") + '">' + checkbox + swatch(color) + '<span class="shopping-material"><b>' + escape(color.name) + '</b><small>' + CATEGORY_LABELS[color.category] + '</small></span><strong>' + escape(detail) + '</strong></li>';
    }).join("") : '<li class="shopping-empty">Your current stock covers the plan.</li>';
    const notes = [];
    if (totals.uncosted) notes.push("Set any missing shape lengths to finish the tape and ruffle amounts.");
    if (feltNeedsWidth) notes.push("Set the width across the roll wide enough for the shapes; felt estimates use the actual cut outlines when possible.");
    else if (hasFeltPlan) notes.push("Roll length is estimated from the nested shapes and may vary with hand cutting.");
    if (feltEstimateTruncated) notes.push("Large felt plans show a minimum estimate for the first 500 cuts.");
    note.textContent = notes.join(" ");
  }

  $("#shoppingList").addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-buy-material]");
    if (!checkbox || !checkbox.checked) return;
    const color = findColor(checkbox.dataset.buyMaterial);
    const amount = number(checkbox.dataset.buyAmount, 0);
    if (!color || amount <= 0) return;
    if (color.category === "felt") color.widthCm += amount;
    else color.stockCm += amount;
    state.purchases[color.id] = { amount: (state.purchases[color.id]?.amount || 0) + amount };
    $("#shoppingListStatus").textContent = "Added " + cm(amount) + " cm to " + color.name + " stock.";
    render();
    save();
    const nextCheck = $("#shoppingList .shopping-check:not(:disabled)");
    (nextCheck || $("#closeShopping")).focus();
  });
  $("#clearPurchases").addEventListener("click", () => {
    state.purchases = {};
    $("#shoppingListStatus").textContent = "Checked items cleared.";
    updateTotals();
    save();
    $("#closeShopping").focus();
  });

  function render() {
    $$('[data-shape]').forEach((input) => { input.value = state.shapeCm[input.dataset.shape] == null ? "" : state.shapeCm[input.dataset.shape]; });
    renderToys();
    renderStock();
  }

  function addToy() {
    state.toys.push({ id: id(), name: "", quantity: 1, shape: "circle", baseFelt: "", hatFelt: "", ruffles: [], collar: "", extras: [] });
    renderToys(); save();
    const input = $('[data-toy="' + CSS.escape(state.toys[state.toys.length - 1].id) + '"] [data-field="name"]');
    if (input) input.focus();
  }
  function setView(view) {
    const calc = view === "calc";
    $("#calcView").hidden = !calc; $("#stockView").hidden = calc;
    $("#calcTab").classList.toggle("active", calc); $("#stockTab").classList.toggle("active", !calc);
    $("#calcTab").setAttribute("aria-selected", String(calc)); $("#stockTab").setAttribute("aria-selected", String(!calc));
    $("#calcTab").tabIndex = calc ? 0 : -1; $("#stockTab").tabIndex = calc ? -1 : 0;
  }
  const plannerDock = $("#plannerDock");
  const dockItems = $$(".dock-tab", plannerDock);
  const dockReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  plannerDock.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || dockReducedMotion.matches) return;
    const bounds = plannerDock.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    dockItems.forEach((item) => {
      const box = item.getBoundingClientRect();
      const centre = box.left - bounds.left + box.width / 2;
      const away = Math.min(Math.abs(x - centre) / 112, 1);
      const scale = 1 + .34 * (1 + Math.cos(away * Math.PI)) / 2;
      item.style.setProperty("--dock-scale", scale.toFixed(3));
      item.style.setProperty("--dock-lift", (-((scale - 1) * 10)).toFixed(2) + "px");
    });
  });
  plannerDock.addEventListener("pointerleave", () => dockItems.forEach((item) => {
    item.style.removeProperty("--dock-scale"); item.style.removeProperty("--dock-lift");
  }));
  $$('[data-view]').forEach((button) => button.addEventListener("click", () => {
    setView(button.dataset.view);
    button.classList.remove("dock-hop");
    void button.offsetWidth;
    button.classList.add("dock-hop");
    window.setTimeout(() => button.classList.remove("dock-hop"), 540);
  }));
  $$(".tab").forEach((button) => button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault(); const next = button.dataset.view === "calc" ? $("#stockTab") : $("#calcTab"); next.focus(); next.click();
  }));
  $("#addToy").addEventListener("click", addToy);
  $$('[data-add-first]').forEach((button) => button.addEventListener("click", addToy));

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.matches("[data-shape]")) {
      state.shapeCm[target.dataset.shape] = target.value === "" ? null : number(target.value, null); updateTotals(); save(); return;
    }
    if (target.matches('[data-field="name"],[data-field="qty"]')) {
      const toy = state.toys.find((item) => item.id === target.closest("[data-toy]").dataset.toy);
      if (!toy) return;
      if (target.dataset.field === "name") toy.name = target.value.slice(0, 80);
      else toy.quantity = Math.max(1, Math.floor(number(target.value, 1)));
      updateTotals(); save(); return;
    }
    if (target.matches("[data-stock-value]")) {
      const color = state.colors.find((item) => item.id === target.closest("[data-stock]").dataset.stock);
      if (color) { color.stockCm = number(target.value, 0); updateTotals(); save(); }
      return;
    }
    if (target.matches("[data-stock-width],[data-stock-length]")) {
      const color = state.colors.find((item) => item.id === target.closest("[data-stock]").dataset.stock);
      if (color) {
        if (target.matches("[data-stock-width]")) color.widthCm = number(target.value, 0);
        else color.lengthCm = number(target.value, 0);
        updateTotals(); save();
      }
    }
  });
  const materialPicker = $("#materialPicker");
  const materialSearch = $("#materialSearch");
  const materialResults = $("#materialResults");
  let materialTrigger;
  let resultChoices = [];
  let activeResult = -1;

  function positionMaterialPicker() {
    if (!materialTrigger || !materialPicker.matches(":popover-open")) return;
    const anchor = materialTrigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? document.documentElement.clientWidth;
    const height = viewport?.height ?? document.documentElement.clientHeight;
    const bottomEdge = Math.max(top + 8, anchor.bottom + 5);
    const topEdge = Math.min(top + height - 8, anchor.top - 5);
    const below = top + height - bottomEdge - 8;
    const above = topEdge - top - 8;
    const placeAbove = below < 275 && above > below;
    materialPicker.style.maxHeight = Math.max(0, placeAbove ? above : below) + "px";
    materialPicker.style.left = Math.max(left + 8, Math.min(anchor.left, left + width - materialPicker.offsetWidth - 8)) + "px";
    materialPicker.style.top = (placeAbove ? topEdge - materialPicker.offsetHeight : bottomEdge) + "px";
  }

  function showMaterialResults() {
    const { category, repeat } = MATERIAL_FIELDS[materialTrigger.dataset.material];
    const query = materialSearch.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const stock = state.colors.filter((color) => color.category === category);
    const matches = stock.filter((color) => query.every((word) => color.name.toLocaleLowerCase().includes(word)));
    resultChoices = matches.slice(0, 8);
    if (!query.length && !repeat && materialTrigger.classList.contains("has-material")) resultChoices.unshift(null);
    materialResults.innerHTML = resultChoices.map((color, index) =>
      '<div class="material-option" role="option" aria-selected="false" id="material-option-' + index + '" data-result="' + index + '">' +
      (color ? swatch(color) + '<span>' + escape(color.name) + '</span>' : 'Clear selection') + '</div>'
    ).join("");
    materialResults.hidden = !resultChoices.length;
    const addMaterialButton = $("#addMaterialFromSearch");
    const canAddSearch = query.length > 0 && !matches.length;
    addMaterialButton.hidden = !canAddSearch;
    if (canAddSearch) addMaterialButton.textContent = "＋ Add “" + materialSearch.value.trim() + "” to " + CATEGORY_LABELS[category] + " stock";
    activeResult = -1;
    materialSearch.removeAttribute("aria-activedescendant");
    $("#materialStatus").textContent = canAddSearch ? "No matching colour in " + CATEGORY_LABELS[category].toLowerCase() + " stock yet." :
      !stock.length ? "Type a colour to add the first " + CATEGORY_LABELS[category].toLowerCase() + " item." :
      !matches.length ? "No colours match." : matches.length > 8 ? "Showing 8 of " + matches.length + ". Keep typing to narrow results." : "";
    positionMaterialPicker();
  }

  function openMaterialPicker(trigger) {
    if (materialPicker.matches(":popover-open")) materialPicker.hidePopover();
    materialTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    const { label } = MATERIAL_FIELDS[trigger.dataset.material];
    $("#materialSearchLabel").textContent = label + " colour";
    materialSearch.value = "";
    showMaterialResults();
    materialPicker.showPopover({ source: trigger });
    placeSparkleCanvas(materialPicker);
    positionMaterialPicker();
    materialSearch.focus({ preventScroll: true });
  }

  function assignMaterial(value) {
    const row = materialTrigger.closest("[data-toy]");
    const toy = state.toys.find((item) => item.id === row.dataset.toy);
    const { material: field, index } = materialTrigger.dataset;
    const repeat = MATERIAL_FIELDS[field].repeat;
    const newIndex = repeat && index === undefined ? toy[field].length : index;
    if (repeat) toy[field][Number(newIndex)] = value;
    else toy[field] = value;
    renderToys();
    save();
    const selector = '[data-material="' + field + '"]' + (repeat ? '[data-index="' + newIndex + '"]' : "");
    $('[data-toy="' + CSS.escape(toy.id) + '"] ' + selector)?.focus();
  }

  function chooseMaterial(resultIndex) {
    assignMaterial(resultChoices[resultIndex]?.id ?? "");
  }

  function colourFromSearch(value) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return "#ff83c7";
    const words = value.toLocaleLowerCase().match(/[a-z]+/g) || [];
    for (const word of words) {
      if (!CSS.supports("color", word)) continue;
      context.fillStyle = word;
      const normalized = context.fillStyle;
      if (/^#[0-9a-f]{6}$/i.test(normalized)) return normalized;
      const channels = normalized.match(/\d+/g);
      if (channels && channels.length >= 3) return "#" + channels.slice(0, 3).map((channel) => Number(channel).toString(16).padStart(2, "0")).join("");
    }
    return "#ff83c7";
  }

  function openNewMaterialDialog() {
    const { category } = MATERIAL_FIELDS[materialTrigger.dataset.material];
    const dialog = $("#newMaterialDialog");
    $("#newMaterialCategory").value = category;
    $("#newMaterialCategoryName").textContent = CATEGORY_LABELS[category];
    $("#newMaterialName").value = materialSearch.value.trim().slice(0, 50);
    $("#newMaterialHex").value = colourFromSearch(materialSearch.value);
    $("#newMaterialStock").value = "0";
    $("#newMaterialWidth").value = "0";
    $("#newMaterialLength").value = "20";
    const felt = category === "felt";
    $$("[data-new-linear]").forEach((el) => { el.hidden = felt; el.querySelector("input").disabled = felt; });
    $$("[data-new-felt]").forEach((el) => { el.hidden = !felt; el.querySelector("input").disabled = !felt; });
    $("#newMaterialMessage").textContent = "";
    dialog.dataset.added = "false";
    materialPicker.hidePopover();
    dialog.showModal();
    placeSparkleCanvas(dialog);
    $("#newMaterialName").focus();
    $("#newMaterialName").select();
  }

  $("#addMaterialFromSearch").addEventListener("click", openNewMaterialDialog);
  $("#closeNewMaterial").addEventListener("click", () => $("#newMaterialDialog").close());
  $("#cancelNewMaterial").addEventListener("click", () => $("#newMaterialDialog").close());
  $("#newMaterialForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const category = $("#newMaterialCategory").value;
    const name = $("#newMaterialName").value.trim().slice(0, 50);
    const message = $("#newMaterialMessage");
    if (!name) { message.textContent = "Enter a colour name."; return; }
    if (state.colors.some((color) => color.category === category && color.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      message.textContent = "That colour is already in " + CATEGORY_LABELS[category] + " stock.";
      return;
    }
    const color = { id: id(), name, category, stockCm: 0, widthCm: 0, lengthCm: 20, hex: $("#newMaterialHex").value };
    if (category === "felt") {
      color.widthCm = number($("#newMaterialWidth").value, 0);
      color.lengthCm = number($("#newMaterialLength").value, 20);
      if (color.lengthCm === 0 && color.widthCm > 0) { message.textContent = "Set the width across the roll, or set both dimensions to 0 when you have no felt."; return; }
    } else color.stockCm = number($("#newMaterialStock").value, 0);
    const row = materialTrigger?.closest("[data-toy]");
    const toy = row && state.toys.find((item) => item.id === row.dataset.toy);
    if (!toy) { message.textContent = "That toy is no longer in the make list."; return; }
    const { material: field, index } = materialTrigger.dataset;
    const repeat = MATERIAL_FIELDS[field].repeat;
    const newIndex = repeat && index === undefined ? toy[field].length : index;
    if (repeat) toy[field][Number(newIndex)] = color.id;
    else toy[field] = color.id;
    state.colors.push(color);
    $("#newMaterialDialog").dataset.added = "true";
    $("#newMaterialDialog").close();
    setStockCategory(category);
    renderToys();
    save();
    const selector = '[data-material="' + field + '"]' + (repeat ? '[data-index="' + newIndex + '"]' : "");
    requestAnimationFrame(() => $('[data-toy="' + CSS.escape(toy.id) + '"] ' + selector)?.focus());
  });
  $("#newMaterialDialog").addEventListener("close", (event) => {
    placeSparkleCanvas(null);
    if (event.currentTarget.dataset.added !== "true") materialTrigger?.focus();
    event.currentTarget.dataset.added = "false";
  });

  materialPicker.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed") {
      materialTrigger?.setAttribute("aria-expanded", "false");
      if (sparkleDialog === materialPicker) placeSparkleCanvas(null);
    }
  });
  materialPicker.addEventListener("focusout", (event) => {
    if (materialPicker.matches(":popover-open") && event.relatedTarget && !materialPicker.contains(event.relatedTarget)) {
      materialPicker.hidePopover();
    }
  });
  materialSearch.addEventListener("input", showMaterialResults);
  materialSearch.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      materialPicker.hidePopover();
      materialTrigger.focus();
      return;
    }
    if (event.key === "Enter" && !resultChoices.length && !$("#addMaterialFromSearch").hidden) {
      event.preventDefault();
      openNewMaterialDialog();
      return;
    }
    if (!resultChoices.length) return;
    if (event.key === "Enter" && (activeResult >= 0 || resultChoices.length === 1)) {
      event.preventDefault();
      chooseMaterial(Math.max(0, activeResult));
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const last = resultChoices.length - 1;
    activeResult = event.key === "ArrowDown" ? (activeResult === last ? 0 : activeResult + 1) :
      (activeResult <= 0 ? last : activeResult - 1);
    const option = materialResults.children[activeResult];
    Array.from(materialResults.children).forEach((item) => item.setAttribute("aria-selected", String(item === option)));
    materialSearch.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  });
  materialResults.addEventListener("mousedown", (event) => event.preventDefault());
  materialResults.addEventListener("click", (event) => {
    const option = event.target.closest("[data-result]");
    if (option) chooseMaterial(Number(option.dataset.result));
  });
  window.addEventListener("scroll", positionMaterialPicker, { capture: true, passive: true });
  window.addEventListener("resize", positionMaterialPicker);
  window.visualViewport?.addEventListener("resize", positionMaterialPicker);
  window.visualViewport?.addEventListener("scroll", positionMaterialPicker);

  function animateShape(button) {
    button.classList.remove("bursting");
    void button.offsetWidth;
    button.classList.add("bursting");
    window.setTimeout(() => button.classList.remove("bursting"), 800);
  }
  function openCutLayout(colorId, trigger) {
    const color = findColor(colorId, "felt");
    if (!color) return;
    const dialog = $("#cutLayoutDialog");
    dialog.dataset.colorId = color.id;
    dialog.dataset.returnFocus = trigger ? colorId : "";
    $("#cutTolerance").value = String(state.layoutToleranceCm);
    renderCutLayout(color.id);
    dialog.showModal();
    placeSparkleCanvas(dialog);
    $("#closeCutLayout").focus();
  }

  function renderCutLayout(colorId) {
    const color = findColor(colorId, "felt");
    if (!color) return;
    const layout = calculate().layouts.get(color.id);
    if (!layout) return;
    $("#cutLayoutTitle").textContent = color.name + " cut layout";
    $("#cutLayoutSubtitle").textContent = cm(color.widthCm) + " cm along the roll × " + cm(color.lengthCm) + " cm across the strip";
    $("#cutFit").textContent = (layout.truncated ? "≥" : "") + layout.placed.length + " / " + layout.required;
    $("#cutLengthUsed").textContent = cm(layout.usedLength) + " cm";
    $("#cutLengthLeft").textContent = cm(Math.max(0, color.widthCm - layout.usedLength)) + " cm";
    const note = $("#cutLayoutNote");
    note.textContent = layout.required > layout.placed.length ? (layout.required - layout.placed.length) + " pattern(s) do not fit this roll segment. Try adding roll length or increasing the width across the roll. Shapes are nested left to right by their cut outlines and can turn a quarter turn." : "All planned patterns fit. Shapes are nested left to right by their actual cut outlines; the vertical line marks the unused roll.";
    note.textContent += state.layoutToleranceCm > 0 ? " Dashed outlines show about " + cm(state.layoutToleranceCm) + " cm of clearance around each shape." : " Tolerance is 0 cm, so no extra clearance border is used.";
    if (layout.truncated) note.textContent += " Only the first " + MAX_LAYOUT_PIECES + " pattern shapes are packed and drawn, so fit is a lower bound.";
    $("#cutDiagram").innerHTML = makeCutDiagram(color, layout);
  }

  function makeCutDiagram(color, layout) {
    const width = Number(color.widthCm), acrossWidth = Number(color.lengthCm);
    if (!(width > 0 && acrossWidth > 0)) return '<p class="diagram-empty">Enter roll length and width across the roll to create a cut layout.</p>';
    const material = escape(color.hex);
    const [red, green, blue] = color.hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16));
    const shapeInk = .299 * red + .587 * green + .114 * blue > 140 ? "#302e3e" : "#fffefa";
    const tolerance = number(state.layoutToleranceCm, 1);
    const cuts = layout.placed.map((item) => {
      const shape = item.item.shape;
      const original = shape === "hat" ? HAT_BOUNDS : BASE_BOUNDS[shape];
      const rotation = item.rotation || 0;
      const transform = rotation === 90 ? ' transform="translate(' + original.height + ',0) rotate(90)"' : rotation === 180 ? ' transform="translate(' + original.width + ',' + original.height + ') rotate(180)"' : rotation === 270 ? ' transform="translate(0,' + original.width + ') rotate(-90)"' : "";
      const label = shape === "hat" ? "HAT" : shape.toUpperCase();
      const allowance = tolerance > 0 ? '<g fill="none" stroke="' + shapeInk + '" stroke-opacity=".5" stroke-width="' + (tolerance * 2) + '" stroke-dasharray="0.55 0.4" stroke-linecap="round" stroke-linejoin="round">' + patternSvg(shape) + '</g>' : "";
      return '<g><svg x="' + item.x + '" y="' + item.y + '" width="' + item.width + '" height="' + item.height + '" viewBox="0 0 ' + item.width + ' ' + item.height + '" overflow="visible"><g' + transform + '>' + allowance + patternSvg(shape) + '</g></svg><text x="' + (item.x + item.width / 2) + '" y="' + (item.y + item.height / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="Poppins,Arial,sans-serif" font-size="1.05" font-weight="700" fill="#302e3e" stroke="' + shapeInk + '" stroke-width=".16" paint-order="stroke">' + label + '</text></g>';
    }).join("");
    const remaining = Math.max(0, width - layout.usedLength);
    const scrap = remaining > 0.1 ? '<rect x="' + layout.usedLength + '" y="0" width="' + remaining + '" height="' + acrossWidth + '" fill="#302e3e" fill-opacity=".08"/>' : "";
    const cutoff = remaining > 0.1 ? '<line x1="' + layout.usedLength + '" y1="0" x2="' + layout.usedLength + '" y2="' + acrossWidth + '" stroke="#fffefa" stroke-width=".8"/><line x1="' + layout.usedLength + '" y1="0" x2="' + layout.usedLength + '" y2="' + acrossWidth + '" stroke="#302e3e" stroke-width=".22" stroke-dasharray=".7 .4"/>' : "";
    const leftover = remaining > 0.1 ? '<text x="' + (layout.usedLength + remaining / 2) + '" y="' + (acrossWidth / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="Poppins,Arial,sans-serif" font-size="' + Math.min(1.3, acrossWidth / 9, remaining / 1.5) + '" fill="#302e3e" stroke="#fffefa" stroke-width=".2" paint-order="stroke">Unused roll</text>' : "";
    return '<svg class="cut-svg" role="img" aria-label="Cut layout with ' + layout.placed.length + ' patterns over ' + cm(width) + ' centimetres of roll length and ' + cm(acrossWidth) + ' centimetres across the roll" viewBox="0 0 ' + width + ' ' + acrossWidth + '"><rect x="0" y="0" width="' + width + '" height="' + acrossWidth + '" fill="' + material + '" stroke="#302e3e" stroke-width=".22"/>' + scrap + '<g fill="#fffefa" fill-opacity=".42" stroke="#302e3e" stroke-width=".18" stroke-linejoin="round">' + cuts + '</g>' + cutoff + leftover + '</svg>';
  }

  const cutDiagram = $("#cutDiagram");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const cursorCanvas = $("#cursorSparkles");
  const cursorCanvasHome = cursorCanvas.parentElement;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const sparkles = [];
  const sparkleColours = ["#ff70bd", "#d8a6ff", "#ffd86b", "#85e3cb"];
  let cursorPosition;
  let sparkleFrame = 0;
  let distanceToSparkle = 0;
  let sparkleDialog = null;
  let sparkleScale = 1;

  if (finePointer.matches) document.documentElement.classList.add("sewing-cursor-active");

  function resizeSparkleCanvas() {
    sparkleScale = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = sparkleDialog ? sparkleDialog.clientWidth : window.innerWidth;
    const height = sparkleDialog ? sparkleDialog.clientHeight : window.innerHeight;
    cursorCanvas.width = Math.round(width * sparkleScale);
    cursorCanvas.height = Math.round(height * sparkleScale);
    cursorCanvas.getContext("2d")?.setTransform(sparkleScale, 0, 0, sparkleScale, 0, 0);
  }

  function placeSparkleCanvas(dialog) {
    sparkleDialog = dialog;
    if (dialog) {
      dialog.classList.add("has-sewing-trail");
      dialog.append(cursorCanvas);
    } else {
      cursorCanvasHome.append(cursorCanvas);
      cursorCanvasHome.querySelectorAll(".has-sewing-trail").forEach((item) => item.classList.remove("has-sewing-trail"));
    }
    resizeSparkleCanvas();
  }

  function sparkleCanvasOrigin() {
    if (!sparkleDialog) return { x: 0, y: 0 };
    const bounds = sparkleDialog.getBoundingClientRect();
    return { x: bounds.left + sparkleDialog.clientLeft, y: bounds.top + sparkleDialog.clientTop };
  }

  function addSparkle(x, y) {
    const kind = Math.random() < .48 ? "dust" : "star";
    sparkles.push({
      x: x + (Math.random() - .5) * 5,
      y: y + (Math.random() - .5) * 5,
      vx: (Math.random() - .5) * 20,
      vy: -9 - Math.random() * 22,
      size: kind === "dust" ? .9 + Math.random() * 1.1 : 1.9 + Math.random() * 2.5,
      color: sparkleColours[Math.floor(Math.random() * sparkleColours.length)],
      age: 0,
      lifespan: .65 + Math.random() * .55,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - .5) * 2.5,
      kind
    });
    if (sparkles.length > 160) sparkles.splice(0, sparkles.length - 160);
    if (!sparkleFrame) sparkleFrame = requestAnimationFrame(animateSparkles);
  }

  function animateSparkles(time) {
    const context = cursorCanvas.getContext("2d");
    if (!context) { sparkleFrame = 0; return; }
    const dt = Math.min(.04, Math.max(.001, (time - (animateSparkles.lastTime || time)) / 1000));
    animateSparkles.lastTime = time;
    const origin = sparkleCanvasOrigin();
    context.clearRect(0, 0, cursorCanvas.width / sparkleScale, cursorCanvas.height / sparkleScale);

    for (let index = sparkles.length - 1; index >= 0; index -= 1) {
      const particle = sparkles[index];
      particle.age += dt;
      if (particle.age >= particle.lifespan) { sparkles.splice(index, 1); continue; }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 1 - Math.min(1, dt * .95);
      particle.vy *= 1 - Math.min(1, dt * .72);
      particle.angle += particle.spin * dt;
      const fade = 1 - particle.age / particle.lifespan;
      const shimmer = .82 + Math.sin(particle.age * 24) * .18;
      context.globalAlpha = fade * shimmer;
      context.fillStyle = particle.color;
      context.save();
      context.shadowColor = particle.color;
      context.shadowBlur = particle.kind === "dust" ? 4 : 8;
      context.translate(particle.x - origin.x, particle.y - origin.y);
      if (particle.kind === "dust") {
        context.beginPath();
        context.arc(0, 0, particle.size * (.6 + fade * .4), 0, Math.PI * 2);
        context.fill();
      } else {
        context.rotate(particle.angle);
        context.beginPath();
        for (let point = 0; point < 8; point += 1) {
          const angle = point * Math.PI / 4;
          const radius = point % 2 ? particle.size * .2 : particle.size;
          const px = Math.cos(angle) * radius;
          const py = Math.sin(angle) * radius;
          if (point === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
        context.closePath();
        context.fill();
        context.fillStyle = "#fffefa";
        context.beginPath();
        context.arc(0, 0, particle.size * .16, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }

    context.globalAlpha = 1;
    sparkleFrame = sparkles.length ? requestAnimationFrame(animateSparkles) : 0;
  }

  resizeSparkleCanvas();
  window.addEventListener("resize", resizeSparkleCanvas, { passive: true });
  window.addEventListener("pointermove", (event) => {
    if (!finePointer.matches || event.pointerType === "touch") return;
    const movement = cursorPosition ? { x: event.clientX - cursorPosition.x, y: event.clientY - cursorPosition.y } : { x: 0, y: 0 };
    if (cursorPosition && !reduceMotion.matches) {
      const distance = Math.hypot(movement.x, movement.y);
      distanceToSparkle += distance;
      const steps = Math.min(14, Math.floor(distanceToSparkle / 4));
      for (let step = 1; step <= steps; step += 1) {
        const blend = step / steps;
        const x = cursorPosition.x + movement.x * blend;
        const y = cursorPosition.y + movement.y * blend;
        addSparkle(x, y);
        addSparkle(x + (Math.random() - .5) * 5, y + (Math.random() - .5) * 5);
      }
      distanceToSparkle %= 4;
    }
    cursorPosition = { x: event.clientX, y: event.clientY };
  }, { passive: true });
  window.addEventListener("pointerout", (event) => {
    if (event.relatedTarget === null) {
      cursorPosition = null;
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    sparkles.length = 0;
    cursorPosition = null;
    if (sparkleFrame) cancelAnimationFrame(sparkleFrame);
    sparkleFrame = 0;
    cursorCanvas.getContext("2d")?.clearRect(0, 0, cursorCanvas.width, cursorCanvas.height);
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    const categoryButton = target.closest("[data-stock-category]");
    const shapeButton = target.closest("[data-shape-choice]");
    const materialButton = target.closest("[data-material]");
    const removeMaterial = target.closest("[data-remove-material]");
    const removeToy = target.closest("[data-remove-toy]");
    const removeStock = target.closest("[data-remove-stock]");
    const openLayout = target.closest("[data-open-layout]");
    if (categoryButton) { setStockCategory(categoryButton.dataset.stockCategory); return; }
    if (shapeButton) {
      const row = shapeButton.closest("[data-toy]");
      const toy = state.toys.find((item) => item.id === row.dataset.toy);
      if (!toy) return;
      toy.shape = SHAPES.includes(shapeButton.dataset.shapeChoice) ? shapeButton.dataset.shapeChoice : "circle";
      row.querySelectorAll("[data-shape-choice]").forEach((button) => button.setAttribute("aria-pressed", String(button === shapeButton)));
      animateShape(shapeButton); updateTotals(); save(); return;
    }
    if (materialButton) {
      event.preventDefault();
      if (materialButton.getAttribute("aria-expanded") === "true") materialPicker.hidePopover();
      else openMaterialPicker(materialButton);
      return;
    }
    if (removeMaterial) {
      const row = target.closest("[data-toy]");
      const toy = row && state.toys.find((item) => item.id === row.dataset.toy);
      if (!toy) return;
      const field = removeMaterial.dataset.removeMaterial;
      toy[field].splice(Number(removeMaterial.dataset.index), 1);
      renderToys(); save();
      $('[data-toy="' + CSS.escape(toy.id) + '"] [data-material="' + field + '"]:not([data-index])')?.focus();
      return;
    }
    if (removeToy) {
      const key = removeToy.closest("[data-toy]").dataset.toy;
      state.toys = state.toys.filter((toy) => toy.id !== key); renderToys(); save(); return;
    }
    if (removeStock) {
      const row = removeStock.closest("[data-stock]");
      const color = state.colors.find((item) => item.id === row.dataset.stock);
      if (!color || !confirm("Remove " + color.name + " and clear it from toy assignments?")) return;
      state.colors = state.colors.filter((item) => item.id !== color.id);
      delete state.purchases[color.id];
      state.toys.forEach((toy) => {
        toy.ruffles = toy.ruffles.map((item) => item === color.id ? "" : item);
        toy.extras = toy.extras.map((item) => item === color.id ? "" : item);
        if (toy.collar === color.id) toy.collar = "";
        if (toy.baseFelt === color.id) toy.baseFelt = "";
        if (toy.hatFelt === color.id) toy.hatFelt = "";
      });
      render(); save(); return;
    }
    if (openLayout) { openCutLayout(openLayout.closest("[data-stock]").dataset.stock, openLayout); return; }
  });

  $$("[data-stock-category]").forEach((button) => button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const index = CATEGORIES.indexOf(button.dataset.stockCategory);
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = CATEGORIES[(index + step + CATEGORIES.length) % CATEGORIES.length];
    const nextButton = $('[data-stock-category="' + next + '"]'); nextButton.focus(); setStockCategory(next);
  }));

  $("#addColourForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const nameInput = $("#newColourName");
    const name = nameInput.value.trim();
    const category = $("#newColourCategory").value;
    const msg = $("#colourMessage");
    msg.classList.remove("error");
    if (state.colors.some((color) => color.category === category && color.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      msg.textContent = "That name is already in this category. Edit its stock amount instead.";
      msg.classList.add("error"); nameInput.focus(); return;
    }
    const color = { id: id(), name: name.slice(0, 50), category, stockCm: 0, widthCm: 0, lengthCm: 20, hex: $("#newColourHex").value };
    if (category === "felt") {
      color.widthCm = number($("#newColourWidth").value, 0);
      color.lengthCm = number($("#newColourLength").value, 20);
      if (color.lengthCm === 0 && color.widthCm > 0) {
        msg.textContent = "Set the width across the roll, or set both dimensions to 0 when you have no felt.";
        msg.classList.add("error"); $("#newColourWidth").focus(); return;
      }
    } else color.stockCm = number($("#newColourStock").value, 0);
    state.colors.push(color);
    event.currentTarget.reset(); $("#newColourStock").value = "0"; $("#newColourWidth").value = "0"; $("#newColourLength").value = "20"; $("#newColourHex").value = "#ff83c7";
    msg.textContent = name + " added to " + CATEGORY_LABELS[category] + " stock.";
    setStockCategory(category); renderToys(); save();
  });
  $("#newColourCategory").addEventListener("change", () => { syncStockForm(); setStockCategory($("#newColourCategory").value); });

  function exportText() { return JSON.stringify({ app: BACKUP, version: 2, exportedAt: new Date().toISOString(), data: state }, null, 2); }
  function backupMode(mode) {
    const isExport = mode === "export";
    $("#exportPane").hidden = !isExport; $("#importPane").hidden = isExport; $("#backupMessage").textContent = ""; $("#backupMessage").classList.remove("error");
    $$('[data-mode]').forEach((button) => { const selected = button.dataset.mode === mode; button.classList.toggle("active", selected); button.setAttribute("aria-selected", String(selected)); button.tabIndex = selected ? 0 : -1; });
    if (isExport) $("#exportText").value = exportText();
  }
  $("#openBackup").addEventListener("click", () => { const dialog = $("#backupDialog"); backupMode("export"); dialog.showModal(); placeSparkleCanvas(dialog); });
  $("#closeBackup").addEventListener("click", () => $("#backupDialog").close());
  $("#backupDialog").addEventListener("close", () => placeSparkleCanvas(null));
  $$("[data-mode]").forEach((button) => button.addEventListener("click", () => backupMode(button.dataset.mode)));
  $("#copyBackup").addEventListener("click", async () => {
    const message = $("#backupMessage");
    try { await navigator.clipboard.writeText($("#exportText").value); message.textContent = "Backup copied. Keep it somewhere safe."; }
    catch (error) { $("#exportText").focus(); $("#exportText").select(); const ok = document.execCommand("copy"); message.textContent = ok ? "Backup copied. Keep it somewhere safe." : "Select and copy the text above."; }
    message.classList.toggle("error", message.textContent.startsWith("Select"));
  });
  $("#importBackup").addEventListener("click", () => {
    const message = $("#backupMessage");
    try {
      const parsed = JSON.parse($("#importText").value.trim());
      if (!parsed || parsed.app !== BACKUP || ![1, 2].includes(parsed.version) || !parsed.data) throw new Error("This does not look like an Izzy Felt Club backup.");
      const next = normalize(parsed.data);
      if (!confirm("Import this plan and replace the data saved in this browser?")) return;
      state = next; render(); save(); $("#importText").value = ""; backupMode("export"); message.textContent = "Backup imported and saved on this device.";
    } catch (error) { message.textContent = error.message || "That backup could not be read."; message.classList.add("error"); }
  });

  const shoppingDrawer = $("#shoppingDrawer");
  $("#openShopping").addEventListener("click", () => {
    shoppingDrawer.showModal(); placeSparkleCanvas(shoppingDrawer);
    $("#openShopping").setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => shoppingDrawer.classList.add("visible"));
    $("#closeShopping").focus();
  });
  $("#closeShopping").addEventListener("click", () => shoppingDrawer.close());
  shoppingDrawer.addEventListener("close", () => {
    shoppingDrawer.classList.remove("visible"); placeSparkleCanvas(null);
    $("#openShopping").setAttribute("aria-expanded", "false"); $("#openShopping").focus();
  });

  const drawer = $("#yardDrawer");
  $("#openConverter").addEventListener("click", () => { drawer.showModal(); placeSparkleCanvas(drawer); $("#openConverter").setAttribute("aria-expanded", "true"); requestAnimationFrame(() => drawer.classList.add("visible")); $("#yardsInput").focus(); });
  $("#closeConverter").addEventListener("click", () => drawer.close());
  drawer.addEventListener("close", () => { drawer.classList.remove("visible"); placeSparkleCanvas(null); $("#openConverter").setAttribute("aria-expanded", "false"); $("#openConverter").focus(); });
  $("#closeCutLayout").addEventListener("click", () => $("#cutLayoutDialog").close());
  $("#cutTolerance").addEventListener("input", (event) => {
    state.layoutToleranceCm = event.currentTarget.value === "" ? 1 : Math.min(MAX_LAYOUT_TOLERANCE, number(event.currentTarget.value, 1));
    if (Number(event.currentTarget.value) > MAX_LAYOUT_TOLERANCE) event.currentTarget.value = String(MAX_LAYOUT_TOLERANCE);
    updateTotals();
    renderCutLayout($("#cutLayoutDialog").dataset.colorId);
    save();
  });
  $("#cutTolerance").addEventListener("change", (event) => {
    if (event.currentTarget.value === "") event.currentTarget.value = String(state.layoutToleranceCm);
  });
  $("#cutLayoutDialog").addEventListener("close", (event) => {
    placeSparkleCanvas(null);
    cutDiagram.replaceChildren();
    const colorId = event.currentTarget.dataset.returnFocus;
    if (colorId) $('[data-stock="' + CSS.escape(colorId) + '"] [data-open-layout]')?.focus();
  });
  function rounded(value) { return String(Math.round((value + Number.EPSILON) * 100) / 100); }
  $("#yardsInput").addEventListener("input", (event) => { $("#cmInput").value = event.target.value === "" ? "" : rounded(Number(event.target.value) * 91.44); });
  $("#cmInput").addEventListener("input", (event) => { $("#yardsInput").value = event.target.value === "" ? "" : rounded(Number(event.target.value) / 91.44); });
  $("#clearConverter").addEventListener("click", () => { $("#yardsInput").value = ""; $("#cmInput").value = ""; $("#yardsInput").focus(); });

  syncStockForm();
  render();
  setView("calc");
})();
