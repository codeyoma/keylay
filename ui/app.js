// KeyLay popover: keyboard switcher, active layer, batteries, layer row, and the
// keymap-drawer cheat sheet (its geometry kept as drawn, restyled to the design).

const state = {
  snapshot: null,
  picks: { selected: null, userPicked: false, preview: null, liveLayer: undefined }, // selection.js
  keymapCheck: null,
  mode: read("mode", "current"),
  sheetFor: undefined, // "name#revision" of the SVG in #sheet
  svg: null,
  fullViewBox: null,
  groups: [], // <g class="layer-..."> per layer, in keymap order
  boxes: [], // their key area (label left out) in SVG coordinates
  frame: null, // the union of those areas in a layer's own coordinates, shown in "Current"
  labels: [], // and with the label, for "All"
  shown: null,
};

function read(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

async function render() {
  const snapshot = state.snapshot;
  if (!snapshot) return;
  document.documentElement.dataset.appearance = snapshot.appearance;

  const { entries, entry, keyboard, device, live, picks } = select(snapshot, state.picks);
  state.picks = picks;
  document.documentElement.style.setProperty("--layer", layerColor(snapshot, live ?? 0));

  renderTopBar(snapshot, entries, entry, device);
  renderHero(device, keyboard, entry);
  renderChips(device, keyboard);
  renderFooter(snapshot, keyboard);
  $("pin").setAttribute("aria-pressed", String(snapshot.pinned));
  await renderSheet(keyboard);
}

function linkHtml(device) {
  if (!device) return `${icon("bleOff")}<span>Not connected</span>`;
  return `${icon(device.transport)}<span>${device.link}</span>`;
}

function renderTopBar(snapshot, entries, entry, device) {
  $("switcher-name").textContent = entry?.key ?? "No keyboard";
  $("switcher-dot").classList.toggle("on", Boolean(device));
  $("link").innerHTML = linkHtml(device);

  const menu = $("menu");
  menu.replaceChildren(
    ...entries.map((e) => {
      const d = deviceFor(snapshot, e.key);
      const item = document.createElement("button");
      item.className = "menu-item";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(e.key === state.picks.selected));
      item.innerHTML = `<span class="dot${d ? " on" : ""}"></span><span class="name"></span><span class="meta"></span>`;
      item.querySelector(".name").textContent = e.key;
      item.querySelector(".meta").textContent = d ? (d.layerName ?? d.link) : "";
      item.addEventListener("click", () => {
        state.picks = { ...state.picks, selected: e.key, userPicked: true, preview: null };
        closeMenu();
        render();
      });
      return item;
    }),
  );
}

const batteryOrder = ["dongle", "left", "right"];
const batteryRank = ({ label }) => {
  const index = batteryOrder.indexOf(label.trim().toLowerCase());
  return index < 0 ? batteryOrder.length : index;
};

function renderHero(device, keyboard, entry) {
  const bar = $("layer-bar");
  const name = $("layer-name");
  const detail = $("layer-detail");
  const layers = keyboard?.layers ?? [];

  if (device?.layer != null) {
    bar.classList.remove("off");
    name.classList.remove("off");
    name.textContent = device.layerName;
    // Other active layers, besides the base layer
    const others = [];
    for (let i = 1; i < 32; i++) {
      if (i !== device.layer && device.layerMask & (1 << i)) others.push(layers[i] ?? `Layer ${i}`);
    }
    detail.textContent =
      device.layer === 0 ? "Layer 0 · base" : `Layer ${device.layer}` + (others.length ? ` · with ${others.join(", ")}` : "");
  } else if (device) {
    bar.classList.add("off");
    name.classList.remove("off");
    name.textContent = entry?.key ?? device.name;
    detail.textContent = "Battery only · flash the KeyLay hook to see layers";
  } else {
    bar.classList.add("off");
    name.classList.add("off");
    name.textContent = "No current layer";
    detail.textContent = "Not connected · pick a layer below";
  }

  const batteries = [...(device?.batteries ?? [])].sort((a, b) => batteryRank(a) - batteryRank(b));
  $("batteries").replaceChildren(
    ...batteries.map((b) => {
      const el = document.createElement("div");
      const level = b.level;
      el.className = "battery" + (level == null ? "" : level < 20 ? " bad" : level < 40 ? " warn" : "");
      el.innerHTML = `<span class="label"></span><span class="value"></span><span class="track"><span class="fill"></span></span>`;
      el.querySelector(".label").textContent = b.label;
      el.querySelector(".value").textContent = level == null ? "-" : `${level}%`;
      el.querySelector(".fill").style.width = `${level ?? 0}%`;
      return el;
    }),
  );
}

