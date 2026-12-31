let promise;

export function getGPUDevice() {
  if (!promise) {
    promise = (async () => {
      if (!navigator.gpu) return { available: false, reason: 'WebGPU is unavailable; using the labeled CPU fallback.' };
      try {
        const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter) return { available: false, reason: 'No WebGPU adapter was found; using the labeled CPU fallback.' };
        const device = await adapter.requestDevice();
        return { available: true, device, reason: null };
      } catch (error) {
        return { available: false, reason: `WebGPU initialization failed: ${error.message}` };
      }
    })();
  }
  return promise;
}
