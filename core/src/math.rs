// ZephyrGL Math Module - Zero-Allocation Mat4 and Vec3 math operations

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

// 4x4 Column-Major Matrix for WebGL compatibility
pub struct Mat4;

impl Mat4 {
    /// Creates an identity matrix inside the output slice
    pub fn identity(out: &mut [f32; 16]) {
        out[0] = 1.0; out[1] = 0.0; out[2] = 0.0; out[3] = 0.0;
        out[4] = 0.0; out[5] = 1.0; out[6] = 0.0; out[7] = 0.0;
        out[8] = 0.0; out[9] = 0.0; out[10] = 1.0; out[11] = 0.0;
        out[12] = 0.0; out[13] = 0.0; out[14] = 0.0; out[15] = 1.0;
    }

    /// Multiplies matrix `a` and matrix `b` and writes result into matrix `out`
    /// This requires zero allocations.
    pub fn multiply(out: &mut [f32; 16], a: &[f32; 16], b: &[f32; 16]) {
        let b00 = b[0]; let b01 = b[1]; let b02 = b[2]; let b03 = b[3];
        let b10 = b[4]; let b11 = b[5]; let b12 = b[6]; let b13 = b[7];
        let b20 = b[8]; let b21 = b[9]; let b22 = b[10]; let b23 = b[11];
        let b30 = b[12]; let b31 = b[13]; let b32 = b[14]; let b33 = b[15];

        let mut a00 = a[0]; let mut a01 = a[1]; let mut a02 = a[2]; let mut a03 = a[3];
        out[0] = b00 * a00 + b01 * a10 + b02 * a20 + b03 * a30;
        out[1] = b00 * a01 + b01 * a11 + b02 * a21 + b03 * a31;
        out[2] = b00 * a02 + b01 * a12 + b02 * a22 + b03 * a32;
        out[3] = b00 * a03 + b01 * a13 + b02 * a23 + b03 * a33;

        a00 = a[4]; a01 = a[5]; a02 = a[6]; a03 = a[7];
        out[4] = b10 * a00 + b11 * a10 + b12 * a20 + b13 * a30;
        out[5] = b10 * a01 + b11 * a11 + b12 * a21 + b13 * a31;
        out[6] = b10 * a02 + b11 * a12 + b12 * a22 + b13 * a32;
        out[7] = b10 * a03 + b11 * a13 + b12 * a23 + b13 * a33;

        a00 = a[8]; a01 = a[9]; a02 = a[10]; a03 = a[11];
        out[8] = b20 * a00 + b21 * a10 + b22 * a20 + b23 * a30;
        out[9] = b20 * a01 + b21 * a11 + b22 * a21 + b23 * a31;
        out[10] = b20 * a02 + b21 * a12 + b22 * a22 + b23 * a32;
        out[11] = b20 * a03 + b21 * a13 + b22 * a23 + b23 * a33;

        a00 = a[12]; a01 = a[13]; a02 = a[14]; a03 = a[15];
        out[12] = b30 * a00 + b31 * a10 + b32 * a20 + b33 * a30;
        out[13] = b30 * a01 + b31 * a11 + b32 * a21 + b33 * a31;
        out[14] = b30 * a02 + b31 * a12 + b32 * a22 + b33 * a32;
        out[15] = b30 * a03 + b31 * a13 + b32 * a23 + b33 * a33;
    }

    /// Creates a perspective projection matrix inside the output slice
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

    /// Generates model-view-projection matrix from pos/rot values
    pub fn transform(out: &mut [f32; 16], px: f32, py: f32, pz: f32, rx: f32, ry: f32, rz: f32, scale: f32) {
        Self::identity(out);

        // Simple Translation inline
        out[12] = px;
        out[13] = py;
        out[14] = pz;

        // Apply scaling
        out[0] *= scale;
        out[5] *= scale;
        out[10] *= scale;

        // Apply simple rotation (Y-axis for lightweight example)
        let s = ry.sin();
        let c = ry.cos();
        let m0 = out[0];
        let m8 = out[8];
        out[0] = m0 * c + m8 * s;
        out[8] = m0 * -s + m8 * c;
    }
}
