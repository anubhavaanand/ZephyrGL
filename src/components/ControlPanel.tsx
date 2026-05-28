import React from "react";
import { Play, RotateCcw, HelpCircle, HardDrive, Square, Flame, Radio, Settings, FileCode } from "lucide-react";
import { StreamingLog } from "../types";

interface ControlPanelProps {
  useInstancing: boolean;
  setUseInstancing: (val: boolean) => void;
  useCulling: boolean;
  setUseCulling: (val: boolean) => void;
  textureType: "uncompressed" | "ktx2";
  setTextureType: (val: "uncompressed" | "ktx2") => void;
  shaderIntensity: number;
  setShaderIntensity: (val: number) => void;
  onSpawn: (count: number) => void;
  onClear: () => void;
  activeEntities: number;
  currentSector: string;
  onSectorTrigger: (sector: string) => void;
  streamingLogs: StreamingLog[];
}

export default function ControlPanel({
  useInstancing,
  setUseInstancing,
  useCulling,
  setUseCulling,
  textureType,
  setTextureType,
  shaderIntensity,
  setShaderIntensity,
  onSpawn,
  onClear,
  activeEntities,
  currentSector,
  onSectorTrigger,
  streamingLogs
}: ControlPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* 1. Core Engine Parameters (8 cols on lg) */}
      <div className="lg:col-span-7 bg-gray-950 border border-gray-800 rounded p-5 flex flex-col justify-between">
        <div>
          <h2 className="text-xs font-mono font-semibold text-gray-200 uppercase tracking-wider pb-3 border-b border-gray-900 mb-4 flex items-center gap-1.5">
            <Settings className="h-3.5 w-3.5 text-cyan-400" />
            Core Runtime Controllers
          </h2>

          <div className="space-y-4">
            {/* Spawner System */}
            <div>
              <label className="block text-[10px] text-gray-400 font-mono uppercase mb-2">
                Parallel Entity Instantiations (Current: {activeEntities} / 10,000)
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  id="spawn-100-btn"
                  onClick={() => onSpawn(100)}
                  className="bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-gray-700 text-xs text-cyan-400 font-mono px-3 py-2 rounded transition-colors flex items-center gap-1"
                >
                  <Play className="h-3 w-3" />
                  +100 Entities
                </button>
                <button
                  id="spawn-1000-btn"
                  onClick={() => onSpawn(1000)}
                  className="bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-gray-700 text-xs text-pink-400 font-mono px-3 py-2 rounded transition-colors flex items-center gap-1"
                >
                  <Play className="h-3 w-3" />
                  +1,000 Entities
                </button>
                <button
                  id="clear-all-btn"
                  onClick={onClear}
                  className="bg-red-950/20 hover:bg-red-950/40 border border-red-900/30 hover:border-red-950 text-xs text-red-400 font-mono px-3 py-2 rounded transition-colors flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear Pipeline
                </button>
              </div>
            </div>

            {/* Graphics Strategy Selection */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-[10px] text-gray-400 font-mono uppercase mb-2">
                  WebGL2 Drawing Architecture
                </label>
                <div className="grid grid-cols-2 bg-gray-900 rounded p-1 border border-gray-850">
                  <button
                    id="instancing-on-btn"
                    onClick={() => setUseInstancing(true)}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${useInstancing ? "bg-cyan-950 text-cyan-400 border border-cyan-800/50 shadow" : "text-gray-400 hover:text-white"}`}
                  >
                    Instanced
                  </button>
                  <button
                    id="instancing-off-btn"
                    onClick={() => setUseInstancing(false)}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${!useInstancing ? "bg-amber-950/80 text-amber-400 border border-amber-900 shadow animate-pulse" : "text-gray-400 hover:text-white"}`}
                  >
                    Naive Loop
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-gray-400 font-mono uppercase mb-2">
                  Mesh Frustum Optimization
                </label>
                <div className="grid grid-cols-2 bg-gray-900 rounded p-1 border border-gray-850">
                  <button
                    id="culling-on-btn"
                    onClick={() => setUseCulling(true)}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${useCulling ? "bg-cyan-950 text-cyan-400 border border-cyan-800/50 shadow" : "text-gray-400 hover:text-white"}`}
                  >
                    Octree Enable
                  </button>
                  <button
                    id="culling-off-btn"
                    onClick={() => setUseCulling(false)}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${!useCulling ? "bg-amber-950/80 text-amber-400 border border-amber-900 shadow" : "text-gray-400 hover:text-white"}`}
                  >
                    No Culling
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-gray-400 font-mono uppercase mb-2">
                  Compressed Textures (Basis)
                </label>
                <div className="grid grid-cols-2 bg-gray-900 rounded p-1 border border-gray-850">
                  <button
                    id="tex-ktx2-btn"
                    onClick={() => setTextureType("ktx2")}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${textureType === "ktx2" ? "bg-cyan-950 text-cyan-400 border border-cyan-800/50 shadow" : "text-gray-400 hover:text-white"}`}
                  >
                    KTX2 ASTC
                  </button>
                  <button
                    id="tex-uncompressed-btn"
                    onClick={() => setTextureType("uncompressed")}
                    className={`text-center font-mono text-[11px] py-1.5 rounded transition-all cursor-pointer ${textureType === "uncompressed" ? "bg-amber-950/80 text-amber-400 border border-amber-900 shadow" : "text-gray-400 hover:text-white"}`}
                  >
                    Standard
                  </button>
                </div>
              </div>
            </div>

            {/* Shader Uniform Control */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-[10px] text-gray-400 font-mono uppercase">
                  Shader Glow Multiplier (Uniform: u_intensity)
                </label>
                <span className="text-[11px] text-cyan-400 font-mono font-medium">{shaderIntensity.toFixed(2)}x</span>
              </div>
              <input
                id="shader-glow-slider"
                type="range"
                min="0.2"
                max="3.0"
                step="0.1"
                value={shaderIntensity}
                onChange={(e) => setShaderIntensity(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer bg-gray-900 h-1.5 rounded"
              />
            </div>
          </div>
        </div>

        {/* Informative Guardrail Prompt */}
        <div className="mt-4 p-3 bg-cyan-950/20 border border-cyan-800/20 rounded flex items-start gap-2.5">
          <HelpCircle className="h-4 w-4 text-cyan-400 flex-shrink-0 mt-0.5" />
          <p className="text-[11px] text-cyan-300 font-mono leading-relaxed">
            {useInstancing 
              ? "Running in zero-cost mode. Instanced meshes are packed on the heap and fed straight to the GPU in a single call. No canvas garbage-collection occurs." 
              : "Warning: Naive drawing triggers separate GPU loops in JavaScript. Draw calls spike to entity density, causing frametime overheads and memory GC drops."}
          </p>
        </div>
      </div>

      {/* 2. Static HTTP Range Stream Simulator (5 cols on lg) */}
      <div className="lg:col-span-5 bg-gray-950 border border-gray-800 rounded p-5 flex flex-col justify-between">
        <div>
          <h2 className="text-xs font-mono font-semibold text-gray-200 uppercase tracking-wider pb-3 border-b border-gray-900 mb-4 flex items-center gap-1.5">
            <Radio className="h-4 w-4 text-pink-400" />
            Out-of-Core HTTP Range Streamer
          </h2>

          <div className="mb-4">
            <label className="block text-[10px] text-gray-400 font-mono uppercase mb-2">
              Spatial Grid Sector Selector (Simulate HTTP Ranges)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {["Sector Alpha", "Sector Beta", "Sector Sigma", "Cygnes Complex"].map((sector) => {
                const isActive = currentSector === sector;
                return (
                  <button
                    id={`sector-${sector.toLowerCase().replace(" ", "-")}-btn`}
                    key={sector}
                    onClick={() => onSectorTrigger(sector)}
                    className={`text-left font-mono text-[11px] px-3 py-2 border rounded transition-all cursor-pointer flex items-center justify-between ${isActive ? "bg-pink-950/20 text-pink-400 border-pink-700 shadow" : "bg-gray-900 text-gray-400 border-gray-800 hover:border-gray-700 hover:text-white"}`}
                  >
                    <span>{sector}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-pink-400 animate-pulse" : "bg-gray-700"}`} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Logs console */}
          <div>
            <label className="block text-[10px] text-gray-400 font-mono uppercase mb-1.5">
              Network Ingestion Logs (Fetch range-requests)
            </label>
            <div className="bg-black/80 rounded border border-gray-900 px-3 py-2 h-[120px] overflow-y-auto space-y-1.5 font-mono text-[10px]">
              {streamingLogs.length === 0 ? (
                <p className="text-gray-600 italic">No network streams active.</p>
              ) : (
                streamingLogs.map((log) => (
                  <div key={log.id} className="flex justify-between items-start border-b border-gray-950 pb-1.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-gray-500">[{log.timestamp}]</span>
                        <span className="text-cyan-400 font-semibold">{log.sector}</span>
                      </div>
                      <p className="text-gray-400 text-[9px]">{log.assetName}</p>
                      <p className="text-pink-400/80 text-[8.5px] uppercase font-bold tracking-wider">
                        GET {log.bytesRequested}
                      </p>
                    </div>
                    <div className="text-right space-y-0.5">
                      <span className="text-gray-400 block font-semibold">{log.sizeKb} KB</span>
                      <span className={`inline-block px-1 rounded text-[8px] font-bold ${log.status === "loaded" ? "bg-emerald-950 text-emerald-400 border border-emerald-900" : log.status === "transcoding" ? "bg-cyan-950 text-cyan-400 border border-cyan-900 animate-pulse" : "bg-pink-950 text-pink-400 border border-pink-900 animate-pulse"}`}>
                        {log.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 text-[10px] text-gray-500 font-mono border-t border-gray-900 pt-3 flex items-center justify-between">
          <span>HOST: GitHub Pages Static CDN</span>
          <span>Response: 206 PARTIAL CONTENT</span>
        </div>
      </div>
    </div>
  );
}
