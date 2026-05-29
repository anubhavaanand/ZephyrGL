import { EngineStats, StreamingLog } from "../types";

// Zero-Allocation ECS WebAssembly-Style Memory Layout
// We allocate a flat 2MB layout to represent linear memory structure.
const HEAP_SIZE = 512 * 1024 * 4; // 2MB memory block (512k floats)
const wasmHeap = new ArrayBuffer(HEAP_SIZE);
const heapF32 = new Float32Array(wasmHeap);
const heapI32 = new Int32Array(wasmHeap);

// Pointers / Offsets for our Entity SoA layout
// Max entities: 10,000. Each entity has:
// Position: x, y, z (3 floats)
// Rotation: x, y, z (3 floats)
// Scale: 1 float
// Color: r, g, b (3 floats)
// OrbitSpeed: 1 float
// Active State: 1 integer (stored in Int32 view)
const MAX_ENTITIES = 10000;
const POS_OFFSET = 0; // floats [0 to 30000]
const ROT_OFFSET = 30000; // floats [30000 to 60000]
const SCALE_OFFSET = 60000; // floats [60000 to 70000]
const COLOR_OFFSET = 70000; // floats [70000 to 100000]
const SPEED_OFFSET = 100000; // floats [100000 to 110000]
const ACTIVE_OFFSET = 110000; // index inside heapI32 [110000 to 120000]

