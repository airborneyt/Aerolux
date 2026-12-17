// src-tauri/src/vlp_wgpu.rs
// ============================================================================
// VirtualLP renderer | rust wgpu (offscreen) implementation
//
// frames are rendered in batches
// ============================================================================

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

// layout constants
pub const GAP: f32 = 2.5;
pub const FRAME_RATIO: f32 = 0.055;

// fallback to 2d if the GPU is wedged or the readback takes too long
const READBACK_TIMEOUT: Duration = Duration::from_secs(10);

// launchpad grid

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cell {
    pub x: f32,
    pub y: f32,
    /// Preview SysEx pad number (0..=127 here; -1 would mean "unlit/virtual").
    pub sysex_pad: i32,
}

// 109-cell launchpad layout
pub fn build_launchpad_grid() -> Vec<Cell> {
    let mut cells = Vec::with_capacity(109);

    // main 8×8: sysexPad = y*10 + x with 1-indexed x,y
    for y in 1..=8 {
        for x in 1..=8 {
            cells.push(Cell {
                x: x as f32,
                y: y as f32,
                sysex_pad: y * 10 + x,
            });
        }
    }
    // top row (y = 9), x = 1..8 → left→right
    for (i, pad) in [91, 92, 93, 94, 95, 96, 97, 98].iter().enumerate() {
        cells.push(Cell {
            x: (i + 1) as f32,
            y: 9.0,
            sysex_pad: *pad,
        });
    }
    // right column (x = 9), y = 1..8 → bottom→top
    for (i, pad) in [19, 29, 39, 49, 59, 69, 79, 89].iter().enumerate() {
        cells.push(Cell {
            x: 9.0,
            y: (i + 1) as f32,
            sysex_pad: *pad,
        });
    }
    // left column (x = 0), y = 1..8 → bottom→top
    for (i, pad) in [10, 20, 30, 40, 50, 60, 70, 80].iter().enumerate() {
        cells.push(Cell {
            x: 0.0,
            y: (i + 1) as f32,
            sysex_pad: *pad,
        });
    }
    // bottom rows: y = 0 then y = -1, x = 1..8 → left→right
    for pad in 1..=8 {
        cells.push(Cell {
            x: pad as f32,
            y: 0.0,
            sysex_pad: pad,
        });
    }
    for pad in 101..=108 {
        cells.push(Cell {
            x: (pad - 100) as f32,
            y: -1.0,
            sysex_pad: pad,
        });
    }

    // corners: BL / BR virtual placeholders (sysex 0 and 9, as in JS)
    cells.push(Cell {
        x: 0.0,
        y: 0.0,
        sysex_pad: 0,
    }); // BL
    cells.push(Cell {
        x: 9.0,
        y: 0.0,
        sysex_pad: 9,
    }); // BR
        // top-right: logo light
    cells.push(Cell {
        x: 9.0,
        y: 9.0,
        sysex_pad: 99,
    });
    // top-left: setup button
    cells.push(Cell {
        x: 0.0,
        y: 9.0,
        sysex_pad: 90,
    });
    // mode light: its own position (4.5, -1), preview pad 100
    cells.push(Cell {
        x: 4.5,
        y: -1.0,
        sysex_pad: 100,
    });

    cells
}

// geometry

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub px: f32,
    pub py: f32,
    pub pw: f32,
    pub ph: f32,
}

pub fn layout_metrics(sz: f32) -> (f32, f32, f32, f32) {
    // (frame, padW, modeH, modeW); padH == padW in the JS original
    let frame = sz * FRAME_RATIO;
    let face = sz - frame * 2.0;
    let pad = (face - 11.0 * GAP) / 10.0;
    let mode_h = (sz * 0.035).max(3.0);
    let mode_w = pad * 0.48;
    (frame, pad, mode_h, mode_w)
}

