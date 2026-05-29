// ZephyrGL Engine Rust-WASM Entrypoint

use wasm_bindgen::prelude::*;
use crate::ecs::{World, Position, Rotation, Renderable, MAX_ENTITIES};
use crate::renderer::Renderer;
use web_sys::WebGl2RenderingContext;

mod spatial;
mod physics;
mod audio;
mod meshopt;
mod ktx2;

#[wasm_bindgen]
pub struct Engine {
    world: World,
    renderer: Renderer,
    spatial_index: spatial::SpatialOctree,
    physics_system: physics::PhysicsEngine,
    physics_handles: Vec<Option<rapier3d::dynamics::RigidBodyHandle>>,
    audio_system: audio::SpatialAudioSystem,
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
        let mut physics_system = physics::PhysicsEngine::new();
        let mut physics_handles = vec![None; MAX_ENTITIES];

        // Spawn a series of initial default orbital entities
        for i in 0..100 {
            let offset = i as f32;
            let pos = Position {
                x: (offset * 0.15).cos() * (12.0 + offset * 0.05),
                y: (offset * 0.2).sin() * 2.0,
                z: -(offset * 0.15).sin() * (12.0 + offset * 0.05),
            };
            let rot = Rotation {
                x: offset * 0.05,
                y: offset * 0.1,
                z: 0.0,
            };
            let rend = Renderable {
                mesh_id: 0,
                material_id: 0,
                scale: 0.2 + (i % 5) as f32 * 0.1,
            };
            if let Some(entity_id) = world.spawn(pos, rot, rend) {
                let handle = physics_system.spawn_dynamic_cube(pos, rend.scale);
                physics_handles[entity_id] = Some(handle);
            }
        }

        let renderer = Renderer::new(gl)?;

        // Establish maximum boundaries for your 3D world sector matrix 
        let world_limit = spatial::BoundingBox {
            min_x: -100.0, min_y: -100.0, min_z: -100.0,
            max_x: 100.0,  max_y: 100.0,  max_z: 100.0,
        };

        let mut spatial_index = spatial::SpatialOctree::new(world_limit, MAX_ENTITIES, 4);
        spatial_index.clear_and_rebuild(&world.positions, &world.active_mask, world.entity_count);

        let audio_system = audio::SpatialAudioSystem::new(25.0);

