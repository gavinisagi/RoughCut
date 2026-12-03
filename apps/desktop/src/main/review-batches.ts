// Each batch owns its original index, including when a later batch finishes first.
export async function reviewBatches<T>(
  total: number, saved: Map<number, T>, run: (index: number) => Promise<T>,
  progress: (done: number) => void,
): Promise<T[]> {
  const pending = Array.from({ length: total }, (_, n) => n).filter(n => !saved.has(n));
  let cursor = 0;
  let stopped = false;
  async function worker() {
    try {
      while (!stopped && cursor < pending.length) {
        const index = pending[cursor++];
        saved.set(index, await run(index));
        progress(saved.size);
      }
    } catch (error) {
      stopped = true;
      throw error;
    }
  }
  progress(saved.size);
  const workers = Array.from({ length: Math.min(3, pending.length) }, worker);
  const outcomes = await Promise.allSettled(workers);
  for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
  return Array.from({ length: total }, (_, n) => saved.get(n)!);
}