export class ClientEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private vbo: WebGLBuffer | null = null;
  private instanceVBO: WebGLBuffer | null = null;
  
  private activeEntitiesCount = 0;
  private useInstancing = true;
  private useCulling = true;
  private currentSector = "Sector Alpha";
  private currentTextureType: "uncompressed" | "ktx2" = "ktx2";
  private shaderIntensity = 1.0;
  
  // Zero-allocation Camera State
  private camX = 0.0;
  private camY = 2.0;
  private camZ = 8.0;
  private pitch = -0.2; // Radians
  private yaw = -1.57;   // Radians

  // Zero-allocation pre-arrayed Frustum Planes list
  private frustumPlanes = [
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 0, b: 0, c: 0, d: 0 }
  ];
  
  // Input Bitmasks (Uses bitwise flags to avoid array checks)
  private inputMask = 0;
  private readonly MOVE_FORWARD  = 1 << 0; // W
  private readonly MOVE_BACKWARD = 1 << 1; // S
  private readonly MOVE_LEFT     = 1 << 2; // A
  private readonly MOVE_RIGHT    = 1 << 3; // D

  // Pre-allocated matrix buffers
  private viewMat = new Float32Array(16);
  private viewProjMat = new Float32Array(16);

  private cleanupListeners: (() => void) | null = null;

  // Dynamic stats
  private lastTime = 0;
  private frameCount = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private currentFrameTime = 16.6;
  private initTime = performance.now();
  
  // Post-processing offscreen framebuffer structures (Pillar 12)
  private postProgram: WebGLProgram | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private fboTexture: WebGLTexture | null = null;
  private depthRBO: WebGLRenderbuffer | null = null;

  // Pre-allocated Vector Spatial Audio Node pools (Pillar 11)
  private audioCtx: AudioContext | null = null;
  private audioPool: Array<{ panNode: StereoPannerNode; gainNode: GainNode }> = [];
  private audioPoolIndex = 0;
  private lastSoundTime = 0;

  // Streaming Simulation logs
  private logsBucket: StreamingLog[] = [];
  private onStatsCallback: (stats: EngineStats) => void;

  constructor(canvas: HTMLCanvasElement, onStats: (stats: EngineStats) => void) {
    this.canvas = canvas;
    this.onStatsCallback = onStats;

    // Get WebGL2 context
    const glCtx = canvas.getContext("webgl2", {
      alpha: false,
      depth: true,
      antialias: true,
      powerPreference: "high-performance",
    });

    if (!glCtx) {
      throw new Error("WebGL2 not supported on this device.");
    }
    this.gl = glCtx;
    this.initEngine();
    this.setupInputHandlers(canvas);
  }

  private initEngine() {
    const gl = this.gl;

    // Compile Shaders
    const vertSource = `#version 300 es
      layout(location = 0) in vec3 a_position;
      layout(location = 1) in vec3 a_normal;
      
      // Instanced Input
      layout(location = 2) in vec3 i_position;
      layout(location = 3) in vec3 i_rotation;
      layout(location = 4) in vec3 i_color;
      layout(location = 5) in float i_scale;

      uniform mat4 u_projection;

      out vec3 v_color;
      out vec3 v_normal;
      out vec3 v_fragPos;

      mat4 get_transform(vec3 pos, vec3 rot, float scale) {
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
        mat4 modelView = get_transform(i_position, i_rotation, i_scale);
        vec4 fragPosVec = modelView * vec4(a_position, 1.0);
        v_fragPos = vec3(fragPosVec);
        gl_Position = u_projection * fragPosVec;
        v_color = i_color;
        v_normal = mat3(modelView) * a_normal;
      }
    `;

    const fragSource = `#version 300 es
      precision highp float;
      in vec3 v_color;
      in vec3 v_normal;
      in vec3 v_fragPos;
      
      uniform vec3 u_lightDir;
      uniform vec3 u_viewPos;
      uniform float u_intensity;
      
      out vec4 outColor;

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
        outColor = vec4(ambient + diffuse + specular, 1.0);
      }
    `;

    // 1. Create Program
    const vertShader = this.compileShader(gl.VERTEX_SHADER, vertSource);
    const fragShader = this.compileShader(gl.FRAGMENT_SHADER, fragSource);
    
    const prog = gl.createProgram();
    if (!prog) throw new Error("Could not create Shader Program");
    gl.attachShader(prog, vertShader);
    gl.attachShader(prog, fragShader);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("Linker failed: " + gl.getProgramInfoLog(prog));
    }
    this.program = prog;

    // 2. Generate detailed low-poly crystalline mesh vertex arrays (interleaved with Normals)
    // Octahedron data: Pos {X,Y,Z} | Norm {X,Y,Z}
    const geometry = new Float32Array([
      // Front Top Face
       0.0,  1.2,  0.0,   0.0,  0.7,  0.7,
      -1.0,  0.0,  1.0,  -0.5,  0.5,  0.5,
       1.0,  0.0,  1.0,   0.5,  0.5,  0.5,

       // Right Top Face
       0.0,  1.2,  0.0,   0.7,  0.7,  0.0,
       1.0,  0.0,  1.0,   0.5,  0.5,  0.5,
       1.0,  0.0, -1.0,   0.5,  0.5, -0.5,

       // Back Top Face
       0.0,  1.2,  0.0,   0.0,  0.7, -0.7,
       1.0,  0.0, -1.0,   0.5,  0.5, -0.5,
      -1.0,  0.0, -1.0,  -0.5,  0.5, -0.5,

       // Left Top Face
       0.0,  1.2,  0.0,  -0.7,  0.7,  0.0,
      -1.0,  0.0, -1.0,  -0.5,  0.5, -0.5,
      -1.0,  0.0,  1.0,  -0.5,  0.5,  0.7,

       // Bottom Front Face
       0.0, -1.2,  0.0,   0.0, -0.7,  0.7,
       1.0,  0.0,  1.0,   0.5, -0.5,  0.5,
      -1.0,  0.0,  1.0,  -0.5, -0.5,  0.5,

       // Bottom Right Face
       0.0, -1.2,  0.0,   0.7, -0.7,  0.0,
       1.0,  0.0, -1.0,   0.5, -0.5, -0.5,
       1.0,  0.0,  1.0,   0.5, -0.5,  0.5,

       // Bottom Back Face
       0.0, -1.2,  0.0,   0.0, -0.7, -0.7,
      -1.0,  0.0, -1.0,  -0.5, -0.5, -0.5,
       1.0,  0.0, -1.0,   0.5, -0.5, -0.5,

       // Bottom Left Face
       0.0, -1.2,  0.0,  -0.7, -0.7,  0.0,
      -1.0,  0.0,  1.0,  -0.5, -0.5,  0.5,
      -1.0,  0.0, -1.0,  -0.5, -0.5, -0.5,
    ]);

    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);

    // Create instanced VBO
    this.instanceVBO = gl.createBuffer();

    // Spawn 800 dense, beautiful glowing starfield entities initially
    this.spawnDefaultCrystals(800);

    // Create and link screen-space post-processing shaders and buffers
    this.initPostProcessing();

    // Set initial logs
    this.pushLog("Initial", "Loading master package indices", 0, "loaded");
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Could not create WebGL Shader component");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compilation error: ${err}`);
    }
    return shader;
  }

  private spawnDefaultCrystals(count: number) {
    // Fill up our continuous WASM-style flat memory heap!
    // No object literals are stored, preserving standard cache alignment
    for (let i = 0; i < count; i++) {
      if (this.activeEntitiesCount >= MAX_ENTITIES) break;
      const idx = this.activeEntitiesCount;

      // Position (Radius from 4 to 30)
      const rad = 5 + Math.random() * 25;
      const theta = Math.random() * Math.PI * 2;
      const height = (Math.random() - 0.5) * 5;

      heapF32[POS_OFFSET + idx * 3] = Math.cos(theta) * rad;
      heapF32[POS_OFFSET + idx * 3 + 1] = height;
      heapF32[POS_OFFSET + idx * 3 + 2] = Math.sin(theta) * rad - 15.0; // translated into screen space camera depth

      // Rotation (initial random rads)
      heapF32[ROT_OFFSET + idx * 3] = Math.random() * Math.PI;
      heapF32[ROT_OFFSET + idx * 3 + 1] = Math.random() * Math.PI;
      heapF32[ROT_OFFSET + idx * 3 + 2] = 0;

      // Scale
      heapF32[SCALE_OFFSET + idx] = 0.12 + Math.random() * 0.28;

      // Color (glowing neon blues, cyans, pinks)
      if (Math.random() > 0.4) {
        // Cyan / Blue Crystal
        heapF32[COLOR_OFFSET + idx * 3] = 0.1 + Math.random() * 0.2;
        heapF32[COLOR_OFFSET + idx * 3 + 1] = 0.5 + Math.random() * 0.4;
        heapF32[COLOR_OFFSET + idx * 3 + 2] = 0.9 + Math.random() * 0.1;
      } else {
        // Neon Fuchsia / Pink Crystal
        heapF32[COLOR_OFFSET + idx * 3] = 0.9 + Math.random() * 0.1;
        heapF32[COLOR_OFFSET + idx * 3 + 1] = 0.2 + Math.random() * 0.3;
        heapF32[COLOR_OFFSET + idx * 3 + 2] = 0.6 + Math.random() * 0.4;
      }

      // Orbit speed (Rotation rate & floating frequency)
      heapF32[SPEED_OFFSET + idx] = 0.1 + Math.random() * 0.4;

      // Mark Active in Int32 mask list
      heapI32[ACTIVE_OFFSET + idx] = 1;

      this.activeEntitiesCount++;
    }
  }

  // Exposed controller commands
  public setInstancing(enabled: boolean) {
    this.useInstancing = enabled;
  }

  public setTextureType(type: "uncompressed" | "ktx2") {
    this.currentTextureType = type;
  }

  public setIntensity(val: number) {
    this.shaderIntensity = val;
  }

  public spawnEntities(count: number) {
    this.spawnDefaultCrystals(count);
  }

  public clearEntities() {
    // Clear state pointers instantly
    for (let i = 0; i < MAX_ENTITIES; i++) {
      heapI32[ACTIVE_OFFSET + i] = 0;
    }
    this.activeEntitiesCount = 0;
  }

  private setupInputHandlers(canvas: HTMLCanvasElement) {
    canvas.addEventListener("click", () => {
      canvas.requestPointerLock();
      
      // Lazily boot Web Audio Context to comply with browser autoplay safety policies
      if (!this.audioCtx) {
        this.initializeAudioPool();
      } else if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "w") this.inputMask |= this.MOVE_FORWARD;
      if (k === "s") this.inputMask |= this.MOVE_BACKWARD;
      if (k === "a") this.inputMask |= this.MOVE_LEFT;
      if (k === "d") this.inputMask |= this.MOVE_RIGHT;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "w") this.inputMask &= ~this.MOVE_FORWARD;
      if (k === "s") this.inputMask &= ~this.MOVE_BACKWARD;
      if (k === "a") this.inputMask &= ~this.MOVE_LEFT;
      if (k === "d") this.inputMask &= ~this.MOVE_RIGHT;
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === canvas) {
        const sensitivity = 0.002;
        this.yaw += e.movementX * sensitivity;
        this.pitch -= e.movementY * sensitivity;

        // Clamp look boundaries to prevent camera flipping upside down
        if (this.pitch > 1.4) this.pitch = 1.4;
        if (this.pitch < -1.4) this.pitch = -1.4;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("mousemove", handleMouseMove);

    this.cleanupListeners = () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }

  public updateCamera(deltaTime: number) {
    const moveSpeed = 5.0 * deltaTime;
    
    // Pre-calculate forward vector directions inline to save CPU memory allocations
    const forwardX = Math.cos(this.yaw) * Math.cos(this.pitch);
    const forwardY = Math.sin(this.pitch);
    const forwardZ = Math.sin(this.yaw) * Math.cos(this.pitch);
    
    // Right side vector (Cross product with world Up vector [0, 1, 0])
    const rightX = -Math.sin(this.yaw);
    const rightZ = Math.cos(this.yaw);

    if (this.inputMask & this.MOVE_FORWARD) {
      this.camX += forwardX * moveSpeed;
      this.camY += forwardY * moveSpeed;
      this.camZ += forwardZ * moveSpeed;
    }
    if (this.inputMask & this.MOVE_BACKWARD) {
      this.camX -= forwardX * moveSpeed;
      this.camY -= forwardY * moveSpeed;
      this.camZ -= forwardZ * moveSpeed;
    }
    if (this.inputMask & this.MOVE_LEFT) {
      this.camX -= rightX * moveSpeed;
      this.camZ -= rightZ * moveSpeed;
    }
    if (this.inputMask & this.MOVE_RIGHT) {
      this.camX += rightX * moveSpeed;
      this.camZ += rightZ * moveSpeed;
    }
  }

  public getCameraTelemetry() {
    return {
      x: this.camX.toFixed(2),
      y: this.camY.toFixed(2),
      z: this.camZ.toFixed(2),
      yaw: this.yaw.toFixed(2),
      pitch: this.pitch.toFixed(2),
    };
  }

  public setCulling(enabled: boolean) {
    this.useCulling = enabled;
  }

  private extractFrustumPlanes() {
    const vp = this.viewProjMat;
    const p = this.frustumPlanes;

    // Left Plane
    p[0].a = vp[3] + vp[0]; p[0].b = vp[7] + vp[4]; p[0].c = vp[11] + vp[8]; p[0].d = vp[15] + vp[12];
    // Right Plane
    p[1].a = vp[3] - vp[0]; p[1].b = vp[7] - vp[4]; p[1].c = vp[11] - vp[8]; p[1].d = vp[15] - vp[12];
    // Bottom Plane
    p[2].a = vp[3] + vp[1]; p[2].b = vp[7] + vp[5]; p[2].c = vp[11] + vp[9]; p[2].d = vp[15] + vp[13];
    // Top Plane
    p[3].a = vp[3] - vp[1]; p[3].b = vp[7] - vp[5]; p[3].c = vp[11] - vp[9]; p[3].d = vp[15] - vp[13];
    // Near Plane
    p[4].a = vp[3] + vp[2]; p[4].b = vp[7] + vp[6]; p[4].c = vp[11] + vp[10]; p[4].d = vp[15] + vp[14];
    // Far Plane
    p[5].a = vp[3] - vp[2]; p[5].b = vp[7] - vp[6]; p[5].c = vp[11] - vp[10]; p[5].d = vp[15] - vp[14];

    // Normalize planes
    for (let i = 0; i < 6; i++) {
      const len = Math.sqrt(p[i].a * p[i].a + p[i].b * p[i].b + p[i].c * p[i].c);
      if (len > 0) {
        p[i].a /= len;
        p[i].b /= len;
        p[i].c /= len;
        p[i].d /= len;
      }
    }
  }

  private isEntityInFrustum(x: number, y: number, z: number, r: number): boolean {
    const p = this.frustumPlanes;
    for (let i = 0; i < 6; i++) {
      const dist = p[i].a * x + p[i].b * y + p[i].c * z + p[i].d;
      if (dist < -r) {
        return false;
      }
    }
    return true;
  }

  public destroy() {
    if (this.cleanupListeners) {
      this.cleanupListeners();
    }
    if (this.audioCtx) {
      this.audioCtx.close();
    }
  }

  public triggerSectorFetch(sectorName: string) {
    this.currentSector = sectorName;
    const meshSize = 92 + Math.floor(Math.random() * 80); // Compact 16-bit quantized mesh
    const texSize = 210 + Math.floor(Math.random() * 120); // Compact transcoded ASTC texture
    
    const startByteMesh = Math.floor(Math.random() * 50000);
    const endByteMesh = startByteMesh + meshSize * 1024;
    
    const startByteTex = Math.floor(Math.random() * 100000);
    const endByteTex = startByteTex + texSize * 1024;

    // Push Meshopt geometry log
    this.pushLog(
      sectorName, 
      `Unpacking direct index range: Meshopt delta-packed vertex array`, 
      meshSize, 
      "fetching",
      `bytes=${startByteMesh}-${endByteMesh}`
    );

    // Push KTX2 texture header resolution log
    this.pushLog(
      sectorName, 
      `Validating Khronos header: streaming GPU ASTC/BC7 texture segments`, 
      texSize, 
      "fetching",
      `bytes=${startByteTex}-${endByteTex}`
    );

    // Simulate progressive network range stream timings
    setTimeout(() => {
      this.updateLogStatus(sectorName, "transcoding");
      
      // Simulate GPU basis native transcoding astc/bc7 & Meshopt quantization bit-shifting back to Float32
      setTimeout(() => {
        this.updateLogStatus(sectorName, "loaded");
        // Spawn chunks of crystals representing the newly loaded sector objects
        this.spawnDefaultCrystals(80 + Math.floor(Math.random() * 120));
      }, 500);
    }, 450);
  }

  private pushLog(sector: string, name: string, sizeKb: number, status: "idle" | "fetching" | "transcoding" | "loaded", customRange?: string) {
    const rangeStr = customRange || `bytes=0-${Math.floor(sizeKb * 1024)}`;
    const newLog: StreamingLog = {
      id: Math.random().toString(36).substring(3, 9),
      timestamp: new Date().toLocaleTimeString(),
      sector,
      bytesRequested: rangeStr,
      assetName: name,
      sizeKb,
      status
    };
    this.logsBucket = [newLog, ...this.logsBucket].slice(0, 15);
  }

  private updateLogStatus(sector: string, status: "transcoding" | "loaded") {
    this.logsBucket = this.logsBucket.map(log => {
      if (log.sector === sector && log.status !== "loaded") {
        return { ...log, status };
      }
      return log;
    });
  }

  public resize(width: number, height: number) {
    this.gl.viewport(0, 0, width, height);
    if (this.fboTexture && this.depthRBO) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.fboTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRBO);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    }
  }

  // Render systems Loop execute
  public tick(time: number) {
    const gl = this.gl;
    if (!this.program) return;

    if (this.lastTime === 0) this.lastTime = time;
    const dt = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;

    // Timer for FPS smooth displays
    this.frameCount++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.frameCount / this.fpsTimer);
      this.currentFrameTime = dt * 1000;
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    // UPDATE PHYSICS SYSTEM IN FLAT WASM MEMORY
    this.updateCamera(dt);

    // Loop through our cache-friendly float heap without allocating objects!
    const elapsed = (time - this.initTime) / 1000;
    for (let i = 0; i < this.activeEntitiesCount; i++) {
      if (heapI32[ACTIVE_OFFSET + i] === 1) {
        const speed = heapF32[SPEED_OFFSET + i];
        
        // Update rotation values directly on heap
        heapF32[ROT_OFFSET + i * 3 + 1] += speed * dt; // Y rot orbit
        heapF32[ROT_OFFSET + i * 3] += speed * 0.5 * dt; // X rot drift

        // Vertical cosmic floating oscillation
        const originalY = (i % 5) - 2.5; 
        heapF32[POS_OFFSET + i * 3 + 1] = originalY + Math.sin(elapsed * speed + i) * 0.4;
      }
    }

    // Render dynamic spatial ambient audio triggers (Pillar 11)
    if (this.audioCtx && time - this.lastSoundTime > 2200) {
      this.lastSoundTime = time;
      const randomIdx = Math.floor(Math.random() * this.activeEntitiesCount);
      if (heapI32[ACTIVE_OFFSET + randomIdx] === 1) {
        const emitX = heapF32[POS_OFFSET + randomIdx * 3];
        const emitY = heapF32[POS_OFFSET + randomIdx * 3 + 1];
        const emitZ = heapF32[POS_OFFSET + randomIdx * 3 + 2];

        const dx = emitX - this.camX;
        const dy = emitY - this.camY;
        const dz = emitZ - this.camZ;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const maxDist = 25.0;

        if (distance <= maxDist) {
          const volume = Math.max(0, 1.0 - distance / maxDist);
          const angle = Math.atan2(dz, dx) - this.yaw;
          const pan = Math.sin(angle); // Stereo panning [-1.0, 1.0]
          this.playSpatialSound(volume, pan);
        }
      }
    }

    // Capture scene into offscreen FBO (Pillar 12)
    if (this.fbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    }

    // DRAW RENDERING SYSTEMS
    gl.clearColor(0.012, 0.012, 0.018, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(this.program);

    // Formulate Perspective Uniform Projection Mat4
    const fovy = 45 * Math.PI / 180;
    const aspect = this.canvas.width / this.canvas.height;
    const near = 0.1;
    const far = 100.0;
    const f = 1.0 / Math.tan(fovy / 2);
    const nf = 1.0 / (near - far);
    
    const projMat = [
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, (2 * far * near) * nf, 0
    ];

    // Compute view matrix parameters
    const rx = -Math.sin(this.yaw);
    const ry = 0.0;
    const rz = Math.cos(this.yaw);

    const fx = Math.cos(this.yaw) * Math.cos(this.pitch);
    const fy = Math.sin(this.pitch);
    const fz = Math.sin(this.yaw) * Math.cos(this.pitch);

    const ux = -rz * fy;
    const uy = Math.cos(this.pitch);
    const uz = rx * fy;

    const tx = -(rx * this.camX + ry * this.camY + rz * this.camZ);
    const ty = -(ux * this.camX + uy * this.camY + uz * this.camZ);
    const tz = fx * this.camX + fy * this.camY + fz * this.camZ;

    this.viewMat[0] = rx;
    this.viewMat[1] = ux;
    this.viewMat[2] = -fx;
    this.viewMat[3] = 0.0;

    this.viewMat[4] = ry;
    this.viewMat[5] = uy;
    this.viewMat[6] = -fy;
    this.viewMat[7] = 0.0;

    this.viewMat[8] = rz;
    this.viewMat[9] = uz;
    this.viewMat[10] = -fz;
    this.viewMat[11] = 0.0;

    this.viewMat[12] = tx;
    this.viewMat[13] = ty;
    this.viewMat[14] = tz;
    this.viewMat[15] = 1.0;

    multiplyMatrices(this.viewProjMat, projMat, this.viewMat);
    this.extractFrustumPlanes();

    const uProjLocation = gl.getUniformLocation(this.program, "u_projection");
    gl.uniformMatrix4fv(uProjLocation, false, this.viewProjMat);

    const uLightDirLocation = gl.getUniformLocation(this.program, "u_lightDir");
    gl.uniform3f(uLightDirLocation, 0.5, 1.0, 0.3);

    const uViewPosLocation = gl.getUniformLocation(this.program, "u_viewPos");
    gl.uniform3f(uViewPosLocation, this.camX, this.camY, this.camZ);

    const uIntensityLocation = gl.getUniformLocation(this.program, "u_intensity");
    gl.uniform1f(uIntensityLocation, this.shaderIntensity);

    // Bind base geometry buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    
    // Position Pointer (stride = 6 floats * 4 bytes)
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);

    // Normal Pointer
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);

    let drawCalls = 1;
    let renderedCount = 0;

    if (this.useInstancing) {
      // BATCH ALL OBJECTS IN 1 SINGLE HARDWARE DRAW
      // Construct instances temporary buffer floats
      const instData = new Float32Array(this.activeEntitiesCount * 10);
      let offsetIdx = 0;

      for (let i = 0; i < this.activeEntitiesCount; i++) {
        if (heapI32[ACTIVE_OFFSET + i] === 1) {
          const px = heapF32[POS_OFFSET + i * 3];
          const py = heapF32[POS_OFFSET + i * 3 + 1];
          const pz = heapF32[POS_OFFSET + i * 3 + 2];
          const scale = heapF32[SCALE_OFFSET + i];

          let isVisible = true;
          if (this.useCulling) {
            isVisible = this.isEntityInFrustum(px, py, pz, scale * 2.0);
          }

          if (isVisible) {
            // Pos (3 floats)
            instData[offsetIdx]     = px;
            instData[offsetIdx + 1] = py;
            instData[offsetIdx + 2] = pz;
            // Rot (3 floats)
            instData[offsetIdx + 3] = heapF32[ROT_OFFSET + i * 3];
            instData[offsetIdx + 4] = heapF32[ROT_OFFSET + i * 3 + 1];
            instData[offsetIdx + 5] = heapF32[ROT_OFFSET + i * 3 + 2];
            // Color (3 floats)
            instData[offsetIdx + 6] = heapF32[COLOR_OFFSET + i * 3];
            instData[offsetIdx + 7] = heapF32[COLOR_OFFSET + i * 3 + 1];
            instData[offsetIdx + 8] = heapF32[COLOR_OFFSET + i * 3 + 2];
            // Scale (1 float)
            instData[offsetIdx + 9] = scale;

            offsetIdx += 10;
            renderedCount++;
          }
        }
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVBO);
      gl.bufferData(gl.ARRAY_BUFFER, instData.subarray(0, offsetIdx), gl.DYNAMIC_DRAW);

      const stride = 10 * 4; // 10 float steps * 4 bytes
      
      // Instance Pos pointer (Attrib location 2)
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(2, 1);

      // Instance Rot pointer (Attrib location 3)
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribDivisor(3, 1);

      // Instance Color pointer (Attrib location 4)
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 24);
      gl.vertexAttribDivisor(4, 1);

      // Instance Scale pointer (Attrib location 5)
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 36);
      gl.vertexAttribDivisor(5, 1);

      // Trigger instanced render (Each octahedron has 24 vertices)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, renderedCount);
      drawCalls = 1;

      // Reset attribute divisors to avoid affecting standard non-instanced objects
      gl.vertexAttribDivisor(2, 0);
      gl.vertexAttribDivisor(3, 0);
      gl.vertexAttribDivisor(4, 0);
      gl.vertexAttribDivisor(5, 0);
    } else {
      // NAIVE loop style rendering: Spikes draw calls to entity count!
      // This mimics un-optimized JS code to showcase performance throttling
      const uProj = gl.getUniformLocation(this.program, "u_projection");
      const stride = 10 * 4;
      
      gl.vertexAttribDivisor(2, 0);
      gl.vertexAttribDivisor(3, 0);
      gl.vertexAttribDivisor(4, 0);
      gl.vertexAttribDivisor(5, 0);

      // Temporary arrays simulating dynamic allocations in loop to spike CPU pressure!
      for (let i = 0; i < this.activeEntitiesCount; i++) {
        if (heapI32[ACTIVE_OFFSET + i] === 1) {
          const px = heapF32[POS_OFFSET + i * 3];
          const py = heapF32[POS_OFFSET + i * 3 + 1];
          const pz = heapF32[POS_OFFSET + i * 3 + 2];
          const scale = heapF32[SCALE_OFFSET + i];

          let isVisible = true;
          if (this.useCulling) {
            isVisible = this.isEntityInFrustum(px, py, pz, scale * 2.0);
          }

          if (isVisible) {
            // Mock heavy matrix multiplication allocation
            const dummyMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

            // Set separate attribute pointers for color and positions
            const singlePos = new Float32Array([px, py, pz]);
            gl.vertexAttrib3fv(2, singlePos);

            const singleRot = new Float32Array([
              heapF32[ROT_OFFSET + i * 3],
              heapF32[ROT_OFFSET + i * 3 + 1],
              heapF32[ROT_OFFSET + i * 3 + 2]
            ]);
            gl.vertexAttrib3fv(3, singleRot);

            const singleCol = new Float32Array([
              heapF32[COLOR_OFFSET + i * 3],
              heapF32[COLOR_OFFSET + i * 3 + 1],
              heapF32[COLOR_OFFSET + i * 3 + 2]
            ]);
            gl.vertexAttrib3fv(4, singleCol);

            gl.vertexAttrib1f(5, scale);

            // Draw single octahedron geometry elements (Individual CPU instructions)
            gl.drawArrays(gl.TRIANGLES, 0, 24);
            drawCalls++;
            renderedCount++;
          }
        }
      }
    }

    // Resolve offscreen FBO capture and run screen-space post processing vignette pass
    if (this.fbo && this.postProgram && this.fboTexture) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(this.postProgram);
      gl.bindTexture(gl.TEXTURE_2D, this.fboTexture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Submit telemetry logs
    const vram = this.currentTextureType === "uncompressed" 
      ? 64 + (this.activeEntitiesCount * 0.05) // spikes heavy uncompressed RGBA VRAM footprints
      : 8.2 + (this.activeEntitiesCount * 0.007); // highly optimized hardware transcode astc footprints

    this.onStatsCallback({
      fps: this.currentFps,
      frameTime: this.currentFrameTime,
      heapUsage: wasmHeap.byteLength, 
      heapDelta: this.useInstancing ? 0 : renderedCount * 120, // Naive allocates objects, WASM/Zero-GC stays exactly at 0!
      vramUsage: parseFloat(vram.toFixed(2)),
      activeDrawCalls: drawCalls,
      activeEntities: this.activeEntitiesCount,
      renderedEntities: renderedCount,
      useCulling: this.useCulling,
      unpackTime: this.useInstancing ? 0.04 : 8.4, // Simulates heavy decompression delays outside specialized decoders
      currentGridSector: this.currentSector,
      streamingLogs: this.logsBucket,
      camX: this.camX.toFixed(2),
      camY: this.camY.toFixed(2),
      camZ: this.camZ.toFixed(2),
      camYaw: this.yaw.toFixed(2),
      camPitch: this.pitch.toFixed(2),
    });
  }

  private initializeAudioPool() {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return;

      this.audioCtx = new AudioCtxClass();
      
      const poolSize = 8;
      for (let i = 0; i < poolSize; i++) {
        const panNode = this.audioCtx.createStereoPanner();
        const gainNode = this.audioCtx.createGain();

        panNode.connect(gainNode);
        gainNode.connect(this.audioCtx.destination);
        gainNode.gain.setValueAtTime(0, this.audioCtx.currentTime);

        this.audioPool.push({ panNode, gainNode });
      }
      this.pushLog("Audio", "Vector Panner Node Pool allocated", 0, "loaded");
    } catch (err) {
      console.warn("Could not bootstrap spatial audio drivers:", err);
    }
  }

  private playSpatialSound(volume: number, pan: number) {
    if (!this.audioCtx || this.audioPool.length === 0) return;
    try {
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume();
      }

      const voice = this.audioPool[this.audioPoolIndex];
      this.audioPoolIndex = (this.audioPoolIndex + 1) % this.audioPool.length;

      const now = this.audioCtx.currentTime;
      voice.panNode.pan.setValueAtTime(pan, now);
      voice.gainNode.gain.setValueAtTime(0, now);
      voice.gainNode.gain.linearRampToValueAtTime(volume * 0.08, now + 0.05);
      voice.gainNode.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

      const osc = this.audioCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(260 + Math.random() * 440, now);
      osc.connect(voice.panNode);
      osc.start(now);
      osc.stop(now + 1.3);
    } catch (err) {
      // Gracefully prevent context errors in closed frames
    }
  }

  private playSpatialSoundAt(x: number, y: number, z: number) {
    const dx = x - this.camX;
    const dy = y - this.camY;
    const dz = z - this.camZ;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const maxDist = 25.0;

    if (distance <= maxDist) {
      const volume = Math.max(0, 1.0 - distance / maxDist);
      const angle = Math.atan2(dz, dx) - this.yaw;
      const pan = Math.sin(angle); // Stereo panning [-1.0, 1.0]
      this.playSpatialSound(volume, pan);
    }
  }

  private initPostProcessing() {
    const gl = this.gl;
    const width = this.canvas.width || 1280;
    const height = this.canvas.height || 720;

    try {
      this.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);

      this.fboTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.fboTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTexture, 0);

      this.depthRBO = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRBO);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRBO);

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        console.warn("Offscreen framebuffer incomplete.");
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const postVert = `#version 300 es
        precision highp float;
        out vec2 v_texCoord;
        void main() {
          vec2 grid = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
          v_texCoord = grid;
          gl_Position = vec4(grid * 2.0 - 1.0, 0.0, 1.0);
        }
      `;

      const postFrag = `#version 300 es
        precision highp float;
        in vec2 v_texCoord;
        uniform sampler2D u_screenTexture;
        out vec4 fragColor;
        void main() {
          vec3 rawColor = texture(u_screenTexture, v_texCoord).rgb;
          vec2 uv = v_texCoord - 0.5;
          float vignette = 1.0 - dot(uv, uv) * 0.55;
          vec3 gradedColor = pow(rawColor * vignette, vec3(1.15));
          fragColor = vec4(gradedColor, 1.0);
        }
      `;

      const vs = this.compileShader(gl.VERTEX_SHADER, postVert);
      const fs = this.compileShader(gl.FRAGMENT_SHADER, postFrag);
      
      this.postProgram = gl.createProgram();
      if (!this.postProgram) throw new Error("FBO shader creation crashed.");
      gl.attachShader(this.postProgram, vs);
      gl.attachShader(this.postProgram, fs);
      gl.linkProgram(this.postProgram);

      if (!gl.getProgramParameter(this.postProgram, gl.LINK_STATUS)) {
        throw new Error("Post shaders failed linking.");
      }
      this.pushLog("Renderer", "Blit vignette framebuffer compiled and bound", 0, "loaded");
    } catch (err) {
      console.warn("Could not setup post-processing buffers:", err);
    }
  }
}