pub fn cell_to_pixel(cell: &Cell, sz: f32) -> Rect {
    let (frame, pad, mode_h, mode_w) = layout_metrics(sz);

    if cell.y == -1.0 {
        // mode-light rect in the bottom-edge notch. applies to every
        // y == -1 cell (bottom row 2 *and* the mode cell)
        return Rect {
            px: (sz - mode_w) / 2.0,
            py: sz - mode_h,
            pw: mode_w,
            ph: mode_h,
        };
    }

    let disp_row = 9.0 - cell.y;
    let disp_col = cell.x;
    let (mut pw, mut ph) = (pad, pad);
    // four corner controls: same outlined style, smaller scale
    if (cell.x == 0.0 || cell.x == 9.0) && (cell.y == 0.0 || cell.y == 9.0) {
        pw *= 0.68;
        ph *= 0.68;
    }
    Rect {
        px: frame + GAP + disp_col * (pad + GAP) + (pad - pw) / 2.0,
        py: frame + GAP + disp_row * (pad + GAP) + (pad - ph) / 2.0,
        pw,
        ph,
    }
}

/// inward-facing central corner of the four centre pads:
/// 1 TL, 2 TR, 3 BL, 4 BR; 0 = none.
pub fn center_bevel_for(cell: &Cell) -> f32 {
    if cell.x == 5.0 && cell.y == 5.0 {
        3.0
    } else if cell.x == 5.0 && cell.y == 4.0 {
        1.0
    } else if cell.x == 4.0 && cell.y == 4.0 {
        2.0
    } else if cell.x == 4.0 && cell.y == 5.0 {
        4.0
    } else {
        0.0
    }
}

// shaders

const SHADER_WGSL: &str = r#"
struct Uniforms {
    resolution: vec2<f32>,   // canvas CSS size in px
    off_brightness: f32,
    _pad: f32,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
// one vec4 per SysEx pad (128 entries), values normalised 0..1 in rust
@group(0) @binding(1) var<storage, read> u_colours: array<vec4<f32>>;

struct VsIn {
    @location(0) rect: vec4<f32>,        // x, y, w, h (CSS px, top-left origin)
    @location(1) col_idx: f32,           // SysEx pad 0..127; -1 = unlit/virtual
    @location(2) pressed: f32,           // 0..1 (1 = held, then decaying)
    @location(3) center_bevel: f32,      // 1 TL, 2 TR, 3 BL, 4 BR
};

struct VsOut {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) @interpolate(flat) col_idx: f32,
    @location(2) @interpolate(flat) pressed: f32,
    @location(3) @interpolate(flat) center_bevel: f32,
};

@vertex
fn vs(input: VsIn, @builtin(vertex_index) vertex_index: u32) -> VsOut {
    // unit quad corners in triangle-strip order: (0,0) (1,0) (0,1) (1,1)
    let q = vec2<f32>(f32(vertex_index & 1u), f32((vertex_index >> 1u) & 1u));
    let pos = input.rect.xy + q * input.rect.zw;

    // clip space (y-flip: CSS y=0 is top, clip y=0 is bottom)
    var clip = (pos / u.resolution) * 2.0 - 1.0;
    clip.y = -clip.y;

    var out: VsOut;
    out.position = vec4<f32>(clip, 0.0, 1.0);
    out.uv = q;
    out.col_idx = input.col_idx;
    out.pressed = input.pressed;
    out.center_bevel = input.center_bevel;
    return out;
}

struct FsIn {
    @location(0) uv: vec2<f32>,
    @location(1) @interpolate(flat) col_idx: f32,
    @location(2) @interpolate(flat) pressed: f32,
    @location(3) @interpolate(flat) center_bevel: f32,
};

