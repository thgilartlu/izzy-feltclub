(() => {
  "use strict";
  const KEY = "izzy-feltclub-stock-planner-v1";
  const BACKUP = "izzy-feltclub-stock-planner";
  const SHAPES = ["circle", "heart", "star"];
  let state = { shapeCm: { circle: 43, heart: 50, star: 57 }, ruffleSlots: 3, colors: [], toys: [] };
  let loadWarning = "";
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const id = () => window.crypto && crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const escape = (value) => String(value == null ? "" : value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const number = (value, fallback) => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : fallback; };
  const cm = (value) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(Math.round(Number(value || 0) * 100) / 100);

  function normalize(raw) {
    if (!raw || typeof raw !== "object") throw new Error("The backup does not contain a planner.");
    const result = {
      shapeCm: { circle: null, heart: null, star: null },
      ruffleSlots: Math.min(8, Math.max(1, Math.floor(number(raw.ruffleSlots, 3)))),
      colors: [],
      toys: []
    };
    SHAPES.forEach((shape) => { result.shapeCm[shape] = raw.shapeCm && raw.shapeCm[shape] != null && raw.shapeCm[shape] !== "" ? number(raw.shapeCm[shape], null) : null; });
    if (Array.isArray(raw.colors)) raw.colors.forEach((color) => {
      if (!color || !String(color.name || "").trim()) return;
      result.colors.push({ id: String(color.id || id()), name: String(color.name).trim().slice(0, 50), stockCm: number(color.stockCm, 0), hex: /^#[0-9a-fA-F]{6}$/.test(color.hex || "") ? color.hex : "#ff83c7" });
    });
    const colorIds = new Set(result.colors.map((color) => color.id));
    if (Array.isArray(raw.toys)) raw.toys.forEach((toy) => {
      if (!toy) return;
      const ruffles = Array.from({ length: result.ruffleSlots }, (_, index) => colorIds.has(String((toy.ruffles || [])[index] || "")) ? String(toy.ruffles[index]) : "");
      result.toys.push({ id: String(toy.id || id()), name: String(toy.name || "").slice(0, 80), quantity: Math.max(1, Math.floor(number(toy.quantity, 1))), shape: SHAPES.includes(toy.shape) ? toy.shape : "circle", ruffles, collar: colorIds.has(String(toy.collar || "")) ? String(toy.collar) : "" });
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
  const findColor = (colorId) => state.colors.find((color) => color.id === colorId);
  function selections(toy) { return toy.ruffles.slice(0, state.ruffleSlots).filter((colorId) => findColor(colorId)).concat(findColor(toy.collar) ? [toy.collar] : []); }

  function calculate() {
    const colors = new Map(state.colors.map((color) => [color.id, { total: 0, units: 0, placements: 0 }]));
    const rows = new Map();
    let committed = 0;
    let pieces = 0;
    let uncosted = 0;
    state.toys.forEach((toy) => {
      const qty = Math.max(1, Number(toy.quantity) || 1);
      pieces += qty;
      const selected = selections(toy);
      const length = state.shapeCm[toy.shape];
      if (selected.length && length == null) { uncosted += qty; rows.set(toy.id, null); return; }
      const each = (Number(length) || 0) * selected.length;
      rows.set(toy.id, { each, total: each * qty });
      const counts = new Map();
      selected.forEach((colorId) => counts.set(colorId, (counts.get(colorId) || 0) + 1));
      counts.forEach((placements, colorId) => {
        const item = colors.get(colorId);
        if (!item) return;
        item.total += (Number(length) || 0) * qty * placements;
        item.units += qty;
        item.placements += qty * placements;
        committed += (Number(length) || 0) * qty * placements;
      });
    });
    const onHand = state.colors.reduce((sum, color) => sum + (Number(color.stockCm) || 0), 0);
    return { colors, rows, committed, pieces, uncosted, onHand, remaining: onHand - committed };
  }

  function renderToys() {
    toyRows.innerHTML = state.toys.map((toy) => {
      const opts = '<option value="">Choose</option>' + state.colors.map((color) => '<option value="' + escape(color.id) + '"' + (toy.collar === color.id ? " selected" : "") + ">" + escape(color.name) + "</option>").join("");
      const shapeOpts = SHAPES.map((shape) => '<option value="' + shape + '"' + (toy.shape === shape ? " selected" : "") + ">" + shape.toUpperCase() + "</option>").join("");
      let ruffles = '<div class="ruffles" style="--slots:' + state.ruffleSlots + '">';
      for (let i = 0; i < state.ruffleSlots; i++) {
        const selected = toy.ruffles[i] || "";
        ruffles += '<select data-field="ruffle" data-index="' + i + '" aria-label="Ruffle colour ' + (i + 1) + '"><option value="">Choose</option>' + state.colors.map((color) => '<option value="' + escape(color.id) + '"' + (selected === color.id ? " selected" : "") + ">" + escape(color.name) + "</option>").join("") + "</select>";
      }
      ruffles += "</div>";
      return '<tr data-toy="' + escape(toy.id) + '">' +
        '<td data-label="Soft toy" data-col="name"><label class="sr" for="name-' + escape(toy.id) + '">Soft toy name</label><input id="name-' + escape(toy.id) + '" data-field="name" maxlength="80" placeholder="e.g. Red Cat" value="' + escape(toy.name) + '"></td>' +
        '<td data-label="Quantity" data-col="qty"><label class="sr" for="qty-' + escape(toy.id) + '">Quantity</label><input id="qty-' + escape(toy.id) + '" type="number" min="1" step="1" inputmode="numeric" value="' + escape(toy.quantity) + '" data-field="qty"></td>' +
        '<td data-label="Shape" data-col="shape"><label class="sr" for="shape-' + escape(toy.id) + '">Shape</label><select id="shape-' + escape(toy.id) + '" data-field="shape">' + shapeOpts + "</select></td>" +
        '<td data-label="Ruffle colours" data-col="ruffles">' + ruffles + "</td>" +
        '<td data-label="Collar" data-col="collar"><label class="sr" for="collar-' + escape(toy.id) + '">Collar colour</label><select id="collar-' + escape(toy.id) + '" data-field="collar">' + opts + "</select></td>" +
        '<td data-label="Per toy" data-col="each"><div class="usage" data-each>0 cm<small>per toy</small></div></td>' +
        '<td data-label="Total" data-col="total"><div class="usage" data-total>0 cm<small>for this run</small></div></td>' +
        '<td data-col="remove"><button class="remove" type="button" data-remove-toy aria-label="Remove soft toy">×</button></td></tr>';
    }).join("");
    $("#toyTableBox").hidden = !state.toys.length;
    $("#toyEmpty").hidden = Boolean(state.toys.length);
    $("#toyCountBadge").textContent = state.toys.length;
    $("#slotCount").textContent = state.ruffleSlots;
    $("#minusSlot").disabled = state.ruffleSlots <= 1;
    $("#plusSlot").disabled = state.ruffleSlots >= 8;
    updateTotals();
  }

  function renderStock() {
    stockRows.innerHTML = state.colors.map((color) =>
      '<div class="stock-row" data-stock="' + escape(color.id) + '">' +
      '<div class="stock-colour"><span class="swatch" style="--swatch:' + escape(color.hex) + '"></span><div><span class="stock-name">' + escape(color.name) + '</span><small class="stock-meta" data-placements>No planned use</small></div></div>' +
      '<label class="stock-cell" data-label="On hand"><span class="sr">Stock length for ' + escape(color.name) + ' in centimetres</span><span class="unit"><input class="stock-input" type="number" min="0" step="0.1" value="' + escape(color.stockCm) + '" data-stock-value aria-label="Stock length for ' + escape(color.name) + ' in centimetres"><i>cm</i></span></label>' +
      '<div class="amount" data-label="Committed"><span data-committed>0 cm</span><small>all toy runs</small></div>' +
      '<div class="amount" data-label="Per used piece"><span data-per-piece>—</span><small>per toy</small></div>' +
      '<div class="amount" data-label="Remaining"><span data-remaining>0 cm</span><small>after planned use</small></div>' +
      '<div class="stock-status"><span class="tag" data-tag>Ready to plan</span><button class="stock-remove" type="button" data-remove-stock aria-label="Remove ' + escape(color.name) + ' from stock">×</button></div></div>'
    ).join("");
    $("#stockEmpty").hidden = Boolean(state.colors.length);
    $("#colourCount").textContent = state.colors.length;
    updateTotals();
  }

  function updateTotals() {
    const totals = calculate();
    $("#stockTotal").textContent = cm(totals.onHand);
    $("#committedTotal").textContent = cm(totals.committed);
    $("#remainingTotal").textContent = cm(totals.remaining);
    $("#stockCount").textContent = state.colors.length + (state.colors.length === 1 ? " colour tracked" : " colours tracked");
    $("#toyCount").textContent = totals.pieces + (totals.pieces === 1 ? " soft toy planned" : " soft toys planned");
    $("#remainingNote").textContent = state.colors.length ? (totals.remaining < 0 ? "Your plan is over stock" : "Across all tracked colours") : "Add colours to see your balance";
    $(".metric-left").classList.toggle("short", totals.remaining < 0);
    $("#shapeNotice").hidden = totals.uncosted === 0;
    $$("[data-toy]").forEach((row) => {
      const use = totals.rows.get(row.dataset.toy);
      const each = $("[data-each]", row);
      const total = $("[data-total]", row);
      if (!use) {
        each.textContent = "Set shape cm"; each.classList.add("unknown");
        total.textContent = "Not counted"; total.classList.add("unknown");
      } else {
        each.innerHTML = cm(use.each) + " cm<small>per toy</small>"; each.classList.remove("unknown");
        total.innerHTML = cm(use.total) + " cm<small>for this run</small>"; total.classList.remove("unknown");
      }
    });
    state.colors.forEach((color) => {
      const row = $('[data-stock="' + CSS.escape(color.id) + '"]');
      if (!row) return;
      const usage = totals.colors.get(color.id) || { total: 0, units: 0, placements: 0 };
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
    $$("[data-shape]").forEach((input) => { input.value = state.shapeCm[input.dataset.shape] == null ? "" : state.shapeCm[input.dataset.shape]; });
    renderToys();
    renderStock();
  }

  function addToy() {
    state.toys.push({ id: id(), name: "", quantity: 1, shape: "circle", ruffles: Array.from({ length: state.ruffleSlots }, () => ""), collar: "" });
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
  $$("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  $$(".tab").forEach((button) => button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault(); const next = button.dataset.view === "calc" ? $("#stockTab") : $("#calcTab"); next.focus(); next.click();
  }));
  $("#addToy").addEventListener("click", addToy);
  $$("[data-add-first]").forEach((button) => button.addEventListener("click", addToy));
  $("#plusSlot").addEventListener("click", () => {
    if (state.ruffleSlots >= 8) return;
    state.ruffleSlots += 1; state.toys.forEach((toy) => toy.ruffles.push("")); renderToys(); save();
  });
  $("#minusSlot").addEventListener("click", () => {
    if (state.ruffleSlots <= 1) return;
    if (state.toys.some((toy) => toy.ruffles[state.ruffleSlots - 1]) && !confirm("Remove the last ruffle slot and its colour assignments?")) return;
    state.ruffleSlots -= 1; state.toys.forEach((toy) => toy.ruffles.pop()); renderToys(); save();
  });

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.matches("[data-shape]")) {
      state.shapeCm[target.dataset.shape] = target.value === "" ? null : number(target.value, null); updateTotals(); save(); return;
    }
    if (target.matches("[data-field='name'],[data-field='qty']")) {
      const toy = state.toys.find((item) => item.id === target.closest("[data-toy]").dataset.toy);
      if (!toy) return;
      if (target.dataset.field === "name") toy.name = target.value.slice(0, 80);
      else toy.quantity = Math.max(1, Math.floor(number(target.value, 1)));
      updateTotals(); save(); return;
    }
    if (target.matches("[data-stock-value]")) {
      const color = state.colors.find((item) => item.id === target.closest("[data-stock]").dataset.stock);
      if (color) { color.stockCm = number(target.value, 0); updateTotals(); save(); }
    }
  });
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches("[data-field='shape'],[data-field='collar'],[data-field='ruffle']")) {
      const toy = state.toys.find((item) => item.id === target.closest("[data-toy]").dataset.toy);
      if (!toy) return;
      if (target.dataset.field === "shape") toy.shape = SHAPES.includes(target.value) ? target.value : "circle";
      else if (target.dataset.field === "collar") toy.collar = target.value;
      else toy.ruffles[Number(target.dataset.index)] = target.value;
      updateTotals(); save();
    }
  });
  document.addEventListener("click", (event) => {
    const removeToy = event.target.closest("[data-remove-toy]");
    const removeStock = event.target.closest("[data-remove-stock]");
    if (removeToy) {
      const key = removeToy.closest("[data-toy]").dataset.toy;
      state.toys = state.toys.filter((toy) => toy.id !== key); renderToys(); save();
    }
    if (removeStock) {
      const row = removeStock.closest("[data-stock]");
      const color = state.colors.find((item) => item.id === row.dataset.stock);
      if (!color || !confirm("Remove " + color.name + " and clear it from toy assignments?")) return;
      state.colors = state.colors.filter((item) => item.id !== color.id);
      state.toys.forEach((toy) => { toy.ruffles = toy.ruffles.map((item) => item === color.id ? "" : item); if (toy.collar === color.id) toy.collar = ""; });
      render(); save();
    }
  });

  $("#addColourForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const nameInput = $("#newColourName");
    const name = nameInput.value.trim();
    const msg = $("#colourMessage");
    msg.classList.remove("error");
    if (state.colors.some((color) => color.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      msg.textContent = "That colour is already on your shelf. Edit its stock amount instead.";
      msg.classList.add("error"); nameInput.focus(); return;
    }
    state.colors.push({ id: id(), name: name.slice(0, 50), stockCm: number($("#newColourStock").value, 0), hex: $("#newColourHex").value });
    event.currentTarget.reset(); $("#newColourStock").value = "0"; $("#newColourHex").value = "#ff83c7";
    msg.textContent = name + " added to your shelf."; render(); save();
  });

  function exportText() {
    return JSON.stringify({ app: BACKUP, version: 1, exportedAt: new Date().toISOString(), data: state }, null, 2);
  }
  function backupMode(mode) {
    const isExport = mode === "export";
    $("#exportPane").hidden = !isExport; $("#importPane").hidden = isExport; $("#backupMessage").textContent = ""; $("#backupMessage").classList.remove("error");
    $$("[data-mode]").forEach((button) => {
      const selected = button.dataset.mode === mode; button.classList.toggle("active", selected); button.setAttribute("aria-selected", String(selected)); button.tabIndex = selected ? 0 : -1;
    });
    if (isExport) $("#exportText").value = exportText();
  }
  $("#openBackup").addEventListener("click", () => { backupMode("export"); $("#backupDialog").showModal(); });
  $("#closeBackup").addEventListener("click", () => $("#backupDialog").close());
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
      if (!parsed || parsed.app !== BACKUP || parsed.version !== 1 || !parsed.data) throw new Error("This does not look like an Izzy Felt Club backup.");
      const next = normalize(parsed.data);
      if (!confirm("Import this plan and replace the data saved in this browser?")) return;
      state = next; render(); save(); $("#importText").value = ""; backupMode("export"); message.textContent = "Backup imported and saved on this device.";
    } catch (error) { message.textContent = error.message || "That backup could not be read."; message.classList.add("error"); }
  });

  const drawer = $("#yardDrawer");
  $("#openConverter").addEventListener("click", () => {
    drawer.showModal(); $("#openConverter").setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => drawer.classList.add("visible")); $("#yardsInput").focus();
  });
  $("#closeConverter").addEventListener("click", () => drawer.close());
  drawer.addEventListener("close", () => { drawer.classList.remove("visible"); $("#openConverter").setAttribute("aria-expanded", "false"); $("#openConverter").focus(); });
  function rounded(value) { return String(Math.round((value + Number.EPSILON) * 100) / 100); }
  $("#yardsInput").addEventListener("input", (event) => { $("#cmInput").value = event.target.value === "" ? "" : rounded(Number(event.target.value) * 91.44); });
  $("#cmInput").addEventListener("input", (event) => { $("#yardsInput").value = event.target.value === "" ? "" : rounded(Number(event.target.value) / 91.44); });
  $("#clearConverter").addEventListener("click", () => { $("#yardsInput").value = ""; $("#cmInput").value = ""; $("#yardsInput").focus(); });

  render();
  setView("calc");
})();
