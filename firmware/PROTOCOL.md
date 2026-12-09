# KeyLay protocol

The app reads the initial state on connection and then listens for reports.

## State message

The same bytes go over USB raw HID and over Bluetooth.

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | Magic `0x4B` (`K`) |
| 1 | 1 | Protocol version, `0x01` |
| 2 | 1 | Message type, `0x01` = state |
| 3 | 1 | Highest active layer index |
| 4 | 4 | Active layer bitmask, little endian |
| 8 | 1 | Battery count N |
| 9 | N | Battery levels, 0-100; `0xFF` = unknown |

Battery 0 is the keyboard itself, or the split central (a dongle or the central half). Batteries
1 and up are the split peripherals, in the order the central numbers them (the order they
were first paired).

The layer index is the keymap order, which is also the order of the layers in a
keymap-drawer SVG; the app uses that to name the layer.

Later versions may append fields. The app ignores bytes it does not know.

## Command message

Sent by the KeyLay key (`KL_OPEN` in QMK, `&keylay` in ZMK) when it is pressed.

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | Magic `0x4B` |
| 1 | 1 | Protocol version, `0x01` |
| 2 | 1 | Message type, `0x03` = command |
| 3 | 1 | `0x01` = open or close the cheat sheet |

The app opens the cheat sheet on the keyboard that sent it, or closes it. Commands it does not
know are ignored.

## USB raw HID (QMK)

- Usage page `0xFF60`, usage `0x61` (QMK's default raw HID interface), 32-byte reports.
- The keyboard sends a state report whenever the layer state changes, and a command report
  when the KeyLay key is pressed.
- The app sends `4B 01 02` (magic, version, "get state") padded to 32 bytes when it opens
  the device; the keyboard answers with a state report.

## Bluetooth GATT (ZMK)

- Service `9f3c0001-5b2e-4a6d-8f1c-3e7a2b9d4c60`
- Characteristic `9f3c0002-5b2e-4a6d-8f1c-3e7a2b9d4c60`: read and notify, encrypted link
  required. It holds the state message. When notifications are enabled, the keyboard
  sends its current state immediately. After that, the first layer or battery event
  schedules a snapshot 40 ms later, combining nearby changes. The keyboard skips the
  notification if the snapshot matches its last successful one. With notifications
  disabled, layer and battery events do not schedule work for this service.
  The KeyLay key sends its command immediately on the same characteristic.

Keyboards without the service still show their battery levels when they have the standard
Battery Service (`0x180F`), as long as they are in the app's config.
