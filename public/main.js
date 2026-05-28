// ZephyrGL WebAssembly Loader and Zero-GC Game Loop Driver

import init, { Engine } from './wasm/zephyrgl_core.js';

async function main() {
  const canvas = document.getElementById('stage');
  if (!canvas) {
    console.error('Failed to locate WebGL2 canvas element (#stage)');
    return;
  }

  // Request raw WebGL2 context with optimized options
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: true,
    antialias: true,
    powerPreference: 'high-performance',
    premultipliedAlpha: false,
    preserveDrawingBuffer: false
  });

  if (!gl) {
    console.error('WebGL2 is not supported on this hardware configuration.');
    document.body.innerHTML = `
      <div style="color: #ff5555; padding: 20px; text-align: center;">
        <h3>WebGL2 Required</h3>
        <p>This bare-metal engine requires raw WebGL2. Please enable WebGL2 in your browser settings.</p>
      </div>
    `;
    return;
  }

  try {
    // Dynamically fetch and instantiate the WASM compiled core
    await init();
    console.log('ZephyrGL WASM core loaded successfully.');

    // Instantiate and pass context ownership to Rust-WASM Engine
    const engine = new Engine(gl);

    // Initial resize to match device pixel ratios
    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = Math.floor(window.innerWidth * dpr);
      const height = Math.floor(window.innerHeight * dpr);

      canvas.width = width;
      canvas.height = height;
      engine.resize(width, height);
    };

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // High fidelity ticks with zero JavaScript Garbage Collection overhead
    let lastTime = performance.now();

    function loop(time) {
      // Calculate delta-time securely in seconds
      const dt = Math.min((time - lastTime) / 1000, 0.1);
      lastTime = time;

      // Tick the engine
      engine.tick(dt);

      // Request next frame
      requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);

  } catch (error) {
    console.error('Failed to boot ZephyrGL systems core:', error);
  }
}

window.addEventListener('DOMContentLoaded', main);
