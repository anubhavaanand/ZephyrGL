// ZephyrGL WebGL2 Low-Overhead Instanced Renderer Core

use web_sys::{
    WebGl2RenderingContext as GL, WebGlBuffer, WebGlProgram, WebGlShader, WebGlUniformLocation,
    WebGlFramebuffer, WebGlTexture, WebGlRenderbuffer
};
use crate::ecs::{World, MAX_ENTITIES};
use crate::math::Mat4;

pub struct Renderer {
    gl: GL,
    program: WebGlProgram,
    vbo: WebGlBuffer,
    instance_buffer: WebGlBuffer,
    mvp_location: WebGlUniformLocation,
    light_dir_location: WebGlUniformLocation,
    view_pos_location: WebGlUniformLocation,
    intensity_location: WebGlUniformLocation,
    projection_matrix: [f32; 16],
    post_pipeline: PostProcessingPipeline,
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
            layout(location = 5) in float i_scale;

            uniform mat4 u_projection;
            out vec3 v_color;
            out vec3 v_normal;
            out vec3 v_fragPos;

            mat4 get_transform(vec3 pos, vec3 rot, float scale) {
                // Return instance translation, rotation and scale matrix
                float cy = cos(rot.y);
                float sy = sin(rot.y);
                float cx = cos(rot.x);
                float sx = sin(rot.x);
                float cz = cos(rot.z);
                float sz = sin(rot.z);
                
                mat4 m = mat4(1.0);
                m[0][0] = (cy * cz) * scale;
                m[0][1] = (cy * sz) * scale;
                m[0][2] = -sy * scale;
                
                m[1][0] = (sx * sy * cz - cx * sz) * scale;
                m[1][1] = (sx * sy * sz + cx * cz) * scale;
                m[1][2] = sx * cy * scale;
                
                m[2][0] = (cx * sy * cz + sx * sz) * scale;
                m[2][1] = (cx * sy * sz - sx * cz) * scale;
                m[2][2] = cx * cy * scale;
                
                m[3][0] = pos.x;
                m[3][1] = pos.y;
                m[3][2] = pos.z;
                return m;
            }

            void main() {
                mat4 model = get_transform(i_position, i_rotation, i_scale);
                vec4 frag_pos = model * vec4(a_position, 1.0);
                v_fragPos = vec3(frag_pos);
                v_normal = mat3(model) * a_normal;
                v_color = a_color;
                gl_Position = u_projection * frag_pos;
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
            in vec3 v_fragPos;
            
            uniform vec3 u_lightDir;
            uniform vec3 u_viewPos;
            uniform float u_intensity;
            
            out vec4 out_color;

            void main() {
                // Ambient baseline color to prevent complete black shadows
                vec3 ambient = 0.15 * v_color;
                
                // Diffuse (Lambertian) calculation matrix
                vec3 norm = normalize(v_normal);
                vec3 lightDir = normalize(-u_lightDir);
                float diff = max(dot(norm, lightDir), 0.0);
                vec3 diffuse = diff * v_color * u_intensity;
                
                // Specular Glint (Blinn-Phong) calculation for metallic sheen
                vec3 viewDir = normalize(u_viewPos - v_fragPos);
                vec3 halfwayDir = normalize(lightDir + viewDir);
                float spec = pow(max(dot(norm, halfwayDir), 0.0), 32.0); // Shiny material exponent
                vec3 specular = vec3(0.4) * spec * u_intensity;
                
                // Composite final fragment value with absolutely zero allocation flux
                out_color = vec4(ambient + diffuse + specular, 1.0);
            }
            "#,
        )?;

        // Create Program
        let program = gl.create_program().ok_or("Failed to create WebGL Program")?;
        gl.attach_shader(&program, &vert_shader);
        gl.attach_shader(&program, &frag_shader);
        gl.link_program(&program);

        if !gl.get_program_parameter(&program, GL::LINK_STATUS).as_bool().unwrap_or(false) {
            return Err(gl.get_program_info_log(&program).unwrap_or_else(|| "Unknown linking failure".into()));
        }

        gl.use_program(Some(&program));

