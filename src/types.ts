export interface EngineStats {
  fps: number;
  frameTime: number;
  heapUsage: number; // in Bytes (simulated WASM linear memory allocation)
  heapDelta: number; // 0 at runtime after initialization
  vramUsage: number; // in MB
  activeDrawCalls: number; // kept <= 3 due to instancing
  activeEntities: number;
  unpackTime: number; // in ms
  currentGridSector: string;
  streamingLogs: StreamingLog[];
  renderedEntities?: number;
  useCulling?: boolean;
  camX?: string;
  camY?: string;
  camZ?: string;
  camYaw?: string;
  camPitch?: string;
}

export interface StreamingLog {
  id: string;
  timestamp: string;
  sector: string;
  bytesRequested: string; // Range header: e.g. "Range: bytes=1024-40960"
  assetName: string;
  sizeKb: number;
  status: "idle" | "fetching" | "transcoding" | "loaded";
}

export interface SourceFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

export interface EngineMesh {
  id: number;
  name: string;
  vertices: Float32Array;
  indices: Uint16Array;
  vertexCount: number;
}
