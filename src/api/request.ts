export class ApiRequestError extends Error {
  constructor(message: string, public code: string, public status?: number) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export async function requestJson(url: string, init: RequestInit, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    let data;
    try { data = await response.json(); }
    catch (error) {
      if (controller.signal.aborted) throw error;
      throw new ApiRequestError('The server returned an unexpected response. Please try again.', 'INVALID_RESPONSE', response.status);
    }
    if (!response.ok) {
      throw new ApiRequestError(data.error || 'The server could not complete this request.', data.code || `HTTP_${response.status}`, response.status);
    }
    return data;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (controller.signal.aborted) {
      throw new ApiRequestError('The server took too long to respond. Please try again.', 'REQUEST_TIMEOUT');
    }
    throw new ApiRequestError('Cannot reach the server. Check your Wi-Fi connection and try again.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}
