// ZephyrGL Engine Rust-WASM Entrypoint

use wasm_bindgen::prelude::*;
use crate::ecs::{World, Position, Rotation, Renderable, MAX_ENTITIES};
use crate::renderer::Renderer;
use web_sys::WebGl2RenderingContext;

mod spatial;

#[wasm_bindgen]
pub struct Engine {
    world: World,
    renderer: Renderer,
    spatial_index: spatial::SpatialOctree,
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

        // Establish maximum boundaries for your 3D world sector matrix 
        let world_limit = spatial::BoundingBox {
            min_x: -100.0, min_y: -100.0, min_z: -100.0,
            max_x: 100.0,  max_y: 100.0,  max_z: 100.0,
        };

        let mut spatial_index = spatial::SpatialOctree::new(world_limit, MAX_ENTITIES, 4);
        spatial_index.clear_and_rebuild(&world.positions, &world.active_mask, world.entity_count);

        Ok(Engine {
            world,
            renderer,
            spatial_index,
        })
    }

    /// Executed on every frame browser-tick from requestAnimationFrame
    pub fn tick(&mut self, delta_time: f32) {
        // Update physics system
        self.world.update_movement_system(delta_time);

        // Render world
        self.renderer.render_world(&self.world);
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
        let spawn_ok = self.world.spawn(
            Position { x: px, y: py, z: pz },
            Rotation { x: rx, y: ry, z: rz },
            Renderable { mesh_id: 0, material_id: 0, scale }
        ).is_some();
        if spawn_ok {
            self.rebuild_spatial_index();
        }
        spawn_ok
    }

    /// Retract and clear all active entities inside the world
    pub fn clear_entities(&mut self) {
        for idx in 0..self.world.active_mask.len() {
            self.world.despawn(idx);
        }
        self.rebuild_spatial_index();
    }

    /// Fetch total active entities inside the system
    pub fn get_entity_count(&self) -> usize {
        self.world.entity_count
    }
}