@fragment
fn fs(input: FsIn) -> @location(0) vec4<f32> {
    let uv = input.uv;
    let col_idx = input.col_idx;
    let pressed = input.pressed;
    let center_bevel = input.center_bevel;
    let bg = vec3<f32>(0.58 * u.off_brightness);
    var col = bg;
    var lit = false;

    if (col_idx >= 0.0) {
        let idx = i32(col_idx);
        let raw = u_colours[idx].rgb;
        lit = dot(raw, vec3<f32>(1.0)) > 0.001;
        col = select(bg, raw, lit);
    }

    // fine bevel line: engraved outline of the hardware keys.
    let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    if (edge < 0.035) {
        col = mix(col, select(bg * 0.72, vec3<f32>(0.075), lit), 0.72);
    }

    // chamfer the inward-facing corner of each of the four central pads.
    var alpha = 1.0;
    if (center_bevel > 0.5) {
        var corner = uv;
        if (center_bevel > 1.5 && center_bevel < 2.5) { corner = vec2<f32>(1.0 - uv.x, uv.y); }
        else if (center_bevel > 2.5 && center_bevel < 3.5) { corner = vec2<f32>(uv.x, 1.0 - uv.y); }
        else if (center_bevel > 3.5) { corner = vec2<f32>(1.0 - uv.x, 1.0 - uv.y); }

        let diagonal = corner.x + corner.y;
        if (diagonal < 0.19) {
            alpha = 0.0;
        } else {
            let ridge = 1.0 - smoothstep(0.012, 0.032, abs(diagonal - 0.19));
            let bevel_light = select(min(bg + vec3<f32>(0.12), vec3<f32>(0.85)),
                                     vec3<f32>(0.30), lit);
            col = mix(col, bevel_light, ridge * 0.6);
        }
    }

    // pressed: immediate white flash while held, decaying after release
    col = mix(col, vec3<f32>(1.0), pressed * 0.94);

    return vec4<f32>(col, alpha);
}
"#;

const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const STRIDE: u64 = 28; // vec4 rect + f32 colIdx + f32 pressed + f32 bevel
const MSAA_SAMPLES: u32 = 4;

// gpu renderer

#[derive(Clone)]
pub struct Renderer {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::RenderPipeline,
    bind_group_layout: wgpu::BindGroupLayout,
}

impl Renderer {
    pub fn new() -> Result<Self, String> {
        let mut instance_desc = wgpu::InstanceDescriptor::new_without_display_handle();
        instance_desc.backends = wgpu::Backends::PRIMARY;
        let instance = wgpu::Instance::new(instance_desc);
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: None,
            force_fallback_adapter: false,
            apply_limit_buckets: false,
        }))
        .map_err(|e| format!("wgpu: no adapter available: {e}"))?;

        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("aerolux-virtual-lp"),
            required_features: wgpu::Features::empty(),
            required_limits: adapter.limits(),
            ..Default::default()
        }))
        .map_err(|e| format!("wgpu: request_device failed: {e}"))?;

        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("vlp-shader"),
            source: wgpu::ShaderSource::Wgsl(SHADER_WGSL.into()),
        });

        let bind_group_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("vlp-bind-group-layout"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: Some(wgpu::BufferSize::new(16).unwrap()),
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Storage { read_only: true },
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
            ],
        });

        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("vlp-pipeline-layout"),
            bind_group_layouts: &[Some(&bind_group_layout)],
            immediate_size: 0,
        });

        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("vlp-pipeline"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs"),
                compilation_options: wgpu::PipelineCompilationOptions::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: STRIDE,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &[
                        wgpu::VertexAttribute {
                            offset: 0,
                            shader_location: 0,
                            format: wgpu::VertexFormat::Float32x4,
                        },
                        wgpu::VertexAttribute {
                            offset: 16,
                            shader_location: 1,
                            format: wgpu::VertexFormat::Float32,
                        },
                        wgpu::VertexAttribute {
                            offset: 20,
                            shader_location: 2,
                            format: wgpu::VertexFormat::Float32,
                        },
                        wgpu::VertexAttribute {
                            offset: 24,
                            shader_location: 3,
                            format: wgpu::VertexFormat::Float32,
                        },
                    ],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs"),
                compilation_options: wgpu::PipelineCompilationOptions::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: FORMAT,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleStrip,
                strip_index_format: None,
                front_face: wgpu::FrontFace::Ccw,
                cull_mode: None,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: wgpu::MultisampleState {
                count: MSAA_SAMPLES,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            cache: None,
            multiview_mask: None,
        });

        Ok(Self {
            device,
            queue,
            pipeline,
            bind_group_layout,
        })
    }
}

