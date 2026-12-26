// Accounts: talks to the auth Worker (api/auth-worker) at auth.prijsvink.xyz.
// The session is an HttpOnly cookie on that host; requests send it with
// credentials: 'include'. Nothing about the account is kept in localStorage.

// VITE_AUTH_BASE=http://localhost:8788 npm run dev, to test a local Worker.
export const AUTH_BASE = import.meta.env?.VITE_AUTH_BASE ?? 'https://auth.prijsvink.xyz'

async function call(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${AUTH_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), { status: response.status })
  return data
}

/** { user, linked } or null when not signed in. */
export async function getMe() {
  try {
    return await call('/v1/me')
  } catch (e) {
    if (e.status === 401) return null
    throw e
  }
}

export const providers = () => call('/v1/auth/providers')
export const sendLink = (email, lang, next) => call('/v1/auth/email', { method: 'POST', body: { email, lang, next } })
export const updateMe = (patch) => call('/v1/me', { method: 'PATCH', body: patch })
export const logout = () => call('/v1/auth/logout', { method: 'POST' })
export const deleteAccount = () => call('/v1/me', { method: 'DELETE', body: { confirm: 'DELETE' } })
export const socialStart = (provider, next = '/account/') =>
  `${AUTH_BASE}/v1/auth/${provider}/start?next=${encodeURIComponent(next)}`
export const exportUrl = () => `${AUTH_BASE}/v1/me/export`

// Blog posts (writer, moderator, admin). A submitted post becomes a pull
// request on PrijsVink/blog; an admin merges it to publish.
export const listPosts = () => call('/v1/blog/posts')
export const savePost = (post, submit = false) =>
  post.id
    ? call(`/v1/blog/posts/${post.id}`, { method: 'PUT', body: { ...post, submit } })
    : call('/v1/blog/posts', { method: 'POST', body: { ...post, submit } })
export const deletePost = (id) => call(`/v1/blog/posts/${id}`, { method: 'DELETE' })
export const WRITER_ROLES = ['writer', 'moderator', 'admin']
