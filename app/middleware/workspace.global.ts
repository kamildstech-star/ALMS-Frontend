import { authStatus, useWorkspaceAuth } from '~/composables/useWorkspaceAuth'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server || ['/sign-in', '/reset'].includes(to.path)) return
  const auth = useWorkspaceAuth()
  try {
    await auth.refresh()
  } catch (error) {
    auth.session.value = null
    const status = authStatus(error)
    return navigateTo(
      {
        path: '/sign-in',
        query:
          status === 403
            ? { access: 'restricted' }
            : status === 401
              ? {}
              : { access: 'unavailable' },
      },
      { replace: true },
    )
  }
})
