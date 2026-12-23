export interface CompanySettings {
  id: number
  display_name: string
  legal_name: string | null
  address: string | null
  phone: string | null
  currency: string
  timezone: string
  invoice_prefix: string
  document_language?: 'en' | 'ur'
  logo_url: string | null
}

export interface WorkspaceMember {
  id: number
  name: string
  email: string
  roles: string[]
}

export interface WorkspaceSession {
  user: Omit<WorkspaceMember, 'roles'>
  company: CompanySettings
  roles: string[]
  permissions: string[]
  companies: Pick<CompanySettings, 'id' | 'display_name'>[]
}

export const authStatus = (error: unknown) =>
  (error as { statusCode?: number; response?: { status?: number } })
    ?.statusCode ??
  (error as { response?: { status?: number } })?.response?.status

export const authError = (error: unknown, fallback: string) => {
  const data = (error as { data?: { errors?: Record<string, string[]> } })?.data
  if (authStatus(error) === 429)
    return 'Too many attempts. Wait a minute and try again.'
  if (authStatus(error) === 419)
    return 'Your session expired. Refresh the page and try again.'
  if (authStatus(error) === 403)
    return 'You do not have permission for this action.'
  return Object.values(data?.errors ?? {})[0]?.[0] ?? fallback
}

export function useWorkspaceAuth() {
  const { language } = useAlmsLocale()
  const session = useState<WorkspaceSession | null>('alms:session', () => null)
  const can = (permission: string) =>
    session.value?.permissions.includes(permission) ?? false

  async function api<T>(path: string) {
    try {
      return await $fetch<T>(path, {
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'X-ALMS-Language': language.value,
        },
        retry: 0,
      })
    } catch (error) {
      if (authStatus(error) === 401) session.value = null
      throw error
    }
  }

  async function mutate<T>(
    path: string,
    method: 'POST' | 'PATCH',
    body?: Record<string, unknown> | FormData,
  ) {
    let cookie = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith('XSRF-TOKEN='))
      ?.slice(11)
    if (!cookie) {
      await api('/sanctum/csrf-cookie')
      cookie = document.cookie
        .split('; ')
        .find((entry) => entry.startsWith('XSRF-TOKEN='))
        ?.slice(11)
    }
    if (!cookie) throw new Error('CSRF cookie not available')

    try {
      return await $fetch<T>(path, {
        method,
        body,
        credentials: 'same-origin',
        retry: 0,
        headers: {
          Accept: 'application/json',
          'X-ALMS-Language': language.value,
          'X-XSRF-TOKEN': decodeURIComponent(cookie),
        },
      })
    } catch (error) {
      if (authStatus(error) === 401) session.value = null
      throw error
    }
  }

  async function refresh() {
    const reply = await api<{ data: WorkspaceSession }>('/api/v1/me')
    session.value = reply.data
    return reply.data
  }

  async function login(email: string, password: string) {
    await api('/sanctum/csrf-cookie')
    await mutate('/login', 'POST', { email, password })
    return refresh()
  }

  async function logout() {
    try {
      await mutate('/logout', 'POST')
    } catch (error) {
      if (authStatus(error) !== 401) throw error
    }
    session.value = null
    return navigateTo('/sign-in', { replace: true })
  }

  async function selectCompany(id: number) {
    await mutate('/api/v1/company', 'POST', { company_id: id })
    session.value = null
    return refresh()
  }

  return { session, can, api, mutate, refresh, login, logout, selectCompany }
}