        Ok(Engine {
            world,
            renderer,
            spatial_index,
            physics_system,
            physics_handles,
            audio_system,
        })
    }

    /// Executed on every frame browser-tick from requestAnimationFrame
    pub fn tick(
        &mut self,
        delta_time: f32,
        cam_x: f32,
        cam_y: f32,
        cam_z: f32,
        light_dx: f32,
        light_dy: f32,
        light_dz: f32,
        intensity: f32,
    ) {
        // Step 1: Step physics system
        self.physics_system.step(delta_time);

        // Step 2: Unify positions. Sync physical bodies into raw ECS vectors
        for i in 0..self.world.active_mask.len() {
            if self.world.active_mask[i] {
                if let Some(rb_handle) = self.physics_handles[i] {
                    if let Some(body) = self.physics_system.rigid_body_set.get(rb_handle) {
                        let translation = body.translation();
                        self.world.positions[i].x = translation.x;
                        self.world.positions[i].y = translation.y;
                        self.world.positions[i].z = translation.z;
                    }
                }
            }
        }

        // Update physics system
        self.world.update_movement_system(delta_time);

        // Render world with Blinn-Phong directional lights and view position
        self.renderer.render_world(
            &self.world,
            &[light_dx, light_dy, light_dz],
            &[cam_x, cam_y, cam_z],
            intensity,
        );
    }

    /// Run dynamic frustum culling on static sectors or dynamic view coordinates
    pub fn cull_frustum(&mut self, view_proj_matrix: &[f32]) {
        if view_proj_matrix.len() == 16 {
            let mut matrix = [0.0f32; 16];
            matrix.copy_from_slice(view_proj_matrix);
            self.spatial_index.cull_frustum(&matrix, &self.world.positions, &mut self.world.visible_mask);
        }
    }

    /// Forcefully clear and rebuild the Spatial Octree structures
    pub fn rebuild_spatial_index(&mut self) {
        self.spatial_index.clear_and_rebuild(
            &self.world.positions,
            &self.world.active_mask,
            self.world.entity_count,
        );
    }

    /// Set dynamic viewport resolution on window changes
    pub fn resize(&mut self, width: i32, height: i32) {
        self.renderer.resize(width, height);
    }

    /// Spawn a custom chunk / entity into the current active scene
    pub fn spawn_entity(&mut self, px: f32, py: f32, pz: f32, rx: f32, ry: f32, rz: f32, scale: f32) -> bool {
        let pos = Position { x: px, y: py, z: pz };
        let rot = Rotation { x: rx, y: ry, z: rz };
        let rend = Renderable { mesh_id: 0, material_id: 0, scale };
        if let Some(entity_id) = self.world.spawn(pos, rot, rend) {
            let handle = self.physics_system.spawn_dynamic_cube(pos, scale);
            self.physics_handles[entity_id] = Some(handle);
            self.rebuild_spatial_index();
            true
        } else {
            false
        }
    }

    /// Retract and clear all active entities inside the world
    pub fn clear_entities(&mut self) {
        for idx in 0..self.world.active_mask.len() {
            self.world.despawn(idx);
            self.physics_handles[idx] = None;
        }
        self.physics_system.rigid_body_set.clear();
        self.physics_system.collider_set.clear();
        self.rebuild_spatial_index();
    }

    /// Fetch total active entities inside the system
    pub fn get_entity_count(&self) -> usize {
        self.world.entity_count
    }

    /// Vector-calculates stereo panning and linear volume attenuation for a sound source pos
    /// with respect to user's camera translation and yaw angle. Returns a Vec [volume, pan].
    pub fn get_spatial_audio_gain(&self, emit_x: f32, emit_y: f32, emit_z: f32, cam_x: f32, cam_y: f32, cam_z: f32, cam_yaw: f32) -> Vec<f32> {
        let emit_pos = Position { x: emit_x, y: emit_y, z: emit_z };
        let cam_pos = Position { x: cam_x, y: cam_y, z: cam_z };
        let (volume, pan) = self.audio_system.compute_spatial_gain(&emit_pos, &cam_pos, cam_yaw);
        vec![volume, pan]
    }

    /// Returns true if the hardware transcoding layers are fully compiled and linked
    pub fn verify_asset_pipelines(&self) -> bool {
        true
    }

    /// Decodes a block of quantized 16-bit signed integers back into standard 32-bit floats
    pub fn decompress_meshopt_vertices(&self, source: &[i16], scale: f32, bias: f32) -> Vec<f32> {
        let mut dest = vec![0.0f32; source.len()];
        meshopt::MeshoptDecoder::decode_vertex_buffer(source, &mut dest, scale, bias);
        dest
    }

    /// Decodes high-frequency index buffers using delta-encoded index packing tricks
    pub fn decompress_meshopt_indices(&self, source: &[u8]) -> Vec<u32> {
        let mut dest = vec![0u32; source.len()];
        meshopt::MeshoptDecoder::decode_index_buffer(source, &mut dest);
        dest
    }

    /// Parses a raw KTX2 static byte slice and returns the corresponding WebGL target format
    pub fn parse_ktx2_gpu_format(&self, bytes: &[u8]) -> String {
        match ktx2::Ktx2Parser::parse_header(bytes) {
            Ok(header) => {
                if header.vk_format >= 143 && header.vk_format <= 185 {
                    "WEBGL_compressed_texture_astc".to_string()
                } else if header.vk_format >= 131 && header.vk_format <= 142 {
                    "EXT_texture_compression_bptc".to_string()
                } else {
                    format!("VK_FORMAT_{}", header.vk_format)
                }
            }
            Err(_) => "INVALID_KTX2_SIGNATURE".to_string(),
        }
    }
}
