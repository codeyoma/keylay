# KeyLay guide

A menu bar (macOS) and tray (Windows) app for QMK and ZMK keyboards. It shows:

- the active layer, live as you type,
- the battery levels of wireless keyboards, per half on a split,
- a keymap cheat sheet: the keys of the current layer, or of every layer, drawn by
  [keymap-drawer](https://github.com/caksoylar/keymap-drawer).

On macOS the menu bar shows a keyboard icon, the active layer, and vertical battery bars.
The layer name is left-aligned in a monospaced font and fits six characters by default
(`layerWidth`), so the menu bar item keeps its width when the layer changes.
Windows trays cannot show text, so the icon becomes a badge: the layer's
first letter on a color per layer, with a battery bar; the tooltip has the details.

Click the icon to open the cheat sheet:

- a keyboard switcher, the link (USB, Bluetooth or not connected), pin and close.
  The cheat sheet follows the keyboard shown in the menu bar or tray. You can preview another
  keyboard until the active keyboard changes or you reopen the cheat sheet from the menu bar;
- the layer name with its layer color, the other active layers, and a gauge per battery.
  Dongle, Left, and Right appear in that order, followed by other labels in firmware order;
- a row of all layers: click one to preview its keys, click again to follow the keyboard;
- the keymap: the keyboard's keymap-drawer SVG with its geometry kept (column stagger,
  angled thumb keys, combos), restyled; the key that holds a layer takes that layer's color;
- "Current" shows only the active layer and sizes the window to it; "All" shows every layer
  and scrolls to the active one. A keyboard that is not connected has no current layer, so it
  shows all layers with none highlighted.

Pin it to keep it on top while you type in another app. Drag the cheat sheet anywhere and it
keeps opening there (menu > Move Cheat Sheet Back to the Menu Bar undoes that); it also keeps
the width you drag it to (in "All", also the height). Both are kept in `window.json` next to
`config.json`. Right-click the icon for the menu
(reload, config, launch at login, quit).

The design is in `../design/keylay.pen` (pen.dev): name, app icon, menu bar glyph, Windows
badge and the popover. `../design/assets/` holds the exported icon and glyph.

## How it gets the data

Firmware does not tell the computer which layer is active, so each keyboard needs a small
hook (see [firmware/PROTOCOL.md](../firmware/PROTOCOL.md)):

| Keyboard | Link | Hook | Layer | Battery |
|---|---|---|---|---|
| QMK | USB | raw HID (`firmware/qmk/keylay.c`) | yes | - |
| ZMK | Bluetooth | GATT service (`firmware/zmk`) | yes | every half, and the dongle |
| ZMK without the hook | Bluetooth | none; standard Battery Service | no | yes |

The keyboards stay connected to the OS as usual; the app only reads from them.

The cheat sheet is the keymap-drawer SVG of each keyboard, loaded from a URL or a file. Its
layer order is the firmware's, so it also names the layers.

By default, the app checks keymaps every 15 minutes and when the cheat sheet opens if there
has been no check in the past minute. Click **Check for a newer keymap** in the cheat sheet
to check the selected keyboard's source immediately. If the SVG changed, the cheat sheet
updates in place. The app keeps the last downloaded copy and its ETag in the cache folder
so it can start offline and make conditional requests.

## Firmware

In use on:

- Charybdis 3x5 (QMK): `qmk/keyboards/bastardkb/charybdis/3x5/keymaps/default/keymap.c`
  and `rules.mk` (`RAW_ENABLE = yes`).
- Charybdis, Sweep and moNa2 (ZMK): each `config/west.yml` pulls this repository as a
  module. It runs on the Charybdis and Sweep dongles (which report their own battery and
  both halves') and on the moNa2's right half (the central).

The KeyLay key opens or closes the cheat sheet: `KL_OPEN` in QMK, `&keylay` in ZMK. On these
keyboards it is on the Adj layer, at the position of `/`.

For another keyboard:

- **QMK**: paste `firmware/qmk/keylay.c` into `keymap.c` and add `RAW_ENABLE = yes` to the
  keymap's `rules.mk`. With VIA enabled, rename `raw_hid_receive` to `raw_hid_receive_kb`.
- **ZMK** (v0.3): this repository is a ZMK module (`zephyr/module.yml`, code in
  `firmware/zmk`). Add it to the config's `config/west.yml`:

  ```yaml
  remotes:
    - name: codeyoma
      url-base: https://github.com/codeyoma
  projects:
    - name: keylay
      remote: codeyoma
      revision: main
  ```

  `CONFIG_ZMK_KEYLAY` turns itself on for the central. For the KeyLay key, declare the
  behavior in the keymap (`keylay: keylay { compatible = "zmk,behavior-keylay";
  #binding-cells = <0>; };` inside `behaviors`) and bind `&keylay`. For peripheral
  batteries, set `CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_FETCHING=y` on the central.

After flashing a ZMK keyboard, the computer may still have the old list of Bluetooth
services. If the layer does not show up, turn Bluetooth off and on, or remove and pair the
keyboard again.

## Config

Use the settings window (menu > Settings…, or the sliders button in the cheat sheet). It
edits the same `config.json`, saved automatically:

- Keyboards: connected keyboards that are not set up appear under "Found, not set up"; a
  keymap URL is checked as you paste it and its layers are listed; click a layer to rename
  it; drag a battery name to another place when the halves come out reversed.
- General: the menu bar title, built by dragging Layer, Keyboard and Battery into order in
  the Shown row (drag one to Hidden, or click it, to leave it out), and the layer width,
  both with a live preview; launch at login, the KeyLay key, and how often keymaps are
  checked (`keymapCheckMinutes`, 0 = never).

The file itself is `config.json` in the app's config folder (menu > Open Config File). After
editing it by hand, choose Reload Config and Keymaps in the menu: the app, its look (glass or
solid) and an open settings window all switch to the file's version.

- macOS: `~/Library/Application Support/dev.yoma.keylay/config.json`
- Windows: `%APPDATA%\dev.yoma.keylay\config.json`

```json
{
  "titleFormat": "{layer} {battery}",
  "layerWidth": 6,
  "keyboards": [
    {
      "name": "Sweep",
      "match": "Sweep",
      "transport": "ble",
      "keymap": "https://raw.githubusercontent.com/codeyoma/keyboard-zmk-sweep/main/sweep_keymap.svg",
      "batteryLabels": ["Dongle", "Left", "Right"],
      "layerNames": []
    }
  ]
}
```

- `match`: part of the USB product name or Bluetooth name, any case.
- `transport`: `usb` or `ble`, for keyboards with the same name. The QMK Charybdis
  ("Charybdis Nano (QMK)", USB) and the ZMK one ("Charybdis Nano", Bluetooth) are told apart
  this way. Empty matches both.
- `keymap`: keymap-drawer SVG, a URL or a file path (`~` works).
- `batteryLabels`: names of the batteries in the order the firmware sends them: the
  keyboard or central first, then the peripherals in pairing order. Swap them if the halves
  come out reversed. An empty or missing entry keeps the app's name for it ("Central",
  "Peripheral 1", or "Battery" for one).
