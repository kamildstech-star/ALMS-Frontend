<script setup lang="ts">
import { authError, authStatus } from '~/composables/useWorkspaceAuth'
import { businessDate } from '~/utils/workspace'
const { t, options } = useAlmsLocale()

type Mode =
  | 'receipt'
  | 'payment'
  | 'allocate'
  | 'refund'
  | 'reverse'
  | 'reverse-allocation'
type Direction = 'ar' | 'ap'
type Kind = 'receipt' | 'payment' | 'customer_refund' | 'supplier_refund'
type Meta = { current_page: number; last_page: number; total: number }
type Contact = { id: number; name: string }
type Account = { id: number; name: string; code: string; kind: string }
type Eligible = {
  id: number
  number: string
  kind: string
  date: string
  due_date: string
  amount: string
  due: string
  allocatable: string
}
type Allocation = {
  id: number
  obligation_id: number
  document_number: string
  journal_id: number
  number: string
  operation: 'payment' | 'allocate'
  date: string
  amount: string
  reversed_on: string | null
  reversal_number: string | null
  effective: boolean
}
type Refund = {
  id: number
  number: string
  date: string
  amount: string
  effective: boolean
  reversed_on: string | null
}
type Voucher = {
  id: number
  number: string
  kind: Kind
  direction: Direction
  party_id: number
  party_name: string
  cash_account_id: number
  account_name: string
  business_date: string
  state: string
  as_of: string
  reference: string | null
  method: string | null
  notes: string | null
  reason: string | null
  amount: string
  initial_applied: string
  initial_advance: string
  available_advance: string
  advance_capacity: string
  refund_of_id: number | null
  source_number?: string | null
  reversed_on: string | null
  reversal_number: string | null
  reversal_reason: string | null
  allocations?: Allocation[]
  refunds?: Refund[]
}
const auth = useWorkspaceAuth()
const canPost = computed(() => auth.can('records.post'))
const canCorrect = computed(() => auth.can('records.reverse'))
const canExport = computed(() => auth.can('reports.export'))
const labels: Record<Kind, string> = {
  receipt: 'Customer receipt',
  payment: 'Supplier payment',
  customer_refund: 'Customer refund',
  supplier_refund: 'Supplier refund',
}
const methods = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
]
const today = () =>
  businessDate(
    new Date(),
    auth.session.value?.company.timezone ?? 'Asia/Karachi',
  )
const rows = ref<Voucher[]>([])
const meta = ref<Meta>({ current_page: 1, last_page: 1, total: 0 })
const search = ref('')
const kind = ref('all')
const direction = ref('all')
const filter = ref('all')
const asOf = ref(today())
const loading = ref(false)
const saving = ref(false)
const printing = ref(false)
const error = ref('')
const notice = ref('')
const detail = ref<Voucher | null>(null)
const editing = ref(false)
const form = reactive({
  mode: 'receipt' as Mode,
  direction: 'ar' as Direction,
  source_id: 0,
  allocation_id: 0,
  party_id: 0,
  cash_account_id: 0,
  date: today(),
  amount: '',
  method: 'cash',
  reference: '',
  notes: '',
  reason: '',
  key: '',
})
const contacts = ref<Contact[]>([])
const accounts = ref<Account[]>([])
const partySearch = ref('')
const accountSearch = ref('')
const eligibleSearch = ref('')
const eligibleRows = ref<Eligible[]>([])
const eligibleMeta = ref<Meta>({ current_page: 1, last_page: 1, total: 0 })
const previewLoaded = ref(false)
const previewBusy = ref(false)
const choicesBusy = ref(false)
const advanceLimit = ref<string | null>(null)
const chosenAmounts = ref<Record<number, string>>({})
const knownDocuments = ref<Record<number, Eligible>>({})
const isNew = computed(() => form.mode === 'receipt' || form.mode === 'payment')
const isCash = computed(() => isNew.value || form.mode === 'refund')
const isAllocation = computed(() => isNew.value || form.mode === 'allocate')
const isReverse = computed(
  () => form.mode === 'reverse' || form.mode === 'reverse-allocation',
)
const modeTitle = computed(
  () =>
    ({
      receipt: 'Receive payment',
      payment: 'Make payment',
      allocate: 'Apply available advance',
      refund: 'Refund unused advance',
      reverse: 'Reverse voucher',
      'reverse-allocation': 'Reverse later allocation',
    })[form.mode],
)
useSeoMeta({ title: () => t('Payments | ALMS') })

