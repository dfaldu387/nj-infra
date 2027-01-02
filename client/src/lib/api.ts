import { openCompany } from './company'

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message) }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  let res: Response
  try {
    res = await fetch('/erp/business/api' + url, { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'nj-infra', ...(openCompany() && !url.startsWith('/public') ? { 'X-Company': openCompany() } : {}), ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : form ? body : JSON.stringify(body) })
  } catch { throw new ApiError(0, 'The server cannot be reached. Check your connection and try again.') }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth')) window.dispatchEvent(new Event('nj:signed-out'))
    throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.', data?.fields)
  }
  return data as T
}

export const api = {
  get: <T = any>(url: string, params?: Record<string, string | number | undefined | null>) => {
    const qs = params && new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    return request<T>('GET', qs ? `${url}?${qs}` : url)
  },
  post: <T = any>(url: string, body: unknown = {}) => request<T>('POST', url, body),
  put: <T = any>(url: string, body: unknown) => request<T>('PUT', url, body),
  patch: <T = any>(url: string, body: unknown) => request<T>('PATCH', url, body),
  del: <T = any>(url: string) => request<T>('DELETE', url),
}
