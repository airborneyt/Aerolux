// src-tauri/src/touchbar.rs
// Native Touch Bar. JS sends a declarative spec; Rust builds NSTouchBar items
// (popover / picker / slider / scrubber / button). User input is emitted back
// as 'touchbar:action'. All AppKit work runs on the main thread.

use serde::Deserialize;
use tauri::{AppHandle, WebviewWindow};

fn yes() -> bool { true }

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Spec {
    Space,
    Button {
        id: String,
        #[serde(default)] label: String,
        #[serde(default)] image: Option<String>,
        #[serde(default)] active: bool,
        #[serde(default = "yes")] enabled: bool,
    },
    Picker {
        id: String,
        #[serde(default)] label: String,
        options: Vec<String>,
        #[serde(default)] selected: i64,
        #[serde(default)] collapsed: bool,
        #[serde(default = "yes")] enabled: bool,
    },
    Slider {
        id: String,
        #[serde(default)] label: String,
        min: f64, max: f64, value: f64,
        #[serde(default)] width: Option<f64>,
    },
    Scrubber {
        id: String,
        colors: Vec<String>,
        #[serde(default)] selected: i64,
        #[serde(default)] width: Option<f64>,
    },
    Popover {
        id: String,
        #[serde(default)] label: String,
        #[serde(default)] image: Option<String>,
        items: Vec<Spec>,
    },
}