- `layerNames`: renames, by layer position; an empty entry keeps the keymap's name
  (`["", "", "Down"]` renames only layer 2). Also names the layers when there is no SVG.
- `titleFormat` controls the macOS menu bar. Use `{keyboard}`, `{layer}`, and `{battery}`.
  The battery token shows one vertical bar per battery. Labels named Dongle, Left, and Right
  determine the display order. Other labels follow in firmware order. Low levels are red,
  and an empty track represents an unknown level or 0%. Hover over the item for exact
  percentages. The settings window writes this format from the Shown row and drops custom
  text when you change that row.
- `layerWidth`: characters for `{layer}`; longer names end in `…` (`Colemak` becomes
  `Colem…`). 0 shows names as they are.

With several keyboards connected, the tray shows the one whose layer changed last.

## Build

Needs Rust (`rustup`) and Node.js.

```bash
npm install
npm run build      # src-tauri/target/release/bundle/: KeyLay.app / .dmg, or the Windows installer
npm run dev        # run from source
cd src-tauri && cargo test
```

The GitHub Actions workflow builds the macOS `.dmg` (universal) and the Windows installer.

On first launch macOS asks for Bluetooth access; it is needed for the ZMK keyboards.

To install on this Mac, run `scripts/install-macos.sh`. It builds the app and its disk image,
signs them with the Developer ID in your keychain, has Apple notarize the disk image, and
installs KeyLay to `/Applications` from it, the same way a download would be. macOS remembers
the Bluetooth permission per signature, so an unsigned build asks again after every install; a
signed one asks once. Notarizing needs credentials in the keychain once:

```bash
xcrun notarytool store-credentials keylay-notary --apple-id <Apple ID> --team-id <Team ID>
```

`SKIP_NOTARIZE=1` installs a signed build without notarizing.

## Releases

Pushing a version tag (`git tag v0.2.0 && git push origin v0.2.0`) runs
`.github/workflows/release.yml`: a universal macOS disk image, signed with the Developer ID
and notarized, and the Windows installer (not signed), in a draft GitHub release. Look it
over and publish it by hand. Pushes and pull requests build without signing (`build.yml`).

The signing secrets live only in the repository's `release` environment, which runs for
`v*` tags only and waits for an approval (Settings > Environments > release). Pull requests,
forks included, never see them. To set them up once:

1. Certificate: in Keychain Access, under My Certificates, export "Developer ID Application:
   ..." with its key as a `.p12`, with a strong password. Then:

   ```bash
   base64 -i DeveloperID.p12 | gh secret set APPLE_CERTIFICATE --env release
   gh secret set APPLE_CERTIFICATE_PASSWORD --env release   # asks for the password
   rm DeveloperID.p12
   ```

2. Notarization: in App Store Connect, Users and Access > Integrations > App Store Connect
   API, create a Team Key with the Developer role and download the `.p8` (once only). Then:

   ```bash
   gh secret set APPLE_API_KEY --env release < AuthKey_XXXXXXXXXX.p8
   gh secret set APPLE_API_KEY_ID --env release      # the key ID
   gh secret set APPLE_API_ISSUER --env release      # the issuer ID above the keys list
   ```

   Keep the `.p8` somewhere safe or delete it; a lost key can be revoked and replaced there.

If the certificate ever leaks, revoke it at developer.apple.com (Certificates) and make a new
one; apps signed with it stop opening, so release again with the new certificate.

Set `KEYLAY_DEBUG=1` to print every state change to stderr, and `KEYLAY_SHOW_POPOVER=1` to
open the popover (pinned) right after launch:

```bash
open -n KeyLay.app --env KEYLAY_DEBUG=1 --stderr /tmp/keylay.log
```

## Notes

- Bluetooth keyboards are found while they are connected to the OS; a sleeping keyboard
  disappears and comes back when it wakes.
- QMK sends a report on every layer change. macOS and Windows read raw HID reports all the
  time, so this costs nothing there; on Linux, a host that never reads them would make each
  report wait up to 100 ms in the firmware.
