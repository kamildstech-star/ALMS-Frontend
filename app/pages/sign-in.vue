<script setup lang="ts">
import { authError } from '~/composables/useWorkspaceAuth'
const { t } = useAlmsLocale()
const auth = useWorkspaceAuth()
const route = useRoute()
const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')
const notice = ref('')
const { data: features } = useFetch<{
  data: { password_reset_enabled: boolean }
}>('/api/v1/auth/config', { server: false, retry: 0 })
useSeoMeta({ title: () => t('Sign in | ALMS') })
async function signIn() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  notice.value = ''
  try {
    await auth.login(email.value, password.value)
    await navigateTo('/', { replace: true })
  } catch (cause) {
    error.value = authError(
      cause,
      'Unable to sign in. Check the details and try again.',
    )
  } finally {
    password.value = ''
    pending.value = false
  }
}
async function requestReset() {
  if (pending.value) return
  if (!email.value.trim()) {
    error.value = 'Enter your email address first.'
    return
  }
  pending.value = true
  error.value = ''
  notice.value = ''
  try {
    await auth.mutate('/forgot-password', 'POST', { email: email.value })
    notice.value = 'If the account exists, a reset link will be sent.'
  } catch (cause) {
    error.value = authError(cause, 'Unable to request a password reset.')
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-elevated/45 px-4 py-10">
    <section class="w-full max-w-md space-y-5">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <span
            class="grid size-10 place-items-center rounded-xl bg-primary text-inverted"
            ><UIcon name="i-lucide-book-open-check" class="size-5"
          /></span>
          <p class="font-semibold">ALMS</p>
        </div>
        <div class="flex items-center gap-1">
          <LanguageToggle /><UColorModeButton />
        </div>
      </div>
      <UCard>
        <h1 class="text-2xl font-semibold">
          {{ t('Sign in to your workspace') }}
        </h1>
        <p class="mt-2 text-sm text-muted">
          {{ t('Accounts & Ledger Management System') }}
        </p>
        <div aria-live="polite">
          <p
            v-if="route.query.access === 'restricted'"
            class="mt-3 text-sm text-error"
          >
            {{ t('This account does not have an active workspace.') }}
          </p>
          <p
            v-if="route.query.access === 'unavailable'"
            class="mt-3 text-sm text-error"
          >
            {{ t('The service could not be reached. Try again shortly.') }}
          </p>
          <p
            v-if="route.query.reset === 'done'"
            class="mt-3 text-sm text-success"
          >
            {{ t('Password changed. Sign in with the new password.') }}
          </p>
          <p v-if="error" class="mt-3 text-sm text-error">{{ t(error) }}</p>
          <p v-if="notice" class="mt-3 text-sm text-success">{{ t(notice) }}</p>
        </div>
        <form class="mt-6 space-y-4" @submit.prevent="signIn">
          <UFormField :label="t('Email')" name="email" required
            ><UInput
              v-model="email"
              type="email"
              autocomplete="username"
              required
              maxlength="254"
              class="w-full"
          /></UFormField>
          <UFormField :label="t('Password')" name="password" required
            ><UInput
              v-model="password"
              type="password"
              autocomplete="current-password"
              required
              class="w-full"
          /></UFormField>
          <UButton type="submit" :loading="pending" block>{{
            t('Sign in')
          }}</UButton>
          <UButton
            v-if="features?.data.password_reset_enabled"
            type="button"
            variant="link"
            :disabled="pending"
            @click="requestReset"
            >{{ t('Forgot password?') }}</UButton
          >
        </form>
      </UCard>
    </section>
  </main>
</template>