/// per-VirtualLP-instance GPU resources. keyed by component instance id in
/// `VlpState`; disposed when the component unmounts
pub struct InstanceGpu {
    width: u32,
    height: u32,
    /// 4× MSAA render target
    msaa_target: wgpu::Texture,
    /// resolve target read back to the frontend
    target: wgpu::Texture,
    readback: wgpu::Buffer,
    uniform_buf: wgpu::Buffer,
    colour_buf: wgpu::Buffer,
    instance_buf: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    count: u32,
    pressed_scratch: HashMap<i32, f32>,
}

fn align256(x: u32) -> u32 {
    x.div_ceil(256) * 256
}

impl InstanceGpu {
    fn new(renderer: &Renderer, width: u32, height: u32, grid_len: usize) -> Self {
        let device = &renderer.device;
        let size = wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        };
        let msaa_target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("vlp-msaa-target"),
            size,
            mip_level_count: 1,
            sample_count: MSAA_SAMPLES,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("vlp-target"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vlp-readback"),
            size: (align256(width * 4) * height) as u64,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let uniform_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vlp-uniform"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let colour_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vlp-colours"),
            size: 128 * 16,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let instance_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vlp-instances"),
            size: (grid_len as u64) * STRIDE,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("vlp-bind-group"),
            layout: &renderer.bind_group_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform_buf.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: colour_buf.as_entire_binding(),
                },
            ],
        });
        Self {
            width,
            height,
            msaa_target,
            target,
            readback,
            uniform_buf,
            colour_buf,
            instance_buf,
            bind_group,
            count: grid_len as u32,
            pressed_scratch: HashMap::new(),
        }
    }
}

/// one frame of one VirtualLP instance
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameRequest {
    pub instance_id: String,
    pub size: f32,
    pub width: u32,
    pub height: u32,
    pub brightness: f32,
    pub colors: Vec<u8>,
    pub pressed: Vec<f32>,
}

impl FrameRequest {
    fn validate(&self) -> Result<(), String> {
        if !self.size.is_finite() || self.size <= 0.0 || self.size > 8192.0 {
            return Err(format!("vlp: invalid size {}", self.size));
        }
        if self.width == 0 || self.height == 0 || self.width > 4096 || self.height > 4096 {
            return Err(format!(
                "vlp: invalid frame dims {}x{} ({})",
                self.width, self.height, self.instance_id
            ));
        }
        if self.colors.len() % 4 != 0 {
            return Err("vlp: colors must be [pad,r,g,b] quadruples".into());
        }
        if self.pressed.len() % 2 != 0 {
            return Err("vlp: pressed must be [pad,intensity] pairs".into());
        }
        Ok(())
    }

    /// tightly-packed RGBA byte length of this frame's output
    fn byte_len(&self) -> usize {
        (self.width as usize) * (self.height as usize) * 4
    }
}

fn pack_f32s(out: &mut Vec<u8>, values: &[f32]) {
    for v in values {
        out.extend_from_slice(&v.to_le_bytes());
    }
}

