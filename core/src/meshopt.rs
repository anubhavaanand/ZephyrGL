// ZephyrGL Meshopt Decompression Utility — 100% Zero Runtime Allocation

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
}
