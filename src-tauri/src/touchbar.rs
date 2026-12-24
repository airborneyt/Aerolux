// src-tauri/src/touchbar.rs
// builder for NSTouchBar items

use serde::Deserialize;
use tauri::{AppHandle, WebviewWindow};

fn yes() -> bool {
    true
}

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Spec {
    Space {
        #[serde(default)]
        size: Option<String>,
    },
    Button {
        id: String,
        #[serde(default)]
        label: String,
        #[serde(default)]
        image: Option<String>,
        #[serde(default)]
        active: bool,
        #[serde(default = "yes")]
        enabled: bool,
    },
    Picker {
        id: String,
        #[serde(default)]
        label: String,
        options: Vec<String>,
        #[serde(default)]
        selected: i64,
        #[serde(default)]
        collapsed: bool,
        #[serde(default = "yes")]
        enabled: bool,
    },
    Slider {
        id: String,
        #[serde(default)]
        label: String,
        min: f64,
        max: f64,
        value: f64,
        #[serde(default)]
        width: Option<f64>,
    },
    Scrubber {
        id: String,
        colors: Vec<String>,
        #[serde(default)]
        values: Vec<i64>,
        #[serde(default)]
        selected: i64,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        item_width: Option<f64>,
    },
    Strip {
        id: String,
        colors: Vec<String>,
        #[serde(default)]
        markers: Vec<f64>,
        #[serde(default)]
        selected: i64,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        height: Option<f64>,
    },
    Popover {
        id: String,
        #[serde(default)]
        label: String,
        #[serde(default)]
        image: Option<String>,
        items: Vec<Spec>,
    },
    Color {
        id: String,
        #[serde(default)]
        label: String,
        value: String,
        #[serde(default = "yes")]
        enabled: bool,
    },
    Segmented {
        id: String,
        #[serde(default)]
        labels: Vec<String>,
        #[serde(default)]
        images: Vec<String>,
        #[serde(default)]
        selected: i64,
        #[serde(default)]
        momentary: bool,
        #[serde(default = "yes")]
        enabled: bool,
        #[serde(default)]
        width: Option<f64>,
    },
}

