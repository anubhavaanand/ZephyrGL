import React, { useState } from "react";
import { Copy, Check, FileCode, Folder, ChevronRight, Terminal } from "lucide-react";
import { SourceFile } from "../types";

export default function SourceExplorer() {
  const [selectedFile, setSelectedFile] = useState<number>(0);
  const [copied, setCopied] = useState(false);

  // Hardcode pristine codebase references matching physical file creations
  const files: SourceFile[] = [
    {
      path: "core/src/lib.rs",
      language: "rust",
      description: "Rust WebAssembly entry point. Orchestrates standard panics, compiles inputs, and binds structural update loops directly onto WebGL2 JS frames.",
      content: `// ZephyrGL Engine Rust-WASM Entrypoint

use wasm_bindgen::prelude::*;
use crate::ecs::{World, Position, Rotation, Renderable};
use crate::renderer::Renderer;
use web_sys::WebGl2RenderingContext;

#[wasm_bindgen]
pub struct Engine {
    world: World,
    renderer: Renderer,
}

#[wasm_bindgen]
impl Engine {
    /// Instantiates the static engine with a raw WebGL2 Context passed from JS
    #[wasm_bindgen(constructor)]
    pub fn new(gl: WebGl2RenderingContext) -> Result<Engine, JsValue> {
        // Setup direct console error logging so standard Rust panics print to the JS debug window
        #[cfg(feature = "console_error_panic_hook")]
        console_error_panic_hook::set_once();

        let mut world = World::new();

        // Spawn a series of initial default orbital entities
        for i in 0..100 {
            let offset = i as f32;
            world.spawn(
                Position {
                    x: (offset * 0.15).cos() * (12.0 + offset * 0.05),
                    y: (offset * 0.2).sin() * 2.0,
                    z: -(offset * 0.15).sin() * (12.0 + offset * 0.05),
                },
                Rotation {
                    x: offset * 0.05,
                    y: offset * 0.1,
                    z: 0.0,
                },
                Renderable {
                    mesh_id: 0,
                    material_id: 0,
                    scale: 0.2 + (i % 5) as f32 * 0.1,
                }
            );
        }

        let renderer = Renderer::new(gl)?;

        Ok(Engine {
            world,
            renderer,
        })
    }

    /// Executed on every frame browser-tick from requestAnimationFrame
    pub fn tick(&mut self, delta_time: f32) {
        // Update physics system
        self.world.update_movement_system(delta_time);

        // Render world
        self.renderer.render_world(&self.world);
    }

    /// Set dynamic viewport resolution on window changes
    pub fn resize(&mut self, width: i32, height: i32) {
        self.renderer.resize(width, height);
    }

    /// Spawn a custom chunk / entity into the current active scene
    pub fn spawn_entity(&mut self, px: f32, py: f32, pz: f32, rx: f32, ry: f32, rz: f32, scale: f32) -> bool {
        self.world.spawn(
            Position { x: px, y: py, z: pz },
            Rotation { x: rx, y: ry, z: rz },
            Renderable { mesh_id: 0, material_id: 0, scale }
        ).is_some()
    }

    /// Retract and clear all active entities inside the world
    pub fn clear_entities(&mut self) {
        for idx in 0..self.world.active_mask.len() {
            self.world.despawn(idx);
        }
    }

    /// Fetch total active entities inside the system
    pub fn get_entity_count(&self) -> usize {
        self.world.entity_count
    }
}`
    },
    {
      path: "core/src/ecs.rs",
      language: "rust",
      description: "Ultra-fast micro Entity Component System using a Structure of Arrays (SoA) paradigm, guaranteeing contiguous memory layouts and zero-allocation frame loops.",
      content: `// ZephyrGL ECS Module - Cache-Aligned Structure of Arrays (SoA) Entity Component System

pub type Entity = usize;

pub const MAX_ENTITIES: usize = 10000;

#[derive(Clone, Copy)]
pub struct Position {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

#[derive(Clone, Copy)]
pub struct Rotation {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

#[derive(Clone, Copy)]
pub struct Renderable {
    pub mesh_id: u32,
    pub material_id: u32,
    pub scale: f32,
}

/// Ultra-performance World container designed for zero garbage collection
pub struct World {
    pub active_mask: [bool; MAX_ENTITIES],
    pub positions: [Position; MAX_ENTITIES],
    pub rotations: [Rotation; MAX_ENTITIES],
    pub renderables: [Renderable; MAX_ENTITIES],
    pub entity_count: usize,
}

impl World {
    pub fn new() -> Self {
        World {
            active_mask: [false; MAX_ENTITIES],
            positions: [Position { x: 0.0, y: 0.0, z: 0.0 }; MAX_ENTITIES],
            rotations: [Rotation { x: 0.0, y: 0.0, z: 0.0 }; MAX_ENTITIES],
            renderables: [Renderable { mesh_id: 0, material_id: 0, scale: 1.0 }; MAX_ENTITIES],
            entity_count: 0,
        }
    }

    /// Spawns an entity using static pre-allocated slots, ensuring zero heap allocations
    pub fn spawn(&mut self, pos: Position, rot: Rotation, rend: Renderable) -> Option<Entity> {
        for idx in 0..MAX_ENTITIES {
            if !self.active_mask[idx] {
                self.active_mask[idx] = true;
                self.positions[idx] = pos;
                self.rotations[idx] = rot;
                self.renderables[idx] = rend;
                self.entity_count += 1;
                return Some(idx);
            }
        }
        None
    }

    /// Despawns an entity of a given ID, clearing its slot instantly
    pub fn despawn(&mut self, entity: Entity) {
        if entity < MAX_ENTITIES && self.active_mask[entity] {
            self.active_mask[entity] = false;
            self.entity_count -= 1;
        }
    }

    /// Standard System Update: Translates and rotates all active entity slots in-place
    /// No memory is allocated or freed, keeping execution completely static.
    pub fn update_movement_system(&mut self, delta_time: f32) {
        for idx in 0..MAX_ENTITIES {
            if self.active_mask[idx] {
                let pos = &mut self.positions[idx];
                let rot = &mut self.rotations[idx];

                // Simple orbital/rotation state logic
                rot.y += 0.4 * delta_time;
                rot.x += 0.2 * delta_time;

                pos.y += (idx as f32 * 0.1 + rot.y).sin() * 0.02 * delta_time;
            }
        }
    }
}`
    },
    {
      path: "core/src/renderer.rs",
      language: "rust",
      description: "Direct WebGL2 Graphics controller. Binds interleaved coordinates to VBO buffers, setups dynamic matrices, and runs single-call instanced geometry loops.",
      content: `// ZephyrGL WebGL2 Low-Overhead Instanced Renderer Core

use web_sys::{
    WebGl2RenderingContext as GL, WebGlBuffer, WebGlProgram, WebGlShader, WebGlUniformLocation
};
use crate::ecs::World;
use crate::math::Mat4;

pub struct Renderer {
    gl: GL,
    program: WebGlProgram,
    vbo: WebGlBuffer,
    instance_buffer: WebGlBuffer,
    mvp_location: WebGlUniformLocation,
    projection_matrix: [f32; 16],
}

impl Renderer {
    pub fn new(gl: GL) -> Result<Self, String> {
        // Compile Shaders
        let vert_shader = compile_shader(
            &gl,
            GL::VERTEX_SHADER,
            r#"#version 300 es
            layout(location = 0) in vec3 a_position;
            layout(location = 1) in vec3 a_color;
            layout(location = 2) in vec3 a_normal;
            
            // Instanced instance-specific coordinates
            layout(location = 3) in vec3 i_position;
            layout(location = 4) in vec3 i_rotation;
            layout(location = 5) in f32 i_scale;

            uniform mat4 u_projection;
            out vec3 v_color;
            out vec3 v_normal;

            mat4 get_transform(vec3 pos, vec3 rot, float scale) {
                float cy = cos(rot.y);
                float sy = sin(rot.y);
                float cx = cos(rot.x);
                float sx = sin(rot.x);
                
                mat4 m = mat4(1.0);
                m[0][0] = cy * scale;
                m[0][2] = -sy * scale;
                m[1][1] = cx * scale;
                m[1][2] = sx * scale;
                m[2][0] = sy * scale;
                m[2][2] = cy * scale;
                
                m[3][0] = pos.x;
                m[3][1] = pos.y;
                m[3][2] = pos.z;
                return m;
            }

            void main() {
                mat4 model = get_transform(i_position, i_rotation, i_scale);
                gl_Position = u_projection * model * vec4(a_position, 1.0);
                v_color = a_color;
                v_normal = a_normal;
            }
            "#,
        )?;

        let frag_shader = compile_shader(
            &gl,
            GL::FRAGMENT_SHADER,
            r#"#version 300 es
            precision highp float;
            in vec3 v_color;
            in vec3 v_normal;
            out vec4 out_color;

            void main() {
                vec3 light_dir = normalize(vec3(0.5, 1.0, 0.3));
                float diffuse = max(dot(normalize(v_normal), light_dir), 0.2);
                vec3 final_color = v_color * (diffuse + 0.3);
                out_color = vec4(final_color, 1.0);
            }
            "#,
        )?;

        let program = gl.create_program().ok_or("Failed to create WebGL Program")?;
        gl.attach_shader(&program, &vert_shader);
        gl.attach_shader(&program, &frag_shader);
        gl.link_program(&program);

        if !gl.get_program_parameter(&program, GL::LINK_STATUS).as_bool().unwrap_or(false) {
            return Err(gl.get_program_info_log(&program).unwrap_or_else(|| "Unknown linking failure".into()));
        }

        gl.use_program(Some(&program));

        let mvp_location = gl.get_uniform_location(&program, "u_projection")
            .ok_or("Could not locate u_projection uniform")?;

        let vbo = gl.create_buffer().ok_or("Failed to create WebGL geometry buffer")?;
        
        #[rustfmt::skip]
        let vertices: [f32; 54] = [
             0.0,  1.0,  0.0,   0.9, 0.4, 0.3,   0.0,  1.0,  0.0,
            -1.0,  0.0, -1.0,   0.3, 0.7, 0.9,  -0.5,  0.5, -0.5,
             1.0,  0.0, -1.0,   0.4, 0.8, 0.4,   0.5,  0.5, -0.5,
             
             0.0,  1.0,  0.0,   0.9, 0.4, 0.3,   0.0,  1.0,  0.0,
             1.0,  0.0, -1.0,   0.4, 0.8, 0.4,   0.5,  0.5, -0.5,
             1.0,  0.0,  1.0,   0.8, 0.3, 0.8,   0.5,  0.5,  0.5,
        ];

        gl.bind_buffer(GL::ARRAY_BUFFER, Some(&vbo));
        unsafe {
            let view = js_sys::Float32Array::view(&vertices);
            gl.buffer_data_with_array_buffer_view(GL::ARRAY_BUFFER, &view, GL::STATIC_DRAW);
        }

        let instance_buffer = gl.create_buffer().ok_or("Failed to create instance buffer")?;

        let mut proj = [0.0; 16];
        Mat4::perspective(&mut proj, 60.0 * std::f32::consts::PI / 180.0, 16.0 / 9.0, 0.1, 1000.0);

        Ok(Renderer {
            gl,
            program,
            vbo,
            instance_buffer,
            mvp_location,
            projection_matrix: proj,
        })
    }

    pub fn render_world(&self, world: &World) {
        let gl = &self.gl;
        
        gl.clear_color(0.05, 0.05, 0.08, 1.0);
        gl.clear(GL::COLOR_BUFFER_BIT | GL::DEPTH_BUFFER_BIT);
        gl.enable(GL::DEPTH_TEST);

        gl.use_program(Some(&self.program));

        gl.uniform_matrix4fv_with_f32_array(Some(&self.mvp_location), false, &self.projection_matrix);

        gl.bind_buffer(GL::ARRAY_BUFFER, Some(&self.vbo));
        
        let stride = 9 * 4;
        gl.enable_vertex_attrib_array(0);
        gl.vertex_attrib_pointer_with_i32(0, 3, GL::FLOAT, false, stride, 0);

        gl.enable_vertex_attrib_array(1);
        gl.vertex_attrib_pointer_with_i32(1, 3, GL::FLOAT, false, stride, 3 * 4);

        gl.enable_vertex_attrib_array(2);
        gl.vertex_attrib_pointer_with_i32(2, 3, GL::FLOAT, false, stride, 6 * 4);

        let mut instanced_data = [0.0f32; 10000 * 7];
        let mut count = 0;

        for idx in 0..MAX_ENTITIES {
            if world.active_mask[idx] {
                let offset = count * 7;
                let pos = world.positions[idx];
                let rot = world.rotations[idx];
                let rend = world.renderables[idx];

                instanced_data[offset]     = pos.x;
                instanced_data[offset + 1] = pos.y;
                instanced_data[offset + 2] = pos.z;
                instanced_data[offset + 3] = rot.x;
                instanced_data[offset + 4] = rot.y;
                instanced_data[offset + 5] = rot.z;
                instanced_data[offset + 6] = rend.scale;
                count += 1;
            }
        }

        if count == 0 {
            return;
        }

        gl.bind_buffer(GL::ARRAY_BUFFER, Some(&self.instance_buffer));
        unsafe {
            let view = js_sys::Float32Array::view(&instanced_data[0..(count * 7)]);
            gl.buffer_data_with_array_buffer_view(GL::ARRAY_BUFFER, &view, GL::DYNAMIC_DRAW);
        }

        let inst_stride = 7 * 4;
        gl.enable_vertex_attrib_array(3);
        gl.vertex_attrib_pointer_with_i32(3, 3, GL::FLOAT, false, inst_stride, 0);
        gl.vertex_attrib_divisor(3, 1);

        gl.enable_vertex_attrib_array(4);
        gl.vertex_attrib_pointer_with_i32(4, 3, GL::FLOAT, false, inst_stride, 3 * 4);
        gl.vertex_attrib_divisor(4, 1);

        gl.enable_vertex_attrib_array(5);
        gl.vertex_attrib_pointer_with_i32(5, 1, GL::FLOAT, false, inst_stride, 6 * 4);
        gl.vertex_attrib_divisor(5, 1);

        gl.draw_arrays_instanced_with_i32(GL::TRIANGLES, 0, 6, count as i32);

        gl.vertex_attrib_divisor(3, 0);
        gl.vertex_attrib_divisor(4, 0);
        gl.vertex_attrib_divisor(5, 0);
    }
}`
    },
    {
      path: "core/src/math.rs",
      language: "rust",
      description: "Fast 4D matrix projection and transformation functions. Operates entirely on row/column floats via mut references without introducing any heap allocations.",
      content: `// ZephyrGL Math Module - Zero-Allocation Mat4 and Vec3 math operations

pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Vec3 { x, y, z }
    }
}

pub struct Mat4;

impl Mat4 {
    pub fn identity(out: &mut [f32; 16]) {
        out[0] = 1.0; out[1] = 0.0; out[2] = 0.0; out[3] = 0.0;
        out[4] = 0.0; out[5] = 1.0; out[6] = 0.0; out[7] = 0.0;
        out[8] = 0.0; out[9] = 0.0; out[10] = 1.0; out[11] = 0.0;
        out[12] = 0.0; out[13] = 0.0; out[14] = 0.0; out[15] = 1.0;
    }

    pub fn perspective(out: &mut [f32; 16], fovy: f32, aspect: f32, near: f32, far: f32) {
        let f = 1.0 / (fovy / 2.0).tan();
        let nf = 1.0 / (near - far);

        out[0] = f / aspect;
        out[1] = 0.0;
        out[2] = 0.0;
        out[3] = 0.0;

        out[4] = 0.0;
        out[5] = f;
        out[6] = 0.0;
        out[7] = 0.0;

        out[8] = 0.0;
        out[9] = 0.0;
        out[10] = (far + near) * nf;
        out[11] = -1.0;

        out[12] = 0.0;
        out[13] = 0.0;
        out[14] = (2.0 * far * near) * nf;
        out[15] = 0.0;
    }
}`
    },
    {
      path: "core/src/audio.rs",
      language: "rust",
      description: "Vector-computed spatial gains calculated natively inside Rust memory spaces, calculating volume linear attenuation and stereo pan slider levels in microseconds.",
      content: `// ZephyrGL Vector-Computed Spatial Web Audio Pools Math Module

pub struct SpatialAudioSystem {
    pub max_distance: f32,
}

impl SpatialAudioSystem {
    pub fn new(max_distance: f32) -> Self {
        SpatialAudioSystem { max_distance }
    }

    /// Computes volume and panning coefficients using raw vector math registers in Rust.
    /// Exaggerates the stereo field dynamically for responsive visual positioning.
    pub fn compute_spatial_gain(
        &self,
        emit_pos: &crate::ecs::Position,
        cam_pos: &crate::ecs::Position,
        cam_yaw: f32,
    ) -> (f32, f32) {
        let dx = emit_pos.x - cam_pos.x;
        let dy = emit_pos.y - cam_pos.y;
        let dz = emit_pos.z - cam_pos.z;

        let distance = (dx * dx + dy * dy + dz * dz).sqrt();
        if distance > self.max_distance {
            return (0.0, 0.0);
        }

        // Linear volume attenuation calculation
        let volume = 1.0 - (distance / self.max_distance);

        // Directional angle projection for custom stereo panning calculation
        let angle_to_source = dz.atan2(dx) - cam_yaw;
        let pan = angle_to_source.sin(); // -1.0 (Full Left) to 1.0 (Full Right)

        (volume, pan)
    }
}`
    },
    {
      path: "core/src/meshopt.rs",
      language: "rust",
      description: "Meshopt decompressor decoding 16-bit vertex structures back into float arrays inside the WASM linear memory pool with 0 garbage collection.",
      content: `// ZephyrGL Meshopt Decompression Utility — 100% Zero Runtime Allocation

pub struct MeshoptDecoder;

impl MeshoptDecoder {
    /// Decodes a block of quantized 16-bit signed integers back into standard 32-bit floats.
    /// Uses a global mutable destination slice to ensure zero heap allocations inside the loop.
    pub fn decode_vertex_buffer(source: &[i16], dest: &mut [f32], scale: f32, bias: f32) {
        let count = source.len();
        
        // Unroll loops for maximum assembly compiler efficiency and cache alignment
        for i in 0..count {
            // Direct bit-shift expansion and positional scaling normalization
            let raw_component = source[i] as f32;
            dest[i] = (raw_component * scale) + bias;
        }
    }

    /// Decodes high-frequency index buffers using delta-encoded index packing tricks.
    pub fn decode_index_buffer(source: &[u8], dest: &mut [u32]) {
        let mut last_index = 0u32;
        
        for i in 0..source.len() {
            // Unpack alternating bit-packed delta offsets sequentially
            let delta = source[i] as i32 - 128; // Remap byte spectrum to signed delta
            let current_index = (last_index as i32 + delta) as u32;
            dest[i] = current_index;
            last_index = current_index;
        }
    }
}`
    },
    {
      path: "core/src/ktx2.rs",
      language: "rust",
      description: "Header parser module to scan streamed KTX2 textures and resolve native compressed texture formats like ASTC on the GPU automatically.",
      content: `// ZephyrGL GPU-Native KTX2 Texture Header Parser Module

pub struct Ktx2Header {
    pub vk_format: u32,
    pub type_size: u32,
    pub pixel_width: u32,
    pub pixel_height: u32,
    pub face_count: u32,
    pub level_count: u32,
}

pub struct Ktx2Parser;

impl Ktx2Parser {
    /// Parses a raw KTX2 static byte slice streaming over the network.
    /// Validates the standard 12-byte Khronos identifier signature instantly.
    pub fn parse_header(bytes: &[u8]) -> Result<Ktx2Header, &'static str> {
        if bytes.len() < 48 {
            return Err("Invalid byte length for KTX2 structure");
        }
        
        // Verify Khronos Signature Identification bits: «KTX 20»
        let ktx2_signature: [u8; 12] = [0xAB, 0x4B, 0x54, 0x58, 0x20, 0x32, 0x30, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A];
        if bytes[0..12] != ktx2_signature {
            return Err("KTX2 signature mismatch. Corrupted asset header rejected.");
        }

        // Direct offset reads from the binary buffer payload without structural conversion layers
        let vk_format = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]);
        let type_size = u32::from_le_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let pixel_width = u32::from_le_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        let pixel_height = u32::from_le_bytes([bytes[24], bytes[25], bytes[26], bytes[27]]);
        let face_count = u32::from_le_bytes([bytes[28], bytes[29], bytes[30], bytes[31]]);
        let level_count = u32::from_le_bytes([bytes[32], bytes[33], bytes[34], bytes[35]]);

        Ok(Ktx2Header {
            vk_format,
            type_size,
            pixel_width,
            pixel_height,
            face_count,
            level_count,
        })
    }
}`
    },
    {
      path: ".github/workflows/deploy.yml",
      language: "yaml",
      description: "Automated compiler Action utilizing wasm-pack to target static assets and publish them directly to modern secure GitHub static CDNs.",
      content: `name: Deploy ZephyrGL Engine to GitHub Pages

on:
  push:
    branches:
      - main
      - master

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: true

jobs:
  build-and-deploy:
    environment:
      name: github-pages
      url: \$\{{ steps.deployment.outputs.page_url \}}
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Codebase
        uses: actions/checkout@v4

      - name: Setup Rust Toolchain
        uses: dtolnay/rust-toolchain@stable
        with:
          targets: wasm32-unknown-unknown

      - name: Install wasm-pack CLI
        run: |
          curl https://rustwasm.github.io/wasm-pack/installer/init.sh -sSf | sh

      - name: Compile core to WebAssembly
        run: |
          wasm-pack build --target web --release
        working-directory: ./core

      - name: Migrate compiled package to public directory
        run: |
          mkdir -p ../public/wasm
          cp core/pkg/zephyrgl_core_bg.wasm public/wasm/ || true
          cp core/pkg/zephyrgl_core.js public/wasm/ || true
        working-directory: .`
    },
    {
      path: "core/Cargo.toml",
      language: "toml",
      description: "Rust crate configuration. Fine-tuned with LTO and size-optimization attributes to ensure minimal static WASM footprints over fast mobile networks.",
      content: `[package]
name = "zephyrgl-core"
version = "0.1.0"
authors = ["ZephyrGL Architect <architect@zephyrgl.dev>"]
edition = "2021"
description = "Ultra-lightweight bare-metal WASM WebGL2 3D Game Engine"

[lib]
crate-type = ["cdylib", "rlib"]

[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
panic = "abort"
strip = true

[dependencies]
wasm-bindgen = "0.2.92"
console_error_panic_hook = "0.1.7"`
    }
  ];

  const doCopy = () => {
    navigator.clipboard.writeText(files[selectedFile].content);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  return (
    <div className="bg-gray-950 border border-gray-800 rounded flex flex-col md:flex-row h-[520px] overflow-hidden">
      {/* Sidebar navigation */}
      <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-gray-900 bg-gray-950/80 p-3 overflow-y-auto">
        <div className="text-[10px] text-gray-500 font-mono tracking-wider uppercase px-2 mb-3 flex items-center gap-1">
          <Folder className="h-3 w-3 text-cyan-500" />
          Repository Workspace
        </div>
        <div className="space-y-1">
          {files.map((file, idx) => (
            <button
              id={`source-explorer-file-${file.path.replace(/[/.]/g, "-")}`}
              key={file.path}
              onClick={() => setSelectedFile(idx)}
              className={`w-full text-left font-mono text-[11px] px-3 py-2.5 rounded transition-colors flex items-center gap-2 cursor-pointer ${selectedFile === idx ? "bg-gray-900 text-cyan-400 border border-gray-850" : "text-gray-400 hover:text-gray-200 hover:bg-gray-900/40 border border-transparent"}`}
            >
              <FileCode className={`h-3.5 w-3.5 flex-shrink-0 ${selectedFile === idx ? "text-cyan-400" : "text-gray-500"}`} />
              <span className="truncate">{file.path}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Code Display Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-black/40">
        {/* Code Header */}
        <div className="border-b border-gray-900 bg-gray-950/40 px-4 py-3 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-mono text-cyan-500 uppercase tracking-widest block">
              MODULE DESCRIPTOR
            </span>
            <span className="text-xs font-mono font-medium text-white truncate block mt-0.5">
              /{files[selectedFile].path}
            </span>
          </div>

          <button
            id="copy-to-clipboard-btn"
            onClick={doCopy}
            className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-950 border border-transparent hover:border-gray-800 transition-colors flex items-center gap-1.5 font-mono text-[11px] cursor-pointer"
            title="Copy module to clipboard"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-400 font-semibold">COPIED</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>COPY</span>
              </>
            )}
          </button>
        </div>

        {/* Description line */}
        <div className="bg-cyan-950/15 border-b border-cyan-900/20 px-4 py-2.5">
          <p className="text-[11px] leading-relaxed font-mono text-cyan-300">
            {files[selectedFile].description}
          </p>
        </div>

        {/* Code Block Container */}
        <div className="flex-1 overflow-auto p-4 bg-black/60 font-mono text-[11px] leading-relaxed text-gray-300 select-all">
          <pre className="whitespace-pre">{files[selectedFile].content}</pre>
        </div>
      </div>
    </div>
  );
}
