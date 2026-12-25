// The access token lives in memory only; the refresh token is an httpOnly cookie.
let token = null;
let refreshing = null;
let onSignOut = () => {};

export const setSignOutHandler = (handler) => { onSignOut = handler; };
export const setToken = (value) => { token = value; };

const send = (method, path, body, signal) =>
  fetch(`/api${path}`, {
    method,
    signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** One refresh at a time, across tabs too, because refresh tokens are single use. */
export function refreshSession() {
  refreshing ??= (async () => {
    const run = async () => {
      const response = await send('POST', '/auth/refresh');
      const data = await response.json();
      token = data.token ?? null;
      return data;
    };
    return navigator.locks ? navigator.locks.request('finiq-refresh', run) : run();
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function authorised(method, path, body, signal) {
  let response = await send(method, path, body, signal);
  if (response.status === 401 && !path.startsWith('/auth/')) {
    const session = await refreshSession();
    if (!session.token) onSignOut();
    else response = await send(method, path, body, signal);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'The request failed. Check your connection and try again.');
  }
  return response;
}

const json = async (method, path, body) => {
  const response = await authorised(method, path, body);
  return response.status === 204 ? null : response.json();
};

export const api = {
  get: (path) => json('GET', path),
  post: (path, body = {}) => json('POST', path, body),
  put: (path, body) => json('PUT', path, body),
  patch: (path, body) => json('PATCH', path, body),
  delete: (path) => json('DELETE', path),
};

/** Reads the advisor's server-sent events, buffering lines split across packets. */
export async function streamAdvisor(messages, onText, signal) {
  const response = await authorised('POST', '/advisor', { messages }, signal);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The connection closed before the reply finished.');
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (line === 'data: [DONE]') return;
      if (line.startsWith('data: ')) onText(JSON.parse(line.slice(6)).text);
    }
  }
}

export function download(filename, content, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
