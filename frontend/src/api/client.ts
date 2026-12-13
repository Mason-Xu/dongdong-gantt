const TOKEN_KEY = 'dd_gantt_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errMsg = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (Array.isArray(data?.message)) errMsg = data.message.join('；');
      else if (data?.message) errMsg = data.message;
    } catch {
      // ignore json parse error
    }
    if (res.status === 401 && token) {
      setStoredToken(null);
      window.dispatchEvent(new Event('dd-auth-expired'));
    }
    throw new Error(errMsg);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function uploadAttachment(file: File) {
  const form = new FormData();
  form.append('file', file);
  return apiFetch<{
    id: string;
    originalName: string;
    storedPath: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
    isImage: boolean;
    createdAt: string;
  }>('/uploads', {
    method: 'POST',
    body: form,
  });
}
