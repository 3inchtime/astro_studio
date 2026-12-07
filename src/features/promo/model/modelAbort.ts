export function abortError() {
  return new DOMException("Modeling request cancelled", "AbortError");
}

/** Native requests may finish after cancellation. Reject immediately and check signal
 * before starting any subsequent capture, proposal or application of their result. */
export async function cancellable<T>(
  signal: AbortSignal,
  work: () => Promise<T>,
): Promise<T> {
  if (signal.aborted) throw abortError();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(abortError());
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    const result = await Promise.race([work(), cancelled]);
    if (signal.aborted) throw abortError();
    return result;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
