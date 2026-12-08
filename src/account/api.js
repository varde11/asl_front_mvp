export class ApiError extends Error {
  constructor(message, status = 0, payload = {}) {
    super(message);
    this.status = status;
    this.code = payload.code ?? payload.detail?.code;
    this.payload = payload;
  }
}

export async function api(path, { method = 'GET', body, userId } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api${path}`, {
      method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-ASL-Client': '1', ...(userId ? { 'X-ASL-User': userId } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let payload;
    try { payload = await response.json(); }
    catch { throw new ApiError('The account service is unavailable. Check that the Python server is running.', response.status); }
    if (!response.ok) {
      const message = typeof payload.detail === 'string' ? payload.detail : payload.detail?.message;
      throw new ApiError(message || 'The request could not be completed.', response.status, payload);
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Cannot reach the account service. Check the connection and the Python server, then retry.');
  } finally { clearTimeout(timeout); }
}
