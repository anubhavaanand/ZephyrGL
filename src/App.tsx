import React, { useState, useEffect, useRef } from "react";
import { ClientEngine } from "./utils/engine";
import { EngineStats, StreamingLog } from "./types";
import ConsoleHeader from "./components/ConsoleHeader";
import StatsGrid from "./components/StatsGrid";
import ControlPanel from "./components/ControlPanel";
import SourceExplorer from "./components/SourceExplorer";
import { Terminal, Crosshair, HardDrive, Compass, HelpCircle, Layers } from "lucide-react";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ClientEngine | null>(null);
  const animationFrameIdRef = useRef<number | null>(null);

  // Responsive state parameters that route straight into WebGL
  const [useInstancing, setUseInstancing] = useState(true);
  const [useCulling, setUseCulling] = useState(true);
  const [textureType, setTextureType] = useState<"uncompressed" | "ktx2" >("ktx2");
  const [shaderIntensity, setShaderIntensity] = useState(1.1);
  const [currentSector, setCurrentSector] = useState("Sector Alpha");

  // Real-time stats dispatched directly from our WebAssembly-simulating Zero-GC loop
  const [stats, setStats] = useState<EngineStats>({
    fps: 0,
    frameTime: 0,
    heapUsage: 2097152, // Fixed 2MB representing WASM memory allocation
    heapDelta: 0,
    vramUsage: 8.2,
    activeDrawCalls: 1,
    activeEntities: 800,
    renderedEntities: 800,
    useCulling: true,
    unpackTime: 0.04,
    currentGridSector: "Sector Alpha",
    streamingLogs: []
  });

  // Watch for dynamic instancing toggles
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setInstancing(useInstancing);
    }
  }, [useInstancing]);

  // Watch for frustum culling toggles
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setCulling(useCulling);
    }
  }, [useCulling]);

  // Watch for texture decompression swaps
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setTextureType(textureType);
    }
  }, [textureType]);

  // Watch for lighting uniform shifts
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setIntensity(shaderIntensity);
    }
  }, [shaderIntensity]);

  // Initialize raw WebGL2 Engine Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const activeEngine = new ClientEngine(canvas, (updatedStats: EngineStats) => {
        setStats(updatedStats);
      });
      engineRef.current = activeEngine;

      // Handle direct responsive container resize bindings
      const handleResize = () => {
        const dpr = window.devicePixelRatio || 1;
        const displayWidth = canvas.parentElement?.clientWidth || window.innerWidth;
        const displayHeight = canvas.parentElement?.clientHeight || 400;

        canvas.width = Math.floor(displayWidth * dpr);
        canvas.height = Math.floor(displayHeight * dpr);
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${displayHeight}px`;

        activeEngine.resize(canvas.width, canvas.height);
      };

      // Set initial size
      handleResize();

      const resizeObserver = new ResizeObserver(() => {
        handleResize();
      });
      if (canvas.parentElement) {
        resizeObserver.observe(canvas.parentElement);
      }

      // Zero-GC loop thread running inside requestAnimationFrame
      const loop = (timestamp: number) => {
        activeEngine.tick(timestamp);
        animationFrameIdRef.current = requestAnimationFrame(loop);
      };

      animationFrameIdRef.current = requestAnimationFrame(loop);

      // Cleanup on unmount
      return () => {
        resizeObserver.disconnect();
        if (animationFrameIdRef.current) {
          cancelAnimationFrame(animationFrameIdRef.current);
        }
        activeEngine.destroy();
      };
    } catch (err) {
      console.error("Critical: Could not bootstrap WebGL2 simulator loop:", err);
    }
  }, []);

  const handleSpawn = (count: number) => {
    if (engineRef.current) {
      engineRef.current.spawnEntities(count);
    }
  };

  const handleClear = () => {
    if (engineRef.current) {
      engineRef.current.clearEntities();
    }
  };

  const handleSectorTrigger = (sector: string) => {
    setCurrentSector(sector);
    if (engineRef.current) {
      engineRef.current.triggerSectorFetch(sector);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080a] text-gray-100 flex flex-col font-sans selection:bg-cyan-500/20 selection:text-cyan-300">
      {/* HUD Station header */}
      <ConsoleHeader activeEntities={stats.activeEntities} fps={stats.fps} />

      {/* Main Worksite Dashboard Frame */}
      <main className="flex-1 p-4 md:p-6 space-y-6 max-w-7xl mx-auto w-full">
        {/* Bento Board: Viewport Sidebar layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Hardware Viewport (7 cols on lg) */}
          <div className="lg:col-span-7 flex flex-col bg-gray-950 border border-gray-800 rounded overflow-hidden shadow-2xl relative group h-[460px] lg:h-auto">
            {/* Viewport Tech Header Bar */}
            <div className="bg-gray-950/90 px-4 py-2.5 border-b border-gray-900 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-cyan-400" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-gray-300 font-semibold">
                  WebGL2 Active Framebuffer Device
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[9px] font-mono text-gray-500 uppercase flex items-center gap-1">
                  <Compass className="h-3 w-3" />
                  3D SPACE ORBIT
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-ping" />
              </div>
            </div>

            {/* Viewport Overlay Crosshair UI */}
            <div className="absolute inset-x-4 top-14 bottom-4 border border-cyan-500/5 pointer-events-none z-10 flex flex-col justify-between p-4">
              <div className="flex justify-between items-start font-mono text-[9px] text-cyan-500/40">
                <div className="space-y-0.5">
                  <p>SYS.MODEL: SOA_CHUNKS</p>
                  <p>GRID: 60M_SECTOR</p>
                </div>
                <div className="text-right space-y-0.5">
                  <p>AXIS: MULTI_POINT</p>
                  <p>FOV: 45 DEG</p>
                </div>
              </div>

              {/* Scope Reticle Center indicator */}
              <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none opacity-20">
                <div className="h-12 w-12 border border-cyan-500 rounded-full flex items-center justify-center">
                  <div className="h-1.5 w-1.5 bg-cyan-400 rounded-full" />
                </div>
              </div>

              <div className="flex justify-between items-end font-mono text-[9px] text-cyan-500/40">
                <p>INSTANCES: {stats.activeEntities}</p>
                <p>DRAWS: {stats.activeDrawCalls}</p>
              </div>
            </div>

            {/* Core WebGL Canvas Element container */}
            <div className="flex-1 w-full bg-[#030406] overflow-hidden relative min-h-[300px]">
              <canvas
                id="active-sub-viewport"
                ref={canvasRef}
                className="w-full h-full block absolute inset-0 cursor-grab active:cursor-grabbing"
              />
            </div>
          </div>

          {/* Quick Metrics stats and logs (5 cols on lg) */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="bg-gray-950 border border-gray-800 rounded p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-xs font-mono font-semibold text-gray-200 uppercase tracking-wider pb-3 border-b border-gray-900 mb-4 flex items-center gap-1.5">
                  <Terminal className="h-4 w-4 text-cyan-400" />
                  Engine telemetry Diagnostics
                </h2>
                <p className="text-xs text-gray-400 font-mono leading-relaxed mb-4">
                  Dynamic performance metrics captured directly from the WASM simulation context. Notice the comparison between Instanced mode &amp; Naive loops.
                </p>
              </div>

              {/* Active performance gauges */}
              <div className="space-y-3.5">
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-gray-400 mb-1">
                    <span>FRAME INTERVAL LATENCY</span>
                    <span className="text-cyan-400">{stats.frameTime.toFixed(1)} ms</span>
                  </div>
                  <div className="bg-gray-900 h-2 rounded overflow-hidden">
                    <div
                      className={`h-full rounded transition-all duration-300 ${stats.frameTime < 16.7 ? "bg-cyan-500" : stats.frameTime < 33.3 ? "bg-amber-500" : "bg-red-500"}`}
                      style={{ width: `${Math.min((stats.frameTime / 40) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-mono text-gray-400 mb-1">
                    <span>ACTIVE GPU DRAW CALLS LIMITER (MAX: 5)</span>
                    <span className={stats.activeDrawCalls > 5 ? "text-amber-400" : "text-cyan-400"}>
                      {stats.activeDrawCalls} / 5
                    </span>
                  </div>
                  <div className="bg-gray-900 h-2 rounded overflow-hidden">
                    <div
                      className={`h-full rounded transition-all duration-300 ${stats.activeDrawCalls <= 5 ? "bg-cyan-500" : "bg-amber-500 animate-pulse"}`}
                      style={{ width: `${Math.min((stats.activeDrawCalls / 15) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-mono text-gray-400 mb-1">
                    <span>MEMORY ALLOCATION FLUX (GARBAGE COLLECTOR DELTA)</span>
                    <span className={stats.heapDelta > 0 ? "text-red-400 font-bold" : "text-emerald-400 font-bold"}>
                      {stats.heapDelta > 0 ? `+${(stats.heapDelta / 1024).toFixed(0)} KB/F` : "0 BYTES (WASM STRICT)"}
                    </span>
                  </div>
                  <div className="bg-gray-900 h-2 rounded overflow-hidden">
                    <div
                      className={`h-full rounded transition-all duration-300 ${stats.heapDelta === 0 ? "bg-emerald-500" : "bg-red-500 animate-pulse"}`}
                      style={{ width: stats.heapDelta === 0 ? "2%" : "85%" }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Quick architectural system card */}
            <div className="bg-gradient-to-r from-cyan-950/20 to-pink-950/20 border border-gray-800 rounded p-4 flex gap-3.5">
              <Layers className="h-5 w-5 text-pink-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-xs font-mono font-bold text-gray-200">
                  COLUMN D DEPLOYED PORT
                </h3>
                <p className="text-[11px] leading-relaxed text-gray-400 font-mono">
                  Quantized assets parsed through linear arrays and direct vertex attribute setups are loaded natively on the GPU. No uncompressed JPEG grids are stored, maintaining pristine memory.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Diagnostic readout cards */}
        <StatsGrid stats={stats} />

        {/* Runtime settings controllers */}
        <ControlPanel
          useInstancing={useInstancing}
          setUseInstancing={setUseInstancing}
          useCulling={useCulling}
          setUseCulling={setUseCulling}
          textureType={textureType}
          setTextureType={setTextureType}
          shaderIntensity={shaderIntensity}
          setShaderIntensity={setShaderIntensity}
          onSpawn={handleSpawn}
          onClear={handleClear}
          activeEntities={stats.activeEntities}
          currentSector={currentSector}
          onSectorTrigger={handleSectorTrigger}
          streamingLogs={stats.streamingLogs}
        />

        {/* Interactive Source Explorer */}
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Terminal className="h-4 w-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-widest text-gray-400">
              Pruned Crate Codebase &amp; Deploy Pipelines
            </h2>
          </div>
          <SourceExplorer />
        </div>
      </main>

      {/* Systems footer */}
      <footer className="border-t border-gray-900 bg-gray-950 py-5 px-6 mt-12 text-center text-xs font-mono text-gray-500">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <p>© 2026 ZephyrGL Systems Group Ltd. All rights reserved.</p>
          <div className="flex gap-4">
            <span className="hover:text-gray-300 cursor-pointer">Specs/API</span>
            <span>•</span>
            <span className="hover:text-gray-300 cursor-pointer">Bare Metal Docs</span>
            <span>•</span>
            <span className="hover:text-gray-300 cursor-pointer">WASM Ingest</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