/// upload one frame's uniforms/colours/instances and recreate the render
/// targets if the physical size changed
fn prepare_frame(renderer: &Renderer, inst: &mut InstanceGpu, grid: &[Cell], req: &FrameRequest) {
    let brightness = req.brightness.clamp(0.0, 1.0);

    // uniforms: resolution (CSS px), off-brightness
    let mut uniform = Vec::with_capacity(16);
    pack_f32s(&mut uniform, &[req.size, req.size, brightness, 0.0]);
    renderer.queue.write_buffer(&inst.uniform_buf, 0, &uniform);

    // colour table
    let mut table = vec![0f32; 128 * 4];
    for quad in req.colors.chunks_exact(4) {
        let pad = quad[0] as usize;
        if pad > 127 {
            continue;
        }
        table[pad * 4] = quad[1] as f32 / 63.0;
        table[pad * 4 + 1] = quad[2] as f32 / 63.0;
        table[pad * 4 + 2] = quad[3] as f32 / 63.0;
        table[pad * 4 + 3] = 1.0;
    }
    let mut colour_bytes = Vec::with_capacity(table.len() * 4);
    pack_f32s(&mut colour_bytes, &table);
    renderer
        .queue
        .write_buffer(&inst.colour_buf, 0, &colour_bytes);

    // pressed intensities by pad
    // in the instance's reused scratch map (cleared each frame)
    inst.pressed_scratch.clear();
    for pair in req.pressed.chunks_exact(2) {
        let pad = pair[0].trunc() as i32;
        inst.pressed_scratch.insert(pad, pair[1].clamp(0.0, 1.0));
    }

    // instance data: rect + colIdx + pressed + centerBevel per cell
    let mut instance_bytes = Vec::with_capacity(grid.len() * STRIDE as usize);
    for cell in grid {
        let r = cell_to_pixel(cell, req.size);
        let pressed_i = if cell.sysex_pad >= 0 {
            inst.pressed_scratch
                .get(&cell.sysex_pad)
                .copied()
                .unwrap_or(0.0)
        } else {
            0.0
        };
        pack_f32s(
            &mut instance_bytes,
            &[
                r.px,
                r.py,
                r.pw,
                r.ph,
                cell.sysex_pad as f32,
                pressed_i,
                center_bevel_for(cell),
            ],
        );
    }
    debug_assert_eq!(instance_bytes.len(), grid.len() * STRIDE as usize);
    renderer
        .queue
        .write_buffer(&inst.instance_buf, 0, &instance_bytes);

    // recreate render targets + readback if the physical size changed
    if inst.width != req.width || inst.height != req.height {
        let fresh = InstanceGpu::new(renderer, req.width, req.height, grid.len());
        inst.msaa_target = fresh.msaa_target;
        inst.target = fresh.target;
        inst.readback = fresh.readback;
        inst.width = fresh.width;
        inst.height = fresh.height;
    }
}

/// encode one frame's render pass (MSAA -> resolve) + copy-out
fn encode_frame(renderer: &Renderer, inst: &InstanceGpu, encoder: &mut wgpu::CommandEncoder) {
    let msaa_view = inst
        .msaa_target
        .create_view(&wgpu::TextureViewDescriptor::default());
    let target_view = inst
        .target
        .create_view(&wgpu::TextureViewDescriptor::default());
    {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("vlp-pass"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &msaa_view,
                resolve_target: Some(&target_view),
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
                depth_slice: None,
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_pipeline(&renderer.pipeline);
        pass.set_bind_group(0, &inst.bind_group, &[]);
        pass.set_vertex_buffer(0, inst.instance_buf.slice(..));
        pass.draw(0..4, 0..inst.count);
    }
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo {
            texture: &inst.target,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        wgpu::TexelCopyBufferInfo {
            buffer: &inst.readback,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(align256(inst.width * 4)),
                rows_per_image: Some(inst.height),
            },
        },
        wgpu::Extent3d {
            width: inst.width,
            height: inst.height,
            depth_or_array_layers: 1,
        },
    );
}

