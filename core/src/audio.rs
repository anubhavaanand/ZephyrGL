// ZephyrGL Vector-Computed Spatial Web Audio Pools Math Module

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
}
