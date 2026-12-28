export class ThreadQueue {
  private readonly queues = new Map<string, Promise<void>>()
  private readonly active = new Set<Promise<void>>()
  private readonly shutdownController = new AbortController()

  constructor(private readonly onError?: (error: unknown) => void) {}

  enqueue(key: string, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
    if (this.shutdownController.signal.aborted) return Promise.resolve()
    const previous = this.queues.get(key) ?? Promise.resolve()
    const run = previous
      .then(async () => {
        if (this.shutdownController.signal.aborted) return
        await task(this.shutdownController.signal)
      })
      .catch((error: unknown) => {
        this.onError?.(error)
      })
      .finally(() => {
        this.active.delete(run)
        if (this.queues.get(key) === run) this.queues.delete(key)
      })

    this.queues.set(key, run)
    this.active.add(run)
    return run
  }

  async drain(): Promise<void> {
    while (this.active.size > 0) {
      await Promise.all([...this.active])
    }
  }

  async abortAndDrain(): Promise<void> {
    this.shutdownController.abort()
    await this.drain()
  }
}
