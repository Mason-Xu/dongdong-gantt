import {
  demoApiFetch,
  demoDownloadCsv,
  demoFetchAttachmentBlob,
  demoUploadFile,
} from './demoBackend';

const TOKEN_KEY = 'dd_gantt_token';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

export const IS_DEMO_MODE =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1');

export function buildApiUrl(path: string): string {
  return `${API_BASE_URL}/api${path}`;
}

export function buildAttachmentUrl(path: string): string {
  if (/^(https?:|blob:)/i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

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
  if (IS_DEMO_MODE) {
    return demoApiFetch<T>(path, options);
  }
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

  const res = await fetch(buildApiUrl(path), {
    credentials: 'omit',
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
    throw new ApiError(errMsg, res.status);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function downloadWithAuth(path: string, fallbackFilename: string): Promise<void> {
  if (IS_DEMO_MODE) {
    return demoDownloadCsv(path, fallbackFilename);
  }
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(buildApiUrl(path), {
    credentials: 'omit',
    headers,
  });

  if (!res.ok) {
    let errMsg = `导出失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.message) errMsg = Array.isArray(data.message) ? data.message.join('；') : data.message;
    } catch {
      // ignore
    }
    if (res.status === 401 && token) {
      setStoredToken(null);
      window.dispatchEvent(new Event('dd-auth-expired'));
    }
    throw new ApiError(errMsg, res.status);
  }

  const blob = await res.blob();
  let filename = fallbackFilename;
  const cd = res.headers.get('content-disposition');
  if (cd) {
    const utf8Match = /filename\*=UTF-8''([^;\n]+)/i.exec(cd);
    if (utf8Match?.[1]) {
      try {
        filename = decodeURIComponent(utf8Match[1]);
      } catch {
        // fallback
      }
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function fetchAttachmentBlob(path: string): Promise<Blob> {
  if (IS_DEMO_MODE) {
    return demoFetchAttachmentBlob(path);
  }
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(buildAttachmentUrl(path), {
    credentials: 'omit',
    headers,
  });
  if (!res.ok) {
    if (res.status === 401 && token) {
      setStoredToken(null);
      window.dispatchEvent(new Event('dd-auth-expired'));
    }
    throw new ApiError(`附件加载失败 (${res.status})`, res.status);
  }
  return res.blob();
}

export async function uploadAttachment(file: File) {
  if (IS_DEMO_MODE) {
    return demoUploadFile(file);
  }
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
