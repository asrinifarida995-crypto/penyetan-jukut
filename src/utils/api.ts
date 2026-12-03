import { handleLocalApiRequest } from './localBackend';

let staticMode = false;

export function isStaticMode(): boolean {
  return staticMode;
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (staticMode) {
    return handleLocalApiRequest(input, init);
  }

  try {
    const fetchUrl = input.startsWith('/api/') ? input.slice(1) : input;
    const res = await window.fetch(fetchUrl, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    // Static hosts without PHP/Node return HTML 404/200 fallback pages instead of JSON for /api/*
    if (!contentType.includes('application/json')) {
      staticMode = true;
      return handleLocalApiRequest(input, init);
    }
    return res;
  } catch {
    staticMode = true;
    return handleLocalApiRequest(input, init);
  }
}
