export type TForceKind = 'gravity' | 'normal' | 'tension' | 'friction' | 'spring' | 'external'

export interface IHybrid2dBody {
  id: string; x: number; y: number; vx?: number; vy?: number; mass?: number
  shape?: 'point' | 'box' | 'disk' | 'plane' | 'wedge'
  w?: number; h?: number; r?: number; angle?: number
  color?: string; label?: string; fixed?: boolean; trail?: boolean
  points?: Array<[number, number]>
}

export interface IHybrid2dConstraint {
  id: string; type: 'rope' | 'rod' | 'pulley' | 'spring'
  points?: Array<[number, number]>; unilateral?: boolean; phase?: 'taut' | 'slack'
  restLength?: number; currentLength?: number; tension?: number
  radius?: number; center?: [number, number]; color?: string; label?: string
}

export interface IHybrid2dForceVec {
  id?: string; bodyId?: string; kind: TForceKind
  origin: [number, number]; vec: [number, number]; label?: string
}

export interface IHybrid2dContact {
  pair: [string, string]; distance?: number; normalForce?: number
  frictionForce?: number; phase?: 'stick' | 'slip' | 'open'
}

export interface IHybrid2dObservation {
  bodies: IHybrid2dBody[]; constraints?: IHybrid2dConstraint[]; forces?: IHybrid2dForceVec[]
  contacts?: IHybrid2dContact[]; phases?: Record<string, string>
  view?: { xRange: [number, number]; yRange: [number, number] }
  metrics: Record<string, number>; regime?: { level: 'ok' | 'warn' | 'danger'; note: string }
}

export interface IHybrid2dHistoryPoint { t: number; speed: number; tension: number; ek: number; ep: number }
export interface IHybrid2dWorkerMeta { title?: string; integrator?: string; substeps?: number; structuralParams?: string[]; hasParamAdapter?: boolean }

export type THybrid2dWorkerOutput =
  | { type: 'ready'; meta: IHybrid2dWorkerMeta }
  | { type: 'frame'; obs: IHybrid2dObservation; simT: number }
  | { type: 'error'; message: string }

export function createHybrid2dWorker(compiledJs: string): { worker: Worker; dispose: () => void } {
  const moduleUrl = URL.createObjectURL(new Blob([compiledJs], { type: 'text/javascript' }))
  const workerSource = [
    `self.fetch = () => { throw new Error('Network disabled in physics2d sandbox'); };`,
    `self.WebSocket = class { constructor() { throw new Error('WebSocket disabled'); } };`,
    `self.EventSource = class { constructor() { throw new Error('EventSource disabled'); } };`,
    `self.XMLHttpRequest = class { constructor() { throw new Error('XHR disabled'); } };`,
    `let mod = null; let state = null; let simT = 0; let substeps = 3;`,
    `async function boot() {`,
    `  try {`,
    `    mod = await import(${JSON.stringify(moduleUrl)});`,
    `    if (typeof mod.init !== 'function' || typeof mod.step !== 'function' || typeof mod.observe !== 'function') {`,
    `      self.postMessage({ type: 'error', message: 'physics2d.ts must export init, step, observe' }); return;`,
    `    }`,
    `    substeps = Math.max(1, Math.min(8, mod.meta?.substeps ?? 3));`,
    `    const hasParamAdapter = typeof mod.onParamChange === 'function' || typeof mod.adaptParams === 'function';`,
    `    self.postMessage({ type: 'ready', meta: { ...(mod.meta ?? {}), hasParamAdapter } });`,
    `  } catch (err) { self.postMessage({ type: 'error', message: String(err?.message ?? err) }); }`,
    `}`,
    `self.onmessage = (event) => {`,
    `  if (!mod) return; const msg = event.data;`,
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
  return { worker, dispose: () => { worker.terminate(); URL.revokeObjectURL(blobUrl); URL.revokeObjectURL(moduleUrl) } }
}
