import * as THREE from 'three'

export interface IVectorLabelSprite {
  sprite: THREE.Sprite
  update: (pos: [number, number, number], text: string, color: string, isDark: boolean, visible: boolean, nowMs: number) => void
  dispose: () => void
}

const CANVAS_W = 320
const CANVAS_H = 72
const WORLD_H = 0.14
const REDRAW_THROTTLE_MS = 120
const FONT_SPEC = '600 28px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  color: string,
  isDark: boolean,
): void {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
  ctx.font = FONT_SPEC
  const textWidth = ctx.measureText(text).width
  const dotRadius = 7
  const padX = 20
  const gap = 12
  const pillW = Math.min(CANVAS_W - 8, Math.max(84, textWidth + dotRadius * 2 + gap + padX * 2))
  const pillH = 54
  const pillX = (CANVAS_W - pillW) * 0.5
  const pillY = (CANVAS_H - pillH) * 0.5
  const radius = pillH * 0.5

  ctx.beginPath()
  ctx.roundRect(pillX, pillY, pillW, pillH, radius)
  ctx.fillStyle = isDark ? 'rgba(20, 23, 29, 0.80)' : 'rgba(255, 255, 255, 0.90)'
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = isDark ? 'rgba(240, 242, 245, 0.14)' : 'rgba(25, 27, 31, 0.12)'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(pillX + padX + dotRadius, CANVAS_H * 0.5, dotRadius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  ctx.fillStyle = isDark ? '#F0F2F5' : '#191B1F'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(text, pillX + padX + dotRadius * 2 + gap, CANVAS_H * 0.5 + 1, CANVAS_W - padX * 2 - dotRadius * 2 - gap - 8)
}

export function createVectorLabelSprite(): IVectorLabelSprite {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.renderOrder = 12
  sprite.visible = false
  sprite.scale.set(WORLD_H * (CANVAS_W / CANVAS_H), WORLD_H, 1)

  let lastKey = ''
  let lastDrawMs = 0

  return {
    sprite,
    update: (pos, text, color, isDark, visible, nowMs) => {
      if (!visible || !text || !ctx) {
        sprite.visible = false
        return
      }
      sprite.visible = true
      sprite.position.set(pos[0], pos[1], pos[2])
      const key = `${text}|${color}|${isDark}`
      if (key !== lastKey && (lastKey === '' || nowMs - lastDrawMs >= REDRAW_THROTTLE_MS)) {
        lastKey = key
        lastDrawMs = nowMs
        drawPill(ctx, text, color, isDark)
        texture.needsUpdate = true
      }
    },
    dispose: () => {
      texture.dispose()
      material.dispose()
    },
  }
}
