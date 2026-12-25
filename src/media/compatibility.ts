export async function storageStatus() {
  if (!navigator.storage?.getDirectory || !navigator.locks) return 'Unavailable';
  try {
    const [, estimate] = await Promise.all([
      navigator.storage.getDirectory(), navigator.storage.estimate(),
    ]);
    return estimate.quota === undefined || estimate.usage === undefined
      ? 'Available'
      : `${Math.floor((estimate.quota - estimate.usage) / 1048576).toLocaleString()} MiB estimated free`;
  } catch {
    return 'Unavailable';
  }
}

export async function hasWebGpuAdapter() {
  try {
    const gpu = (navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<unknown> };
    }).gpu;
    return Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}

export async function webGpuStatus() {
  return await hasWebGpuAdapter() ? 'Adapter available' : 'Unavailable · WASM fallback';
}

export function heapMiB() {
  const { memory } = performance as Performance & { memory?: { usedJSHeapSize: number } };
  return memory ? memory.usedJSHeapSize / 1048576 : undefined;
}