        // Get relative uniform positions
        let mvp_location = gl.get_uniform_location(&program, "u_projection")
            .ok_or("Could not locate u_projection uniform")?;
        let light_dir_location = gl.get_uniform_location(&program, "u_lightDir")
            .ok_or("Could not locate u_lightDir uniform")?;
        let view_pos_location = gl.get_uniform_location(&program, "u_viewPos")
            .ok_or("Could not locate u_viewPos uniform")?;
        let intensity_location = gl.get_uniform_location(&program, "u_intensity")
            .ok_or("Could not locate u_intensity uniform")?;

        // Initialize interleaved VBO (Vertex Position + Color + Normal)
        let vbo = gl.create_buffer().ok_or("Failed to create WebGL geometry buffer")?;
        
        // Define clean low-poly octahedron mesh vertex data interleaves
        // Struct: F32x3 Pos, F32x3 Color, F32x3 Normal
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

        // Initialize instance buffer for zero-overhead hardware instancing
        let instance_buffer = gl.create_buffer().ok_or("Failed to create instance buffer")?;

        // Setup Projection Matrix defaults (60 deg Fov, Width/Height aspect)
        let mut proj = [0.0; 16];
        Mat4::perspective(&mut proj, 60.0 * std::f32::consts::PI / 180.0, 16.0 / 9.0, 0.1, 1000.0);

        // Initialize our high-performance screen-space post processing FBO stack (1280x720 default bounds)
        let post_pipeline = PostProcessingPipeline::new(&gl, 1280, 720)?;

