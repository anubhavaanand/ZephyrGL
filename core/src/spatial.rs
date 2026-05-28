use crate::ecs::{Position, MAX_ENTITIES};

#[derive(Clone, Copy)]
pub struct BoundingBox {
    pub min_x: f32, pub min_y: f32, pub min_z: f32,
    pub max_x: f32, pub max_y: f32, pub max_z: f32,
}

#[derive(Clone, Copy)]
pub struct OctreeNode {
    pub bounds: BoundingBox,
    pub first_child_idx: i32, // -1 if leaf node
    pub entity_count: usize,
    pub start_entity_offset: usize,
}

pub struct SpatialOctree {
    pub nodes_pool: Vec<OctreeNode>,
    pub entity_indices: Vec<usize>, // Indirection array to keep memory contiguous
    max_depth: u32,
}

impl SpatialOctree {
    pub fn new(world_bounds: BoundingBox, max_entities: usize, max_depth: u32) -> Self {
        // Calculate max possible nodes for a balanced tree to pre-allocate memory upfront
        let mut estimated_nodes = 0;
        for i in 0..=max_depth {
            estimated_nodes += 8_usize.pow(i);
        }

        let mut nodes_pool = Vec::with_capacity(estimated_nodes);
        let entity_indices = vec![0; max_entities];

        // Push the root node into index 0
        nodes_pool.push(OctreeNode {
            bounds: world_bounds,
            first_child_idx: -1,
            entity_count: 0,
            start_entity_offset: 0,
        });

        SpatialOctree {
            nodes_pool,
            entity_indices,
            max_depth,
        }
    }

    // Zero-allocation rebuild system called when sector boundaries change or initialisation is complete
    pub fn clear_and_rebuild(&mut self, positions: &[Position], active_mask: &[bool], active_count: usize) {
        self.nodes_pool.truncate(1); // Keep only the pre-allocated root node
        self.nodes_pool[0].entity_count = 0;
        self.nodes_pool[0].start_entity_offset = 0;
        self.nodes_pool[0].first_child_idx = -1;

        // Populate root with all active indices safely
        let mut added = 0;
        for entity_id in 0..positions.len() {
            if entity_id < MAX_ENTITIES && active_mask[entity_id] {
                self.entity_indices[added] = entity_id;
                added += 1;
                if added >= active_count { break; }
            }
        }
        self.nodes_pool[0].entity_count = added;

        // Subdivide recursively using our pre-allocated array space
        self.subdivide(0, positions, active_mask, 0);
    }

    fn subdivide(&mut self, node_idx: usize, positions: &[Position], active_mask: &[bool], current_depth: u32) {
        if current_depth >= self.max_depth || self.nodes_pool[node_idx].entity_count <= 8 {
            return;
        }

        let parent_bounds = self.nodes_pool[node_idx].bounds;
        let mid_x = (parent_bounds.min_x + parent_bounds.max_x) * 0.5;
        let mid_y = (parent_bounds.min_y + parent_bounds.max_y) * 0.5;
        let mid_z = (parent_bounds.min_z + parent_bounds.max_z) * 0.5;

        let start_child_idx = self.nodes_pool.len() as i32;
        self.nodes_pool[node_idx].first_child_idx = start_child_idx;

        // Generate 8 precise continuous bounding sectors inline
        for i in 0..8 {
            let child_bounds = BoundingBox {
                min_x: if (i & 1) == 0 { parent_bounds.min_x } else { mid_x },
                max_x: if (i & 1) == 0 { mid_x } else { parent_bounds.max_x },
                min_y: if (i & 2) == 0 { parent_bounds.min_y } else { mid_y },
                max_y: if (i & 2) == 0 { mid_y } else { parent_bounds.max_y },
                min_z: if (i & 4) == 0 { parent_bounds.min_z } else { mid_z },
                max_z: if (i & 4) == 0 { mid_z } else { parent_bounds.max_z },
            };

            self.nodes_pool.push(OctreeNode {
                bounds: child_bounds,
                first_child_idx: -1,
                entity_count: 0,
                start_entity_offset: 0,
            });
        }

        // Divide current node's entity indices into the 8 children
        let parent_offset = self.nodes_pool[node_idx].start_entity_offset;
        let parent_count = self.nodes_pool[node_idx].entity_count;

        let mut temp_indices = Vec::with_capacity(parent_count);
        for k in 0..parent_count {
            temp_indices.push(self.entity_indices[parent_offset + k]);
        }

        let mut current_child_offset = parent_offset;

        for i in 0..8 {
            let child_node_idx = (start_child_idx + i) as usize;
            self.nodes_pool[child_node_idx].start_entity_offset = current_child_offset;
            
            let cb = self.nodes_pool[child_node_idx].bounds;
            let mut child_count = 0;
            
            for &ent_id in &temp_indices {
                if ent_id < positions.len() {
                    let pos = &positions[ent_id];
                    if pos.x >= cb.min_x && pos.x <= cb.max_x &&
                       pos.y >= cb.min_y && pos.y <= cb.max_y &&
                       pos.z >= cb.min_z && pos.z <= cb.max_z {
                        self.entity_indices[current_child_offset + child_count] = ent_id;
                        child_count += 1;
                    }
                }
            }
            
            self.nodes_pool[child_node_idx].entity_count = child_count;
            current_child_offset += child_count;
        }

        // Recursively subdivide children
        for i in 0..8 {
            let child_node_idx = (start_child_idx + i) as usize;
            self.subdivide(child_node_idx, positions, active_mask, current_depth + 1);
        }
    }

