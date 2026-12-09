// A stand-in for the Tauri runtime, so the cheat sheet (index.html) and the settings window
// (settings.html) run in a plain browser: `npm run ui:preview`. Loaded before common.js by
// the preview server only; the app never ships it.
//
// Query parameters:
//   off        the keyboard is not connected
//   battery    a Bluetooth keyboard with three batteries
//   solid      the solid appearance instead of glass
//
// window.preview.calls records every command the page sent (fit_popover heights, saves);
// window.preview.emit(event, payload) sends an app event (snapshot, config) to the page.

(() => {
  const params = new URLSearchParams(location.search);
  const KEYMAP = "https://raw.githubusercontent.com/codeyoma/keyboard-zmk-sweep/main/sweep_keymap.svg";
  const COLORS = ["#8A8F98", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899", "#14B8A6"];
  const layerNames = (svg) => [...new Set([...svg.matchAll(/class="layer-([^"]+)"/g)].map((m) => m[1]))];
  const fetchKeymap = async (options) => {
    const response = await fetch(KEYMAP, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  };
  let keymap = fetchKeymap();
  let revision = 1;
  let checkedAt = Date.now();

  const config = {
    titleFormat: "{layer} {battery}",
    layerWidth: 6,
    keymapCheckMinutes: 15,
    keylayKey: true,
    appearance: params.has("solid") ? "solid" : "glass",
    keyboards: [
      { name: "Sweep", match: "Sweep", transport: "", keymap: KEYMAP, batteryLabels: [], layerNames: [] },
    ],
  };

  const batteries = params.has("battery")
    ? [
        { label: "Dongle", level: 90 },
        { label: "Left", level: 40 },
        { label: "Right", level: 15 },
      ]
    : [];
  const device = {
    id: "preview",
    key: "Sweep",
    name: "Sweep Dongle",
    transport: params.has("battery") ? "ble" : "usb",
    keyboard: "Sweep",
    layer: 1,
    layerName: "Layer 1",
    layerMask: 0b11,
    batteries,
    status: "",
    link: params.has("battery") ? "Bluetooth" : "USB",
  };
  const snapshot = async () => {
    const names = layerNames(await keymap);
    device.layerName = names[1] ?? "Layer 1";
    device.status = `${device.link} · ${device.layerName}`;
    return {
      devices: params.has("off") ? [] : [device],
      keyboards: config.keyboards.map((k) => ({
        name: k.name,
        revision,
        source: k.keymap,
        checkedAt,
        layers: names.map((n, i) => k.layerNames[i]?.trim() || n),
      keymapLayers: names,
        hasKeymap: true,
        keymapError: null,
      })),
      pinned: true,
      configPath: "~/Library/Application Support/dev.yoma.keylay/config.json",
      configError: null,
      titleFormat: config.titleFormat,
      layerWidth: config.layerWidth,
      appearance: config.appearance,
      popoverMaxHeight: 640,
      layerColors: COLORS,
    };
  };

  const calls = [];

  const commands = {
    get_snapshot: snapshot,
    get_config: () => structuredClone(config),
    save_config: ({ config: next }) => Object.assign(config, next),
    get_keymap_svg: () => keymap,
    refresh_keymap: async () => {
      const next = await fetchKeymap({ cache: "no-store" });
      if (next !== await keymap) {
        keymap = Promise.resolve(next);
        revision += 1;
      }
      checkedAt = Date.now();
      emit("snapshot", await snapshot());
    },
    check_keymap: async ({ source }) => layerNames(await (await fetch(source)).text()),
    preview_title: ({ format, layerWidth }) => {
      const layer = device.layerName;
      const padded = !layerWidth ? layer : layer.length > layerWidth
        ? layer.slice(0, layerWidth - 1) + "…" : layer.padEnd(layerWidth, "\u00A0");
      return format.split(/(\{battery\})/).flatMap((part) => {
        if (part === "{battery}") {
          return batteries.length ? [{ kind: "batteries", value: batteries }] : [];
        }
        const value = part.replaceAll("{keyboard}", device.key).replaceAll("{layer}", padded).replace(/^ +| +$/g, "");
        return value ? [{ kind: "text", value }] : [];
      });
    },
    get_login: () => false,
  };

  const handlers = {};
  const emit = (event, payload) => (handlers[event] ?? []).forEach((h) => h({ event, payload }));
  window.preview = { calls, config, device, emit };
  window.__TAURI__ = {
    core: {
      invoke: async (cmd, args = {}) => {
        calls.push({ cmd, args });
        return commands[cmd] ? commands[cmd](args) : null;
      },
    },
    window: {
      getCurrentWindow: () => ({
        outerPosition: async () => ({ toLogical: () => ({ x: 0, y: 0 }) }),
        scaleFactor: async () => 1,
        setPosition: async (position) => calls.push({ cmd: "set_position", args: position }),
      }),
    },
    dpi: { LogicalPosition: function (x, y) { Object.assign(this, { x, y }); } },
    event: {
      listen: async (event, handler) => {
        (handlers[event] ??= []).push(handler);
        return () => {};
      },
    },
  };
})();
