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
  let state = { shapeCm: { ...DEFAULT_SHAPE_CM }, colors: [], toys: [] };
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
    const result = { shapeCm: {}, colors: [], toys: [] };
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
        widthCm: number(color.widthCm, 20),
        lengthCm: number(color.lengthCm ?? (category === "felt" ? color.stockCm : 0), 0),
        hex: /^#[0-9a-fA-F]{6}$/.test(color.hex || "") ? color.hex : "#ff83c7"
      };
      result.colors.push(normalized);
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
      (color ? swatch(color) + '<span class="material-name">' + escape(color.name) + '</span>' : icon + (adding || field === "collar" ? escape(label) : "")) + '</button>';
  }
  const shapeSvg = (shape) => {
    if (shape === "heart") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8.2-4.7-8.2-11A4.8 4.8 0 0 1 12 7.4 4.8 4.8 0 0 1 20.2 10C20.2 16.3 12 21 12 21Z"/></svg>';
    if (shape === "star") return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.8 6.4 7 .7-5.3 4.6 1.6 7-6.1-3.7-6.1 3.7 1.6-7-5.3-4.6 7-.7Z"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>';
  };
  const patternSvg = (shape) => {
    if (shape === "heart") return '<path d="M6.75 13.3C5.6 12.3.7 9.2.7 5.2.7 2.7 2.5 1 4.8 1c.9 0 1.6.4 1.95 1.3C7.1 1.4 7.8 1 8.7 1c2.3 0 4.1 1.7 4.1 4.2 0 4-4.9 7.1-6.05 8.1Z"/>';
    if (shape === "star") return '<path d="m6.75 .5 1.7 4.1 4.5.45-3.4 3 1.05 4.5-3.85-2.4-3.85 2.4 1.05-4.5-3.4-3 4.5-.45Z"/>';
    if (shape === "hat") return '<path d="M0.5 6.5 2.5 0.5 4.5 6.5Z"/>';
    return '<circle cx="6" cy="6" r="5.5"/>';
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

  function candidatePack(items, width, length, sortMode, scoreMode) {
    const ordered = items.slice().sort((a, b) => {
      const area = b.width * b.height - a.width * a.height;
      const longest = Math.max(b.width, b.height) - Math.max(a.width, a.height);
      const height = b.height - a.height;
      return sortMode === "longest" ? longest || area : sortMode === "height" ? height || area : area || longest;
    });
    const free = [{ x: 0, y: 0, width, height: length }];
    const placed = [];
    for (const item of ordered) {
      let best = null;
      free.forEach((space, spaceIndex) => {
        [[item.width, item.height, false], [item.height, item.width, true]].forEach(([w, h, rotated]) => {
          if (w > space.width + 1e-7 || h > space.height + 1e-7) return;
          const leftoverW = space.width - w;
          const leftoverH = space.height - h;
          const shortFit = Math.min(leftoverW, leftoverH);
          const longFit = Math.max(leftoverW, leftoverH);
          const areaFit = space.width * space.height - w * h;
          const primary = scoreMode === "area" ? areaFit : shortFit;
          const secondary = scoreMode === "area" ? shortFit : longFit;
          if (!best || primary < best.primary || (primary === best.primary && secondary < best.secondary)) best = { x: space.x, y: space.y, width: w, height: h, rotated, spaceIndex, primary, secondary, item };
        });
      });
      if (!best) continue;
      placed.push(best);
      const next = [];
      free.forEach((space) => {
        const intersects = best.x < space.x + space.width && best.x + best.width > space.x && best.y < space.y + space.height && best.y + best.height > space.y;
        if (!intersects) { next.push(space); return; }
        if (best.x > space.x) next.push({ x: space.x, y: space.y, width: best.x - space.x, height: space.height });
        if (best.x + best.width < space.x + space.width) next.push({ x: best.x + best.width, y: space.y, width: space.x + space.width - (best.x + best.width), height: space.height });
        if (best.y > space.y) next.push({ x: space.x, y: space.y, width: space.width, height: best.y - space.y });
        if (best.y + best.height < space.y + space.height) next.push({ x: space.x, y: best.y + best.height, width: space.width, height: space.y + space.height - (best.y + best.height) });
      });
      for (let i = next.length - 1; i >= 0; i--) {
        let contained = false;
        for (let j = 0; j < next.length; j++) {
          if (i === j) continue;
          const a = next[i], b = next[j];
          if (a.x >= b.x - 1e-7 && a.y >= b.y - 1e-7 && a.x + a.width <= b.x + b.width + 1e-7 && a.y + a.height <= b.y + b.height + 1e-7) { contained = true; break; }
        }
        if (contained) next.splice(i, 1);
      }
      free.splice(0, free.length, ...next);
    }
    const usedLength = placed.reduce((max, item) => Math.max(max, item.y + item.height), 0);
    return { placed, usedLength };
  }

  function packBest(items, width, length, fullCount = items.length) {
    if (!(width > 0 && length > 0)) return { placed: [], usedLength: 0, required: fullCount, truncated: fullCount > 0 };
    const limited = items.slice(0, MAX_LAYOUT_PIECES);
    let best = null;
    [["area", "short"], ["area", "area"], ["longest", "short"], ["height", "area"]].forEach(([sortMode, scoreMode]) => {
      const result = candidatePack(limited, width, length, sortMode, scoreMode);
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

  function calculate() {
    const colorTotals = new Map(state.colors.map((color) => [color.id, { total: 0, units: 0, placements: 0 }]));
    const categoryTotals = {
      ruffles: { onHand: 0, committed: 0, remaining: 0 },
      felt: { onHand: 0, committedArea: 0, remainingArea: 0, required: 0, fitted: 0, strips: 0, truncated: false },
      tape: { onHand: 0, committed: 0, remaining: 0 }
    };
    const demands = new Map();
    const rows = new Map();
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
      const usage = { felt: 0, ruffles: 0, tape: 0, feltPieces: 0, shapeMissing: false };
      const base = findColor(toy.baseFelt, "felt");
      if (base) {
        const b = BASE_BOUNDS[toy.shape];
        usage.felt += b.width * b.height;
        usage.feltPieces += 1;
        addBound(demands, base.id, toy.shape, qty);
        const stats = colorTotals.get(base.id);
        stats.total += b.width * b.height * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + base.id)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + base.id); }
        categoryTotals.felt.committedArea += b.width * b.height * qty;
      }
      const hat = findColor(toy.hatFelt, "felt");
      if (hat) {
        usage.felt += HAT_BOUNDS.width * HAT_BOUNDS.height;
        usage.feltPieces += 1;
        addBound(demands, hat.id, "hat", qty);
        const stats = colorTotals.get(hat.id);
        stats.total += HAT_BOUNDS.width * HAT_BOUNDS.height * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + hat.id)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + hat.id); }
        categoryTotals.felt.committedArea += HAT_BOUNDS.width * HAT_BOUNDS.height * qty;
      }
      const length = state.shapeCm[toy.shape];
      const rufflePatterns = new Map();
      toy.ruffles.forEach((materialId) => { if (findColor(materialId, "ruffles")) addCount(rufflePatterns, materialId, 1); });
      rufflePatterns.forEach((count, materialId) => {
        if (length == null) { usage.shapeMissing = true; return; }
        const each = length * count;
        usage.ruffles += each;
        const stats = colorTotals.get(materialId); stats.total += each * qty; stats.placements += count * qty;
        if (!colorUsedByToy.has(toy.id + ":" + materialId)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + materialId); }
        categoryTotals.ruffles.committed += each * qty;
      });
      if (toy.collar && findColor(toy.collar, "ruffles")) {
        usage.ruffles += COLLAR_CM;
        const stats = colorTotals.get(toy.collar); stats.total += COLLAR_CM * qty; stats.placements += qty;
        if (!colorUsedByToy.has(toy.id + ":" + toy.collar)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + toy.collar); }
        categoryTotals.ruffles.committed += COLLAR_CM * qty;
      }
      const tapeCounts = new Map();
      toy.extras.forEach((materialId) => { if (findColor(materialId, "tape")) addCount(tapeCounts, materialId, 1); });
      usage.tapePieces = Array.from(tapeCounts.values()).reduce((sum, count) => sum + count, 0);
      tapeCounts.forEach((count, materialId) => {
        if (length == null) { usage.shapeMissing = true; return; }
        const each = length * count;
        usage.tape += each;
        const stats = colorTotals.get(materialId); stats.total += each * qty; stats.placements += count * qty;
        if (!colorUsedByToy.has(toy.id + ":" + materialId)) { stats.units += qty; colorUsedByToy.add(toy.id + ":" + materialId); }
        categoryTotals.tape.committed += each * qty;
      });
      if (usage.shapeMissing) uncosted += qty;
      rows.set(toy.id, { ...usage, rufflesTotal: usage.ruffles * qty, tapeTotal: usage.tape * qty, feltTotal: usage.felt * qty });
    });
    categoryTotals.ruffles.remaining = categoryTotals.ruffles.onHand - categoryTotals.ruffles.committed;
    categoryTotals.tape.remaining = categoryTotals.tape.onHand - categoryTotals.tape.committed;
    const feltColors = state.colors.filter((color) => color.category === "felt");
    const nextPackingKey = JSON.stringify(feltColors.map((color) => [color.id, color.widthCm, color.lengthCm, demands.get(color.id) || {}]));
    if (nextPackingKey !== packingCacheKey) {
      packingCache = new Map();
      feltColors.forEach((color) => {
        const demand = demands.get(color.id) || { circle: 0, heart: 0, star: 0, hat: 0 };
        const built = buildItems(demand);
        const result = packBest(built.items, color.widthCm, color.lengthCm, built.required);
        packingCache.set(color.id, { ...result, demand, color });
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
    return { colorTotals, categoryTotals, rows, layouts, pieces, uncosted };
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
        '<td data-label="Felt bounds" data-col="felt-use"><div class="usage"><span data-use="felt">0 cm² / toy</span><small data-total="felt">0 cm² total</small></div></td>' +
        '<td data-label="Ruffles used" data-col="ruffle-use"><div class="usage"><span data-use="ruffles">0 cm / toy</span><small data-total="ruffles">0 cm total</small></div></td>' +
        '<td data-label="Tape used" data-col="tape-use"><div class="usage"><span data-use="tape">0 cm / toy</span><small data-total="tape">0 cm total</small></div></td>' +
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
      ? { material: "Felt colour", onHand: "Strip size", committed: "Patterns", perPiece: "Fit", remaining: "Length left", status: "Cut plan" }
      : { material: "Colour / tape", onHand: "On hand", committed: "Committed", perPiece: "Per used toy", remaining: "Remaining", status: "Status" };
    Object.entries(heads).forEach(([key, value]) => { const el = $('[data-stock-heading="' + key + '"]'); if (el) el.textContent = value; });
    stockRows.setAttribute("aria-labelledby", activeStockCategory + "StockTab");
    stockRows.innerHTML = current.map((color) => {
      const title = '<div class="stock-colour">' + swatch(color) + '<div><span class="stock-name">' + escape(color.name) + '</span><small class="stock-meta" data-placements>No planned use</small></div></div>';
      if (felt) return '<div class="stock-row felt-stock-row" data-stock="' + escape(color.id) + '" style="--stock-color:' + escape(color.hex) + '">' + title +
        '<div class="felt-dimensions"><label><span class="dimension-label">Width</span><input type="number" min="0.1" step="0.1" value="' + escape(color.widthCm) + '" data-stock-width aria-label="Strip width for ' + escape(color.name) + ' in centimetres"><i>cm ×</i></label><label><span class="dimension-label">Length</span><input type="number" min="0" step="0.1" value="' + escape(color.lengthCm) + '" data-stock-length aria-label="Strip length for ' + escape(color.name) + ' in centimetres"><small>cm</small></label></div>' +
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
      const use = totals.rows.get(row.dataset.toy);
      if (!use) return;
      const feltUse = $('[data-use="felt"]', row);
      feltUse.textContent = cm(use.felt) + " cm² / toy";
      $('[data-total="felt"]', row).textContent = cm(use.feltTotal) + " cm² total";
      const ruffleUse = $('[data-use="ruffles"]', row);
      ruffleUse.textContent = use.shapeMissing ? "Set shape cm" : cm(use.ruffles) + " cm / toy";
      $('[data-total="ruffles"]', row).textContent = use.shapeMissing ? "Not fully counted" : cm(use.rufflesTotal) + " cm total";
      const tapeUse = $('[data-use="tape"]', row);
      tapeUse.textContent = use.shapeMissing && use.tapePieces ? "Set shape cm" : cm(use.tape) + " cm / toy";
      $('[data-total="tape"]', row).textContent = use.shapeMissing && use.tapePieces ? "Not fully counted" : cm(use.tapeTotal) + " cm total";
      const base = state.toys.find((toy) => toy.id === row.dataset.toy);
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
        const left = Math.max(0, color.lengthCm - layout.usedLength);
        $("[data-committed]", row).textContent = layout.required + (layout.required === 1 ? " cut" : " cuts");
        $("[data-pattern-note]", row).textContent = cm(usage.total) + " cm² bounds";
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
  }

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
  $$('[data-view]').forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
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
    activeResult = -1;
    materialSearch.removeAttribute("aria-activedescendant");
    $("#materialStatus").textContent = !stock.length ? "Add " + CATEGORY_LABELS[category].toLowerCase() + " colours in Stock first." :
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

  function chooseMaterial(resultIndex) {
    const row = materialTrigger.closest("[data-toy]");
    const toy = state.toys.find((item) => item.id === row.dataset.toy);
    const { material: field, index } = materialTrigger.dataset;
    const value = resultChoices[resultIndex]?.id ?? "";
    const repeat = MATERIAL_FIELDS[field].repeat;
    const newIndex = repeat && index === undefined ? toy[field].length : index;
    if (repeat) toy[field][Number(newIndex)] = value;
    else toy[field] = value;
    renderToys();
    save();
    const selector = '[data-material="' + field + '"]' + (repeat ? '[data-index="' + newIndex + '"]' : "");
    $('[data-toy="' + CSS.escape(toy.id) + '"] ' + selector)?.focus();
  }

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
    const layout = calculate().layouts.get(color.id);
    if (!layout) return;
    $("#cutLayoutTitle").textContent = color.name + " cut layout";
    $("#cutLayoutSubtitle").textContent = cm(color.widthCm) + " cm wide × " + cm(color.lengthCm) + " cm long strip";
    $("#cutFit").textContent = (layout.truncated ? "≥" : "") + layout.placed.length + " / " + layout.required;
    $("#cutLengthUsed").textContent = cm(layout.usedLength) + " cm";
    $("#cutLengthLeft").textContent = cm(Math.max(0, color.lengthCm - layout.usedLength)) + " cm";
    const note = $("#cutLayoutNote");
    note.textContent = layout.required > layout.placed.length ? (layout.required - layout.placed.length) + " pattern(s) do not fit this strip. Try adding more length or increasing the strip width. Layout uses rectangular cut bounds and can rotate pieces 90°; curved pieces may nest more tightly when cut by hand." : "All planned patterns fit. Layout uses rectangular cut bounds and can rotate pieces 90°; curved pieces may nest more tightly when cut by hand.";
    if (layout.truncated) note.textContent += " Only the first " + MAX_LAYOUT_PIECES + " pattern bounds are packed and drawn, so fit is a lower bound.";
    $("#cutDiagram").innerHTML = makeCutDiagram(color, layout);
    const dialog = $("#cutLayoutDialog");
    dialog.dataset.returnFocus = trigger ? colorId : "";
    dialog.showModal();
    placeSparkleCanvas(dialog);
    startFabricSimulation($(".cut-fabric", dialog));
    $("#closeCutLayout").focus();
  }

  function makeCutDiagram(color, layout) {
    const width = Number(color.widthCm), length = Number(color.lengthCm);
    if (!(width > 0 && length > 0)) return '<p class="diagram-empty">Enter a strip width and length to create a cut layout.</p>';
    const material = escape(color.hex);
    const [red, green, blue] = color.hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16));
    const boundsInk = .299 * red + .587 * green + .114 * blue > 140 ? "#302e3e" : "#fffefa";
    const cuts = layout.placed.map((item) => {
      const shape = item.item.shape;
      const original = shape === "hat" ? HAT_BOUNDS : BASE_BOUNDS[shape];
      const transform = item.rotated ? ' transform="translate(' + original.height + ',0) rotate(90)"' : "";
      const label = shape === "hat" ? "HAT" : shape.toUpperCase();
      return '<g><rect x="' + item.x + '" y="' + item.y + '" width="' + item.width + '" height="' + item.height + '" rx="0.35" fill="none" stroke="' + boundsInk + '" stroke-width="0.12" stroke-dasharray="0.5 0.35"/><svg x="' + item.x + '" y="' + item.y + '" width="' + item.width + '" height="' + item.height + '" viewBox="0 0 ' + item.width + ' ' + item.height + '" preserveAspectRatio="none"><g' + transform + '>' + patternSvg(shape) + '</g></svg><text x="' + (item.x + item.width / 2) + '" y="' + (item.y + item.height / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="Poppins,Arial,sans-serif" font-size="1.05" font-weight="700" fill="#302e3e">' + label + '</text></g>';
    }).join("");
    const remaining = Math.max(0, length - layout.usedLength);
    const leftover = remaining > 0.1 ? '<text x="' + (width / 2) + '" y="' + (layout.usedLength + remaining / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="Poppins,Arial,sans-serif" font-size="' + Math.min(1.3, width / 9, remaining / 1.5) + '" fill="#302e3e" stroke="#fffefa" stroke-width=".2" paint-order="stroke">Unused strip</text>' : "";
    return '<div class="cut-fabric" style="--fabric-colour:' + material + '"><canvas class="fabric-physics" aria-hidden="true"></canvas><svg class="cut-svg" role="img" aria-label="Cut layout with ' + layout.placed.length + ' patterns on a ' + cm(width) + ' by ' + cm(length) + ' centimetre strip" viewBox="0 0 ' + width + ' ' + length + '"><g fill="#fffefa" fill-opacity=".26" stroke="#302e3e" stroke-width=".18" stroke-linejoin="round">' + cuts + '</g>' + leftover + '</svg></div>';
  }

  const cutDiagram = $("#cutDiagram");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let fabricSimulation = null;

  function stopFabricSimulation() {
    if (!fabricSimulation) return;
    if (fabricSimulation.frame) cancelAnimationFrame(fabricSimulation.frame);
    fabricSimulation.observer.disconnect();
    fabricSimulation = null;
  }

  function startFabricSimulation(fabric) {
    stopFabricSimulation();
    const canvas = $(".fabric-physics", fabric);
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return;
    const simulation = { fabric, canvas, context, observer: new ResizeObserver(resizeFabric), frame: 0 };
    fabricSimulation = simulation;
    simulation.observer.observe(fabric);
    fabric.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || reduceMotion.matches) return;
      simulation.lastPointer = { x: event.clientX - fabric.getBoundingClientRect().left, y: event.clientY - fabric.getBoundingClientRect().top };
      simulation.lastImpulse = performance.now();
      simulation.addImpulse(event.clientX, event.clientY, 180);
    });

    function resizeFabric() {
      if (fabricSimulation !== simulation) return;
      const bounds = fabric.getBoundingClientRect();
      if (bounds.width < 1 || bounds.height < 1) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.5, 3000 / bounds.width, 3000 / bounds.height);
      canvas.width = Math.max(1, Math.round(bounds.width * scale));
      canvas.height = Math.max(1, Math.round(bounds.height * scale));
      simulation.width = bounds.width;
      simulation.height = bounds.height;
      simulation.scale = scale;
      simulation.columns = Math.max(3, Math.min(42, Math.ceil(bounds.width / 15) + 1));
      simulation.rows = Math.max(3, Math.min(110, Math.ceil(bounds.height / 15) + 1));
      simulation.spacingX = bounds.width / (simulation.columns - 1);
      simulation.spacingY = bounds.height / (simulation.rows - 1);
      simulation.heightField = new Float32Array(simulation.columns * simulation.rows);
      simulation.velocity = new Float32Array(simulation.heightField.length);
      drawFabric(simulation);
    }

    simulation.addImpulse = (clientX, clientY, amount) => {
      const bounds = fabric.getBoundingClientRect();
      if (bounds.width < 1 || bounds.height < 1) return;
      const localX = Math.max(0, Math.min(bounds.width, clientX - bounds.left));
      const localY = Math.max(0, Math.min(bounds.height, clientY - bounds.top));
      const centreColumn = Math.min(simulation.columns - 1, Math.round(localX / simulation.spacingX));
      const centreRow = Math.min(simulation.rows - 1, Math.round(localY / simulation.spacingY));
      for (let row = Math.max(1, centreRow - 2); row <= Math.min(simulation.rows - 2, centreRow + 2); row++) {
        for (let column = Math.max(1, centreColumn - 2); column <= Math.min(simulation.columns - 2, centreColumn + 2); column++) {
          const xDistance = (column - centreColumn) * simulation.spacingX;
          const yDistance = (row - centreRow) * simulation.spacingY;
          const distanceSquared = xDistance * xDistance + yDistance * yDistance;
          simulation.velocity[row * simulation.columns + column] += amount * Math.exp(-distanceSquared / 850);
        }
      }
      if (!simulation.frame && !reduceMotion.matches) {
        simulation.lastTime = performance.now();
        simulation.frame = requestAnimationFrame((time) => animateFabric(simulation, time));
      }
    };

    resizeFabric();
  }

  function drawFabric(simulation) {
    const { context, columns, rows, width, height, scale, heightField } = simulation;
    if (!width || !height) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    const xSpacing = width / (columns - 1);
    const ySpacing = height / (rows - 1);
    context.lineWidth = 1;

    for (let row = 1; row < rows - 1; row += 1) {
      context.beginPath();
      for (let column = 0; column < columns; column += 1) {
        const depth = heightField[row * columns + column];
        const x = column * xSpacing + depth * .13;
        const y = row * ySpacing - depth * .43;
        if (column === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.strokeStyle = row % 2 ? "rgba(255,255,255,.25)" : "rgba(39,36,54,.2)";
      context.stroke();
    }

    for (let column = 1; column < columns - 1; column += 1) {
      context.beginPath();
      for (let row = 0; row < rows; row += 1) {
        const depth = heightField[row * columns + column];
        const x = column * xSpacing + depth * .13;
        const y = row * ySpacing - depth * .43;
        if (row === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.strokeStyle = column % 2 ? "rgba(255,255,255,.2)" : "rgba(39,36,54,.17)";
      context.stroke();
    }

    for (let row = 0; row < rows - 1; row += 1) {
      for (let column = 0; column < columns - 1; column += 1) {
        const index = row * columns + column;
        const depth = heightField[index];
        const slope = ((heightField[index + 1] - depth) / xSpacing + (heightField[index + columns] - depth) / ySpacing);
        const alpha = Math.min(.15, Math.abs(slope) * .06 + Math.abs(depth) * .0012);
        if (alpha < .009) continue;
        context.fillStyle = slope > 0 ? "rgba(255,255,255," + alpha + ")" : "rgba(39,36,54," + alpha + ")";
        context.beginPath();
        context.moveTo(column * xSpacing + depth * .13, row * ySpacing - depth * .43);
        const rightDepth = heightField[index + 1];
        context.lineTo((column + 1) * xSpacing + rightDepth * .13, row * ySpacing - rightDepth * .43);
        const diagonalDepth = heightField[index + columns + 1];
        context.lineTo((column + 1) * xSpacing + diagonalDepth * .13, (row + 1) * ySpacing - diagonalDepth * .43);
        const bottomDepth = heightField[index + columns];
        context.lineTo(column * xSpacing + bottomDepth * .13, (row + 1) * ySpacing - bottomDepth * .43);
        context.closePath();
        context.fill();
      }
    }
  }

  function animateFabric(simulation, time) {
    if (fabricSimulation !== simulation) return;
    const dt = Math.min(.03, Math.max(.001, (time - simulation.lastTime) / 1000));
    simulation.lastTime = time;
    const { columns, rows, heightField, velocity, spacingX, spacingY } = simulation;
    const horizontalForce = 110 * 110 / (spacingX * spacingX);
    const verticalForce = 110 * 110 / (spacingY * spacingY);
    let active = false;

    for (let row = 1; row < rows - 1; row += 1) {
      for (let column = 1; column < columns - 1; column += 1) {
        const index = row * columns + column;
        const depth = heightField[index];
        const horizontalBend = heightField[index - 1] - 2 * depth + heightField[index + 1];
        const verticalBend = heightField[index - columns] - 2 * depth + heightField[index + columns];
        velocity[index] += (horizontalBend * horizontalForce + verticalBend * verticalForce - velocity[index] * 4.7) * dt;
        heightField[index] += velocity[index] * dt;
        if (Math.abs(heightField[index]) > .12 || Math.abs(velocity[index]) > .35) active = true;
      }
    }

    drawFabric(simulation);
    if (active) simulation.frame = requestAnimationFrame((nextTime) => animateFabric(simulation, nextTime));
    else simulation.frame = 0;
  }

  cutDiagram.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const fabric = event.target.closest(".cut-fabric");
    if (!fabric || !fabricSimulation || fabricSimulation.fabric !== fabric || reduceMotion.matches) return;
    const bounds = fabric.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const now = performance.now();
    const distance = fabricSimulation.lastPointer ?
      Math.hypot(x - fabricSimulation.lastPointer.x, y - fabricSimulation.lastPointer.y) : 0;
    const elapsed = fabricSimulation.lastImpulse ? now - fabricSimulation.lastImpulse : 32;
    if (distance > 3 && elapsed > 14) {
      const speed = Math.min(850, distance / (elapsed / 1000));
      fabricSimulation.addImpulse(event.clientX, event.clientY, 170 + speed * .34);
      fabricSimulation.lastImpulse = now;
    }
    fabricSimulation.lastPointer = { x, y };
  });

  const cursorCanvas = $("#cursorSparkles");
  const cursorCanvasHome = cursorCanvas.parentElement;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const sparkles = [];
  const sparkleColours = ["#fff9de", "#ffd0ed", "#e6dfff", "#d8ffae"];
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
    const kind = Math.random() < .37 ? "dust" : "star";
    sparkles.push({
      x: x + (Math.random() - .5) * 5,
      y: y + (Math.random() - .5) * 5,
      vx: (Math.random() - .5) * 20,
      vy: -9 - Math.random() * 22,
      size: kind === "dust" ? .65 + Math.random() * .8 : 1.3 + Math.random() * 2.1,
      color: sparkleColours[Math.floor(Math.random() * sparkleColours.length)],
      age: 0,
      lifespan: .42 + Math.random() * .43,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - .5) * 2.5,
      kind
    });
    if (sparkles.length > 96) sparkles.splice(0, sparkles.length - 96);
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
      const shimmer = .75 + Math.sin(particle.age * 24) * .2;
      context.globalAlpha = fade * shimmer;
      context.fillStyle = particle.color;
      context.save();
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
      const steps = Math.min(8, Math.floor(distanceToSparkle / 5));
      for (let step = 1; step <= steps; step += 1) {
        const blend = step / steps;
        addSparkle(cursorPosition.x + movement.x * blend, cursorPosition.y + movement.y * blend);
      }
      distanceToSparkle %= 5;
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
    const color = { id: id(), name: name.slice(0, 50), category, stockCm: 0, widthCm: 20, lengthCm: 0, hex: $("#newColourHex").value };
    if (category === "felt") {
      color.widthCm = number($("#newColourWidth").value, 20);
      color.lengthCm = number($("#newColourLength").value, 0);
    } else color.stockCm = number($("#newColourStock").value, 0);
    state.colors.push(color);
    event.currentTarget.reset(); $("#newColourStock").value = "0"; $("#newColourWidth").value = "20"; $("#newColourLength").value = "0"; $("#newColourHex").value = "#ff83c7";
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

  const drawer = $("#yardDrawer");
  $("#openConverter").addEventListener("click", () => { drawer.showModal(); placeSparkleCanvas(drawer); $("#openConverter").setAttribute("aria-expanded", "true"); requestAnimationFrame(() => drawer.classList.add("visible")); $("#yardsInput").focus(); });
  $("#closeConverter").addEventListener("click", () => drawer.close());
  drawer.addEventListener("close", () => { drawer.classList.remove("visible"); placeSparkleCanvas(null); $("#openConverter").setAttribute("aria-expanded", "false"); $("#openConverter").focus(); });
  $("#closeCutLayout").addEventListener("click", () => $("#cutLayoutDialog").close());
  $("#cutLayoutDialog").addEventListener("close", (event) => {
    stopFabricSimulation();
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
