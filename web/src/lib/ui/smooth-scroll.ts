interface ISmoothScrollState {
  target: number
  rafId: number
  lastMs: number
  lastApplied: number
}

const DECAY_RATE = 8.5
const WHEEL_SCALE = 0.55
const MAX_IMPULSE_PX = 64
const MAX_QUEUE_PX = 200
const EPSILON_PX = 0.5
const TRACKPAD_THRESHOLD = 28

function findScrollableContainer(start: EventTarget | null, deltaY: number): HTMLElement | null {
  let node = start instanceof HTMLElement ? start : null
  while (node) {
    if (node.classList.contains('smooth-scroll') && node.scrollHeight > node.clientHeight + 1) {
      const canScrollDown = deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1
      const canScrollUp = deltaY < 0 && node.scrollTop > 1
      if (canScrollDown || canScrollUp) return node
    }
    node = node.parentElement
  }
  return null
}

function normalizeDeltaY(event: WheelEvent, container: HTMLElement): number {
  const raw = event.deltaMode === 1 ? event.deltaY * 20 : event.deltaMode === 2 ? event.deltaY * container.clientHeight * 0.85 : event.deltaY
  const scaled = raw * WHEEL_SCALE
  return Math.max(-MAX_IMPULSE_PX, Math.min(MAX_IMPULSE_PX, scaled))
}

export function installSmoothWheelScroll(): () => void {
  if (typeof window === 'undefined') return () => {}
  const states = new WeakMap<HTMLElement, ISmoothScrollState>()

  const onWheel = (event: WheelEvent): void => {
    if (document.documentElement.dataset.lowPower === 'true') return
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (event.deltaMode === 0 && Math.abs(event.deltaY) < TRACKPAD_THRESHOLD) return

    const container = findScrollableContainer(event.target, event.deltaY)
    if (!container) return

    event.preventDefault()
    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight)
    const step = normalizeDeltaY(event, container)
    let state = states.get(container)
    if (!state) {
      state = { target: container.scrollTop, rafId: 0, lastMs: performance.now(), lastApplied: container.scrollTop }
      states.set(container, state)
    } else if (Math.abs(container.scrollTop - state.lastApplied) > 2) {
      state.target = container.scrollTop
    }

    const unclamped = state.target + step
    const capped = Math.max(container.scrollTop - MAX_QUEUE_PX, Math.min(container.scrollTop + MAX_QUEUE_PX, unclamped))
    state.target = Math.max(0, Math.min(maxScroll, capped))
    if (state.rafId !== 0) return

    state.lastMs = performance.now()
    const tick = (now: number): void => {
      const current = states.get(container)
      if (!current) return
      const dt = Math.min(0.05, Math.max(0.001, (now - current.lastMs) / 1000))
      current.lastMs = now
      const diff = current.target - container.scrollTop
      if (Math.abs(diff) < EPSILON_PX) {
        container.scrollTop = current.target
        current.lastApplied = current.target
        current.rafId = 0
        return
      }
      const next = container.scrollTop + diff * (1 - Math.exp(-DECAY_RATE * dt))
      container.scrollTop = next
      current.lastApplied = container.scrollTop
      current.rafId = window.requestAnimationFrame(tick)
    }
    state.rafId = window.requestAnimationFrame(tick)
  }

  window.addEventListener('wheel', onWheel, { passive: false })
  return () => { window.removeEventListener('wheel', onWheel) }
}