#[cfg(target_os = "macos")]
mod mac {
    use super::Spec;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol};
    use objc2::{define_class, msg_send, sel, ClassType, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::*;
    use objc2_foundation::*;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::panic::AssertUnwindSafe;
    use tauri::{AppHandle, Emitter, Wry};

    const FLEX: &str = "NSTouchBarItemIdentifierFlexibleSpace";

    struct ScrubberState {
        view: Retained<NSScrubber>,
        colors: Vec<(f64, f64, f64)>,
        selected: isize,
    }

    #[derive(Default)]
    struct State {
        app: Option<AppHandle<Wry>>,
        delegate: Option<Retained<Delegate>>,
        bar: Option<Retained<NSTouchBar>>,
        items: HashMap<String, Retained<NSTouchBarItem>>,
        scrubbers: HashMap<String, ScrubberState>,
    }

    // Everything here is main-thread only, so thread_local is sufficient.
    // NEVER hold a borrow across an AppKit call: AppKit may call back into the
    // delegate (which borrows STATE) synchronously.
    thread_local! { static STATE: RefCell<State> = RefCell::new(State::default()); }

    fn s(v: &str) -> Retained<NSString> { NSString::from_str(v) }

    fn parse_hex(h: &str) -> (f64, f64, f64) {
        let h = h.trim_start_matches('#');
        let p = |i: usize| u8::from_str_radix(h.get(i..i + 2).unwrap_or("00"), 16).unwrap_or(0) as f64 / 255.0;
        (p(0), p(2), p(4))
    }

    fn emit(payload: serde_json::Value) {
        if let Some(app) = STATE.with(|st| st.borrow().app.clone()) {
            let _ = app.emit("touchbar:action", payload);
        }
    }

    unsafe fn scrubber_id(scrubber: &NSScrubber) -> Option<String> {
        let id: Option<Retained<NSString>> = msg_send![scrubber, identifier];
        id.map(|s| s.to_string())
    }

    // ── delegate: target for button/slider/picker actions + scrubber protocols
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
                    .and_then(|id| STATE.with(|st| st.borrow().scrubbers.get(&id).map(|e| e.colors.len() as NSInteger)))
                    .unwrap_or(0)
            }

            #[unsafe(method(scrubber:viewForItemAtIndex:))]
            fn view_for_item(
                &self,
                scrubber: &NSScrubber,
                index: NSInteger,
            ) -> *mut NSScrubberItemView {
                unsafe {
                    let view: Retained<NSScrubberItemView> = msg_send![
                        scrubber,
                        makeItemWithIdentifier: &*s("sw"),
                        owner: Option::<&AnyObject>::None
                    ];

                    // item views are reused: clear the previous swatch first
                    let subs: Retained<NSArray<NSObject>> = msg_send![&*view, subviews];
                    let _: () =
                        msg_send![&*subs, makeObjectsPerformSelector: sel!(removeFromSuperview)];

                    let entry = scrubber_id(scrubber).and_then(|id| {
                        STATE.with(|st| {
                            st.borrow()
                                .scrubbers
                                .get(&id)
                                .map(|e| (e.colors.get(index as usize).copied(), e.selected))
                        })
                    });

                    if let Some((Some((r, g, b)), selected)) = entry {
                        let rect = NSRect::new(
                            NSPoint::new(1.0, 1.0),
                            NSSize::new(26.0, 28.0),
                        );

                        let bx: Retained<NSBox> =
                            msg_send![self.mtm().alloc::<NSBox>(), initWithFrame: rect];

                        let fill: Retained<NSColor> = msg_send![
                            NSColor::class(),
                            colorWithSRGBRed: r,
                            green: g,
                            blue: b,
                            alpha: 1.0f64
                        ];

                        let border: Retained<NSColor> =
                            msg_send![NSColor::class(), whiteColor];

                        let is_sel = selected == index;

                        let _: () = msg_send![&*bx, setBoxType: 4isize];
                        let _: () = msg_send![&*bx, setTitlePosition: 0isize];
                        let _: () = msg_send![&*bx, setFillColor: &*fill];
                        let _: () = msg_send![&*bx, setBorderColor: &*border];
                        let _: () = msg_send![
                            &*bx,
                            setBorderWidth: if is_sel { 2.0f64 } else { 0.0f64 }
                        ];
                        let _: () = msg_send![&*bx, setCornerRadius: 4.0f64];
                        let _: () = msg_send![&*view, addSubview: &*bx];
                    }

                    Retained::into_raw(view)
                }
            }
        }

        unsafe impl NSScrubberDelegate for Delegate {
            #[unsafe(method(scrubber:didSelectItemAtIndex:))]
            fn did_select(&self, scrubber: &NSScrubber, index: NSInteger) {
                if let Some(id) = unsafe { scrubber_id(scrubber) } {
                    emit(serde_json::json!({ "id": id, "index": index }));
                }
            }
        }

        impl Delegate {
            // target/action for NSButtonTouchBarItem, NSSliderTouchBarItem, NSPickerTouchBarItem
            #[unsafe(method(tbAction:))]
            fn action(&self, sender: &AnyObject) {
                unsafe {
                    let ident: Option<Retained<NSString>> = msg_send![sender, identifier];
                    let Some(id) = ident.map(|s| s.to_string()) else { return };
                    let is_slider: bool = msg_send![sender, respondsToSelector: sel!(slider)];
                    let is_picker: bool = msg_send![sender, respondsToSelector: sel!(selectedIndex)];
                    let payload = if is_slider {
                        let slider: Retained<NSObject> = msg_send![sender, slider];
                        let v: f64 = msg_send![&*slider, doubleValue];
                        serde_json::json!({ "id": id, "value": v })
                    } else if is_picker {
                        let i: NSInteger = msg_send![sender, selectedIndex];
                        serde_json::json!({ "id": id, "index": i })
                    } else {
                        serde_json::json!({ "id": id })
                    };
                    emit(payload);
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

    // ── helpers ──────────────────────────────────────────────────
    /// SF Symbol (macOS 11+). Returns None on older systems so we fall back to title-only.
    unsafe fn symbol(name: &str) -> Option<Retained<NSImage>> {
        let ok: bool = msg_send![NSImage::class(), respondsToSelector: sel!(imageWithSystemSymbolName:accessibilityDescription:)];
        if !ok { return None; }
        msg_send![NSImage::class(), imageWithSystemSymbolName: &*s(name), accessibilityDescription: Option::<&NSString>::None]
    }

    unsafe fn pin_width(view: &NSObject, w: f64) {
        let anchor: Retained<NSObject> = msg_send![view, widthAnchor];
        let c: Retained<NSObject> = msg_send![&*anchor, constraintEqualToConstant: w];
        let _: () = msg_send![&*c, setActive: true];
    }

    unsafe fn apply_button(item: &NSTouchBarItem, label: &str, image: &Option<String>, active: bool, enabled: bool) {
        let img = image.as_deref().and_then(|n| symbol(n));
        let _: () = msg_send![item, setTitle: &*s(label)];
        let _: () = msg_send![item, setImage: img.as_deref()];
        let bezel: Option<Retained<NSColor>> =
            if active { Some(msg_send![NSColor::class(), controlAccentColor]) } else { None };
        let _: () = msg_send![item, setBezelColor: bezel.as_deref()];
        let _: () = msg_send![item, setEnabled: enabled];
    }

    unsafe fn apply_popover_label(item: &NSTouchBarItem, label: &str, image: &Option<String>) {
        let img = image.as_deref().and_then(|n| symbol(n));
        let _: () = msg_send![item, setCollapsedRepresentationLabel: &*s(label)];
        let _: () = msg_send![item, setCollapsedRepresentationImage: img.as_deref()];
    }

    // ── build ────────────────────────────────────────────────────
    struct Builder<'a> {
        mtm: MainThreadMarker,
        delegate: &'a Delegate,
        items: HashMap<String, Retained<NSTouchBarItem>>,
        scrubbers: HashMap<String, ScrubberState>,
    }

    unsafe fn build_bar(b: &mut Builder, specs: &[Spec]) -> Retained<NSTouchBar> {
        let mut idents: Vec<Retained<NSString>> = Vec::new();
        let mut templates: Vec<Retained<NSTouchBarItem>> = Vec::new();

        for spec in specs {
            if let Spec::Space = spec { idents.push(s(FLEX)); continue; }
            let (id, item) = make_item(b, spec);
            // duplicate ids would raise an NSException; skip defensively
            if b.items.contains_key(&id) { eprintln!("[touchbar] duplicate id '{id}' skipped"); continue; }
            idents.push(s(&id));
            templates.push(item.clone());
            b.items.insert(id, item);
        }

        let bar: Retained<NSTouchBar> = msg_send![NSTouchBar::class(), new];
        let ident_arr = NSArray::from_retained_slice(&idents);
        let set = NSSet::from_retained_slice(&templates);
        let _: () = msg_send![&*bar, setTemplateItems: &*set];
        let _: () = msg_send![&*bar, setDefaultItemIdentifiers: &*ident_arr];
        bar
    }

    unsafe fn make_item(b: &mut Builder, spec: &Spec) -> (String, Retained<NSTouchBarItem>) {
        let mtm = b.mtm;
        match spec {
            Spec::Button { id, label, image, active, enabled } => {
                let item: Retained<NSButtonTouchBarItem> = msg_send![mtm.alloc::<NSButtonTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setTarget: b.delegate];
                let _: () = msg_send![&*item, setAction: sel!(tbAction:)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(if label.is_empty() { id } else { label })];
                apply_button(&item, label, image, *active, *enabled);
                (id.clone(), Retained::into_super(item))
            }
            Spec::Picker { id, label, options, selected, collapsed, enabled } => {
                let labels: Vec<_> = options.iter().map(|o| s(o)).collect();
                let arr = NSArray::from_retained_slice(&labels);
                let item: Retained<NSPickerTouchBarItem> = msg_send![
                    NSPickerTouchBarItem::class(),
                    pickerTouchBarItemWithIdentifier: &*s(id), labels: &*arr,
                    selectionMode: 0isize,                         // SelectOne
                    target: b.delegate, action: sel!(tbAction:)
                ];
                // 1 = expanded (segmented), 2 = collapsed (single button that opens the options)
                let _: () = msg_send![&*item, setControlRepresentation: if *collapsed { 2isize } else { 1isize }];
                let _: () = msg_send![&*item, setSelectedIndex: *selected as isize];
                let _: () = msg_send![&*item, setCollapsedRepresentationLabel: &*s(label)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(label)];
                let _: () = msg_send![&*item, setEnabled: *enabled];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Slider { id, label, min, max, value, width } => {
                let item: Retained<NSSliderTouchBarItem> = msg_send![mtm.alloc::<NSSliderTouchBarItem>(), initWithIdentifier: &*s(id)];
                let slider: Retained<NSObject> = msg_send![&*item, slider];
                let _: () = msg_send![&*slider, setMinValue: *min];
                let _: () = msg_send![&*slider, setMaxValue: *max];
                let _: () = msg_send![&*slider, setDoubleValue: *value];
                let _: () = msg_send![&*item, setLabel: &*s(label)];
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(label)];
                let _: () = msg_send![&*item, setTarget: b.delegate];
                let _: () = msg_send![&*item, setAction: sel!(tbAction:)];
                pin_width(&slider, width.unwrap_or(220.0));
                (id.clone(), Retained::into_super(item))
            }
            Spec::Scrubber { id, colors, selected, width } => {
                let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(400.0, 30.0));
                let scrubber: Retained<NSScrubber> = msg_send![mtm.alloc::<NSScrubber>(), initWithFrame: rect];
                let layout: Retained<NSObject> = msg_send![NSScrubberFlowLayout::class(), new];
                let _: () = msg_send![&*layout, setItemSize: NSSize::new(28.0, 30.0)];
                let _: () = msg_send![&*layout, setItemSpacing: 2.0f64];
                let _: () = msg_send![&*scrubber, setScrubberLayout: &*layout];
                let _: () = msg_send![&*scrubber, setMode: 1isize];               // NSScrubberModeFree
                let _: () = msg_send![&*scrubber, setShowsAdditionalContentIndicators: true];
                let _: () = msg_send![&*scrubber, registerClass: NSScrubberItemView::class(), forItemIdentifier: &*s("sw")];
                let _: () = msg_send![&*scrubber, setIdentifier: &*s(id)];
                let _: () = msg_send![&*scrubber, setDataSource: b.delegate];
                let _: () = msg_send![&*scrubber, setDelegate: b.delegate];
                pin_width(&scrubber, width.unwrap_or(420.0));

                b.scrubbers.insert(id.clone(), ScrubberState {
                    view: scrubber.clone(),
                    colors: colors.iter().map(|c| parse_hex(c)).collect(),
                    selected: *selected as isize,
                });
                let item: Retained<NSCustomTouchBarItem> = msg_send![mtm.alloc::<NSCustomTouchBarItem>(), initWithIdentifier: &*s(id)];
                let _: () = msg_send![&*item, setView: &*scrubber];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Popover { id, label, image, items } => {
                let child = build_bar(b, items);
                let item: Retained<NSPopoverTouchBarItem> = msg_send![mtm.alloc::<NSPopoverTouchBarItem>(), initWithIdentifier: &*s(id)];
                apply_popover_label(&item, label, image);
                let _: () = msg_send![&*item, setPopoverTouchBar: &*child];
                let _: () = msg_send![&*item, setShowsCloseButton: true];   // Apple's own "back" affordance
                let _: () = msg_send![&*item, setCustomizationLabel: &*s(label)];
                (id.clone(), Retained::into_super(item))
            }
            Spec::Space => unreachable!(),
        }
    }

    // ── public entry points (main thread) ────────────────────────
    pub fn apply(app: AppHandle<Wry>, window_ptr: usize, specs: Vec<Spec>) {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let delegate = STATE.with(|st| st.borrow().delegate.clone()).unwrap_or_else(|| {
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
            let mut b = Builder { mtm, delegate: &delegate, items: HashMap::new(), scrubbers: HashMap::new() };
            let bar = build_bar(&mut b, &specs);
            let _: () = msg_send![window, setTouchBar: &*bar];
            Some((bar, b.items, b.scrubbers))
        }));

        match result {
            Ok(Some((bar, items, scrubbers))) => {
                STATE.with(|st| {
                    let mut st = st.borrow_mut();
                    st.bar = Some(bar); st.items = items; st.scrubbers = scrubbers;
                });
                reload_scrubbers();
            }
            Ok(None) => STATE.with(|st| { let mut st = st.borrow_mut(); st.bar = None; st.items.clear(); st.scrubbers.clear(); }),
            Err(e) => eprintln!("[touchbar] AppKit exception while building bar: {e:?}"),
        }
    }

    fn reload_scrubbers() {
        let views: Vec<Retained<NSScrubber>> =
            STATE.with(|st| st.borrow().scrubbers.values().map(|v| v.view.clone()).collect());
        for v in views { unsafe { let _: () = msg_send![&*v, reloadData]; } }
    }

    /// In-place update of dynamic properties; never rebuilds, so open popovers and drags survive.
    pub fn update(specs: Vec<Spec>) {
        let items = STATE.with(|st| st.borrow().items.clone());
        let r = objc2::exception::catch(AssertUnwindSafe(|| unsafe { update_specs(&items, &specs) }));
        if let Err(e) = r { eprintln!("[touchbar] AppKit exception during update: {e:?}"); }
    }

    unsafe fn update_specs(items: &HashMap<String, Retained<NSTouchBarItem>>, specs: &[Spec]) {
        for spec in specs {
            match spec {
                Spec::Button { id, label, image, active, enabled } => {
                    if let Some(i) = items.get(id) { apply_button(i, label, image, *active, *enabled); }
                }
                Spec::Picker { id, label, selected, enabled, .. } => {
                    if let Some(i) = items.get(id) {
                        let _: () = msg_send![&**i, setSelectedIndex: *selected as isize];
                        let _: () = msg_send![&**i, setCollapsedRepresentationLabel: &*s(label)];
                        let _: () = msg_send![&**i, setEnabled: *enabled];
                    }
                }
                Spec::Slider { id, label, value, .. } => {
                    if let Some(i) = items.get(id) {
                        let slider: Retained<NSObject> = msg_send![&**i, slider];
                        let _: () = msg_send![&*slider, setDoubleValue: *value];
                        let _: () = msg_send![&**i, setLabel: &*s(label)];
                    }
                }
                Spec::Scrubber { id, colors, selected, .. } => {
                    let view = STATE.with(|st| {
                        let mut st = st.borrow_mut();
                        st.scrubbers.get_mut(id).map(|e| {
                            e.colors = colors.iter().map(|c| parse_hex(c)).collect();
                            e.selected = *selected as isize;
                            e.view.clone()
                        })
                    });
                    if let Some(v) = view {
                        let _: () = msg_send![&*v, reloadData];
                        let _: () = msg_send![&*v, setSelectedIndex: *selected as isize];
                    }
                }
                Spec::Popover { id, label, image, items: children } => {
                    if let Some(i) = items.get(id) { apply_popover_label(i, label, image); }
                    update_specs(items, children);
                }
                Spec::Space => {}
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
        app.run_on_main_thread(move || mac::apply(a, ptr, items)).map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    { let _ = (app, window, items); }
    Ok(())
}

#[tauri::command]
pub fn touchbar_update(app: AppHandle, items: Vec<Spec>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || mac::update(items)).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    { let _ = (app, items); }
    Ok(())
}

#[tauri::command]
pub fn touchbar_available() -> bool { cfg!(target_os = "macos") }