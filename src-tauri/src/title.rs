//! Builds the menu bar content shared by AppKit and the settings preview.

use crate::devices::{BatteryView, DeviceView, Transport};

/// Padding that survives as width at the end of the title (a plain space may not), and that
/// the space cleanup below leaves alone.
const PAD: char = '\u{00A0}';

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum TitlePart {
    Text(String),
    Batteries(Vec<BatteryView>),
}

pub fn title(format: &str, layer_width: usize, device: &DeviceView) -> Vec<TitlePart> {
    let layer = device.layer_name.as_deref().map(|l| fit(l, layer_width)).unwrap_or_default();
    let format = if device.layer.is_none() && !format.contains("{keyboard}") {
        format!("{{keyboard}} {format}")
    } else {
        format.to_string()
    };
    let mut batteries = device.batteries.clone();
    batteries.sort_by_key(|battery| match battery.label.trim().to_ascii_lowercase().as_str() {
        "dongle" => 0,
        "left" => 1,
        "right" => 2,
        _ => 3,
    });
    let mut parts = Vec::new();
    for (index, text) in format.split("{battery}").enumerate() {
        if index != 0 && !batteries.is_empty() {
            parts.push(TitlePart::Batteries(batteries.clone()));
        }
        let text = text
            .replace("{keyboard}", device.display_name())
            .replace("{layer}", &layer)
            .split(' ')
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        if !text.is_empty() {
            parts.push(TitlePart::Text(text));
        }
    }
    parts
}

/// Cuts or pads a layer name to `width` characters: "Lower" becomes "Lower ", "Colemak"
/// becomes "Colem…". With the monospaced menu bar font that is a fixed width.
fn fit(name: &str, width: usize) -> String {
    if width == 0 {
        return name.to_string();
    }
    let len = name.chars().count();
    if len > width {
        name.chars().take(width - 1).chain(std::iter::once('…')).collect()
    } else {
        name.chars().chain(std::iter::repeat_n(PAD, width - len)).collect()
    }
}

/// The title for the settings preview: the shown keyboard's, or a sample one when no keyboard
/// is connected.
pub fn preview(format: &str, layer_width: usize, device: Option<&DeviceView>) -> Vec<TitlePart> {
    let sample;
    let device = match device {
        Some(d) => d,
        None => {
            sample = DeviceView {
                id: String::new(),
                key: "Sweep".into(),
                name: "Sweep".into(),
                transport: Transport::Ble,
                keyboard: None,
                layer: Some(1),
                layer_name: Some("Lower".into()),
                layer_mask: 0b10,
                batteries: [("Dongle", 87), ("Left", 54), ("Right", 12)]
                    .into_iter()
                    .map(|(label, level)| BatteryView { label: label.into(), level: Some(level) })
                    .collect(),
                status: String::new(),
                link: "Bluetooth",
            };
            &sample
        }
    };
    title(format, layer_width, device)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::devices::Transport;

    fn device(layer: Option<(&str, u8)>, batteries: &[Option<u8>]) -> DeviceView {
        DeviceView {
            id: "x".into(),
            key: "Sweep".into(),
            name: "Sweep Dongle".into(),
            transport: Transport::Ble,
            keyboard: Some("Sweep".into()),
            layer: layer.map(|l| l.1),
            layer_name: layer.map(|l| l.0.to_string()),
            layer_mask: 1,
            batteries: batteries.iter().map(|&level| BatteryView { label: "b".into(), level }).collect(),
            status: String::new(),
            link: "Bluetooth",
        }
    }

    #[test]
    fn layer_names_take_six_characters() {
        assert_eq!(fit("Lower", 6), "Lower\u{a0}");
        assert_eq!(fit("Adjust", 6), "Adjust");
        assert_eq!(fit("Colemak", 6), "Colem…");
        assert_eq!(fit("Colemak", 0), "Colemak");
    }

    #[test]
    fn title_has_the_same_leading_text_with_or_without_batteries() {
        let format = "{layer} {battery}";
        let expected = TitlePart::Text("Base\u{a0}\u{a0}".into());
        let without_battery = title(format, 6, &device(Some(("Base", 0)), &[]));
        let with_battery = title(format, 6, &device(Some(("Base", 0)), &[Some(50)]));
        assert_eq!(without_battery, vec![expected.clone()]);
        assert_eq!(with_battery[0], expected);
        assert!(matches!(with_battery[1], TitlePart::Batteries(_)));
    }

    #[test]
    fn batteries_are_sorted_by_role_not_firmware_order() {
        let mut device = device(Some(("Raise", 1)), &[Some(12), Some(87), None]);
        for (battery, label) in device.batteries.iter_mut().zip(["Right", "Dongle", "Left"]) {
            battery.label = label.into();
        }
        let parts = title("{layer} {battery}", 6, &device);
        let TitlePart::Batteries(batteries) = &parts[1] else { panic!("expected batteries") };
        assert_eq!(batteries.iter().map(|b| b.level).collect::<Vec<_>>(), [Some(87), None, Some(12)]);
        device.batteries.remove(1);
        let parts = title("{layer} {battery}", 6, &device);
        let TitlePart::Batteries(batteries) = &parts[1] else { panic!("expected batteries") };
        assert_eq!(batteries.iter().map(|b| b.label.as_str()).collect::<Vec<_>>(), ["Left", "Right"]);
    }

    #[test]
    fn preview_uses_a_sample_keyboard_when_none_is_connected() {
        let parts = preview("{keyboard} {layer} {battery}", 6, None);
        assert_eq!(parts[0], TitlePart::Text("Sweep Lower\u{a0}".into()));
        assert!(matches!(&parts[1], TitlePart::Batteries(batteries) if batteries.len() == 3));
        assert_eq!(
            preview("{layer}", 6, Some(&device(Some(("Num", 2)), &[Some(87)]))),
            vec![TitlePart::Text("Num\u{a0}\u{a0}\u{a0}".into())],
        );
    }
}
