//! src-tauri/src/ambience/modes/adaptive.rs
//! adaptive effect: intelligently drive an existing mode

use std::collections::BTreeMap;

use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::intention::VisualIntention;
use crate::ambience::mapping::{mod_value, PARAM_MODS};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};
use crate::ambience::modes;
use crate::ambience::palette::doc::PaletteDoc;
use crate::audio::AudioFeatures;

pub const ID: &str = "adaptive";

pub const TARGETS: &[&str] = &[
    "solid",
    "flowing",
    "solar",
    "aurora",
    "breathing",
    "starfield",
    "ripples",
    "rainfall",
    "spiral",
    "life",
    "reaction-diffusion",
    "song",
    "generated",
];

pub struct Adaptive {
    target_mode: String,
    inner: Box<dyn AmbienceMode>,
    base_params: BTreeMap<String, ParamValue>,
    prev_frame: Option<Frame>,
    fade_from: Option<Frame>,
    fade_start_s: f64,
    drift_cells: f32,
    last_elapsed_s: Option<f64>,
}

impl Default for Adaptive {
    fn default() -> Self {
        Self {
            target_mode: "flowing".to_string(),
            inner: modes::create("flowing").expect("flowing is registered"),
            base_params: BTreeMap::new(),
            prev_frame: None,
            fade_from: None,
            fade_start_s: 0.0,
            drift_cells: 0.0,
            last_elapsed_s: None,
        }
    }
}

impl Adaptive {
    fn switch_inner(&mut self, id: &str, elapsed_s: f64) {
        let Some(mut next) = modes::create(id) else {
            return;
        };
        let schema = next.schema();
        for (k, v) in &self.base_params {
            if schema.iter().any(|s| s.key == k.as_str()) {
                let _ = next.set_param(k, v.clone());
            }
        }
        self.inner = next;
        self.target_mode = id.to_string();
        self.fade_from = self.prev_frame.clone();
        self.fade_start_s = elapsed_s;
    }

