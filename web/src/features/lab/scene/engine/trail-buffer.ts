import * as THREE from 'three'

const MAX_RAW_POINTS = 12_000
const MAX_RIBBON_SAMPLES = 640
const MAX_VERTS = MAX_RIBBON_SAMPLES * 2

const VERT_SHADER = /* glsl */ `
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute float aSide;
  attribute float aProgress;
  uniform float uMinWidth;
  uniform float uMaxWidth;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    vec4 mvCurr = modelViewMatrix * vec4(position, 1.0);
    vec4 mvPrev = modelViewMatrix * vec4(aPrev, 1.0);
    vec4 mvNext = modelViewMatrix * vec4(aNext, 1.0);
    vec2 dir = mvNext.xy - mvPrev.xy;
    float dirLen = length(dir);
    vec2 perp = dirLen > 1e-5 ? vec2(-dir.y, dir.x) / dirLen : vec2(0.0, 1.0);
    float w = mix(uMinWidth, uMaxWidth, pow(clamp(aProgress, 0.0, 1.0), 0.7));
    mvCurr.xy += perp * (aSide * w * 0.5);
    gl_Position = projectionMatrix * mvCurr;
  }
`

const FRAG_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vProgress;
  void main() {
    float fade = pow(clamp(vProgress, 0.0, 1.0), 1.9);
    gl_FragColor = vec4(uColor, fade * uOpacity);
  }
`

export interface ITrailBuffer {
  mesh: THREE.Mesh
  push: (x: number, y: number, z: number, t: number) => void
  applyWindow: (currentT: number, keepFull: boolean, windowSeconds: number) => void
  getLastPoint: () => [number, number, number] | null
  setColor: (hex: string) => void
  clear: () => void
  dispose: () => void
}

export function createTrailBuffer(color = '#4A7EB5'): ITrailBuffer {
  const rawPos = new Float32Array(MAX_RAW_POINTS * 3)
  const rawTime = new Float64Array(MAX_RAW_POINTS)
  let rawCount = 0

  const positions = new Float32Array(MAX_VERTS * 3)
  const prevs = new Float32Array(MAX_VERTS * 3)
  const nexts = new Float32Array(MAX_VERTS * 3)
  const sides = new Float32Array(MAX_VERTS)
  const progress = new Float32Array(MAX_VERTS)
  const indices = new Uint16Array((MAX_RIBBON_SAMPLES - 1) * 6)
  for (let i = 0; i < MAX_RIBBON_SAMPLES; i++) {
    sides[i * 2] = -1
    sides[i * 2 + 1] = 1
    if (i < MAX_RIBBON_SAMPLES - 1) {
      const a = i * 2; const b = a + 1; const c = a + 2; const d = a + 3; const off = i * 6
      indices[off] = a; indices[off + 1] = b; indices[off + 2] = c
      indices[off + 3] = b; indices[off + 4] = d; indices[off + 5] = c
    }
  }

  const geometry = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  const prevAttr = new THREE.BufferAttribute(prevs, 3)
  const nextAttr = new THREE.BufferAttribute(nexts, 3)
  const progAttr = new THREE.BufferAttribute(progress, 1)
  geometry.setAttribute('position', posAttr)
  geometry.setAttribute('aPrev', prevAttr)
  geometry.setAttribute('aNext', nextAttr)
  geometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1))
  geometry.setAttribute('aProgress', progAttr)
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.setDrawRange(0, 0)

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT_SHADER,
    fragmentShader: FRAG_SHADER,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0.9 },
      uMinWidth: { value: 0.003 },
      uMaxWidth: { value: 0.024 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  const findStart = (cutoffT: number): number => {
    let low = 0; let high = rawCount - 1
    while (low < high) { const mid = (low + high) >> 1; if ((rawTime[mid] ?? 0) < cutoffT) low = mid + 1; else high = mid }
    return low
  }
  const writeTriple = (arr: Float32Array, vIdx: number, x: number, y: number, z: number): void => {
    arr[vIdx * 3] = x; arr[vIdx * 3 + 1] = y; arr[vIdx * 3 + 2] = z
  }

  return {
    mesh,
    push: (x, y, z, t) => {
      if (rawCount < MAX_RAW_POINTS) {
        writeTriple(rawPos, rawCount, x, y, z); rawTime[rawCount] = t; rawCount += 1
      } else {
        rawPos.copyWithin(0, 3); rawTime.copyWithin(0, 1)
        writeTriple(rawPos, MAX_RAW_POINTS - 1, x, y, z); rawTime[MAX_RAW_POINTS - 1] = t
      }
    },
    applyWindow: (currentT, keepFull, windowSeconds) => {
      const start = keepFull ? 0 : findStart(currentT - Math.max(0.5, windowSeconds))
      const span = rawCount - start
      if (span < 2) { geometry.setDrawRange(0, 0); return }
      const samples = Math.min(MAX_RIBBON_SAMPLES, span)
      for (let i = 0; i < samples; i++) {
        const f = i / (samples - 1)
        const rIdx = start + Math.round(f * (span - 1))
        const pIdx = Math.max(start, start + Math.round(Math.max(0, i - 1) / (samples - 1) * (span - 1)))
        const nIdx = Math.min(rawCount - 1, start + Math.round(Math.min(samples - 1, i + 1) / (samples - 1) * (span - 1)))
        const cx = rawPos[rIdx * 3]!; const cy = rawPos[rIdx * 3 + 1]!; const cz = rawPos[rIdx * 3 + 2]!
        const px = rawPos[pIdx * 3]!; const py = rawPos[pIdx * 3 + 1]!; const pz = rawPos[pIdx * 3 + 2]!
        const nx = rawPos[nIdx * 3]!; const ny = rawPos[nIdx * 3 + 1]!; const nz = rawPos[nIdx * 3 + 2]!
        const v0 = i * 2; const v1 = v0 + 1
        writeTriple(positions, v0, cx, cy, cz); writeTriple(positions, v1, cx, cy, cz)
        writeTriple(prevs, v0, px, py, pz); writeTriple(prevs, v1, px, py, pz)
        writeTriple(nexts, v0, nx, ny, nz); writeTriple(nexts, v1, nx, ny, nz)
        progress[v0] = f; progress[v1] = f
      }
      posAttr.needsUpdate = true; prevAttr.needsUpdate = true
      nextAttr.needsUpdate = true; progAttr.needsUpdate = true
      geometry.setDrawRange(0, (samples - 1) * 6)
    },
    getLastPoint: () => (rawCount === 0 ? null : [rawPos[(rawCount - 1) * 3]!, rawPos[(rawCount - 1) * 3 + 1]!, rawPos[(rawCount - 1) * 3 + 2]!]),
    setColor: (hex) => { material.uniforms.uColor!.value.set(hex) },
    clear: () => { rawCount = 0; geometry.setDrawRange(0, 0) },
    dispose: () => { geometry.dispose(); material.dispose() },
  }
}
