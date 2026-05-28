# ZephyrGL (Ultra-Lightweight Bare-Metal Web 3D Engine)

ZephyrGL is a zero-overhead, systems-level 3D rendering and game engine written in **Rust** and compiled to **WebAssembly (WASM)**. It utilizes raw **WebGL2** contexts and an optimized, cache-aligned **Entity Component System (ECS)** to achieve maximum hardware utilization directly on client browsers.

---

## Technical Architecture

### 1. Zero Garbage Collection
JavaScript is completely removed from the simulation loop. All math systems, matrix transformations, entity states, and mesh decoding are executed in Rust's linear WASM heap space. The JavaScript runner is relegated exclusively to trigger the browser's `requestAnimationFrame` and pump buffers into WebGL.

### 2. GPU Instanced Batching
Traditional engines run isolated render loops drawing individual entities sequentially. This causes heavy CPU-to-GPU bound context switches. ZephyrGL groups components in a Structure-of-Arrays (SoA) layout aligned to CPU caches, unpacking transform structures into a continuous Float32 slice, and issues only **1–3 instanced state draws** (`draw_arrays_instanced_with_i32`) per scene.

### 3. Progressive Out-of-Core Asset Streamer
For large-scale assets, ZephyrGL employs low-poly quantization (Meshopt) and native hardware-compressed transcoders (KTX2 / Basis Universal). In tandem, it triggers chunk-specific spatial load requests utilizing **HTTP Range Requests** to fetch isolated byte blocks dynamically without downloading the entire file at start-time.

---

## Directory Structure

```text
zephyrgl-engine/
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Actions CI/CD for Pages
├── core/
│   ├── Cargo.toml              # Rust project configuration
│   └── src/
│       ├── lib.rs              # WASM entry point & JS bindings
│       ├── ecs.rs              # Ultra-fast micro ECS
│       ├── renderer.rs         # WebGL2 context, shaders, & draw calls
│       └── math.rs             # Vector and Matrix multiplication utilities
├── public/
│   ├── index.html              # Main canvas element & entry point
│   ├── main.js                 # Minimal WASM loader and loop driver
│   └── styles.css              # Reset styles, 100% viewport canvas
└── README.md                   # Engine documentation
```

---

## Local Compilation & Setup

### Prerequisites
- Install **Rust**: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- Install **wasm-pack**: `cargo install wasm-pack`

### Build Command
Compile the wasm cargo package for dynamic module imports:
```bash
cd core
wasm-pack build --target web --release
```

### Static Hosting
Serve the `/public` root folder with any static local server (e.g. `npx serve public/` or Python's `http.server`).

