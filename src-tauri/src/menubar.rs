//! Native status item rendering for the layer title and battery bars.

use crate::{devices::BatteryView, title::TitlePart};
use block2::RcBlock;
use objc2::{rc::Retained, runtime::{AnyObject, Bool}, MainThreadMarker};
use objc2_app_kit::{
    NSAttributedStringAttachmentConveniences, NSBezierPath, NSColor, NSFont, NSFontAttributeName,
    NSForegroundColorAttributeName, NSGraphicsContext, NSImage, NSImageCacheMode, NSTextAlignment, NSTextAttachment,
};
use objc2_foundation::{
    NSAttributedString, NSDictionary, NSMutableAttributedString, NSPoint, NSRect, NSSize, NSString,
};
use tauri::tray::TrayIcon;

pub fn set_content(tray: &TrayIcon, parts: Vec<TitlePart>, tooltip: String) {
    let _ = tray.with_inner_tray_icon(move |inner| {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let Some(item) = inner.ns_status_item() else { return };
        let Some(button) = item.button(mtm) else { return };

        let size = NSFont::menuBarFontOfSize(0.0).pointSize();
        let font = NSFont::monospacedSystemFontOfSize_weight(size, 0.0);
        let color = NSColor::labelColor();
        let objects: [&AnyObject; 2] = [&font, &color];
        let attributes = unsafe {
            NSDictionary::from_slices(&[NSFontAttributeName, NSForegroundColorAttributeName], &objects)
        };
        let text = |value: &str| unsafe {
            NSAttributedString::new_with_attributes(&NSString::from_str(value), &attributes)
        };

        let title = NSMutableAttributedString::new();
        for (index, part) in parts.into_iter().enumerate() {
            if index != 0 {
                title.appendAttributedString(&text(" "));
            }
            match part {
                TitlePart::Text(value) => title.appendAttributedString(&text(&value)),
                TitlePart::Batteries(batteries) => {
                    let bars = battery_attachment(batteries, &font);
                    title.appendAttributedString(&bars);
                }
            }
        }

        button.setAlignment(NSTextAlignment::Left);
        button.setImageHugsTitle(true);
        button.setAttributedTitle(&title);
        // The tray library also resizes its click target here, after the new title is installed.
        let _ = inner.set_tooltip(Some(tooltip));
    });
}

fn battery_attachment(batteries: Vec<BatteryView>, font: &NSFont) -> Retained<NSAttributedString> {
    const HEIGHT: f64 = 13.0;
    const WIDTH: f64 = 4.0;
    const GAP: f64 = 2.5;
    const DONGLE_GAP: f64 = 5.0;
    let mut x = 0.0;
    let bars: Vec<_> = batteries
        .iter()
        .map(|battery| {
            let bar = (x, battery.level);
            let gap = if battery.label.trim().eq_ignore_ascii_case("dongle") { DONGLE_GAP } else { GAP };
            x += WIDTH + gap;
            bar
        })
        .collect();
    let width = bars.last().map_or(0.0, |(x, _)| x + WIDTH);
    let size = NSSize::new(width, HEIGHT);
    let draw = RcBlock::new(move |_: NSRect| {
        let foreground = NSColor::labelColor();
        let track = foreground.colorWithAlphaComponent(0.22);
        let low = NSColor::systemRedColor();
        for &(x, level) in &bars {
            let rect = NSRect::new(NSPoint::new(x, 0.0), NSSize::new(WIDTH, HEIGHT));
            let outline = NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(rect, 1.5, 1.5);
            track.setFill();
            outline.fill();
            if let Some(level) = level.filter(|&level| level > 0) {
                NSGraphicsContext::saveGraphicsState_class();
                outline.addClip();
                let height = HEIGHT * f64::from(level.min(100)) / 100.0;
                let fill = NSRect::new(rect.origin, NSSize::new(WIDTH, height));
                if level < 20 { &low } else { &foreground }.setFill();
                NSBezierPath::fillRect(fill);
                NSGraphicsContext::restoreGraphicsState_class();
            }
        }
        Bool::YES
    });
    let image = NSImage::imageWithSize_flipped_drawingHandler(size, false, &draw);
    image.setCacheMode(NSImageCacheMode::Never);
    let attachment = NSTextAttachment::new();
    attachment.setImage(Some(&image));
    let y = (font.ascender() + font.descender() - HEIGHT) / 2.0;
    attachment.setBounds(NSRect::new(NSPoint::new(0.0, y), size));
    NSAttributedString::attributedStringWithAttachment(&attachment)
}