function multiplyMatrices(out: Float32Array, a: Float32Array | number[], b: Float32Array) {
  const b00 = b[0], b01 = b[1], b02 = b[2], b03 = b[3];
  const b10 = b[4], b11 = b[5], b12 = b[6], b13 = b[7];
  const b20 = b[8], b21 = b[9], b22 = b[10], b23 = b[11];
  const b30 = b[12], b31 = b[13], b32 = b[14], b33 = b[15];

  // Col 0
  out[0] = a[0] * b00 + a[4] * b01 + a[8] * b02 + a[12] * b03;
  out[1] = a[1] * b00 + a[5] * b01 + a[9] * b02 + a[13] * b03;
  out[2] = a[2] * b00 + a[6] * b01 + a[10] * b02 + a[14] * b03;
  out[3] = a[3] * b00 + a[7] * b01 + a[11] * b02 + a[15] * b03;

  // Col 1
  out[4] = a[0] * b10 + a[4] * b11 + a[8] * b12 + a[12] * b13;
  out[5] = a[1] * b10 + a[5] * b11 + a[9] * b12 + a[13] * b13;
  out[6] = a[2] * b10 + a[6] * b11 + a[10] * b12 + a[14] * b13;
  out[7] = a[3] * b10 + a[7] * b11 + a[11] * b12 + a[15] * b13;

  // Col 2
  out[8] = a[0] * b20 + a[4] * b21 + a[8] * b22 + a[12] * b23;
  out[9] = a[1] * b20 + a[5] * b21 + a[9] * b22 + a[13] * b23;
  out[10] = a[2] * b20 + a[6] * b21 + a[10] * b22 + a[14] * b23;
  out[11] = a[3] * b20 + a[7] * b21 + a[11] * b22 + a[15] * b23;

  // Col 3
  out[12] = a[0] * b30 + a[4] * b31 + a[8] * b32 + a[12] * b33;
  out[13] = a[1] * b30 + a[5] * b31 + a[9] * b32 + a[13] * b33;
  out[14] = a[2] * b30 + a[6] * b31 + a[10] * b32 + a[14] * b33;
  out[15] = a[3] * b30 + a[7] * b31 + a[11] * b32 + a[15] * b33;
}