/// render a batch of frames with one submission and async readback
async fn render_frames_packed(
    renderer: &Renderer,
    instances: &mut HashMap<String, InstanceGpu>,
    disposed: &HashSet<String>,
    grid: &[Cell],
    frames: &[FrameRequest],
) -> Result<Vec<u8>, String> {
    for req in frames {
        req.validate()?;
    }
    if frames.is_empty() {
        return Ok(Vec::new());
    }

    let mut encoder = renderer
        .device
        .create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("vlp-encoder"),
        });

    let mut transients: Vec<Option<InstanceGpu>> = Vec::with_capacity(frames.len());
    let mut sources: Vec<(wgpu::Buffer, u32, u32)> = Vec::with_capacity(frames.len());

    for req in frames {
        if disposed.contains(&req.instance_id) {
            let mut t = InstanceGpu::new(renderer, req.width, req.height, grid.len());
            prepare_frame(renderer, &mut t, grid, req);
            encode_frame(renderer, &t, &mut encoder);
            sources.push((t.readback.clone(), t.width, t.height));
            transients.push(Some(t));
        } else {
            let grid_len = grid.len();
            let inst = instances
                .entry(req.instance_id.clone())
                .or_insert_with(|| InstanceGpu::new(renderer, req.width, req.height, grid_len));
            prepare_frame(renderer, inst, grid, req);
            encode_frame(renderer, inst, &mut encoder);
            sources.push((inst.readback.clone(), inst.width, inst.height));
            transients.push(None);
        }
    }
    renderer.queue.submit(Some(encoder.finish()));

    let mut receivers: Vec<
        Option<tokio::sync::oneshot::Receiver<Result<(), wgpu::BufferAsyncError>>>,
    > = Vec::with_capacity(sources.len());
    for (buffer, _, _) in &sources {
        let (tx, rx) = tokio::sync::oneshot::channel();
        buffer
            .slice(..)
            .map_async(wgpu::MapMode::Read, move |result| {
                let _ = tx.send(result);
            });
        receivers.push(Some(rx));
    }

    let mut results: Vec<Option<Result<(), wgpu::BufferAsyncError>>> =
        (0..receivers.len()).map(|_| None).collect();
    let mut remaining = receivers.len();
    let started = Instant::now();
    while remaining > 0 {
        if started.elapsed() > READBACK_TIMEOUT {
            return Err("vlp: readback timed out".into());
        }
        let _ = renderer.device.poll(wgpu::PollType::Poll);
        for (i, slot) in receivers.iter_mut().enumerate() {
            if let Some(rx) = slot {
                match rx.try_recv() {
                    Ok(result) => {
                        results[i] = Some(result);
                        *slot = None;
                        remaining -= 1;
                    }
                    Err(tokio::sync::oneshot::error::TryRecvError::Empty) => {}
                    Err(tokio::sync::oneshot::error::TryRecvError::Closed) => {
                        return Err("vlp: readback channel closed".into());
                    }
                }
            }
        }
        if remaining > 0 {
            tokio::task::yield_now().await;
        }
    }

    // unpack rows in frame order
    let total_bytes: usize = frames.iter().map(|f| f.byte_len()).sum();
    let mut out: Vec<u8> = Vec::with_capacity(total_bytes);
    for (i, (buffer, width, height)) in sources.iter().enumerate() {
        let result = results[i]
            .take()
            .ok_or_else(|| "vlp: readback channel closed".to_string())?;
        result.map_err(|e| format!("vlp: readback failed: {e:?}"))?;
        let bytes_per_row = align256(width * 4) as usize;
        let row_bytes = (*width * 4) as usize;
        {
            let slice = buffer.slice(..);
            let view = slice
                .get_mapped_range()
                .map_err(|e| format!("vlp: mapped range failed: {e:?}"))?;
            let data: &[u8] = &view;
            for y in 0..*height as usize {
                let start = y * bytes_per_row;
                out.extend_from_slice(&data[start..start + row_bytes]);
            }
        }
        buffer.unmap();
    }
    debug_assert_eq!(out.len(), total_bytes);
    drop(transients);
    Ok(out)
}

