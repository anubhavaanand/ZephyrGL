import React from "react";
import { Cpu, Terminal, Layers, RefreshCw } from "lucide-react";

interface ConsoleHeaderProps {
  activeEntities: number;
  fps: number;
}

export default function ConsoleHeader({ activeEntities, fps }: ConsoleHeaderProps) {
  return (
    <header className="border-b border-gray-800 bg-gray-950 px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="bg-cyan-950 border border-cyan-500/30 p-2 rounded">
          <Terminal className="h-5 w-5 text-cyan-400 animate-pulse" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-sans font-medium tracking-tight text-white">
              ZephyrGL Architect Console
            </h1>
            <span className="text-[10px] uppercase tracking-wider font-mono px-2 py-0.5 rounded bg-gray-800 text-gray-400 border border-gray-700">
              v1.0.4-WASM
            </span>
          </div>
          <p className="text-xs text-gray-400 font-mono">
            Direct Bare-Metal WebGL2 &amp; Parallel SoA ECS Interface
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs font-mono">
        <div className="flex items-center gap-2 bg-gray-900 border border-gray-800 px-3 py-1.5 rounded">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
          <span className="text-gray-400 text-[10px] uppercase">HEAP LINK:</span>
          <span className="text-emerald-400 font-semibold font-mono">CONNECTED (2MB FIXED)</span>
        </div>

        <div className="flex items-center gap-2 bg-gray-900 border border-gray-800 px-3 py-1.5 rounded">
          <Cpu className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-gray-400 text-[10px] uppercase">CORES:</span>
          <span className="text-white">WASM THREADS (0 GC)</span>
        </div>
      </div>
    </header>
  );
}