    /// Frustum Culling traversal to populate our binary visibility list without dynamic heap checks
    pub fn cull_frustum(
        &self,
        view_proj: &[f32; 16],
        positions: &[Position],
        visible_mask: &mut [bool; MAX_ENTITIES],
    ) {
        // Reset visibility array
        for i in 0..MAX_ENTITIES {
            visible_mask[i] = false;
        }

        // Extract frustum planes
        let planes = extract_frustum_planes(view_proj);

        // Walk octree nodes starting with root (index 0)
        self.cull_node(0, &planes, positions, visible_mask);
    }

    fn cull_node(
        &self,
        node_idx: usize,
        planes: &[Plane; 6],
        positions: &[Position],
        visible_mask: &mut [bool; MAX_ENTITIES],
    ) {
        let node = &self.nodes_pool[node_idx];

        // Perform AABB check
        if !is_aabb_in_frustum(&node.bounds, planes) {
            return;
        }

        // If it is a leaf node, activate its entities is the mask
        if node.first_child_idx == -1 {
            let offset = node.start_entity_offset;
            let count = node.entity_count;
            for i in 0..count {
                let ent_id = self.entity_indices[offset + i];
                if ent_id < MAX_ENTITIES {
                    visible_mask[ent_id] = true;
                }
            }
        } else {
            // Recurse children
            for i in 0..8 {
                let child_idx = (node.first_child_idx + i) as usize;
                self.cull_node(child_idx, planes, positions, visible_mask);
            }
        }
    }
}

#[derive(Clone, Copy)]
pub struct Plane {
    pub a: f32,
    pub b: f32,
    pub c: f32,
    pub d: f32,
}

impl Plane {
    pub fn normalize(&mut self) {
        let length = (self.a * self.a + self.b * self.b + self.c * self.c).sqrt();
        if length > 0.0 {
            self.a /= length;
            self.b /= length;
            self.c /= length;
            self.d /= length;
        }
    }

    pub fn dot_point(&self, x: f32, y: f32, z: f32) -> f32 {
        self.a * x + self.b * y + self.c * z + self.d
    }
}

pub fn extract_frustum_planes(m: &[f32; 16]) -> [Plane; 6] {
    let mut planes = [
        // Left Plane
        Plane { a: m[3] + m[0], b: m[7] + m[4], c: m[11] + m[8], d: m[15] + m[12] },
        // Right Plane
        Plane { a: m[3] - m[0], b: m[7] - m[4], c: m[11] - m[8], d: m[15] - m[12] },
        // Bottom Plane
        Plane { a: m[3] + m[1], b: m[7] + m[5], c: m[11] + m[9], d: m[15] + m[13] },
        // Top Plane
        Plane { a: m[3] - m[1], b: m[7] - m[5], c: m[11] - m[9], d: m[15] - m[13] },
        // Near Plane
        Plane { a: m[3] + m[2], b: m[7] + m[6], c: m[11] + m[10], d: m[15] + m[14] },
        // Far Plane
        Plane { a: m[3] - m[2], b: m[7] - m[6], c: m[11] - m[10], d: m[15] - m[14] },
    ];

    for p in &mut planes {
        p.normalize();
    }

    planes
}

pub fn is_aabb_in_frustum(bounds: &BoundingBox, planes: &[Plane; 6]) -> bool {
    for plane in planes {
        let px = if plane.a > 0.0 { bounds.max_x } else { bounds.min_x };
        let py = if plane.b > 0.0 { bounds.max_y } else { bounds.min_y };
        let pz = if plane.c > 0.0 { bounds.max_z } else { bounds.min_z };

        if plane.dot_point(px, py, pz) < 0.0 {
            // Bounding Box is on the negative (outside) side of this plane
            return false;
        }
    }
    true
}