    fn render_inner(
        &mut self,
        ctx: &RenderCtx,
        audio: &AudioFeatures,
        out: &mut Frame,
    ) -> Result<(), String> {
        let intention = ctx.intention.clone();
        if let Some(i) = &intention {
            if i.active && !i.selected_mode.is_empty() && i.selected_mode != self.inner.id() {
                self.switch_inner(&i.selected_mode.clone(), ctx.elapsed_s);
            }
        }

        let mut restore: Vec<(String, ParamValue)> = Vec::new();
        if let Some(i) = &intention {
            if i.active {
                let inner_id = self.inner.id().to_string();
                for spec in self.inner.schema() {
                    let Some(base) = self
                        .base_params
                        .get(spec.key)
                        .cloned()
                        .or_else(|| self.inner.param(spec.key))
                    else {
                        continue;
                    };
                    let ParamValue::Number(base_n) = base else {
                        continue;
                    };
                    let mut effective: Option<f32> = None;
                    if spec.key == "brightness" {
                        effective = Some(base_n * i.brightness);
                    } else {
                        for m in PARAM_MODS
                            .iter()
                            .filter(|m| m.mode == inner_id && m.param == spec.key)
                        {
                            effective = Some(mod_value(m, base_n, i));
                        }
                    }
                    if let Some(eff) = effective {
                        let eff = eff.clamp(f32::MIN, f32::MAX);
                        if (eff - base_n).abs() > 1e-9
                            && self
                                .inner
                                .set_param(spec.key, ParamValue::Number(eff))
                                .is_ok()
                        {
                            restore.push((spec.key.to_string(), ParamValue::Number(base_n)));
                        }
                    }
                }
            }
        }

        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            self.inner.render_audio(ctx, audio, out)
        }))
        .unwrap_or_else(|_| Err("inner effect panicked during render".to_string()));

        for (k, v) in restore {
            let _ = self.inner.set_param(&k, v);
        }
        result
    }

    fn post_process(&mut self, ctx: &RenderCtx, out: &mut Frame, i: &VisualIntention) {
        let dt = match self.last_elapsed_s {
            Some(prev) if ctx.elapsed_s > prev => (ctx.elapsed_s - prev).clamp(0.0, 0.1) as f32,
            _ => 1.0 / 60.0,
        };
        self.last_elapsed_s = Some(ctx.elapsed_s);
        let (w, h) = (out.width, out.height);
        if w == 0 || h == 0 {
            return;
        }

        // spatial spread: resample around the centre
        if (i.spatial_spread - 1.0).abs() > 0.01 && i.spatial_spread > 0.01 {
            let src = out.clone();
            let cx = (w as f32 - 1.0) / 2.0;
            let cy = (h as f32 - 1.0) / 2.0;
            for y in 0..h {
                for x in 0..w {
                    let sx = (cx + (x as f32 - cx) / i.spatial_spread)
                        .round()
                        .clamp(0.0, (w - 1) as f32) as usize;
                    let sy = (cy + (y as f32 - cy) / i.spatial_spread)
                        .round()
                        .clamp(0.0, (h - 1) as f32) as usize;
                    out.set(x, y, src.get(sx, sy));
                }
            }
        }

        // movement direction/speed: continuous wrapped drift
        self.drift_cells += i.movement_direction * i.movement_speed * dt * 2.0;
        let roll = self.drift_cells.round() as i64;
        if roll != 0 && (w as i64) > 0 {
            let src = out.clone();
            let shift = roll.rem_euclid(w as i64) as usize;
            for y in 0..h {
                for x in 0..w {
                    out.set(x, y, src.get((x + w - shift) % w, y));
                }
            }
        }

        // repetition: blend toward mirrored copies
        if i.repetition > 0.01 {
            let src = out.clone();
            let amount_x = (i.repetition * 0.6).clamp(0.0, 0.6);
            let amount_y = if i.repetition > 0.66 { 0.3 } else { 0.0 };
            for y in 0..h {
                for x in 0..w {
                    let mut c = src.get(x, y);
                    let mx = src.get(w - 1 - x, y);
                    c = Rgba::lerp(c, mx, amount_x);
                    if amount_y > 0.0 {
                        let my = src.get(w - 1 - x, h - 1 - y);
                        c = Rgba::lerp(c, my, amount_y);
                    }
                    out.set(x, y, c);
                }
            }
        }

        // palette shift/saturation + brightness/intensity
        let shift = i.palette_shift;
        for p in out.pixels_mut() {
            let mut c = hue_rotate(*p, shift);
            if (i.palette_saturation - 1.0).abs() > 0.001 {
                let lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
                c.r = (lum + (c.r - lum) * i.palette_saturation).clamp(0.0, 1.0);
                c.g = (lum + (c.g - lum) * i.palette_saturation).clamp(0.0, 1.0);
                c.b = (lum + (c.b - lum) * i.palette_saturation).clamp(0.0, 1.0);
            }
            let adj = |v: f32| {
                ((v.clamp(0.0, 1.0) * i.brightness).clamp(0.0, 1.0)).powf(i.intensity.max(0.05))
            };
            p.r = adj(c.r);
            p.g = adj(c.g);
            p.b = adj(c.b);
            p.a = c.a;
        }

        // effect-switch cross-fade (duration from transition rate)
        if let Some(from) = &self.fade_from {
            if from.width == w && from.height == h {
                let dur = (2.0 - i.transition_rate.clamp(0.0, 1.0) * 1.75).max(0.05) as f64;
                let progress = ((ctx.elapsed_s - self.fade_start_s) / dur).clamp(0.0, 1.0) as f32;
                if progress >= 1.0 {
                    self.fade_from = None;
                } else {
                    let ease = progress * progress * (3.0 - 2.0 * progress);
                    for (dst, old) in out.pixels_mut().iter_mut().zip(from.pixels()) {
                        *dst = Rgba::lerp(*old, *dst, ease);
                    }
                }
            } else {
                self.fade_from = None;
            }
        }

        // temporal variation: keep a decaying ghost of the last frame
        if i.temporal_variation > 0.01 {
            if let Some(prev) = &self.prev_frame {
                if prev.width == w && prev.height == h {
                    let keep = i.temporal_variation * 0.85;
                    for (dst, old) in out.pixels_mut().iter_mut().zip(prev.pixels()) {
                        dst.r = dst.r.max(old.r * keep);
                        dst.g = dst.g.max(old.g * keep);
                        dst.b = dst.b.max(old.b * keep);
                    }
                }
            }
        }

        self.prev_frame = Some(out.clone());
    }
}

