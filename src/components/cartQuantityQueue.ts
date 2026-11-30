// Keep taps responsive while saving absolute quantities in order.
export function createCartQuantityQueue(
  save: (value: { productId: string; quantity: number }) => Promise<unknown>,
  publish: (pending: Record<string, number>) => void,
  reportError: (error: unknown) => void
) {
  const pending: Record<string, number> = {};
  let running = false;
  async function flush() {
    if (running) return;
    running = true;
    try {
      while (Object.keys(pending).length) {
        const productId = Object.keys(pending)[0];
        const quantity = pending[productId];
        try {
          await save({ productId, quantity });
          if (pending[productId] === quantity) delete pending[productId];
        } catch (error) {
          // A newer tap (including delete) must survive an older failed request.
          if (pending[productId] === quantity) delete pending[productId];
          reportError(error);
        }
        publish({ ...pending });
      }
    } finally {
      running = false;
    }
  }
  return {
    quantity: (productId: string, fallback: number) => pending[productId] ?? fallback,
    set(productId: string, quantity: number) {
      pending[productId] = quantity;
      publish({ ...pending });
      void flush();
    }
  };
}
