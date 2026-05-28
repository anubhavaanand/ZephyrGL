import React from "react";
import { Gauge, Layers, Database, Cpu, Zap, Radio, Compass } from "lucide-react";
import { EngineStats } from "../types";

interface StatsGridProps {
  stats: EngineStats;
}

export default function StatsGrid({ stats }: StatsGridProps) {
  const isHighDraw = stats.activeDrawCalls > 5;
  const isGcSpike = stats.heapDelta > 0;
  const isUncompressedVram = stats.vramUsage > 40;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* FPS & Frametime CARD */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Gauge className="h-3 w-3 text-cyan-400" />
              Viewport FPS
            </span>
            <span className={`h-1.5 w-1.5 rounded-full ${stats.fps >= 58 ? "bg-emerald-400" : "bg-amber-400"}`} />
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-mono font-bold text-white tracking-tight">
                {stats.fps}
              </span>
              <span className="text-xs text-gray-400 font-mono">fps</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              Frame interval: {stats.frameTime.toFixed(1)} ms
            </p>
          </div>
        </div>

        {/* DRAW CALLS CARD */}
        <div className={`bg-gray-950 border rounded p-4 flex flex-col justify-between transition-colors ${isHighDraw ? "border-amber-800/60 bg-amber-950/10" : "border-gray-800"}`}>
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Layers className="h-3 w-3 text-cyan-400" />
              GPU Draw Calls
            </span>
            <span className={`text-[9px] font-semibold px-1 rounded ${isHighDraw ? "bg-amber-950 text-amber-400 border border-amber-800" : "bg-emerald-950 text-emerald-400 border border-emerald-900"}`}>
              {isHighDraw ? "THRASHING" : "BATCHED"}
            </span>
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className={`text-3xl font-mono font-bold tracking-tight ${isHighDraw ? "text-amber-400 animate-pulse" : "text-white"}`}>
                {stats.activeDrawCalls}
              </span>
              <span className="text-xs text-gray-400 font-mono">/ frame</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              {isHighDraw 
                ? "Critical warning: loops block GPU" 
                : "Instanced hardware buffer locked"}
            </p>
          </div>
        </div>

        {/* GC ALLOCATION DELTA CARD */}
        <div className={`bg-gray-950 border rounded p-4 flex flex-col justify-between transition-colors ${isGcSpike ? "border-red-900/60 bg-red-950/10" : "border-gray-800"}`}>
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Database className="h-3 w-3 text-cyan-400" />
              Runtime GC Heap Delta
            </span>
            <span className={`text-[9px] font-semibold px-1 rounded ${isGcSpike ? "bg-red-950 text-red-400 border border-red-900" : "bg-emerald-950 text-emerald-400 border border-emerald-900"}`}>
              {isGcSpike ? "WARN: DYNAMIC" : "ZERO COMPACT"}
            </span>
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className={`text-3xl font-mono font-bold tracking-tight ${isGcSpike ? "text-red-400 animate-pulse" : "text-white"}`}>
                {isGcSpike ? `+${(stats.heapDelta / 1024).toFixed(1)}` : "0"}
              </span>
              <span className="text-xs text-gray-400 font-mono">{isGcSpike ? "KB/frame" : "Bytes"}</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              {isGcSpike 
                ? "JS Garbage Collector pressure!" 
                : "Zero allocation stream execution"}
            </p>
          </div>
        </div>

        {/* VRAM METRIC CARD */}
        <div className={`bg-gray-950 border rounded p-4 flex flex-col justify-between transition-colors ${isUncompressedVram ? "border-amber-800/60 bg-amber-950/10" : "border-gray-800"}`}>
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Cpu className="h-3 w-3 text-cyan-400" />
              VRAM Consumption
            </span>
            <span className={`text-[9px] font-semibold px-1 rounded ${isUncompressedVram ? "bg-amber-950 text-amber-400 border border-amber-800" : "bg-cyan-950 text-cyan-400 border border-cyan-900"}`}>
              {isUncompressedVram ? "DANGEROUS" : "TRANSCODED"}
            </span>
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className={`text-3xl font-mono font-bold tracking-tight ${isUncompressedVram ? "text-amber-400" : "text-white"}`}>
                {stats.vramUsage.toFixed(1)}
              </span>
              <span className="text-xs text-gray-400 font-mono">MB</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              {isUncompressedVram 
                ? "Warning: Raw bitmaps threat to mobile" 
                : "Using hardware-native ASTC/BC7"}
            </p>
          </div>
        </div>

        {/* UNPACKING LATENCY CARD */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Zap className="h-3 w-3 text-cyan-400" />
              Bit-Shift unpack latency
            </span>
            <span className="text-cyan-400 font-mono text-[9px]">MESHOPT</span>
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-mono font-bold text-white tracking-tight">
                {stats.unpackTime.toFixed(2)}
              </span>
              <span className="text-xs text-gray-400 font-mono">ms</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              {stats.activeDrawCalls > 5 
                ? "Synchronous JSON blocking lags" 
                : "WebAssembly fast uint decomp"}
            </p>
          </div>
        </div>
      </div>

      {/* SECONDARY ROW FOR CAMERA MATRIX CONTROL TELEMETRY */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* ENGINE STATUS */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Zap className="h-3 w-3 text-emerald-400" />
              Engine Target
            </span>
          </div>
          <div className="pt-3">
            <div className="text-lg font-bold text-emerald-400 font-mono">
              ZephyrGL v1.1
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              Interactive 3D Simulation Loop active
            </p>
          </div>
        </div>

        {/* CAMERA MATRIX X, Y, Z */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Compass className="h-3 w-3 text-sky-400" />
              Camera Translation
            </span>
          </div>
          <div className="pt-3">
            <div className="text-[13px] font-mono font-semibold text-sky-400 truncate">
              X: {stats.camX ?? "0.00"}, Y: {stats.camY ?? "2.00"}, Z: {stats.camZ ?? "8.00"}
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              Active world-space coordinates
            </p>
          </div>
        </div>

        {/* VIEW ORIENTATION */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Compass className="h-3 w-3 text-purple-400" />
              Angles (Yaw / Pitch)
            </span>
          </div>
          <div className="pt-3">
            <div className="text-[13px] font-mono font-semibold text-purple-400">
              Y: {stats.camYaw ?? "-1.57"} rad | P: {stats.camPitch ?? "-0.20"} rad
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              Spherical view orientation matrices
            </p>
          </div>
        </div>

        {/* SPATIAL FRUSTUM CULLING */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Layers className="h-3 w-3 text-cyan-400" />
              Spatial Frustum Culling
            </span>
            <span className={`text-[9px] font-semibold px-1 rounded ${stats.useCulling !== false ? "bg-cyan-950 text-cyan-400 border border-cyan-900" : "bg-amber-950 text-amber-400 border border-amber-800"}`}>
              {stats.useCulling !== false ? "OCTREE" : "OFF"}
            </span>
          </div>
          <div className="pt-3">
            <div className="flex items-baseline gap-1">
              <span className="text-lg font-mono font-bold text-white">
                {stats.renderedEntities ?? stats.activeEntities}
              </span>
              <span className="text-xs text-gray-500 font-mono">/ {stats.activeEntities}</span>
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              {stats.useCulling !== false
                ? `${stats.activeEntities > 0 ? Math.round((1 - (stats.renderedEntities ?? stats.activeEntities) / stats.activeEntities) * 100) : 0}% entities culled from frustum`
                : "Rendering all off-screen bounds"}
            </p>
          </div>
        </div>

        {/* MEMORY STABILITY */}
        <div className="bg-gray-950 border border-gray-800 rounded p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-gray-900">
            <span className="text-[10px] text-gray-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Database className="h-3 w-3 text-emerald-400" />
              Memory Allocation flux
            </span>
          </div>
          <div className="pt-3">
            <div className="text-lg font-bold text-emerald-400 font-mono">
              0-BYTE DELTA
            </div>
            <p className="text-[11px] text-gray-500 font-mono mt-1">
              Strict WASM-style zero garbage collection
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
