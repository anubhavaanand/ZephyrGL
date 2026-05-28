use rapier3d::prelude::*;
use crate::ecs::{Position, Entity};

pub struct PhysicsEngine {
    pub rigid_body_set: RigidBodySet,
    pub collider_set: ColliderSet,
    gravity: Vector<f32>,
    integration_parameters: IntegrationParameters,
    physics_pipeline: PhysicsPipeline,
    island_manager: IslandManager,
    broad_phase: BroadPhase,
    narrow_phase: NarrowPhase,
    impulse_joint_set: ImpulseJointSet,
    multibody_joint_set: MultibodyJointSet,
    ccd_solver: CCDSolver,
}

impl PhysicsEngine {
    pub fn new() -> Self {
        PhysicsEngine {
            rigid_body_set: RigidBodySet::new(),
            collider_set: ColliderSet::new(),
            gravity: Vector::new(0.0, -9.81, 0.0), // Real world gravity vector using secure direct construction
            integration_parameters: IntegrationParameters::default(),
            physics_pipeline: PhysicsPipeline::new(),
            island_manager: IslandManager::new(),
            broad_phase: BroadPhase::new(),
            narrow_phase: NarrowPhase::new(),
            impulse_joint_set: ImpulseJointSet::new(),
            multibody_joint_set: MultibodyJointSet::new(),
            ccd_solver: CCDSolver::new(),
        }
    }

    // Zero-allocation box spawning helper
    pub fn spawn_dynamic_cube(&mut self, pos: Position, size: f32) -> RigidBodyHandle {
        // 1. Build the Rigid Body
        let rigid_body = RigidBodyBuilder::dynamic()
            .translation(Vector::new(pos.x, pos.y, pos.z))
            .user_data(0) // Reserved for mapping back to our ECS Entity IDs
            .build();
        let rb_handle = self.rigid_body_set.insert(rigid_body);

        // 2. Build the matching Cuboid Collider shape
        let collider = ColliderBuilder::cuboid(size * 0.5, size * 0.5, size * 0.5)
            .restitution(0.6) // Give it a realistic bouncy velocity response
            .friction(0.3)
            .build();
        
        // Contextually bind collider directly to parent rigid body slot
        self.collider_set.insert_with_parent(collider, rb_handle, &mut self.rigid_body_set);

        rb_handle
    }

    // Advance the physical reality frame step
    pub fn step(&mut self, delta_time: f32) {
        self.integration_parameters.dt = delta_time;
        
        let physics_hooks = ();
        let event_handler = ();

        self.physics_pipeline.step(
            &self.gravity,
            &self.integration_parameters,
            &mut self.island_manager,
            &mut self.broad_phase,
            &mut self.narrow_phase,
            &mut self.rigid_body_set,
            &mut self.collider_set,
            &mut self.impulse_joint_set,
            &mut self.multibody_joint_set,
            &mut self.ccd_solver,
            None,
            &physics_hooks,
            &event_handler,
        );
    }
}
