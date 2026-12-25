type ScratchKind = 'audio' | 'video';

export async function withScratch<T>(
  signal: AbortSignal,
  work: (directory: FileSystemDirectoryHandle) => Promise<T>,
  kind: ScratchKind = 'video',
): Promise<{ value: T; release: () => Promise<void> }> {
  const directoryName = kind === 'video' ? 'audiomotion-render-v1' : 'audiomotion-audio-v1';
  if (!navigator.locks || !navigator.storage?.getDirectory) {
    throw new Error('Export needs browser private file storage and Web Locks.');
  }
  const retained = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<T>();
  const lock = navigator.locks.request(directoryName, { ifAvailable: true }, async acquired => {
    if (!acquired) throw new Error('Release the export preview or finish the export in the other studio tab.');
    signal.throwIfAborted();
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(directoryName, { create: true });
    await clearDirectory(directory);
    try {
      ready.resolve(await work(directory));
      await retained.promise;
    } finally {
      await clearDirectory(directory);
    }
  });
  void lock.catch(ready.reject);
  return { value: await ready.promise, release: async () => { retained.resolve(); await lock; } };
}

async function clearDirectory(directory: FileSystemDirectoryHandle) {
  const entries = directory as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
  for await (const name of entries.keys()) await directory.removeEntry(name);
}

export async function clearScratch(kind: ScratchKind = 'video') {
  const scratch = await withScratch(new AbortController().signal, async () => undefined, kind);
  await scratch.release();
}