function renderChips(device, keyboard) {
  const layers = keyboard?.layers ?? [];
  const live = device?.layer ?? null;
  $("chips").replaceChildren(
    ...layers.map((n, i) => {
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.textContent = n;
      chip.title = `Layer ${i}: ${n}`;
      chip.style.setProperty("--chip", layerColor(state.snapshot, i));
      if (i === live) chip.classList.add("active");
      else if (device && device.layerMask & (1 << i)) chip.classList.add("on");
      if (i === state.picks.preview || (live == null && i === shownLayer(state.picks, live, state.mode))) chip.classList.add("preview");
      chip.addEventListener("click", () => {
        state.picks = { ...state.picks, preview: previewAfterClick(state.picks, i, live) };
        render();
      });
      return chip;
    }),
  );

  const banner = $("preview");
  const preview = state.picks.preview;
  banner.hidden = preview == null;
  if (preview != null) {
    $("preview-text").textContent = `Previewing ${layers[preview] ?? "layer " + preview}`;
    $("preview-end").textContent = device?.layer != null ? "Follow the keyboard" : "Done";
  }
}

function renderFooter(snapshot, keyboard) {
  const source = keyboard?.source ?? "";
  const check = state.keymapCheck;
  const checking = check?.pending && check.keyboard === keyboard?.name;
  const button = $("reload");
  button.disabled = Boolean(check?.pending) || !source.trim();
  button.classList.toggle("spinning", Boolean(checking));
  $("source-icon").innerHTML = sourceIcon(source);
  const checked = $("checked");
  const checkError = check?.keyboard === keyboard?.name ? check?.error : null;
  const error = checking ? null : checkError ?? snapshot.configError ?? keyboard?.keymapError;
  checked.classList.toggle("error", Boolean(error));
  checked.title = error ?? source;
  if (checking) checked.textContent = "Checking keymap…";
  else if (error) checked.textContent = error;
  else if (!keyboard) checked.textContent = "Not in the config";
  else if (keyboard.checkedAt) checked.textContent = `Keymap checked ${ago(keyboard.checkedAt)}`;
  else checked.textContent = keyboard.hasKeymap ? "Keymap from the saved copy" : "No keymap";
}

async function renderSheet(keyboard) {
  const sheet = $("sheet");
  // The revision changes when the app downloads a newer SVG, which redraws the sheet.
  const key = keyboard ? `${keyboard.name}#${keyboard.revision}#${keyboard.hasKeymap}` : null;

  if (state.sheetFor !== key) {
    state.sheetFor = key;
    state.svg = null;
    state.shown = null;
    state.groups = [];
    state.boxes = [];
    state.labels = [];
    const text = keyboard?.hasKeymap ? await invoke("get_keymap_svg", { keyboard: keyboard.name }) : null;
    if (state.sheetFor !== key) return; // another keyboard was picked meanwhile

    if (!text) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = keyboard
        ? 'No keymap. Set "keymap" in the config to a keymap-drawer SVG.'
        : "Add this keyboard to the config to see its keymap.";
      sheet.replaceChildren(p);
      fit("all");
      return;
    }
    sheet.innerHTML = text;
    const svg = sheet.querySelector("svg");
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    state.svg = svg;
    state.fullViewBox = svg.getAttribute("viewBox");
    state.groups = [...svg.children].filter(
      (el) => el.tagName.toLowerCase() === "g" && [...el.classList].some((c) => c.startsWith("layer-")),
    );
    state.groups.forEach((g, i) => g.style.setProperty("--layer", layerColor(state.snapshot, i)));
    // Measure while every layer and label is visible; hidden elements have no box.
    document.body.dataset.mode = "all";
    state.boxes = state.groups.map((g) => box(g, (el) => !el.matches("text.label")));
    state.labels = state.groups.map((g) => box(g, () => true));
    state.frame = commonFrame(state.groups, state.boxes);
  }
  showLayer(state.picks.liveLayer ?? null);
}

