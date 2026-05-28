// ZephyrGL ECS Module - Cache-Aligned Structure of Arrays (SoA) Entity Component System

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
    pub visible_mask: [bool; MAX_ENTITIES],
    pub positions: [Position; MAX_ENTITIES],
    pub rotations: [Rotation; MAX_ENTITIES],
    pub renderables: [Renderable; MAX_ENTITIES],
    pub entity_count: usize,
}

impl World {
    pub fn new() -> Self {
        World {
            active_mask: [false; MAX_ENTITIES],
            visible_mask: [true; MAX_ENTITIES],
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
                // Advance position (such as basic orbit or particle trajectory)
                let pos = &mut self.positions[idx];
                let rot = &mut self.rotations[idx];

                // Simple orbital/rotation state logic
                rot.y += 0.4 * delta_time;
                rot.x += 0.2 * delta_time;

                // Subtle floating motion
                pos.y += (idx as f32 * 0.1 + rot.y).sin() * 0.02 * delta_time;
            }
        }
    }
}