// render a batch of frames
#[cfg(test)]
pub async fn render_frames_with(
    renderer: &Renderer,
    instances: &mut HashMap<String, InstanceGpu>,
    disposed: &HashSet<String>,
    grid: &[Cell],
    frames: &[FrameRequest],
) -> Result<Vec<Vec<u8>>, String> {
    let packed = render_frames_packed(renderer, instances, disposed, grid, frames).await?;
    let mut out_frames: Vec<Vec<u8>> = Vec::with_capacity(frames.len());
    let mut offset = 0usize;
    for req in frames {
        let len = req.byte_len();
        out_frames.push(packed[offset..offset + len].to_vec());
        offset += len;
    }
    debug_assert_eq!(offset, packed.len());
    Ok(out_frames)
}

// tauri state + commands

// shared state
pub struct VlpState {
    inner: tokio::sync::Mutex<VlpInner>,
}

struct VlpInner {
    renderer: Option<Renderer>,
    instances: HashMap<String, InstanceGpu>,
    disposed: HashSet<String>,
    grid: Vec<Cell>,
}

impl VlpState {
    pub fn new() -> std::sync::Arc<Self> {
        std::sync::Arc::new(Self {
            inner: tokio::sync::Mutex::new(VlpInner {
                renderer: None,
                instances: HashMap::new(),
                disposed: HashSet::new(),
                grid: build_launchpad_grid(),
            }),
        })
    }

    // create the shared renderer ahead of the first VirtualLP render
    pub async fn warmup(&self) {
        {
            let guard = self.inner.lock().await;
            if guard.renderer.is_some() {
                return;
            }
        }
        if let Ok(Ok(renderer)) = tauri::async_runtime::spawn_blocking(Renderer::new).await {
            let mut guard = self.inner.lock().await;
            if guard.renderer.is_none() {
                guard.renderer = Some(renderer);
            }
        }
    }

    /// Render a batch, returning the frames' RGBA bytes concatenated in
    /// request order
    async fn render_frames(&self, frames: Vec<FrameRequest>) -> Result<Vec<u8>, String> {
        for req in &frames {
            req.validate()?;
        }
        if frames.is_empty() {
            return Ok(Vec::new());
        }
        let needs_renderer = self.inner.lock().await.renderer.is_none();
        if needs_renderer {
            let created = match tauri::async_runtime::spawn_blocking(Renderer::new).await {
                Ok(r) => r?,
                Err(_) => return Err("vlp: renderer init task failed".into()),
            };
            let mut guard = self.inner.lock().await;
            if guard.renderer.is_none() {
                guard.renderer = Some(created);
            }
        }
        let mut guard = self.inner.lock().await;
        let renderer = match guard.renderer.clone() {
            Some(r) => r,
            None => return Err("vlp: renderer unavailable".into()),
        };
        let grid = guard.grid.clone();
        let VlpInner {
            instances,
            disposed,
            ..
        } = &mut *guard;
        let packed = render_frames_packed(&renderer, instances, disposed, &grid, &frames).await?;
        debug_assert_eq!(
            packed.len(),
            frames.iter().map(|f| f.byte_len()).sum::<usize>()
        );
        Ok(packed)
    }

    async fn dispose(&self, instance_id: &str) {
        let mut guard = self.inner.lock().await;
        guard.instances.remove(instance_id);
        if guard.disposed.len() > 4096 {
            guard.disposed.clear();
        }
        guard.disposed.insert(instance_id.to_string());
    }
}

#[tauri::command]
pub async fn vlp_render_frames(
    state: tauri::State<'_, std::sync::Arc<VlpState>>,
    frames: Vec<FrameRequest>,
) -> Result<tauri::ipc::Response, String> {
    let state = state.inner().clone();
    let bytes = state.render_frames(frames).await?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn vlp_dispose(
    state: tauri::State<'_, std::sync::Arc<VlpState>>,
    instance_id: String,
) -> Result<(), String> {
    // Tauri requires async commands taking references to return Result.
    state.dispose(&instance_id).await;
    Ok(())
}