// Bounding box of a layer group's children that pass `keep`, in SVG coordinates
function box(group, keep) {
  const g = translation(group);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const el of group.children) {
    if (!keep(el)) continue;
    const b = el.getBBox();
    const t = translation(el);
    x0 = Math.min(x0, g.x + t.x + b.x);
    y0 = Math.min(y0, g.y + t.y + b.y);
    x1 = Math.max(x1, g.x + t.x + b.x + b.width);
    y1 = Math.max(y1, g.y + t.y + b.y + b.height);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// One frame for every layer, in a layer group's own coordinates: the union of all the layers'
// key areas. "Current" shows each layer through it, so the window keeps the height of the
// tallest layer and the keys stay in place when the layer changes.
function commonFrame(groups, boxes) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  groups.forEach((g, i) => {
    const t = translation(g);
    const b = boxes[i];
    if (!Number.isFinite(b.w)) return; // an empty layer
    x0 = Math.min(x0, b.x - t.x);
    y0 = Math.min(y0, b.y - t.y);
    x1 = Math.max(x1, b.x - t.x + b.w);
    y1 = Math.max(y1, b.y - t.y + b.h);
  });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function translation(el) {
  const m = el.transform?.baseVal?.consolidate()?.matrix;
  return { x: m?.e ?? 0, y: m?.f ?? 0 };
}

// live: the keyboard's active layer, or null when it is not connected. A keyboard that is not
// connected has no current layer, so it shows every layer with none highlighted.
function showLayer(live) {
  const connected = live != null;
  const mode = state.mode;
  document.body.dataset.mode = mode;
  for (const button of document.querySelectorAll(".toggle button")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  const { svg, groups, labels } = state;
  if (!svg || groups.length === 0) return fit(mode);

  const target = shownLayer(state.picks, live, state.mode); // the layer to show or scroll to
  const index = target == null ? -1 : Math.min(target, groups.length - 1);
  const current = mode === "current";
  groups.forEach((g, i) => {
    g.classList.toggle("kl-active", connected && i === Math.min(live, groups.length - 1));
    g.style.display = current && i !== index ? "none" : "";
  });

  if (current) {
    const t = translation(groups[index]);
    const f = state.frame;
    const b = { x: f.x + t.x, y: f.y + t.y, w: f.w, h: f.h };
    const pad = 4;
    svg.setAttribute("viewBox", `${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}`);
    $("sheet").scrollTop = 0;
  } else {
    svg.setAttribute("viewBox", state.fullViewBox);
    const key = `all:${index}`;
    if (state.shown !== key) {
      // Jump on the first draw, glide when the layer changes; wait a frame so the new
      // viewBox has given the sheet its full height
      const behavior = state.shown?.startsWith("all:") ? "smooth" : "instant";
      const scroll = () => {
        if (index < 0) return $("sheet").scrollTo({ top: 0, behavior });
        const [, top, width] = state.fullViewBox.split(/\s+/).map(Number);
        const scale = svg.clientWidth / width;
        $("sheet").scrollTo({ top: (labels[index].y - top) * scale, behavior });
      };
      requestAnimationFrame(() => requestAnimationFrame(scroll));
    }
  }
  state.shown = `${mode}:${index}`;
  fit(mode);
}

// Size the window to its content: the whole layer in "Current", up to 640 px in "All".
let fitQueued = false;
function fit(mode = state.mode) {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    const sheet = $("sheet");
    const chrome = document.documentElement.clientHeight - sheet.clientHeight;
    // The drawing's own height: the sheet box stretches to the window, so its scrollHeight
    // never drops below the current size and the window could only grow.
    let content = 0;
    for (const el of sheet.children) {
      const style = getComputedStyle(el);
      content += el.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
    }
    const natural = Math.ceil(chrome + content) + 2; // + the panel border
    // "All" grows up to the height the user last gave the window (640 px before that)
    const height = mode === "current" ? natural : Math.min(natural, state.snapshot?.popoverMaxHeight ?? 640);
    invoke("fit_popover", { height });
  });
}

function closeMenu() {
  $("menu").hidden = true;
  $("switcher").setAttribute("aria-expanded", "false");
}

$("switcher").addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = $("menu");
  menu.hidden = !menu.hidden;
  $("switcher").setAttribute("aria-expanded", String(!menu.hidden));
});
document.addEventListener("click", (e) => {
  if (!$("menu").hidden && !e.target.closest(".switcher-wrap")) closeMenu();
});

for (const button of document.querySelectorAll(".toggle button")) {
  button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    write("mode", state.mode);
    render();
  });
}

$("preview-end").addEventListener("click", () => {
  state.picks = { ...state.picks, preview: null };
  render();
});
$("pin").addEventListener("click", () => invoke("set_pinned", { pinned: !state.snapshot?.pinned }));
$("close").addEventListener("click", () => invoke("hide_popover"));
dragsWindow(document.querySelector(".topbar"));
$("config").addEventListener("click", () => invoke("open_settings"));
$("reload").addEventListener("click", async () => {
  if (!state.snapshot || state.keymapCheck?.pending) return;
  const { keyboard } = select(state.snapshot, state.picks);
  if (!keyboard?.source.trim()) return;
  const check = { keyboard: keyboard.name, pending: true, error: null };
  state.keymapCheck = check;
  renderFooter(state.snapshot, keyboard);
  try {
    await invoke("refresh_keymap", { keyboard: keyboard.name });
  } catch (error) {
    check.error = `Could not check keymap: ${error}`;
  } finally {
    check.pending = false;
    renderFooter(state.snapshot, select(state.snapshot, state.picks).keyboard);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("menu").hidden) closeMenu();
  else invoke("hide_popover");
});

// "checked 2 min ago" keeps counting while the popover is open
setInterval(() => state.snapshot && renderFooter(state.snapshot, entriesOf(state.snapshot).find((e) => e.key === state.picks.selected)?.keyboard ?? null), 30000);

listen("snapshot", (e) => {
  state.snapshot = e.payload;
  render();
});
// The payload names the keyboard whose KeyLay key opened the popover, if any
listen("popover-shown", (e) => {
  state.picks = {
    ...state.picks,
    userPicked: Boolean(e.payload),
    selected: e.payload || state.picks.selected,
    preview: null,
  };
  state.shown = null; // scroll to the current layer again
  closeMenu();
  render();
});

invoke("get_snapshot").then((snapshot) => {
  state.snapshot = snapshot;
  render();
});