#[cfg(target_os = "macos")]
mod mac {
    use super::Spec;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol};
    use objc2::{class, define_class, msg_send, sel, ClassType, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::*;
    use objc2_foundation::*;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::panic::AssertUnwindSafe;
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter, Wry};

    const FLEX: &str = "NSTouchBarItemIdentifierFlexibleSpace";
    const FIXED_SMALL: &str = "NSTouchBarItemIdentifierFixedSpaceSmall";
    const FIXED_LARGE: &str = "NSTouchBarItemIdentifierFixedSpaceLarge";
    const CUSTOMIZATION_ID: &str = "com.airborneyt.aerolux.touchbar";
    const CELL_ID: &str = "sw";
    const GESTURE_IDLE_MS: u64 = 350;
    const SEGMENT_MOMENTARY: isize = 2;
    const SEGMENT_SELECT_ONE: isize = 0;

    #[derive(Clone)]
    struct ScrubberState {
        view: Retained<NSScrubber>,
        colors: Vec<(f64, f64, f64)>,
        values: Vec<i64>,
        selected: isize,
        key: String,
    }

    #[derive(Clone)]
    struct StripState {
        view: Retained<NSImageView>,
        w: f64,
        h: f64,
    }

    #[derive(Default, Clone)]
    struct Built {
        bar: Option<Retained<NSTouchBar>>,
        items: HashMap<String, Retained<NSTouchBarItem>>,
        scrubbers: HashMap<String, ScrubberState>,
        segments: HashMap<String, Retained<NSSegmentedControl>>,
        strips: HashMap<String, StripState>,
    }

    #[derive(Clone, Copy)]
    struct Gesture {
        open: bool,
        armed: bool,
        last: Instant,
    }

    #[derive(Default)]
    struct State {
        app: Option<AppHandle<Wry>>,
        delegate: Option<Retained<Delegate>>,
        built: Built,
        gestures: HashMap<String, Gesture>,
        sigs: HashMap<String, String>,
    }

    thread_local! { static STATE: RefCell<State> = RefCell::new(State::default()); }

    fn s(v: &str) -> Retained<NSString> {
        NSString::from_str(v)
    }

    fn parse_hex(h: &str) -> (f64, f64, f64) {
        let h = h.trim_start_matches('#');
        let p = |i: usize| {
            u8::from_str_radix(h.get(i..i + 2).unwrap_or("00"), 16).unwrap_or(0) as f64 / 255.0
        };
        (p(0), p(2), p(4))
    }

    fn to_u8(v: f64) -> u8 {
        (v.clamp(0.0, 1.0) * 255.0).round() as u8
    }

    fn clamp_selection(sel: i64, count: usize) -> isize {
        if sel >= 0 && (sel as usize) < count {
            sel as isize
        } else {
            -1
        }
    }

    fn scrub_index(v: isize) -> isize {
        if v < 0 {
            isize::MAX
        } else {
            v
        }
    }

    fn spacer_ident(size: Option<&str>) -> &'static str {
        match size {
            Some("small") => FIXED_SMALL,
            Some("large") => FIXED_LARGE,
            _ => FLEX,
        }
    }

    fn id_of(spec: &Spec) -> Option<&str> {
        match spec {
            Spec::Space { .. } => None,
            Spec::Button { id, .. }
            | Spec::Picker { id, .. }
            | Spec::Slider { id, .. }
            | Spec::Scrubber { id, .. }
            | Spec::Strip { id, .. }
            | Spec::Popover { id, .. }
            | Spec::Color { id, .. }
            | Spec::Segmented { id, .. } => Some(id.as_str()),
        }
    }

    fn sig(spec: &Spec) -> String {
        match spec {
            Spec::Popover { label, image, .. } => format!("popover|{label}|{image:?}"),
            other => format!("{other:?}"),
        }
    }

    fn take_change(id: &str, sig: String) -> bool {
        STATE.with(|st| {
            let mut st = st.borrow_mut();
            match st.sigs.get(id) {
                Some(prev) if *prev == sig => false,
                _ => {
                    st.sigs.insert(id.to_string(), sig);
                    true
                }
            }
        })
    }

    fn prime(specs: &[Spec]) {
        for spec in specs {
            if let Some(id) = id_of(spec) {
                let _ = take_change(id, sig(spec));
            }
            if let Spec::Popover { items, .. } = spec {
                prime(items);
            }
        }
    }

    fn emit_named(event: &str, payload: serde_json::Value) {
        if let Some(app) = STATE.with(|st| st.borrow().app.clone()) {
            let _ = app.emit(event, payload);
        }
    }

    fn emit(payload: serde_json::Value) {
        emit_named("touchbar:action", payload);
    }

    fn gesture_pulse(id: &str) {
        let (begin, arm, app) = STATE.with(|st| {
            let mut st = st.borrow_mut();
            let app = st.app.clone();
            let g = st.gestures.entry(id.to_string()).or_insert(Gesture {
                open: false,
                armed: false,
                last: Instant::now(),
            });
            g.last = Instant::now();
            let begin = !g.open;
            g.open = true;
            let arm = !g.armed;
            g.armed = true;
            (begin, arm, app)
        });
        if begin {
            emit_named(
                "touchbar:gesture",
                serde_json::json!({ "id": id, "phase": "begin" }),
            );
        }
        if arm {
            if let Some(app) = app {
                schedule_check(app, id.to_string(), Duration::from_millis(GESTURE_IDLE_MS));
            }
        }
    }

    fn schedule_check(app: AppHandle<Wry>, id: String, delay: Duration) {
        std::thread::spawn(move || {
            std::thread::sleep(delay);
            let dispatch = app.clone();
            let _ = dispatch.run_on_main_thread(move || gesture_check(app, id));
        });
    }

    fn gesture_check(app: AppHandle<Wry>, id: String) {
        let outcome = STATE.with(|st| {
            let mut st = st.borrow_mut();
            let g = st.gestures.get_mut(&id)?;
            let window = Duration::from_millis(GESTURE_IDLE_MS);
            let idle = g.last.elapsed();
            if idle >= window {
                g.open = false;
                g.armed = false;
                Some((true, window))
            } else {
                Some((false, window - idle))
            }
        });
        match outcome {
            Some((true, _)) => emit_named(
                "touchbar:gesture",
                serde_json::json!({ "id": id, "phase": "end" }),
            ),
            Some((false, wait)) => schedule_check(app, id, wait),
            None => {}
        }
    }

    unsafe fn scrubber_id(scrubber: &NSScrubber) -> Option<String> {
        let id: Option<Retained<NSString>> = msg_send![scrubber, identifier];
        id.map(|s| s.to_string())
    }

    unsafe fn ident_of(sender: &AnyObject) -> Option<String> {
        let ident: Option<Retained<NSString>> = msg_send![sender, identifier];
        ident.map(|s| s.to_string())
    }

    unsafe fn ns_color(hex: &str) -> Retained<NSColor> {
        let (r, g, b) = parse_hex(hex);
        msg_send![NSColor::class(), colorWithSRGBRed: r, green: g, blue: b, alpha: 1.0f64]
    }

    define_class!(
        #[unsafe(super(NSImageView))]
        #[thread_kind = MainThreadOnly]
        #[name = "AeroluxStripView"]
        struct StripView;

        impl StripView {
            #[unsafe(method(mouseDown:))]
            fn mouse_down(&self, event: &NSEvent) {
                unsafe {
                    let p: NSPoint = msg_send![event, locationInWindow];
                    let local: NSPoint = msg_send![self, convertPoint: p, fromView: Option::<&NSView>::None];
                    let b: NSRect = msg_send![self, bounds];
                    let w = b.size.width.max(1.0);
                    let fraction = (local.x / w).clamp(0.0, 1.0);
                    let id: Option<Retained<NSString>> = msg_send![self, identifier];
                    if let Some(id) = id {
                        emit(serde_json::json!({ "id": id.to_string(), "fraction": fraction }));
                    }
                }
            }
        }
    );

    impl StripView {
        fn new(mtm: MainThreadMarker, rect: NSRect) -> Retained<Self> {
            let this = mtm.alloc::<Self>().set_ivars(());
            unsafe { msg_send![super(this), initWithFrame: rect] }
        }
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "AeroluxTouchBarDelegate"]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl NSScrubberDataSource for Delegate {
            #[unsafe(method(numberOfItemsForScrubber:))]
            fn number_of_items(&self, scrubber: &NSScrubber) -> NSInteger {
                unsafe { scrubber_id(scrubber) }
                    .and_then(|id| STATE.with(|st| st.borrow().built.scrubbers.get(&id).map(|e| e.colors.len() as NSInteger)))
                    .unwrap_or(0)
            }

            #[unsafe(method(scrubber:viewForItemAtIndex:))]
            fn view_for_item(&self, scrubber: &NSScrubber, index: NSInteger) -> *mut NSScrubberItemView {
                unsafe {
                    let view: Retained<NSScrubberItemView> = msg_send![
                        scrubber,
                        makeItemWithIdentifier: &*s(CELL_ID),
                        owner: Option::<&AnyObject>::None
                    ];
                    let entry = scrubber_id(scrubber).and_then(|id| {
                        STATE.with(|st| {
                            st.borrow().built.scrubbers.get(&id)
                                .map(|e| (e.colors.get(index as usize).copied(), e.selected))
                        })
                    });
                    match entry {
                        Some((Some((r, g, b)), selected)) => {
                            let bx = cell_box(&view, self.mtm());
                            let fill: Retained<NSColor> = msg_send![
                                NSColor::class(), colorWithSRGBRed: r, green: g, blue: b, alpha: 1.0f64
                            ];
                            let _: () = msg_send![&*bx, setFillColor: &*fill];
                            let width = if selected == index as isize { 2.0f64 } else { 0.0f64 };
                            let _: () = msg_send![&*bx, setBorderWidth: width];
                        }
                        _ => clear_subviews(&view),
                    }
                    Retained::autorelease_return(view)
                }
            }
        }

        unsafe impl NSScrubberDelegate for Delegate {
            #[unsafe(method(scrubber:didSelectItemAtIndex:))]
            fn did_select(&self, scrubber: &NSScrubber, index: NSInteger) {
                let Some(id) = (unsafe { scrubber_id(scrubber) }) else { return };
                let value = STATE.with(|st| {
                    st.borrow().built.scrubbers.get(&id).and_then(|e| e.values.get(index as usize).copied())
                });
                let mut payload = serde_json::json!({ "id": id, "index": index });
                if let Some(v) = value { payload["value"] = v.into(); }
                emit(payload);
            }
        }

        impl Delegate {
            #[unsafe(method(tbButton:))]
            fn button(&self, sender: &AnyObject) {
                if let Some(id) = unsafe { ident_of(sender) } {
                    emit(serde_json::json!({ "id": id }));
                }
            }

            #[unsafe(method(tbSlider:))]
            fn slider(&self, sender: &AnyObject) {
                unsafe {
                    let Some(id) = ident_of(sender) else { return };
                    let slider: Retained<NSObject> = msg_send![sender, slider];
                    let v: f64 = msg_send![&*slider, doubleValue];
                    gesture_pulse(&id);
                    emit(serde_json::json!({ "id": id, "value": v }));
                }
            }

            #[unsafe(method(tbPicker:))]
            fn picker(&self, sender: &AnyObject) {
                unsafe {
                    let Some(id) = ident_of(sender) else { return };
                    let i: NSInteger = msg_send![sender, selectedIndex];
                    emit(serde_json::json!({ "id": id, "index": i }));
                }
            }

            #[unsafe(method(tbSegment:))]
            fn segment(&self, sender: &AnyObject) {
                unsafe {
                    let Some(id) = ident_of(sender) else { return };
                    let i: NSInteger = msg_send![sender, selectedSegment];
                    emit(serde_json::json!({ "id": id, "index": i }));
                }
            }

            #[unsafe(method(tbColor:))]
            fn colour(&self, sender: &AnyObject) {
                unsafe {
                    let Some(id) = ident_of(sender) else { return };
                    let colour: Retained<NSColor> = msg_send![sender, color];
                    let space: Retained<NSObject> = msg_send![class!(NSColorSpace), sRGBColorSpace];
                    let converted: Option<Retained<NSColor>> =
                        msg_send![&*colour, colorUsingColorSpace: &*space];
                    let Some(c) = converted else { return };
                    let r: f64 = msg_send![&*c, redComponent];
                    let g: f64 = msg_send![&*c, greenComponent];
                    let b: f64 = msg_send![&*c, blueComponent];
                    let hex = format!("#{:02x}{:02x}{:02x}", to_u8(r), to_u8(g), to_u8(b));
                    gesture_pulse(&id);
                    emit(serde_json::json!({ "id": id, "hex": hex }));
                }
            }
        }
    );

    impl Delegate {
        fn new(mtm: MainThreadMarker) -> Retained<Self> {
            let this = mtm.alloc::<Self>().set_ivars(());
            unsafe { msg_send![super(this), init] }
        }
    }

    // helpers ––––––––––––––––––––––––––––––––––––––––––––––––––––––

    unsafe fn symbol(name: &str) -> Option<Retained<NSImage>> {
        let ok: bool = msg_send![NSImage::class(), respondsToSelector: sel!(imageWithSystemSymbolName:accessibilityDescription:)];
        if !ok {
            return None;
        }
        msg_send![NSImage::class(), imageWithSystemSymbolName: &*s(name), accessibilityDescription: Option::<&NSString>::None]
    }

    unsafe fn pin_width(view: &NSObject, w: f64) {
        let anchor: Retained<NSObject> = msg_send![view, widthAnchor];
        let c: Retained<NSObject> = msg_send![&*anchor, constraintEqualToConstant: w];
        let _: () = msg_send![&*c, setActive: true];
    }

    unsafe fn pin_height(view: &NSObject, h: f64) {
        let anchor: Retained<NSObject> = msg_send![view, heightAnchor];
        let c: Retained<NSObject> = msg_send![&*anchor, constraintEqualToConstant: h];
        let _: () = msg_send![&*c, setActive: true];
    }

    unsafe fn apply_button(
        item: &NSTouchBarItem,
        label: &str,
        image: &Option<String>,
        active: bool,
        enabled: bool,
    ) {
        let img = image.as_deref().and_then(|n| symbol(n));
        let _: () = msg_send![item, setTitle: &*s(label)];
        let _: () = msg_send![item, setImage: img.as_deref()];
        let bezel: Option<Retained<NSColor>> = if active {
            Some(msg_send![NSColor::class(), controlAccentColor])
        } else {
            None
        };
        let _: () = msg_send![item, setBezelColor: bezel.as_deref()];
        let _: () = msg_send![item, setEnabled: enabled];
    }

    unsafe fn apply_popover_label(item: &NSTouchBarItem, label: &str, image: &Option<String>) {
        let img = image.as_deref().and_then(|n| symbol(n));
        let _: () = msg_send![item, setCollapsedRepresentationLabel: &*s(label)];
        let _: () = msg_send![item, setCollapsedRepresentationImage: img.as_deref()];
    }

    unsafe fn apply_segments(seg: &NSObject, labels: &[String], images: &[String]) {
        let count = if images.is_empty() {
            labels.len()
        } else {
            images.len()
        };
        let _: () = msg_send![seg, setSegmentCount: count as NSInteger];
        for i in 0..count {
            let label = labels.get(i).map(|l| l.as_str()).unwrap_or("");
            let _: () = msg_send![seg, setLabel: &*s(label), forSegment: i as NSInteger];
            let img = images.get(i).and_then(|n| symbol(n));
            let _: () = msg_send![seg, setImage: img.as_deref(), forSegment: i as NSInteger];
        }
    }

    unsafe fn clear_subviews(view: &NSView) {
        let subs: Retained<NSArray<NSView>> = msg_send![view, subviews];
        let _: () = msg_send![&*subs, makeObjectsPerformSelector: sel!(removeFromSuperview)];
    }

    unsafe fn cell_box(view: &NSView, mtm: MainThreadMarker) -> Retained<NSView> {
        let subs: Retained<NSArray<NSView>> = msg_send![view, subviews];
        let first: Option<Retained<NSView>> = msg_send![&*subs, firstObject];
        if let Some(existing) = first {
            return existing;
        }

        let rect = NSRect::new(NSPoint::new(1.0, 1.0), NSSize::new(26.0, 28.0));
        let bx: Retained<NSBox> = msg_send![mtm.alloc::<NSBox>(), initWithFrame: rect];
        let _: () = msg_send![&*bx, setBoxType: 4isize];
        let _: () = msg_send![&*bx, setTitlePosition: 0isize];
        let _: () = msg_send![&*bx, setCornerRadius: 4.0f64];
        let white: Retained<NSColor> = msg_send![NSColor::class(), whiteColor];
        let _: () = msg_send![&*bx, setBorderColor: &*white];
        let _: () = msg_send![view, addSubview: &*bx];
        Retained::into_super(bx)
    }

    unsafe fn render_strip(
        mtm: MainThreadMarker,
        colors: &[(f64, f64, f64)],
        markers: &[f64],
        selected: isize,
        w: f64,
        h: f64,
    ) -> Option<Retained<NSImage>> {
        if colors.is_empty() {
            return None;
        }
        let img: Retained<NSImage> =
            msg_send![mtm.alloc::<NSImage>(), initWithSize: NSSize::new(w, h)];
        let _: () = msg_send![&*img, lockFocus];

        let band = w / colors.len() as f64;
        for (i, (r, g, b)) in colors.iter().enumerate() {
            let col: Retained<NSColor> = msg_send![
                NSColor::class(), colorWithSRGBRed: *r, green: *g, blue: *b, alpha: 1.0f64
            ];
            let _: () = msg_send![&*col, setFill];
            let rect = NSRect::new(
                NSPoint::new(i as f64 * band, 0.0),
                NSSize::new(band + 1.0, h),
            );
            let _: () = msg_send![NSBezierPath::class(), fillRect: rect];
        }

        let white: Retained<NSColor> = msg_send![NSColor::class(), whiteColor];
        let _: () = msg_send![&*white, setFill];
        for (i, pos) in markers.iter().enumerate() {
            let mw = if i as isize == selected { 3.0 } else { 1.5 };
            let x = ((*pos).clamp(0.0, 1.0) * w - mw / 2.0).clamp(0.0, (w - mw).max(0.0));
            let rect = NSRect::new(NSPoint::new(x, 0.0), NSSize::new(mw, h));
            let _: () = msg_send![NSBezierPath::class(), fillRect: rect];
        }

        let _: () = msg_send![&*img, unlockFocus];
        Some(img)
    }

    // build ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    struct Builder<'a> {
        mtm: MainThreadMarker,
        delegate: &'a Delegate,
        out: Built,
    }

    unsafe fn build_bar(b: &mut Builder, specs: &[Spec], root: bool) -> Retained<NSTouchBar> {
        let mut idents: Vec<Retained<NSString>> = Vec::new();
        let mut templates: Vec<Retained<NSTouchBarItem>> = Vec::new();

        for spec in specs {
            if let Spec::Space { size } = spec {
                idents.push(s(spacer_ident(size.as_deref())));
                continue;
            }
            let (id, item) = make_item(b, spec);
            if b.out.items.contains_key(&id) {
                eprintln!("[touchbar] duplicate id '{id}' skipped");
                continue;
            }
            idents.push(s(&id));
            templates.push(item.clone());
            b.out.items.insert(id, item);
        }

        let bar: Retained<NSTouchBar> = msg_send![NSTouchBar::class(), new];
        let ident_arr = NSArray::from_retained_slice(&idents);
        let set = NSSet::from_retained_slice(&templates);
        let _: () = msg_send![&*bar, setTemplateItems: &*set];
        let _: () = msg_send![&*bar, setDefaultItemIdentifiers: &*ident_arr];
        if root {
            let _: () = msg_send![&*bar, setCustomizationIdentifier: &*s(CUSTOMIZATION_ID)];
            let _: () = msg_send![&*bar, setCustomizationAllowedItemIdentifiers: &*ident_arr];
        }
        bar
    }

    unsafe fn make_item(b: &mut Builder, spec: &Spec) -> (String, Retained<NSTouchBarItem>) {
        let mtm = b.mtm;
        match spec {
            Spec::Button {
                id,
                label,
                image,
                active,
                enabled,
            } => {
                let item: Retained<NSButtonTouchBarItem> =
                    msg_send![mtm.alloc::<NSButtonTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setTarget: b.delegate];
                let _: () = msg_send![&*item, setAction: sel!(tbButton:)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(if label.is_empty() { id } else { label })];
                apply_button(&item, label, image, *active, *enabled);
                (id.clone(), Retained::into_super(item))
            }
            Spec::Picker {
                id,
                label,
                options,
                selected,
                collapsed,
                enabled,
            } => {
                let labels: Vec<_> = options.iter().map(|o| s(o)).collect();
                let arr = NSArray::from_retained_slice(&labels);
                let item: Retained<NSPickerTouchBarItem> = msg_send![
                    NSPickerTouchBarItem::class(),
                    pickerTouchBarItemWithIdentifier: &*s(id), labels: &*arr,
                    selectionMode: 0isize,
                    target: b.delegate, action: sel!(tbPicker:)
                ];
                let _: () = msg_send![&*item, setControlRepresentation: if *collapsed { 2isize } else { 1isize }];
                let _: () = msg_send![&*item, setSelectedIndex: *selected as isize];
                let _: () = msg_send![&*item, setCollapsedRepresentationLabel: &*s(label)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(label)];
                let _: () = msg_send![&*item, setEnabled: *enabled];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Slider {
                id,
                label,
                min,
                max,
                value,
                width,
            } => {
                let item: Retained<NSSliderTouchBarItem> =
                    msg_send![mtm.alloc::<NSSliderTouchBarItem>(), initWithIdentifier: &*s(id)];
                let slider: Retained<NSObject> = msg_send![&*item, slider];
                let _: () = msg_send![&*slider, setMinValue: *min];
                let _: () = msg_send![&*slider, setMaxValue: *max];
                let _: () = msg_send![&*slider, setDoubleValue: *value];
                let _: () = msg_send![&*item, setLabel: &*s(label)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(label)];
                let _: () = msg_send![&*item, setTarget: b.delegate];
                let _: () = msg_send![&*item, setAction: sel!(tbSlider:)];
                pin_width(&slider, width.unwrap_or(220.0));
                (id.clone(), Retained::into_super(item))
            }
            Spec::Color {
                id,
                label,
                value,
                enabled,
            } => {
                let item: Retained<NSColorPickerTouchBarItem> = msg_send![mtm.alloc::<NSColorPickerTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setTarget: b.delegate];
                let _: () = msg_send![&*item, setAction: sel!(tbColor:)];
                let _: () = msg_send![&*item, setColor: &*ns_color(value)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(if label.is_empty() { id } else { label })];
                let _: () = msg_send![&*item, setEnabled: *enabled];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Scrubber {
                id,
                colors,
                values,
                selected,
                width,
                item_width,
            } => {
                let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(400.0, 30.0));
                let scrubber: Retained<NSScrubber> =
                    msg_send![mtm.alloc::<NSScrubber>(), initWithFrame: rect];
                let layout: Retained<NSObject> = msg_send![NSScrubberFlowLayout::class(), new];
                let _: () =
                    msg_send![&*layout, setItemSize: NSSize::new(item_width.unwrap_or(28.0), 30.0)];
                let _: () = msg_send![&*layout, setItemSpacing: 2.0f64];
                let _: () = msg_send![&*scrubber, setScrubberLayout: &*layout];
                let _: () = msg_send![&*scrubber, setMode: 1isize];
                let _: () = msg_send![&*scrubber, setShowsAdditionalContentIndicators: true];
                let _: () = msg_send![&*scrubber, registerClass: NSScrubberItemView::class(), forItemIdentifier: &*s(CELL_ID)];
                let _: () = msg_send![&*scrubber, setIdentifier: &*s(id)];
                let _: () = msg_send![&*scrubber, setDataSource: b.delegate];
                let _: () = msg_send![&*scrubber, setDelegate: b.delegate];
                pin_width(&scrubber, width.unwrap_or(420.0));

                let parsed: Vec<(f64, f64, f64)> = colors.iter().map(|c| parse_hex(c)).collect();
                let sel = clamp_selection(*selected, parsed.len());
                let _: () = msg_send![&*scrubber, setSelectedIndex: scrub_index(sel)];
                b.out.scrubbers.insert(
                    id.clone(),
                    ScrubberState {
                        view: scrubber.clone(),
                        colors: parsed,
                        values: values.clone(),
                        selected: sel,
                        key: colors.join(","),
                    },
                );
                let item: Retained<NSCustomTouchBarItem> =
                    msg_send![mtm.alloc::<NSCustomTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setView: &*scrubber];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(id)];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Strip {
                id,
                colors,
                markers,
                selected,
                width,
                height,
            } => {
                let w = width.unwrap_or(240.0);
                let h = height.unwrap_or(30.0);
                let rgb: Vec<(f64, f64, f64)> = colors.iter().map(|c| parse_hex(c)).collect();
                let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(w, h));
                let view = StripView::new(mtm, rect);
                let _: () = msg_send![&*view, setIdentifier: &*s(id)];
                let _: () = msg_send![&*view, setImageScaling: 1isize];
                if let Some(img) = render_strip(mtm, &rgb, markers, *selected as isize, w, h) {
                    let _: () = msg_send![&*view, setImage: &*img];
                }
                pin_width(&view, w);
                pin_height(&view, h);
                b.out.strips.insert(
                    id.clone(),
                    StripState {
                        view: Retained::into_super(view.clone()),
                        w,
                        h,
                    },
                );
                let item: Retained<NSCustomTouchBarItem> =
                    msg_send![mtm.alloc::<NSCustomTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setView: &*view];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(id)];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Segmented {
                id,
                labels,
                images,
                selected,
                momentary,
                enabled,
                width,
            } => {
                let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(200.0, 30.0));
                let seg: Retained<NSSegmentedControl> =
                    msg_send![mtm.alloc::<NSSegmentedControl>(), initWithFrame: rect];
                apply_segments(&seg, labels, images);
                let _: () = msg_send![&*seg, setTrackingMode: if *momentary { SEGMENT_MOMENTARY } else { SEGMENT_SELECT_ONE }];
                if !*momentary {
                    let _: () = msg_send![&*seg, setSelectedSegment: *selected as NSInteger];
                }
                let _: () = msg_send![&*seg, setIdentifier: &*s(id)];
                let _: () = msg_send![&*seg, setTarget: b.delegate];
                let _: () = msg_send![&*seg, setAction: sel!(tbSegment:)];
                let _: () = msg_send![&*seg, setEnabled: *enabled];
                if let Some(w) = width {
                    pin_width(&seg, *w);
                }
                b.out.segments.insert(id.clone(), seg.clone());
                let item: Retained<NSCustomTouchBarItem> =
                    msg_send![mtm.alloc::<NSCustomTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setView: &*seg];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(id)];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Popover {
                id,
                label,
                image,
                items,
            } => {
                let child = build_bar(b, items, false);
                let item: Retained<NSPopoverTouchBarItem> =
                    msg_send![mtm.alloc::<NSPopoverTouchBarItem>(), initWithIdentifier: &*s(id)];
                apply_popover_label(&item, label, image);
                let _: () = msg_send![&*item, setPopoverTouchBar: &*child];
                let _: () = msg_send![&*item, setShowsCloseButton: true];
                let customisation = if label.is_empty() {
                    id.as_str()
                } else {
                    label.as_str()
                };
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(customisation)];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Space { .. } => unreachable!("spacers are handled in build_bar"),
        }
    }

    // entry points (main thread) –––––––––––––––––––––––––––––––––––

    pub fn apply(app: AppHandle<Wry>, window_ptr: usize, specs: Vec<Spec>) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let delegate = STATE
            .with(|st| st.borrow().delegate.clone())
            .unwrap_or_else(|| {
                let d = Delegate::new(mtm);
                STATE.with(|st| st.borrow_mut().delegate = Some(d.clone()));
                d
            });
        STATE.with(|st| st.borrow_mut().app = Some(app));

        let result = objc2::exception::catch(AssertUnwindSafe(|| unsafe {
            let window = &*(window_ptr as *const NSObject);
            if specs.is_empty() {
                let _: () = msg_send![window, setTouchBar: Option::<&NSTouchBar>::None];
                return None;
            }
            let mut b = Builder {
                mtm,
                delegate: &delegate,
                out: Built::default(),
            };
            let bar = build_bar(&mut b, &specs, true);
            let _: () = msg_send![window, setTouchBar: &*bar];
            let mut out = b.out;
            out.bar = Some(bar);
            Some(out)
        }));

        match result {
            Ok(Some(built)) => {
                STATE.with(|st| {
                    let mut st = st.borrow_mut();
                    st.built = built;
                    st.sigs.clear();
                });
                prime(&specs);
                reload_scrubbers();
            }
            Ok(None) => STATE.with(|st| {
                let mut st = st.borrow_mut();
                st.built = Built::default();
                st.sigs.clear();
            }),
            Err(e) => eprintln!("[touchbar] AppKit exception while building bar: {e:?}"),
        }
    }

    fn reload_scrubbers() {
        let views: Vec<(Retained<NSScrubber>, isize)> = STATE.with(|st| {
            st.borrow()
                .built
                .scrubbers
                .values()
                .map(|v| (v.view.clone(), v.selected))
                .collect()
        });
        for (v, sel) in views {
            unsafe {
                let _: () = msg_send![&*v, reloadData];
                let _: () = msg_send![&*v, setSelectedIndex: scrub_index(sel)];
            }
        }
    }

    pub fn update(specs: Vec<Spec>) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let snapshot = STATE.with(|st| st.borrow().built.clone());
        let r = objc2::exception::catch(AssertUnwindSafe(|| unsafe {
            update_specs(mtm, &snapshot, &specs)
        }));
        if let Err(e) = r {
            eprintln!("[touchbar] AppKit exception during update: {e:?}");
        }
    }

    unsafe fn update_specs(mtm: MainThreadMarker, built: &Built, specs: &[Spec]) {
        for spec in specs {
            let changed = match id_of(spec) {
                Some(id) => take_change(id, sig(spec)),
                None => true,
            };
            match spec {
                Spec::Space { .. } => {}
                Spec::Button {
                    id,
                    label,
                    image,
                    active,
                    enabled,
                } => {
                    if changed {
                        if let Some(i) = built.items.get(id) {
                            apply_button(i, label, image, *active, *enabled);
                        }
                    }
                }
                Spec::Picker {
                    id,
                    label,
                    selected,
                    collapsed,
                    enabled,
                    ..
                } => {
                    if changed {
                        if let Some(i) = built.items.get(id) {
                            let _: () = msg_send![&**i, setControlRepresentation: if *collapsed { 2isize } else { 1isize }];
                            let _: () = msg_send![&**i, setSelectedIndex: *selected as isize];
                            let _: () =
                                msg_send![&**i, setCollapsedRepresentationLabel: &*s(label)];
                            let _: () = msg_send![&**i, setEnabled: *enabled];
                        }
                    }
                }
                Spec::Slider {
                    id, label, value, ..
                } => {
                    if changed {
                        if let Some(i) = built.items.get(id) {
                            let slider: Retained<NSObject> = msg_send![&**i, slider];
                            let _: () = msg_send![&*slider, setDoubleValue: *value];
                            let _: () = msg_send![&**i, setLabel: &*s(label)];
                        }
                    }
                }
                Spec::Color {
                    id, value, enabled, ..
                } => {
                    if changed {
                        if let Some(i) = built.items.get(id) {
                            let _: () = msg_send![&**i, setColor: &*ns_color(value)];
                            let _: () = msg_send![&**i, setEnabled: *enabled];
                        }
                    }
                }
                Spec::Segmented {
                    id,
                    labels,
                    images,
                    selected,
                    momentary,
                    enabled,
                    ..
                } => {
                    if changed {
                        if let Some(seg) = built.segments.get(id) {
                            apply_segments(seg, labels, images);
                            if !*momentary {
                                let _: () =
                                    msg_send![&**seg, setSelectedSegment: *selected as NSInteger];
                            }
                            let _: () = msg_send![&**seg, setEnabled: *enabled];
                        }
                    }
                }
                Spec::Scrubber {
                    id,
                    colors,
                    values,
                    selected,
                    ..
                } => {
                    if changed {
                        let Some(view) = built.scrubbers.get(id).map(|e| e.view.clone()) else {
                            continue;
                        };
                        let key = colors.join(",");
                        let sel = clamp_selection(*selected, colors.len());
                        let colours_changed = STATE.with(|st| {
                            let mut st = st.borrow_mut();
                            let Some(e) = st.built.scrubbers.get_mut(id) else {
                                return false;
                            };
                            let changed_colours = e.key != key;
                            if changed_colours {
                                e.colors = colors.iter().map(|c| parse_hex(c)).collect();
                                e.key = key.clone();
                            }
                            e.values = values.clone();
                            e.selected = sel;
                            changed_colours
                        });
                        if colours_changed {
                            let _: () = msg_send![&*view, reloadData];
                        }
                        let _: () = msg_send![&*view, setSelectedIndex: scrub_index(sel)];
                    }
                }
                Spec::Strip {
                    id,
                    colors,
                    markers,
                    selected,
                    ..
                } => {
                    if changed {
                        let Some(entry) = built.strips.get(id).cloned() else {
                            continue;
                        };
                        let rgb: Vec<(f64, f64, f64)> =
                            colors.iter().map(|c| parse_hex(c)).collect();
                        if let Some(img) =
                            render_strip(mtm, &rgb, markers, *selected as isize, entry.w, entry.h)
                        {
                            let _: () = msg_send![&*entry.view, setImage: &*img];
                        }
                    }
                }
                Spec::Popover {
                    id,
                    label,
                    image,
                    items: children,
                } => {
                    if changed {
                        if let Some(i) = built.items.get(id) {
                            apply_popover_label(i, label, image);
                        }
                    }
                    update_specs(mtm, built, children);
                }
            }
        }
    }
}

#[tauri::command]
pub fn touchbar_set(app: AppHandle, window: WebviewWindow, items: Vec<Spec>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let ptr = window.ns_window().map_err(|e| e.to_string())? as usize;
        let a = app.clone();
        app.run_on_main_thread(move || mac::apply(a, ptr, items))
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, window, items);
    }
    Ok(())
}

#[tauri::command]
pub fn touchbar_update(app: AppHandle, items: Vec<Spec>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || mac::update(items))
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, items);
    }
    Ok(())
}

#[tauri::command]
pub fn touchbar_available() -> bool {
    cfg!(target_os = "macos")
}
