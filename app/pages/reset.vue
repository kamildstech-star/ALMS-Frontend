<script setup lang="ts">
import { authError } from '~/composables/useWorkspaceAuth'
const { t } = useAlmsLocale()
const auth = useWorkspaceAuth()
const route = useRoute()
const email = ref(
  typeof route.query.email === 'string' ? route.query.email : '',
)
const token = typeof route.query.token === 'string' ? route.query.token : ''
const password = ref('')
const confirm = ref('')
const pending = ref(false)
const error = ref('')
onMounted(() => {
  window.history.replaceState(window.history.state, '', '/reset')
})
useSeoMeta({ title: () => t('Reset password | ALMS'), referrer: 'no-referrer' })
async function save() {
  if (!token || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await auth.mutate('/reset-password', 'POST', {
      email: email.value,
      token,
      password: password.value,
      password_confirmation: confirm.value,
    })
    auth.session.value = null
    await navigateTo(
      { path: '/sign-in', query: { reset: 'done' } },
      { replace: true },
    )
  } catch (cause) {
    error.value = authError(
      cause,
      'Could not reset the password. Request a new link.',
    )
  } finally {
    password.value = ''
    confirm.value = ''
    pending.value = false
  }
}
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-elevated/45 px-4 py-10">
    <UCard class="w-full max-w-md"
      ><div class="mb-4 flex justify-end"><LanguageToggle /></div>
      <h1 class="text-2xl font-semibold">{{ t('Reset your password') }}</h1>
      <p v-if="!token" class="my-3 text-sm text-muted">
        {{ t('Open the reset link from your email to continue.') }}
      </p>
      <p v-if="error" role="alert" class="my-3 text-sm text-error">
        {{ t(error) }}
      </p>
      <form v-if="token" class="my-5 space-y-4" @submit.prevent="save">
        <UFormField :label="t('Email')" name="email" required
          ><UInput
            v-model="email"
            type="email"
            autocomplete="username"
            required
            class="w-full"
        /></UFormField>
        <UFormField :label="t('New password')" name="password" required
          ><UInput
            v-model="password"
            required
            type="password"
            autocomplete="new-password"
            minlength="12"
            maxlength="72"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Confirm password')" name="confirmation" required
          ><UInput
            v-model="confirm"
            required
            type="password"
            autocomplete="new-password"
            class="w-full"
        /></UFormField>
        <UButton type="submit" :loading="pending" block>{{
          t('Set new password')
        }}</UButton>
      </form>
      <UButton to="/sign-in" variant="link">{{ t('Back to sign in') }}</UButton>
    </UCard>
  </main>
</template>