/// hue rotation in YIQ space (luminance-preserving)
fn hue_rotate(c: Rgba, degrees: f32) -> Rgba {
    if !degrees.is_finite() || degrees.abs() < 0.01 {
        return c;
    }
    let a = degrees.to_radians();
    let (cos, sin) = (a.cos(), a.sin());
    let y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    let iq = 0.596 * c.r - 0.274 * c.g - 0.322 * c.b;
    let q = 0.211 * c.r - 0.523 * c.g + 0.312 * c.b;
    let i2 = iq * cos - q * sin;
    let q2 = iq * sin + q * cos;
    Rgba::new(
        (y + 0.956 * i2 + 0.619 * q2).clamp(0.0, 1.0),
        (y - 0.272 * i2 - 0.647 * q2).clamp(0.0, 1.0),
        (y - 1.106 * i2 - 1.377 * q2).clamp(0.0, 1.0),
        c.a,
    )
}

impl AmbienceMode for Adaptive {
    fn id(&self) -> &'static str {
        ID
    }
    fn label(&self) -> &'static str {
        "Adaptive"
    }
    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }
    fn version(&self) -> u32 {
        1
    }

    fn schema(&self) -> Vec<ParamSpec> {
        let mut schema = vec![ParamSpec {
            key: "engine_mode",
            label: "Effect",
            kind: crate::ambience::mode::ParamKind::Choice { options: TARGETS },
            default: ParamValue::Choice(self.inner.id().to_string()),
            hint: "The existing Aerolux effect this layer runs. Mapping can select a different effect while it is active.",
        }];
        schema.extend(self.inner.schema());
        schema
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        if key == "engine_mode" {
            return Some(ParamValue::Choice(self.target_mode.clone()));
        }
        self.base_params
            .get(key)
            .cloned()
            .or_else(|| self.inner.param(key))
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        if key == "engine_mode" {
            let ParamValue::Choice(s) = value else {
                return Err("engine_mode must be a choice".to_string());
            };
            if !TARGETS.contains(&s.as_str()) {
                return Err(format!("unknown effect '{s}'"));
            }
            if s != self.target_mode {
                let keep = modes::create(&s).map(|m| m.schema()).unwrap_or_default();
                self.base_params
                    .retain(|k, _| keep.iter().any(|sp| sp.key == k.as_str()));
                self.switch_inner(&s, self.last_elapsed_s.unwrap_or(0.0));
            }
            return Ok(());
        }
        let valid = validate_for_key(&self.inner.schema(), key, &value)?;
        self.inner.set_param(key, valid.clone())?;
        self.base_params.insert(key.to_string(), valid);
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        self.render_audio(ctx, &AudioFeatures::default(), out)
    }

    fn render_audio(
        &mut self,
        ctx: &RenderCtx,
        audio: &AudioFeatures,
        out: &mut Frame,
    ) -> Result<(), String> {
        self.render_inner(ctx, audio, out)?;
        if let Some(i) = &ctx.intention {
            if i.active {
                let i = i.clone();
                self.post_process(ctx, out, &i);
            }
        }
        self.prev_frame = Some(out.clone());
        Ok(())
    }

    fn palette_doc(&self) -> Option<PaletteDoc> {
        self.inner.palette_doc()
    }

    fn set_palette_doc(&mut self, doc: PaletteDoc) -> Result<(), String> {
        self.inner.set_palette_doc(doc)
    }

    fn day_strip(&self, utc_midnight: f64, samples: usize) -> Option<Vec<[u8; 3]>> {
        self.inner.day_strip(utc_midnight, samples)
    }
}
