export type TCheckSeverity = 'pass' | 'warn' | 'fail'

export interface IVerificationReport {
  status: TCheckSeverity; sha256: string; verifiedAt: string; integrator: string; domain?: string; sourcePath: string
  constants: string[]; assumptions: string[]; warnings: string[]
  checks: Array<{ id: string; group: 'auto' | 'domain'; label: string; expected: string; actual: string; severity: TCheckSeverity; testCode?: string }>
  steps: Array<{ id: number; title: string; description: string; formula: string; codeRef: string; fnName: string; hits?: number; sourceCode?: string; live?: string }>
  regime?: { level: 'ok' | 'warn' | 'danger'; note: string }; error?: string
}

export type TEulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY'
export type TQuaternionInput =
  | readonly [number, number, number, number]
  | { x: number; y: number; z: number; w: number }
  | { qx: number; qy: number; qz: number; qw: number }

export function parseQuaternion(input?: TQuaternionInput): [number, number, number, number] | null {
  if (!input) return null
  let x: number; let y: number; let z: number; let w: number
  if (Array.isArray(input)) {
    if (input.length !== 4) return null
    ;[x, y, z, w] = input
  } else if ('qw' in input) {
    x = input.qx; y = input.qy; z = input.qz; w = input.qw
  } else if ('w' in input) {
    x = input.x; y = input.y; z = input.z; w = input.w
  } else {
    return null
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) return null
  const len = Math.hypot(x, y, z, w)
  if (!Number.isFinite(len) || len < 1e-9) return null
  return [x / len, y / len, z / len, w / len]
}

export interface ICustomBody {
  id: string; x: number; y: number; z: number
  vx?: number; vy?: number; vz?: number; mass?: number; radius?: number; color?: string; material?: string; trail?: boolean
  rot?: [number, number, number]; rotOrder?: TEulerOrder; quat?: TQuaternionInput; quaternion?: TQuaternionInput
  emissive?: string | boolean; emissiveIntensity?: number
}
export interface ICustomLink {
  id?: string; from: [number, number, number]; to: [number, number, number]
  color?: string; rigidLength?: number; style?: 'line' | 'rod' | 'spring'; coils?: number; radius?: number
}
export interface ICustomVector {
  id?: string
  label?: string
  unit?: string
  magnitude?: number
  origin: [number, number, number]
  dir: [number, number, number]
  color?: string
  scale?: number
}
export type TCustomShapeKind = 'box' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'spring'
export interface ICustomShape {
  id: string; kind: TCustomShapeKind; pos?: [number, number, number]
  rot?: [number, number, number]; rotOrder?: TEulerOrder; quat?: TQuaternionInput; quaternion?: TQuaternionInput
  size?: [number, number, number]; radius?: number; radiusTop?: number; radiusBottom?: number
  height?: number; tube?: number; from?: [number, number, number]; to?: [number, number, number]
  coils?: number; color?: string; material?: string; opacity?: number; wireframe?: boolean; metalness?: number; roughness?: number
  emissive?: string | boolean; emissiveIntensity?: number
}
export interface ICustomSurface {
  id: string; gridX: number; gridZ: number; xRange: [number, number]; zRange: [number, number]
  heights: number[]; colorMode?: 'height' | 'solid'; color?: string; opacity?: number; wireframe?: boolean
}
export interface ICustomObservation {
  bodies: ICustomBody[]; links?: ICustomLink[]; vectors?: ICustomVector[]
  shapes?: ICustomShape[]; surfaces?: ICustomSurface[]
  metrics: Record<string, number>; regime?: { level: 'ok' | 'warn' | 'danger'; note: string }
}
export interface ICustomWorkerMeta { title?: string; integrator?: string; substeps?: number; structuralParams?: string[]; hasParamAdapter?: boolean }
export type TCustomWorkerOutput =
  | { type: 'ready'; meta: ICustomWorkerMeta }
  | { type: 'frame'; obs: ICustomObservation; simT: number }
  | { type: 'error'; message: string }

export function createCustomPhysicsWorker(compiledJs: string): { worker: Worker; dispose: () => void } {
  const moduleUrl = URL.createObjectURL(new Blob([compiledJs], { type: 'text/javascript' }))
  const workerSource = [
    `self.fetch = () => { throw new Error('Network disabled in physics sandbox'); };`,
    `self.WebSocket = class { constructor() { throw new Error('WebSocket disabled'); } };`,
    `self.EventSource = class { constructor() { throw new Error('EventSource disabled'); } };`,
    `self.XMLHttpRequest = class { constructor() { throw new Error('XHR disabled'); } };`,
    `let mod = null; let state = null; let simT = 0; let substeps = 3;`,
    `async function boot() {`,
    `  try {`,
    `    mod = await import(${JSON.stringify(moduleUrl)});`,
    `    if (typeof mod.init !== 'function' || typeof mod.step !== 'function' || typeof mod.observe !== 'function') {`,
    `      self.postMessage({ type: 'error', message: 'physics.ts must export init, step, observe' }); return;`,
    `    }`,
    `    substeps = Math.max(1, Math.min(8, mod.meta?.substeps ?? 3));`,
    `    const hasParamAdapter = typeof mod.onParamChange === 'function' || typeof mod.adaptParams === 'function';`,
    `    self.postMessage({ type: 'ready', meta: { ...(mod.meta ?? {}), hasParamAdapter } });`,
    `  } catch (err) { self.postMessage({ type: 'error', message: String(err?.message ?? err) }); }`,
    `}`,
    `self.onmessage = (event) => {`,
    `  if (!mod) return;`,
    `  const msg = event.data;`,
    `  try {`,
    `    if (msg.type === 'init' || msg.type === 'reset') {`,
    `      state = mod.init(msg.params); simT = 0;`,
    `      self.postMessage({ type: 'frame', obs: mod.observe(state, msg.params), simT });`,
    `    } else if (msg.type === 'adapt') {`,
    `      if (state === null) state = mod.init(msg.params);`,
    `      else {`,
    `        const adaptFn = typeof mod.onParamChange === 'function' ? mod.onParamChange : mod.adaptParams;`,
    `        if (typeof adaptFn === 'function') state = adaptFn(state, msg.prevParams, msg.params) ?? state;`,
    `      }`,
    `      self.postMessage({ type: 'frame', obs: mod.observe(state, msg.params), simT });`,
    `    } else if (msg.type === 'step') {`,
    `      if (state === null) state = mod.init(msg.params);`,
    `      if (msg.playing) {`,
    `        const h = msg.dt / substeps;`,
    `        for (let i = 0; i < substeps; i++) state = mod.step(state, msg.params, h);`,
    `        simT += msg.dt;`,
    `      }`,
    `      self.postMessage({ type: 'frame', obs: mod.observe(state, msg.params), simT });`,
    `    }`,
    `  } catch (err) { self.postMessage({ type: 'error', message: String(err?.message ?? err) }); }`,
    `};`,
    `void boot();`,
  ].join('\n')

  const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
  const worker = new Worker(blobUrl, { type: 'module' })
  return {
    worker,
    dispose: () => {
      worker.terminate()
      URL.revokeObjectURL(blobUrl)
      URL.revokeObjectURL(moduleUrl)
    },
  }
}
