<script setup lang="ts">
import { authError } from '~/composables/useWorkspaceAuth'
const { t } = useAlmsLocale()

type Journal = {
  id: number
  number: string
  business_date: string
  sequence: number
  operation: string
  reason: string | null
  reverses_id: number | null
  lines: {
    account: string
    kind: string
    party: string | null
    side: string
    amount: string
  }[]
  document: {
    id: number
    kind: string
    description: string | null
    reference: string | null
  } | null
  payment: { id: number; notes: string | null; reference: string | null } | null
}
const props = defineProps<{ journalId: number | null }>()
const emit = defineEmits<{ close: [] }>()
const auth = useWorkspaceAuth()
const journal = ref<Journal | null>(null)
const error = ref('')
const busy = ref(false)
let request = 0
async function load(id: number | null) {
  const token = ++request
  journal.value = null
  error.value = ''
  busy.value = id !== null
  if (id === null) return
  try {
    const r = await auth.api<{ data: Journal }>('/api/v1/journal/' + id)
    if (request === token) journal.value = r.data
  } catch (cause) {
    if (request === token)
      error.value = authError(cause, 'Could not load the transaction.')
  } finally {
    if (request === token) busy.value = false
  }
}
watch(() => props.journalId, load, { immediate: true })
</script>

<template>
  <UModal
    :open="journalId !== null"
    :title="t('Transaction details')"
    :description="t('Immutable posted journal · all debit and credit lines')"
    @update:open="!$event && emit('close')"
  >
    <template #body>
      <p v-if="busy" role="status" class="text-muted">
        {{ t('Loading transaction…') }}
      </p>
      <p v-else-if="error" role="alert" class="text-error">{{ t(error) }}</p>
      <div v-else-if="journal" class="space-y-3">
        <div>
          <p class="font-semibold">{{ journal.number }}</p>
          <p class="text-sm text-muted">
            {{ journal.business_date }} ·
            {{ t(journal.operation.replaceAll('_', ' ')) }}
            {{ t('· sequence') }}
            {{ journal.sequence }}
          </p>
        </div>
        <p v-if="journal.reason" class="text-sm">{{ journal.reason }}</p>
        <p
          v-if="journal.document?.reference || journal.payment?.reference"
          class="text-sm"
        >
          {{ t('Reference:') }}
          {{ journal.document?.reference || journal.payment?.reference }}
        </p>
        <p
          v-if="journal.document?.description || journal.payment?.notes"
          class="text-sm"
        >
          {{ journal.document?.description || journal.payment?.notes }}
        </p>
        <p v-if="journal.reverses_id" class="text-xs text-muted">
          {{ t('Reverses journal #') }}{{ journal.reverses_id }}
        </p>
        <div class="overflow-x-auto">
          <table class="w-full min-w-72 text-sm">
            <thead
              class="border-b border-default text-start text-xs text-muted"
            >
              <tr>
                <th class="p-2">{{ t('Account / party') }}</th>
                <th class="p-2 text-end">{{ t('Debit') }}</th>
                <th class="p-2 text-end">{{ t('Credit') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(line, index) in journal.lines"
                :key="index"
                class="border-b border-default"
              >
                <td class="p-2">
                  {{ line.account }}
                  <p v-if="line.party" class="text-xs text-muted">
                    {{ line.party }}
                  </p>
                </td>
                <td class="p-2 text-end tabular-nums">
                  {{ line.side === 'debit' ? line.amount : '—' }}
                </td>
                <td class="p-2 text-end tabular-nums">
                  {{ line.side === 'credit' ? line.amount : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </UModal>
</template>