function money(value: string | undefined | null) {
  if (value === undefined || value === null) return '—'
  const [whole, cents = '00'] = value.split('.')
  return (
    'PKR ' + (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
  )
}
function cents(value: string | undefined | null): bigint | null {
  if (
    value === null ||
    value === undefined ||
    !/^\d{1,16}(\.\d{1,2})?$/.test(value)
  )
    return null
  const [whole, part = ''] = value.split('.')
  return BigInt(whole ?? '0') * 100n + BigInt(part.padEnd(2, '0'))
}
function decimal(value: bigint) {
  return (
    (value / 100n).toString() + '.' + (value % 100n).toString().padStart(2, '0')
  )
}
function describe(cause: unknown, fallback: string) {
  if (authStatus(cause) === 409)
    return (cause as { data?: { message?: string } }).data?.message ?? fallback
  return authError(cause, fallback)
}
const selected = computed(() =>
  Object.entries(chosenAmounts.value)
    .filter(([, amount]) => amount.trim() !== '' && cents(amount) !== 0n)
    .map(([id, amount]) => ({
      obligation_id: Number(id),
      amount,
      doc: knownDocuments.value[Number(id)],
    })),
)
const applied = computed(() => {
  let total = 0n
  for (const row of selected.value) {
    const n = cents(row.amount),
      limit = cents(row.doc?.allocatable)
    if (n === null || limit === null || n <= 0n || n > limit) return null
    total += n
  }
  return total
})
const amountCents = computed(() => cents(form.amount))
const unused = computed(() => {
  if (applied.value === null) return null
  const available = isNew.value ? amountCents.value : cents(advanceLimit.value)
  return available === null || available < applied.value
    ? null
    : available - applied.value
})
const afterRefund = computed(() => {
  const limit = cents(advanceLimit.value),
    amount = amountCents.value
  return limit === null || amount === null || amount > limit
    ? null
    : limit - amount
})
const groups = computed(() => {
  const map = new Map<
    number,
    {
      journal_id: number
      number: string
      operation: string
      date: string
      reversed_on: string | null
      effective: boolean
      rows: Allocation[]
    }
  >()
  for (const item of detail.value?.allocations ?? []) {
    if (!map.has(item.journal_id))
      map.set(item.journal_id, {
        journal_id: item.journal_id,
        number: item.number,
        operation: item.operation,
        date: item.date,
        reversed_on: item.reversed_on,
        effective: item.effective,
        rows: [],
      })
    map.get(item.journal_id)?.rows.push(item)
  }
  return [...map.values()]
})
function clearPreview() {
  eligibleRows.value = []
  eligibleMeta.value = { current_page: 1, last_page: 1, total: 0 }
  previewLoaded.value = false
  advanceLimit.value = null
  chosenAmounts.value = {}
  knownDocuments.value = {}
}
watch(
  () => [form.party_id, form.date, form.direction, form.source_id],
  clearPreview,
)
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const q = new URLSearchParams({ page: String(page), as_of: asOf.value })
    if (search.value.trim()) q.set('search', search.value.trim())
    if (kind.value !== 'all') q.set('kind', kind.value)
    if (direction.value !== 'all') q.set('direction', direction.value)
    if (filter.value !== 'all') q.set('state', filter.value)
    const r = await auth.api<{ data: Voucher[]; meta: Meta }>(
      '/api/v1/payments?' + q,
    )
    rows.value = r.data
    meta.value = r.meta
  } catch (cause) {
    rows.value = []
    error.value = describe(cause, 'Could not load vouchers.')
  } finally {
    loading.value = false
  }
}
async function loadContacts() {
  choicesBusy.value = true
  try {
    const q = new URLSearchParams({
      type: form.direction === 'ar' ? 'customer' : 'supplier',
      status: 'active',
      per_page: '100',
    })
    if (partySearch.value.trim()) q.set('search', partySearch.value.trim())
    const r = await auth.api<{ data: Contact[] }>('/api/v1/parties?' + q)
    contacts.value = r.data
  } catch (cause) {
    error.value = describe(cause, 'Could not load parties.')
  } finally {
    choicesBusy.value = false
  }
}
async function loadAccounts() {
  try {
    const q = new URLSearchParams({ status: 'active', per_page: '100' })
    if (accountSearch.value.trim()) q.set('search', accountSearch.value.trim())
    const r = await auth.api<{ data: Account[] }>('/api/v1/accounts?' + q)
    accounts.value = r.data
  } catch (cause) {
    error.value = describe(cause, 'Could not load cash/bank accounts.')
  }
}
async function begin(mode: Mode, source?: Voucher, allocationId = 0) {
  if (saving.value) return
  if (
    (mode === 'receipt' || mode === 'payment' || mode === 'allocate') &&
    !canPost.value
  )
    return
  if (
    (mode === 'refund' ||
      mode === 'reverse' ||
      mode === 'reverse-allocation') &&
    !canCorrect.value
  )
    return
  Object.assign(form, {
    mode,
    direction: source?.direction ?? (mode === 'payment' ? 'ap' : 'ar'),
    source_id: source?.id ?? 0,
    allocation_id: allocationId,
    party_id: source?.party_id ?? 0,
    cash_account_id: source?.cash_account_id ?? 0,
    date: today(),
    amount: '',
    method: 'cash',
    reference: '',
    notes: '',
    reason: '',
    key: crypto.randomUUID(),
  })
  clearPreview()
  partySearch.value = ''
  accountSearch.value = ''
  eligibleSearch.value = ''
  error.value = ''
  notice.value = ''
  editing.value = true
  if (isNew.value) await loadContacts()
  if (isCash.value) await loadAccounts()
  if (mode === 'allocate' || mode === 'refund') await loadEligible()
}
async function loadEligible(page = 1) {
  if (!form.party_id || !form.date || previewBusy.value) {
    if (!form.party_id) error.value = 'Choose the party first.'
    return
  }
  previewBusy.value = true
  error.value = ''
  const signature = [
    form.party_id,
    form.direction,
    form.date,
    form.source_id,
  ].join(':')
  try {
    const q = new URLSearchParams({
      party_id: String(form.party_id),
      direction: form.direction,
      date: form.date,
      page: String(page),
    })
    if (form.source_id) q.set('payment_id', String(form.source_id))
    if (eligibleSearch.value.trim())
      q.set('search', eligibleSearch.value.trim())
    const r = await auth.api<{
      data: Eligible[]
      meta: Meta
      advance_capacity: string | null
    }>('/api/v1/payments/eligible?' + q)
    if (
      signature !==
      [form.party_id, form.direction, form.date, form.source_id].join(':')
    )
      return
    eligibleRows.value = r.data
    eligibleMeta.value = r.meta
    advanceLimit.value = r.advance_capacity
    previewLoaded.value = true
    for (const row of r.data) knownDocuments.value[row.id] = row
  } catch (cause) {
    error.value = describe(
      cause,
      'Could not load eligible outstanding documents.',
    )
  } finally {
    previewBusy.value = false
  }
}
function remaining(row: Eligible) {
  const due = cents(row.due),
    selected = cents(chosenAmounts.value[row.id] || '0')
  return due === null || selected === null || selected > due
    ? null
    : decimal(due - selected)
}
function applyMaximum(row: Eligible) {
  const cap = cents(row.allocatable)
  if (cap === null) return
  let other = 0n
  for (const item of selected.value)
    if (item.obligation_id !== row.id) {
      const n = cents(item.amount)
      if (n === null) return
      other += n
    }
  const limit = isNew.value ? amountCents.value : cents(advanceLimit.value)
  if (limit === null || limit < other) return
  chosenAmounts.value[row.id] = decimal(
    cap < limit - other ? cap : limit - other,
  )
}
async function submit() {
  if (saving.value) return
  error.value = ''
  notice.value = ''
  let path = '/api/v1/payments'
  const body: Record<string, unknown> = {
    idempotency_key: form.key,
    date: form.date,
  }
  let confirmation = ''
  if (isCash.value) {
    if (
      !form.cash_account_id ||
      !amountCents.value ||
      amountCents.value <= 0n
    ) {
      error.value = 'Enter a positive amount and cash/bank account.'
      return
    }
    Object.assign(body, {
      cash_account_id: form.cash_account_id,
      amount: form.amount,
      method: form.method,
      reference: form.reference || null,
      notes: form.notes || null,
    })
  }
  if (isAllocation.value) {
    if (applied.value === null || unused.value === null) {
      error.value =
        'Check allocations against available amounts and outstanding documents.'
      return
    }
    body.allocations = selected.value.map(({ obligation_id, amount }) => ({
      obligation_id,
      amount,
    }))
  }
  if (isNew.value) {
    if (!form.party_id) {
      error.value = 'Select an active party.'
      return
    }
    Object.assign(body, { party_id: form.party_id, direction: form.direction })
    confirmation =
      t('Record') +
      ' ' +
      money(decimal(amountCents.value!)) +
      '; ' +
      t('Apply') +
      ' ' +
      money(decimal(applied.value!)) +
      '; ' +
      t('Leave') +
      ' ' +
      money(decimal(unused.value!)) +
      ' ' +
      t('as advance?')
  } else {
    path += '/' + form.source_id
    if (form.mode === 'allocate') {
      if (!applied.value || applied.value <= 0n) {
        error.value = 'Select at least one positive allocation.'
        return
      }
      path += '/allocate'
      confirmation =
        t('Apply') +
        ' ' +
        money(decimal(applied.value)) +
        ' ' +
        t('from the existing advance? Cash will not move again.')
    } else if (form.mode === 'refund') {
      if (afterRefund.value === null || !form.reason.trim()) {
        error.value = 'Check the available advance and enter a reason.'
        return
      }
      path += '/refund'
      body.reason = form.reason
      confirmation =
        t('Record refund') +
        ' ' +
        money(decimal(amountCents.value!)) +
        '? ' +
        t('This creates a separate cash/bank voucher.')
    } else {
      if (!form.reason.trim()) {
        error.value = 'Provide the reason for reversal.'
        return
      }
      body.reason = form.reason
      path +=
        form.mode === 'reverse'
          ? '/reverse'
          : '/allocations/' + form.allocation_id + '/reverse'
      confirmation = t(
        'Post this dated reversal? Original records and earlier as-of history are preserved.',
      )
    }
  }
  if (!window.confirm(confirmation)) return
  saving.value = true
  try {
    const response = await auth.mutate<{ data: Voucher }>(path, 'POST', body)
    detail.value = response.data
    editing.value = false
    notice.value = isNew.value
      ? 'Voucher posted.'
      : form.mode === 'allocate'
        ? 'Advance applied without a second cash movement.'
        : form.mode === 'refund'
          ? 'Separate refund voucher posted.'
          : 'Reversal posted; history retained.'
    await load(1)
  } catch (cause) {
    error.value = describe(
      cause,
      'Could not post the requested voucher action.',
    )
  } finally {
    saving.value = false
  }
}
async function open(id: number) {
  if (saving.value) return
  error.value = ''
  try {
    const r = await auth.api<{ data: Voucher }>(
      '/api/v1/payments/' +
        id +
        '?' +
        new URLSearchParams({ as_of: asOf.value }),
    )
    detail.value = r.data
  } catch (cause) {
    detail.value = null
    error.value = describe(cause, 'Could not read voucher.')
  }
}
async function refresh() {
  await load(1)
  if (detail.value) await open(detail.value.id)
}
async function paper(type: 'pdf' | 'print') {
  if (!detail.value || !canExport.value || printing.value) return
  const doc = detail.value
  const popup = type === 'print' ? window.open('', '_blank') : null
  if (type === 'print' && !popup) {
    error.value = 'Allow popups to open the print view.'
    return
  }
  if (popup) popup.opener = null
  printing.value = true
  error.value = ''
  try {
    const response = await fetch(
      '/api/v1/payments/' +
        doc.id +
        '/' +
        type +
        '?' +
        new URLSearchParams({ as_of: doc.as_of }),
      {
        credentials: 'same-origin',
        headers: {
          Accept:
            type === 'pdf'
              ? 'application/pdf, application/json'
              : 'text/html, application/json',
        },
        cache: 'no-store',
      },
    )
    if (
      !response.ok ||
      !response.headers
        .get('content-type')
        ?.includes(type === 'pdf' ? 'application/pdf' : 'text/html')
    )
      throw new Error('Voucher request failed.')
    if (type === 'pdf') {
      const href = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = href
      link.download = doc.number + '.pdf'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(href), 3000)
    } else if (popup) {
      popup.document.open()
      popup.document.write(await response.text())
      popup.document.close()
      await Promise.all(
        Array.from(popup.document.images).map((image) =>
          image.decode().catch(() => undefined),
        ),
      )
      popup.focus()
      popup.print()
    }
  } catch (cause) {
    popup?.close()
    error.value = describe(cause, 'Could not open the protected voucher.')
  } finally {
    printing.value = false
  }
}
onMounted(() => load())
</script>

