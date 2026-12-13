// Neon이 절전에서 깨어나는 동안(cold start) 첫 요청이 5xx나 네트워크 오류로 끝날 수 있다.
// 이런 일시적인 실패만 잠시 뒤 다시 요청하고, 4xx 응답과 취소된 요청은 그대로 돌려준다.
(() => {
  const wait = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

  globalThis.fetchWithRetry = async (url, options = {}, { delays = [1500, 3000], onRetry } = {}) => {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await fetch(url, options);
      } catch (error) {
        if (options.signal?.aborted || attempt >= delays.length) throw error;
      }
      if (response && (response.status < 500 || attempt >= delays.length)) return response;
      onRetry?.(attempt + 1);
      await wait(delays[attempt], options.signal);
    }
  };
})();