        Ok(Renderer {
            gl,
            program,
            vbo,
            instance_buffer,
            mvp_location,
            light_dir_location,
            view_pos_location,
            intensity_location,
            projection_matrix: proj,
            post_pipeline,
        })
    }

    /// Set viewport limits and recalculate projection aspect ratio dynamically
    pub fn resize(&mut self, width: i32, height: i32) {
        self.gl.viewport(0, 0, width, height);
        let aspect = width as f32 / height as f32;
        Mat4::perspective(&mut self.projection_matrix, 60.0 * std::f32::consts::PI / 180.0, aspect, 0.1, 1000.0);
        self.post_pipeline.resize(&self.gl, width, height);
    }

    /// Render standard world systems with full instanced drawings
    /// Avoids allocations inside the loop block.
    pub fn render_world(
        &self,
        world: &World,
        light_dir: &[f32; 3],
        view_pos: &[f32; 3],
        intensity: f32,
    ) {
        let gl = &self.gl;
        
        // Render scene to our offscreen color texture frame capture
        self.post_pipeline.begin_capture(gl);
        
        // Clear viewport canvas
        gl.clear_color(0.012, 0.012, 0.018, 1.0);
        gl.clear(GL::COLOR_BUFFER_BIT | GL::DEPTH_BUFFER_BIT);
        gl.enable(GL::DEPTH_TEST);

        gl.use_program(Some(&self.program));

        // Upload Projection Uniform
        gl.uniform_matrix4fv_with_f32_array(Some(&self.mvp_location), false, &self.projection_matrix);

        // Upload lighting and camera uniforms
        gl.uniform3f(Some(&self.light_dir_location), light_dir[0], light_dir[1], light_dir[2]);
        gl.uniform3f(Some(&self.view_pos_location), view_pos[0], view_pos[1], view_pos[2]);
        gl.uniform1f(Some(&self.intensity_location), intensity);

        // Bind Base Geometry VBO
        gl.bind_buffer(GL::ARRAY_BUFFER, Some(&self.vbo));
        
        // Setup Vertex Attribute pointers
        let stride = 9 * 4; // 9 floats * 4 bytes
        gl.enable_vertex_attrib_array(0); // Pos
        gl.vertex_attrib_pointer_with_i32(0, 3, GL::FLOAT, false, stride, 0);

        gl.enable_vertex_attrib_array(1); // Col
        gl.vertex_attrib_pointer_with_i32(1, 3, GL::FLOAT, false, stride, 3 * 4);

        gl.enable_vertex_attrib_array(2); // Norm
        gl.vertex_attrib_pointer_with_i32(2, 3, GL::FLOAT, false, stride, 6 * 4);

        // Unpack instance variables directly on the stack
        let mut instanced_data = [0.0f32; 10000 * 7]; // Up to MAX_ENTITIES * 7 elements (px, py, pz, rx, ry, rz, scale)
        let mut count = 0;

        for idx in 0..MAX_ENTITIES {
            if world.active_mask[idx] && world.visible_mask[idx] {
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

        // Upload to Instancing GPU Buffer
        gl.bind_buffer(GL::ARRAY_BUFFER, Some(&self.instance_buffer));
        unsafe {
            let view = js_sys::Float32Array::view(&instanced_data[0..(count * 7)]);
            gl.buffer_data_with_array_buffer_view(GL::ARRAY_BUFFER, &view, GL::DYNAMIC_DRAW);
        }

        // Setup Instancing Attrib arrays
        let inst_stride = 7 * 4;
        gl.enable_vertex_attrib_array(3); // Inst Pos
        gl.vertex_attrib_pointer_with_i32(3, 3, GL::FLOAT, false, inst_stride, 0);
        gl.vertex_attrib_divisor(3, 1); // Step per instance

        gl.enable_vertex_attrib_array(4); // Inst Rot
        gl.vertex_attrib_pointer_with_i32(4, 3, GL::FLOAT, false, inst_stride, 3 * 4);
        gl.vertex_attrib_divisor(4, 1);

        gl.enable_vertex_attrib_array(5); // Inst Scale
        gl.vertex_attrib_pointer_with_i32(5, 1, GL::FLOAT, false, inst_stride, 6 * 4);
        gl.vertex_attrib_divisor(5, 1);

        // DRAW ALL INSTANCES WITH A SINGLE DRAW CALL
        gl.draw_arrays_instanced_with_i32(GL::TRIANGLES, 0, 6, count as i32);

        // Cleanup divisorship
        gl.vertex_attrib_divisor(3, 0);
        gl.vertex_attrib_divisor(4, 0);
        gl.vertex_attrib_divisor(5, 0);

        // End offscreen capture and blit resulting texture onto the main backbuffer
        self.post_pipeline.end_capture(gl);
    }
}

fn compile_shader(gl: &GL, shader_type: u32, source: &str) -> Result<WebGlShader, String> {
    let shader = gl.create_shader(shader_type).ok_or("Failed to create WebGL Shader")?;
    gl.shader_source(&shader, source);
    gl.compile_shader(&shader);

    if !gl.get_shader_parameter(&shader, GL::COMPILE_STATUS).as_bool().unwrap_or(false) {
        return Err(gl.get_shader_info_log(&shader).unwrap_or_else(|| "Shader compile error".into()));
    }
    Ok(shader)
}

// Zero-allocation Post-Processing Pipeline FBO stack and screen-space shader blitter
pub struct PostProcessingPipeline {
    fbo: WebGlFramebuffer,
    color_texture: WebGlTexture,
    depth_rbo: WebGlRenderbuffer,
    post_program: WebGlProgram,
}

impl PostProcessingPipeline {
    pub fn new(gl: &GL, width: i32, height: i32) -> Result<Self, String> {
        let fbo = gl.create_framebuffer().ok_or("Failed to create FBO")?;
        gl.bind_framebuffer(GL::FRAMEBUFFER, Some(&fbo));

        let color_texture = gl.create_texture().ok_or("Failed to create FBO texture")?;
        gl.bind_texture(GL::TEXTURE_2D, Some(&color_texture));
        
        gl.tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_internal_format(
            GL::TEXTURE_2D, 0, GL::RGBA as i32,
            width, height, 0, GL::RGBA, GL::UNSIGNED_BYTE, None
        ).map_err(|e| format!("Failed to create offscreen texture: {:?}", e))?;
        
        gl.tex_parameter_i32(GL::TEXTURE_2D, GL::TEXTURE_MIN_FILTER, GL::LINEAR as i32);
        gl.tex_parameter_i32(GL::TEXTURE_2D, GL::TEXTURE_MAG_FILTER, GL::LINEAR as i32);
        gl.tex_parameter_i32(GL::TEXTURE_2D, GL::TEXTURE_WRAP_S, GL::CLAMP_TO_EDGE as i32);
        gl.tex_parameter_i32(GL::TEXTURE_2D, GL::TEXTURE_WRAP_T, GL::CLAMP_TO_EDGE as i32);

        gl.framebuffer_texture_2d(
            GL::FRAMEBUFFER, GL::COLOR_ATTACHMENT0,
            GL::TEXTURE_2D, Some(&color_texture), 0
        );

        let depth_rbo = gl.create_renderbuffer().ok_or("Failed to create depth renderbuffer")?;
        gl.bind_renderbuffer(GL::RENDERBUFFER, Some(&depth_rbo));
        gl.renderbuffer_storage(GL::RENDERBUFFER, GL::DEPTH_COMPONENT16, width, height);
        gl.framebuffer_renderbuffer(GL::FRAMEBUFFER, GL::DEPTH_ATTACHMENT, GL::RENDERBUFFER, Some(&depth_rbo));

        // Ultra-performance full-screen blit shader utilizing zero buffer allocations
        let post_vert = r#"#version 300 es
            precision highp float;
            out vec2 v_texCoord;
            void main() {
                vec2 grid = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
                v_texCoord = grid;
                gl_Position = vec4(grid * 2.0 - 1.0, 0.0, 1.0);
            }
        "#;

        let post_frag = r#"#version 300 es
            precision highp float;
            in vec2 v_texCoord;
            uniform sampler2D u_screenTexture;
            out vec4 fragColor;
            void main() {
                vec3 rawColor = texture(u_screenTexture, v_texCoord).rgb;
                
                // Calculate high-performance cinematic vignette
                vec2 uv = v_texCoord - 0.5;
                float vignette = 1.0 - dot(uv, uv) * 0.5;
                
                // Apply subtle color grading curve in parallel on fragment processing cores
                vec3 gradedColor = pow(rawColor * vignette, vec3(1.1));
                fragColor = vec4(gradedColor, 1.0);
            }
        "#;

        let vs = compile_shader(gl, GL::VERTEX_SHADER, post_vert)?;
        let fs = compile_shader(gl, GL::FRAGMENT_SHADER, post_frag)?;

        let post_program = gl.create_program().ok_or("Failed to create post program")?;
        gl.attach_shader(&post_program, &vs);
        gl.attach_shader(&post_program, &fs);
        gl.link_program(&post_program);

        if !gl.get_program_parameter(&post_program, GL::LINK_STATUS).as_bool().unwrap_or(false) {
            return Err(gl.get_program_info_log(&post_program).unwrap_or_else(|| "Unknown linking failure".into()));
        }

        gl.bind_framebuffer(GL::FRAMEBUFFER, None);

        Ok(PostProcessingPipeline { fbo, color_texture, depth_rbo, post_program })
    }

    pub fn begin_capture(&self, gl: &GL) {
        gl.bind_framebuffer(GL::FRAMEBUFFER, Some(&self.fbo));
    }

    pub fn end_capture(&self, gl: &GL) {
        gl.bind_framebuffer(GL::FRAMEBUFFER, None);
        gl.use_program(Some(&self.post_program));
        gl.bind_texture(GL::TEXTURE_2D, Some(&self.color_texture));
        gl.draw_arrays(GL::TRIANGLES, 0, 3);
    }

    pub fn resize(&self, gl: &GL, width: i32, height: i32) {
        gl.bind_texture(GL::TEXTURE_2D, Some(&self.color_texture));
        let _ = gl.tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_internal_format(
            GL::TEXTURE_2D, 0, GL::RGBA as i32,
            width, height, 0, GL::RGBA, GL::UNSIGNED_BYTE, None
        );
        gl.bind_renderbuffer(GL::RENDERBUFFER, Some(&self.depth_rbo));
        gl.renderbuffer_storage(GL::RENDERBUFFER, GL::DEPTH_COMPONENT16, width, height);
    }
}