<template>
  <section class="space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p
          class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
        >
          {{ t('Transactions') }}
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          {{ t('Payments') }}
        </h1>
        <p class="mt-2 text-sm text-muted">
          {{
            t(
              'Record money received or paid, settle specific documents and manage unapplied advances. This records bookkeeping only; it does not send money.',
            )
          }}
        </p>
      </div>
      <div v-if="canPost" class="flex flex-wrap gap-2">
        <UButton icon="i-lucide-arrow-down-left" @click="begin('receipt')">{{
          t('Receive payment')
        }}</UButton><UButton
          variant="outline"
          icon="i-lucide-arrow-up-right"
          @click="begin('payment')"
          >{{ t('Make payment') }}</UButton
        >
      </div>
    </div>
    <p
      v-if="error"
      role="alert"
      class="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error"
    >
      {{ t(error) }}
    </p>
    <p
      v-if="notice"
      role="status"
      class="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success"
    >
      {{ t(notice) }}
    </p>
    <UCard v-if="editing" class="border border-primary/20">
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">{{ t(modeTitle) }}</h2>
          <p v-if="!isNew && detail" class="text-sm text-muted">
            {{ detail.number }} · {{ detail.party_name }}
          </p>
        </div>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('Close payment form')"
          :disabled="saving"
          @click="editing = false"
        />
      </div>
      <form class="space-y-4" @submit.prevent="submit">
        <div class="grid gap-4 sm:grid-cols-2">
          <div v-if="isNew" class="space-y-2">
            <UFormField :label="t('Find party')" name="party-search"
              ><div class="flex gap-2">
                <UInput
                  v-model="partySearch"
                  :placeholder="t('Search active parties')"
                  class="min-w-0 flex-1"
                /><UButton
                  type="button"
                  variant="soft"
                  :loading="choicesBusy"
                  @click="loadContacts"
                  >{{ t('Find party') }}</UButton
                >
              </div></UFormField
            >
            <label for="payment-party" class="block text-sm font-medium"
              >{{ form.direction === 'ar' ? t('Customer') : t('Supplier') }}
              <span class="text-error">*</span></label
            ><select
              id="payment-party"
              v-model.number="form.party_id"
              class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              required
            >
              <option :value="0" disabled>{{ t('Choose party') }}</option>
              <option
                v-for="party in contacts"
                :key="party.id"
                :value="party.id"
              >
                {{ party.name }}
              </option>
            </select>
          </div>
          <UFormField :label="t('Payment date')" name="payment-date" required
            ><UInput v-model="form.date" type="date" required class="w-full"
          /></UFormField>
          <template v-if="isCash">
            <div class="space-y-2">
              <UFormField :label="t('Find account')" name="account-search"
                ><div class="flex gap-2">
                  <UInput
                    v-model="accountSearch"
                    :placeholder="t('Search cash / bank')"
                    class="min-w-0 flex-1"
                  /><UButton
                    type="button"
                    variant="soft"
                    @click="loadAccounts"
                    >{{ t('Find account') }}</UButton
                  >
                </div></UFormField
              >
              <label for="payment-account" class="block text-sm font-medium"
                >{{ t('Cash / bank account') }}
                <span class="text-error">*</span></label
              ><select
                id="payment-account"
                v-model.number="form.cash_account_id"
                class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary"
                required
              >
                <option :value="0" disabled>{{ t('Choose account') }}</option>
                <option
                  v-for="account in accounts"
                  :key="account.id"
                  :value="account.id"
                >
                  {{ account.name }} ({{ account.code }})
                </option>
              </select>
            </div>
            <UFormField :label="t('Amount (PKR)')" name="amount" required
              ><UInput
                v-model="form.amount"
                inputmode="decimal"
                required
                class="w-full"
            /></UFormField>
            <div>
              <label
                for="payment-method"
                class="mb-1 block text-sm font-medium"
                >{{ t('Method') }}</label><select
                id="payment-method"
                v-model="form.method"
                class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm"
              >
                <option
                  v-for="method in methods"
                  :key="method.value"
                  :value="method.value"
                >
                  {{ t(method.label) }}
                </option>
              </select>
            </div>
            <UFormField :label="t('Reference')" name="reference"
              ><UInput v-model="form.reference" maxlength="120" class="w-full"
            /></UFormField>
            <UFormField :label="t('Notes')" name="notes" class="sm:col-span-2"
              ><UTextarea v-model="form.notes" maxlength="500" class="w-full"
            /></UFormField>
          </template>
          <UFormField
            v-if="form.mode === 'refund' || isReverse"
            :label="t('Reason')"
            name="reason"
            class="sm:col-span-2"
            required
            ><UTextarea
              v-model="form.reason"
              maxlength="500"
              required
              class="w-full"
          /></UFormField>
        </div>
        <div v-if="isAllocation" class="rounded-xl border border-default p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="font-semibold">
                {{ t('Allocate to open documents') }}
              </h3>
              <p class="text-xs text-muted">
                {{
                  isNew
                    ? t(
                        'Optional. Money not allocated becomes a separate advance.',
                      )
                    : t(
                        'Only existing advance is used; cash does not move again.',
                      )
                }}
                {{
                  t(
                    'Limits reflect the selected date and any later effective events.',
                  )
                }}
              </p>
            </div>
            <UButton
              type="button"
              variant="soft"
              icon="i-lucide-search"
              :loading="previewBusy"
              @click="loadEligible(1)"
              >{{ t('Load open documents') }}</UButton
            >
          </div>
          <div class="mt-3 flex flex-wrap gap-2">
            <UInput
              v-model="eligibleSearch"
              :placeholder="t('Document number or reference')"
              :aria-label="t('Search open documents')"
              class="min-w-0 flex-1"
            /><UButton
              type="button"
              variant="outline"
              :disabled="previewBusy"
              @click="loadEligible(1)"
              >{{ t('Search documents') }}</UButton
            >
          </div>
          <p
            v-if="!previewLoaded && !previewBusy"
            class="mt-3 text-sm text-muted"
          >
            {{ t('Choose the party and date, then load eligible documents.') }}
          </p>
          <p
            v-else-if="previewLoaded && !eligibleRows.length"
            class="mt-3 text-sm text-muted"
          >
            {{ t('No open documents at this cutoff.') }}
          </p>
          <div v-else class="mt-3 overflow-x-auto">
            <table class="w-full min-w-[650px] text-start text-sm">
              <thead class="border-b border-default text-xs text-muted">
                <tr>
                  <th class="p-2">{{ t('Document') }}</th>
                  <th class="p-2">{{ t('Due') }}</th>
                  <th class="p-2">{{ t('Eligible limit') }}</th>
                  <th class="p-2">{{ t('Apply (PKR)') }}</th>
                  <th class="p-2">{{ t('Due after') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in eligibleRows"
                  :key="row.id"
                  class="border-b border-default"
                >
                  <td class="p-2 font-medium">
                    {{ row.number }}
                    <p class="text-xs text-muted">
                      {{ t(row.kind) }} · {{ row.date }}
                    </p>
                  </td>
                  <td class="p-2 whitespace-nowrap">{{ money(row.due) }}</td>
                  <td class="p-2 whitespace-nowrap">
                    {{ money(row.allocatable) }}
                  </td>
                  <td class="p-2">
                    <div class="flex gap-1">
                      <UInput
                        v-model="chosenAmounts[row.id]"
                        :aria-label="t(t('Apply') + ' ' + row.number)"
                        inputmode="decimal"
                        placeholder="0.00"
                        class="w-28"
                      /><UButton
                        type="button"
                        color="neutral"
                        variant="soft"
                        size="xs"
                        :disabled="row.allocatable === '0.00'"
                        @click="applyMaximum(row)"
                        >{{ t('Max') }}</UButton
                      >
                    </div>
                  </td>
                  <td class="p-2 whitespace-nowrap">
                    {{ money(remaining(row)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div
            v-if="eligibleMeta.last_page > 1"
            class="mt-2 flex items-center justify-between gap-2 text-sm"
          >
            <UButton
              type="button"
              variant="outline"
              color="neutral"
              :disabled="eligibleMeta.current_page <= 1 || previewBusy"
              @click="loadEligible(eligibleMeta.current_page - 1)"
              >{{ t('Previous') }}</UButton><span
              >{{ t('Page') }} {{ eligibleMeta.current_page }} {{ t('of') }}
              {{ eligibleMeta.last_page }}</span
            ><UButton
              type="button"
              variant="outline"
              color="neutral"
              :disabled="
                eligibleMeta.current_page >= eligibleMeta.last_page ||
                previewBusy
              "
              @click="loadEligible(eligibleMeta.current_page + 1)"
              >{{ t('Next') }}</UButton
            >
          </div>
          <div
            v-if="selected.length"
            class="mt-3 rounded-lg bg-elevated/60 p-3"
          >
            <p class="text-xs font-semibold text-muted">
              {{ t('Selected documents (across all pages)') }}
            </p>
            <div
              v-for="row in selected"
              :key="row.obligation_id"
              class="flex items-center justify-between gap-2 py-1 text-sm"
            >
              <span
                >{{ row.doc?.number ?? row.obligation_id }} ·
                {{ row.amount }}</span
              ><UButton
                type="button"
                color="neutral"
                variant="ghost"
                size="xs"
                icon="i-lucide-x"
                :aria-label="
                  t('Remove ' + (row.doc?.number ?? row.obligation_id))
                "
                @click="chosenAmounts[row.obligation_id] = ''"
              />
            </div>
          </div>
        </div>
        <div
          v-if="form.mode === 'refund'"
          class="rounded-xl border border-default p-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm text-muted">
              {{
                t(
                  'Refund only the unused advance, subject to later dated activity.',
                )
              }}
            </p>
            <UButton
              type="button"
              variant="soft"
              :loading="previewBusy"
              @click="loadEligible(1)"
              >{{ t('Refresh available advance') }}</UButton
            >
          </div>
          <p class="mt-2 font-semibold">
            {{ money(advanceLimit) }} {{ t('available ·') }}
            {{
              afterRefund === null
                ? t('Check refund amount')
                : money(decimal(afterRefund)) + ' ' + t('remains')
            }}
          </p>
        </div>
        <div
          v-if="isAllocation"
          class="grid gap-3 rounded-xl border border-primary/20 bg-elevated/50 p-4 sm:grid-cols-3"
        >
          <div>
            <p class="text-xs text-muted">
              {{ isNew ? t('Cash amount') : t('Available advance') }}
            </p>
            <p class="font-bold tabular-nums">
              {{
                isNew
                  ? money(amountCents === null ? null : decimal(amountCents))
                  : money(advanceLimit)
              }}
            </p>
          </div>
          <div>
            <p class="text-xs text-muted">{{ t('Applied') }}</p>
            <p class="font-bold tabular-nums" data-testid="preview-applied">
              {{ money(applied === null ? null : decimal(applied)) }}
            </p>
          </div>
          <div>
            <p class="text-xs text-muted">
              {{ isNew ? t('Unapplied advance') : t('Advance remaining') }}
            </p>
            <p
              class="font-bold text-primary tabular-nums"
              data-testid="preview-advance"
            >
              {{ money(unused === null ? null : decimal(unused)) }}
            </p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton type="submit" :loading="saving" :disabled="previewBusy">{{
            isNew
              ? t('Post voucher')
              : form.mode === 'allocate'
                ? t('Post allocation')
                : form.mode === 'refund'
                  ? t('Post refund')
                  : t('Post reversal')
          }}</UButton><UButton
            variant="outline"
            color="neutral"
            type="button"
            :disabled="saving"
            @click="editing = false"
            >{{ t('Cancel') }}</UButton
          >
        </div>
      </form>
    </UCard>
    <UCard>
      <form
        class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        @submit.prevent="refresh"
      >
        <UFormField :label="t('Search')" name="search"
          ><UInput
            v-model="search"
            type="search"
            :placeholder="t('Party, voucher, reference')"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Voucher type')" name="kind"
          ><USelect
            v-model="kind"
            :items="options(['all', 'receipt', 'payment', 'refund'])"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Direction')" name="direction"
          ><USelect
            v-model="direction"
            :items="[
              { label: t('All'), value: 'all' },
              { label: t('Customer'), value: 'ar' },
              { label: t('Supplier'), value: 'ap' },
            ]"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Status')" name="state"
          ><USelect
            v-model="filter"
            :items="options(['all', 'active', 'scheduled', 'reversed'])"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('As of')" name="as-of"
          ><UInput v-model="asOf" type="date" required class="w-full"
        /></UFormField>
        <div class="sm:col-span-2">
          <UButton
            type="submit"
            variant="soft"
            icon="i-lucide-filter"
            :loading="loading"
            >{{ t('Apply filters') }}</UButton
          >
        </div>
      </form>
      <p class="mb-3 text-xs text-muted">
        {{ meta.total }} {{ t('vouchers · as of') }} {{ asOf }}
      </p>
      <p v-if="loading" role="status" class="p-5 text-sm text-muted">
        {{ t('Loading vouchers…') }}
      </p>
      <p
        v-else-if="!rows.length"
        class="rounded-xl border border-dashed border-default p-8 text-center text-sm text-muted"
      >
        {{ t('No matching vouchers.') }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[780px] text-start text-sm">
          <thead class="border-b border-default text-xs text-muted">
            <tr>
              <th class="p-3">{{ t('Voucher') }}</th>
              <th class="p-3">{{ t('Party') }}</th>
              <th class="p-3">{{ t('Date / account') }}</th>
              <th class="p-3">{{ t('Amount') }}</th>
              <th class="p-3">{{ t('Advance remaining') }}</th>
              <th class="p-3">{{ t('Status') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.id"
              class="border-b border-default last:border-0"
            >
              <td class="p-3">
                <button
                  class="font-semibold text-primary hover:underline"
                  @click="open(row.id)"
                >
                  {{ row.number }}
                </button>
                <p class="text-xs text-muted">{{ t(labels[row.kind]) }}</p>
              </td>
              <td class="p-3">{{ row.party_name }}</td>
              <td class="p-3 whitespace-nowrap">
                {{ row.business_date }}
                <p class="text-xs text-muted">{{ row.account_name }}</p>
              </td>
              <td class="p-3 whitespace-nowrap font-medium tabular-nums">
                {{ money(row.amount) }}
              </td>
              <td class="p-3 whitespace-nowrap tabular-nums">
                {{ row.refund_of_id ? '—' : money(row.available_advance) }}
              </td>
              <td class="p-3">
                <UBadge
                  variant="soft"
                  :color="row.state === 'active' ? 'success' : 'neutral'"
                  >{{ t(row.state) }}</UBadge
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mt-4 flex justify-between gap-2 text-sm text-muted">
        <UButton
          color="neutral"
          variant="outline"
          :disabled="loading || meta.current_page <= 1"
          @click="load(meta.current_page - 1)"
          >{{ t('Previous') }}</UButton><span
          >{{ t('Page') }} {{ meta.current_page }} {{ t('of') }}
          {{ meta.last_page }}</span
        ><UButton
          color="neutral"
          variant="outline"
          :disabled="loading || meta.current_page >= meta.last_page"
          @click="load(meta.current_page + 1)"
          >{{ t('Next') }}</UButton
        >
      </div>
    </UCard>
    <UCard v-if="detail">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">
            {{ detail.number }} · {{ t(labels[detail.kind]) }}
          </h2>
          <p class="mt-1 text-sm text-muted">
            {{ detail.party_name }} · {{ detail.business_date }} ·
            {{ t(detail.state) }}
          </p>
        </div>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('Close voucher')"
          @click="detail = null"
        />
      </div>
      <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div
          v-for="card in [
            {
              label: 'Original cash amount',
              value: detail.amount,
              test: 'voucher-amount',
            },
            {
              label: 'Originally applied',
              value: detail.initial_applied,
              test: 'voucher-applied',
            },
            {
              label: 'Original advance',
              value: detail.initial_advance,
              test: 'voucher-initial-advance',
            },
            {
              label: 'Available advance · ' + detail.as_of,
              value: detail.available_advance,
              test: 'voucher-advance',
            },
          ]"
          :key="card.test"
          class="rounded-xl border border-default bg-elevated/50 p-4"
        >
          <p class="text-xs text-muted">{{ t(card.label) }}</p>
          <p
            :data-testid="card.test"
            class="mt-1 break-all text-lg font-bold tabular-nums"
          >
            {{ money(card.value) }}
          </p>
        </div>
      </div>
      <p class="mt-3 text-sm text-muted">
        {{ detail.account_name }} ·
        {{ detail.method?.replaceAll('_', ' ') ?? t('Method not recorded') }}
        {{ t('· Reference:') }} {{ detail.reference || '—' }}.
        {{ detail.notes }}
      </p>
      <p v-if="detail.reversed_on" class="mt-2 text-sm text-warning">
        {{ t('Reversal') }} {{ detail.reversal_number }} {{ t('effective') }}
        {{ detail.reversed_on }} · {{ detail.reversal_reason }}
      </p>
      <p v-if="detail.refund_of_id" class="mt-2 text-sm">
        {{ t('Source advance:') }}
        <UButton variant="link" size="sm" @click="open(detail.refund_of_id!)">{{
          detail.source_number
        }}</UButton>
        · {{ detail.reason }}
      </p>
      <div class="mt-4 flex flex-wrap gap-2">
        <UButton
          v-if="
            canPost &&
            !detail.refund_of_id &&
            !detail.reversed_on &&
            detail.available_advance !== '0.00'
          "
          variant="soft"
          @click="begin('allocate', detail)"
          >{{ t('Apply advance') }}</UButton
        >
        <UButton
          v-if="
            canCorrect &&
            !detail.refund_of_id &&
            !detail.reversed_on &&
            detail.available_advance !== '0.00'
          "
          variant="outline"
          @click="begin('refund', detail)"
          >{{ t('Refund advance') }}</UButton
        >
        <UButton
          v-if="canCorrect && !detail.reversed_on"
          variant="outline"
          color="neutral"
          @click="begin('reverse', detail)"
          >{{ t('Reverse voucher') }}</UButton
        >
        <template v-if="canExport"
          ><UButton
            variant="outline"
            color="neutral"
            icon="i-lucide-download"
            :loading="printing"
            @click="paper('pdf')"
            >{{ t('Download PDF') }}</UButton
          ><UButton
            variant="soft"
            icon="i-lucide-printer"
            :disabled="printing"
            @click="paper('print')"
            >{{ t('Print voucher') }}</UButton
          ></template
        >
      </div>
      <div class="mt-6 border-t border-default pt-4">
        <h3 class="font-semibold">{{ t('Allocation history') }}</h3>
        <p class="text-xs text-muted">
          {{
            t(
              'Original and later allocations are separate; applying an advance does not move cash again.',
            )
          }}
        </p>
        <p v-if="!groups.length" class="mt-3 text-sm text-muted">
          {{ t('No allocations recorded.') }}
        </p>
        <div
          v-for="group in groups"
          :key="group.journal_id"
          class="mt-3 rounded-lg border border-default p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong class="text-sm"
                >{{ group.number }} ·
                {{
                  group.operation === 'payment'
                    ? t('At issue')
                    : t('Later advance application')
                }}</strong
              >
              <p class="text-xs text-muted">
                {{ group.date }} ·
                {{
                  group.effective
                    ? t('Effective at cutoff')
                    : t('Not effective')
                }}{{
                  group.reversed_on
                    ? ' · ' + t('reversed') + ' ' + group.reversed_on
                    : ''
                }}
              </p>
            </div>
            <UButton
              v-if="
                canCorrect &&
                group.operation === 'allocate' &&
                !group.reversed_on
              "
              size="xs"
              color="neutral"
              variant="ghost"
              @click="begin('reverse-allocation', detail, group.journal_id)"
              >{{ t('Reverse allocation') }}</UButton
            >
          </div>
          <div
            v-for="row in group.rows"
            :key="row.id"
            class="mt-1 flex justify-between gap-2 text-sm"
          >
            <span>{{ row.document_number }}</span><strong
              class="whitespace-nowrap"
              >{{ money(row.amount) }}</strong
            >
          </div>
        </div>
      </div>
      <div
        v-if="!detail.refund_of_id"
        class="mt-5 border-t border-default pt-4"
      >
        <h3 class="font-semibold">{{ t('Refund history') }}</h3>
        <p v-if="!detail.refunds?.length" class="mt-2 text-sm text-muted">
          {{ t('No refunds recorded.') }}
        </p>
        <div
          v-for="refund in detail.refunds"
          :key="refund.id"
          class="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default p-3 text-sm"
        >
          <div>
            <button
              class="font-semibold text-primary underline"
              @click="open(refund.id)"
            >
              {{ refund.number }}
            </button>
            <p class="text-xs text-muted">
              {{ refund.date }} ·
              {{ refund.effective ? t('Effective') : t('Not effective')
              }}{{
                refund.reversed_on ? ' · reversed ' + refund.reversed_on : ''
              }}
            </p>
          </div>
          <strong>{{ money(refund.amount) }}</strong>
        </div>
      </div>
    </UCard>
  </section>
</template>
