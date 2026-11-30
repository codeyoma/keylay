// What the cheat sheet shows: which keyboard, and which layer. Pure functions of the snapshot
// and the user's picks, so the rules are tested in node (scripts/tests/selection.test.js);
// app.js only draws the result.
//
// picks: {
//   selected,   // switcher key: config name, or device name for a keyboard not in the config
//   userPicked, // a pick in the switcher (or the KeyLay key) temporarily overrides the tray
//   activeId,   // the device shown in the tray at the last render
//   preview,    // layer index clicked in the layer row; null follows the keyboard
//   liveLayer,  // the keyboard's layer when last drawn, to drop the preview when it changes
// }

// The connected device for a keyboard: `key` is its config name, or the device name for a
// keyboard that is not in the config
const deviceFor = (snapshot, key) => snapshot?.devices.find((d) => d.key === key) ?? null;

// Switcher entries: the keyboards in the config, then connected keyboards that are not in it.
function entriesOf(snapshot) {
  const entries = snapshot.keyboards.map((k) => ({ key: k.name, keyboard: k }));
  for (const d of snapshot.devices) {
    if (!d.keyboard && !entries.some((e) => e.key === d.name)) entries.push({ key: d.name, keyboard: null });
  }
  return entries;
}

// Follow the tray when its active device changes. Between changes, the switcher can preview
// another keyboard. A layer preview belongs to the keyboard and live layer it started on.
function select(snapshot, picks) {
  const entries = entriesOf(snapshot);
  const active = snapshot.devices[0];
  const activeId = active?.id ?? null;
  let { selected, userPicked, preview, liveLayer } = picks;
  const activeChanged = picks.activeId !== undefined && picks.activeId !== activeId;
  userPicked = userPicked && !activeChanged && entries.some((e) => e.key === selected);
  if (!userPicked) selected = active?.key ?? entries[0]?.key ?? null;
  const entry = entries.find((e) => e.key === selected) ?? null;
  const device = deviceFor(snapshot, selected);
  const live = device?.layer ?? null;
  if (activeChanged || selected !== picks.selected || live !== liveLayer) preview = null;
  return {
    entries,
    entry,
    keyboard: entry?.keyboard ?? null,
    device,
    live,
    picks: { selected, userPicked, activeId, preview, liveLayer: live },
  };
}

// The layer "Current" shows: the one clicked in the layer row, else the keyboard's, else (not
// connected, or no layer reports) the first. "All" scrolls to it, or stays at the top.
function shownLayer(picks, live, mode) {
  return picks.preview ?? live ?? (mode === "current" ? 0 : null);
}

// A click on a layer chip: previews that layer, or ends the preview when it is clicked again
// or is the live layer.
function previewAfterClick(picks, index, live) {
  return picks.preview === index || index === live ? null : index;
}

if (typeof module === "object") module.exports = { deviceFor, entriesOf, select, shownLayer, previewAfterClick };
