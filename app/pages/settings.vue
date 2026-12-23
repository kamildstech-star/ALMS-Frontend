<script setup lang="ts">
import { authError, type CompanySettings } from '~/composables/useWorkspaceAuth'
const { t } = useAlmsLocale()
const auth = useWorkspaceAuth()
const form = reactive({
  display_name: auth.session.value?.company.display_name ?? '',
  legal_name: auth.session.value?.company.legal_name ?? '',
  address: auth.session.value?.company.address ?? '',
  phone: auth.session.value?.company.phone ?? '',
  invoice_prefix: auth.session.value?.company.invoice_prefix ?? 'INV',
  timezone: auth.session.value?.company.timezone ?? 'Asia/Karachi',
  document_language: auth.session.value?.company.document_language ?? 'en',
})
const error = ref('')
const notice = ref('')
const busy = ref(false)
const logo = ref<File | null>(null)
const logoRevision = ref(0)
const editable = computed(() => auth.can('settings.manage'))
useSeoMeta({ title: () => t('Settings | ALMS') })
async function save() {
  if (!editable.value || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const r = await auth.mutate<{ data: CompanySettings }>(
      '/api/v1/settings',
      'PATCH',
      {
        ...form,
        legal_name: form.legal_name || null,
        address: form.address || null,
        phone: form.phone || null,
      },
    )
    if (auth.session.value) auth.session.value.company = r.data
    notice.value = 'Company settings saved.'
  } catch (cause) {
    error.value = authError(cause, 'Could not save company settings.')
  } finally {
    busy.value = false
  }
}
function chooseFile(event: Event) {
  logo.value = (event.target as HTMLInputElement).files?.[0] ?? null
}
async function upload() {
  if (!editable.value || busy.value || !logo.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const body = new FormData()
    body.append('logo', logo.value)
    const r = await auth.mutate<{ data: CompanySettings }>(
      '/api/v1/settings/logo',
      'POST',
      body,
    )
    if (auth.session.value) auth.session.value.company = r.data
    logoRevision.value++
    logo.value = null
    notice.value = 'Logo updated.'
  } catch (cause) {
    error.value = authError(cause, 'Could not upload this image.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="max-w-4xl space-y-5">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        {{ t('Administration') }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ t('Company settings') }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ t('Manage the identity shown on workspace documents.') }}
      </p>
    </div>
    <p v-if="error" role="alert" class="text-sm text-error">{{ t(error) }}</p>
    <p v-if="notice" role="status" class="text-sm text-success">
      {{ t(notice) }}
    </p>
    <UCard>
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
        <UFormField name="display_name" :label="t('Display name')" required
          ><UInput
            v-model="form.display_name"
            :disabled="!editable"
            maxlength="120"
            required
            class="w-full"
        /></UFormField>
        <UFormField name="legal_name" :label="t('Legal name')"
          ><UInput
            v-model="form.legal_name"
            :disabled="!editable"
            maxlength="160"
            class="w-full"
        /></UFormField>
        <UFormField
          name="address"
          :label="t('Business address')"
          class="sm:col-span-2"
          ><UTextarea
            v-model="form.address"
            :disabled="!editable"
            maxlength="1200"
            class="w-full"
        /></UFormField>
        <UFormField name="phone" :label="t('Phone')"
          ><UInput
            v-model="form.phone"
            :disabled="!editable"
            type="tel"
            maxlength="40"
            class="w-full"
        /></UFormField>
        <UFormField name="invoice_prefix" :label="t('Invoice prefix')" required
          ><UInput
            v-model="form.invoice_prefix"
            :disabled="!editable"
            maxlength="16"
            required
            class="w-full"
        /></UFormField>
        <UFormField
          name="currency"
          :label="t('Currency')"
          :hint="t('PKR only in this release')"
          ><UInput
            :model-value="auth.session.value?.company.currency ?? 'PKR'"
            readonly
            class="w-full"
        /></UFormField>
        <UFormField
          name="timezone"
          :label="t('Time zone')"
          :hint="t('IANA name, e.g. Asia/Karachi')"
          required
          ><UInput
            v-model="form.timezone"
            :disabled="!editable"
            maxlength="64"
            required
            class="w-full"
        /></UFormField>
        <UFormField
          name="document_language"
          :label="t('Invoice & voucher language')"
          :hint="
            t(
              'Applies to PDF and print, independently of the interface language.',
            )
          "
          class="sm:col-span-2"
        >
          <div
            class="flex flex-wrap gap-2"
            role="group"
            :aria-label="t('Invoice & voucher language')"
            dir="ltr"
          >
            <UButton
              data-testid="document-language-en"
              type="button"
              color="neutral"
              :variant="form.document_language === 'en' ? 'solid' : 'outline'"
              :aria-pressed="form.document_language === 'en'"
              :disabled="!editable || busy"
              @click="form.document_language = 'en'"
              >English</UButton
            >
            <UButton
              data-testid="document-language-ur"
              type="button"
              color="neutral"
              :variant="form.document_language === 'ur' ? 'solid' : 'outline'"
              :aria-pressed="form.document_language === 'ur'"
              :disabled="!editable || busy"
              lang="ur"
              @click="form.document_language = 'ur'"
              >اردو</UButton
            >
          </div>
        </UFormField>
        <div class="sm:col-span-2">
          <UButton v-if="editable" type="submit" :loading="busy">{{
            t('Save settings')
          }}</UButton>
          <p v-else class="text-sm text-muted">
            {{ t('You have read-only access to company settings.') }}
          </p>
        </div>
      </form>
    </UCard>
    <UCard>
      <h2 class="mb-3 font-semibold">{{ t('Company logo') }}</h2>
      <img
        v-if="auth.session.value?.company.logo_url"
        :src="auth.session.value.company.logo_url + '?v=' + logoRevision"
        :alt="t('Company logo')"
        class="mb-4 max-h-24 max-w-44 object-contain"
      />
      <form v-if="editable" class="space-y-3" @submit.prevent="upload">
        <label class="block text-sm font-medium" for="workspace-logo">{{
          t('PNG, JPEG or WebP up to 2 MB')
        }}</label>
        <input
          id="workspace-logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          class="block max-w-full text-sm"
          @change="chooseFile"
        />
        <UButton type="submit" :disabled="!logo || busy" variant="outline">{{
          t('Upload logo')
        }}</UButton>
      </form>
    </UCard>
  </section>
</template>
