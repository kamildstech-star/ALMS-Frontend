<script setup lang="ts">
import { authError, authStatus } from '~/composables/useWorkspaceAuth'
import { businessDate } from '~/utils/workspace'
const { t, options } = useAlmsLocale()

type Entity = 'parties' | 'accounts'
type Bucket = 'ar' | 'ap' | 'customer_advance' | 'supplier_advance' | 'cash'
type RecordRow = {
  id: number
  name: string
  archived_at: string | null
  notes: string | null
  customer?: boolean
  supplier?: boolean
  code?: string
  kind?: 'cash' | 'bank'
  email?: string | null
  phone?: string | null
  address?: string | null
  due_terms_days?: number
  balances: Partial<Record<Bucket, string>>
  as_of: string
}
type HistoryRow = {
  id: number
  number: string | null
  kind?: string
  operation?: string
  direction: string
  business_date: string
  due_date?: string
  amount: string
  status?: string
  reversed_on?: string | null
}
type History = { data: HistoryRow[]; page: number; last_page: number }
type Detail = RecordRow & { documents?: History; payments?: History }
type LedgerRow = {
  id: number
  date: string
  number: string
  operation: string
  reason: string | null
  description: string
  reference: string | null
  bucket: Bucket
  debit: string
  credit: string
  running: string
}
type Pagination = { current_page: number; last_page: number; total: number }
const props = defineProps<{ entity: Entity }>()
const party = computed(() => props.entity === 'parties')
const title = computed(() => (party.value ? 'Parties' : 'Cash & bank accounts'))
const singular = computed(() => (party.value ? 'party' : 'account'))
const path = computed(() => '/api/v1/' + props.entity)
const auth = useWorkspaceAuth()
const canEdit = computed(() => auth.can('records.draft'))
const canPost = computed(() => auth.can('records.post'))
const canExport = computed(() => auth.can('reports.export'))
const rows = ref<RecordRow[]>([])
const meta = ref<Pagination>({ current_page: 1, last_page: 1, total: 0 })
const search = ref('')
const type = ref('all')
const status = ref('active')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editing = ref(false)
const editId = ref<number | null>(null)
const requestKey = ref('')
const detail = ref<Detail | null>(null)
const detailBusy = ref(false)
const ledgerRows = ref<LedgerRow[]>([])
const ledgerBalances = ref<Partial<Record<Bucket, string>>>({})
const ledgerMeta = ref<Pagination>({ current_page: 1, last_page: 1, total: 0 })
const asOf = ref('')
const fromDate = ref('')
const ledgerBucket = ref<Bucket | 'all'>('all')
const ledgerOpening = ref<Partial<Record<Bucket, string>>>({})
const ledgerDebits = ref<Partial<Record<Bucket, string>>>({})
const ledgerCredits = ref<Partial<Record<Bucket, string>>>({})
const applied = ref({ from: '', as_of: '', bucket: 'all' })
const journalId = ref<number | null>(null)
const route = useRoute()
const ledgerDateError = computed(
  () => !asOf.value || (!!fromDate.value && fromDate.value > asOf.value),
)
const ledgerDirty = computed(
  () =>
    fromDate.value !== applied.value.from ||
    asOf.value !== applied.value.as_of ||
    ledgerBucket.value !== applied.value.bucket,
)
const windowBuckets = computed(() =>
  applied.value.bucket === 'all'
    ? summaryBuckets.value
    : [applied.value.bucket as Bucket],
)
const detailError = ref('')
const date = () =>
  businessDate(
    new Date(),
    auth.session.value?.company.timezone ?? 'Asia/Karachi',
  )
const form = reactive({
  name: '',
  customer: true,
  supplier: false,
  email: '',
  phone: '',
  address: '',
  due_terms_days: '0',
  notes: '',
  code: '',
  kind: 'cash',
  opening_ar: '',
  opening_ap: '',
  opening_cash: '',
  opening_date: '',
  confirmed: false,
})
const bucketLabels: Record<Bucket, string> = {
  ar: 'Receivable',
  ap: 'Payable',
  customer_advance: 'Customer advance',
  supplier_advance: 'Supplier advance',
  cash: 'Cash / bank balance',
}
const summaryBuckets = computed<Bucket[]>(() =>
  party.value ? ['ar', 'ap', 'customer_advance', 'supplier_advance'] : ['cash'],
)
const openingSelected = computed(
  () =>
    !editId.value &&
    (party.value
      ? (form.customer &&
          form.opening_ar !== '' &&
          !/^0+(?:\.0+)?$/.test(form.opening_ar)) ||
        (form.supplier &&
          form.opening_ap !== '' &&
          !/^0+(?:\.0+)?$/.test(form.opening_ap))
      : form.opening_cash !== '' && !/^0+(?:\.0+)?$/.test(form.opening_cash)),
)
watch(
  () => [
    form.opening_ar,
    form.opening_ap,
    form.opening_cash,
    form.opening_date,
    form.customer,
    form.supplier,
  ],
  () => {
    form.confirmed = false
  },
)
useSeoMeta({ title: () => t(title.value) + ' | ALMS' })

function describe(error: unknown, fallback: string) {
  if (authStatus(error) === 409) {
    const message = (error as { data?: { message?: string } }).data?.message
    return message || 'The request conflicts with current records.'
  }
  return authError(error, fallback)
}
function money(value: string | undefined) {
  if (value === undefined) return '—'
  const [whole, cents = '00'] = value.split('.')
  return (
    'PKR ' + (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
  )
}
function recordType(row: RecordRow) {
  if (!party.value) return row.kind === 'bank' ? 'Bank' : 'Cash'
  return row.customer && row.supplier
    ? 'Both'
    : row.customer
      ? 'Customer'
      : 'Supplier'
}
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({
      page: String(page),
      status: status.value,
    })
    if (search.value.trim()) params.set('search', search.value.trim())
    if (type.value !== 'all') params.set('type', type.value)
    const result = await auth.api<{ data: RecordRow[]; meta: Pagination }>(
      path.value + '?' + params.toString(),
    )
    rows.value = result.data
    meta.value = result.meta
  } catch (cause) {
    rows.value = []
    error.value = describe(cause, 'Could not load records.')
  } finally {
    loading.value = false
  }
}
function openForm(row?: RecordRow) {
  if (!canEdit.value || saving.value) return
  editId.value = row?.id ?? null
  requestKey.value = crypto.randomUUID()
  Object.assign(form, {
    name: row?.name ?? '',
    customer: row?.customer ?? true,
    supplier: row?.supplier ?? false,
    email: row?.email ?? '',
    phone: row?.phone ?? '',
    address: row?.address ?? '',
    due_terms_days: String(row?.due_terms_days ?? 0),
    notes: row?.notes ?? '',
    code: row?.code ?? '',
    kind: row?.kind ?? 'cash',
    opening_ar: '',
    opening_ap: '',
    opening_cash: '',
    opening_date: date(),
    confirmed: false,
  })
  error.value = ''
  notice.value = ''
  editing.value = true
}
async function save() {
  if (saving.value || !canEdit.value) return
  if (openingSelected.value && (!canPost.value || !form.confirmed)) {
    error.value = 'Confirm the opening amounts and date before posting.'
    return
  }
  saving.value = true
  error.value = ''
  notice.value = ''
  const payload: Record<string, unknown> = {
    name: form.name,
    notes: form.notes || null,
  }
  if (party.value) {
    Object.assign(payload, {
      customer: form.customer,
      supplier: form.supplier,
      email: form.email || null,
      phone: form.phone || null,
      address: form.address || null,
      due_terms_days: Number(form.due_terms_days),
    })
  } else {
    Object.assign(payload, { code: form.code, kind: form.kind })
  }
  if (!editId.value) {
    payload.idempotency_key = requestKey.value
    if (openingSelected.value) {
      if (party.value && form.customer && form.opening_ar)
        payload.opening_ar = form.opening_ar
      if (party.value && form.supplier && form.opening_ap)
        payload.opening_ap = form.opening_ap
      if (!party.value && form.opening_cash)
        payload.opening_cash = form.opening_cash
      payload.opening_date = form.opening_date
    }
  }
  try {
    const result = await auth.mutate<{ data: RecordRow }>(
      path.value + (editId.value ? '/' + editId.value : ''),
      editId.value ? 'PATCH' : 'POST',
      payload,
    )
    notice.value = editId.value ? 'Details saved.' : 'Record created.'
    editing.value = false
    await load(1)
    await openDetail(result.data.id)
  } catch (cause) {
    error.value = describe(cause, 'Could not save the record.')
  } finally {
    saving.value = false
  }
}
async function setArchive(row: RecordRow) {
  if (!canPost.value || saving.value) return
  if (
    !row.archived_at &&
    !window.confirm(
      t('Archive this record? Its financial history will be retained.'),
    )
  )
    return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await auth.mutate(path.value + '/' + row.id + '/status', 'PATCH', {
      archived: !row.archived_at,
    })
    notice.value = row.archived_at ? 'Record restored.' : 'Record archived.'
    await load(1)
    if (detail.value?.id === row.id) await openDetail(row.id)
    else detail.value = null
  } catch (cause) {
    error.value = describe(cause, 'Could not change the record status.')
  } finally {
    saving.value = false
  }
}
async function openDetail(
  id: number,
  invoices = 1,
  payments = 1,
  preserveDate = false,
) {
  if (detailBusy.value) return
  detailBusy.value = true
  detailError.value = ''
  ledgerRows.value = []
  if (!preserveDate) {
    asOf.value = typeof route.query.to === 'string' ? route.query.to : date()
    fromDate.value =
      typeof route.query.from === 'string' ? route.query.from : ''
    const requestedBucket = route.query.bucket
    ledgerBucket.value =
      typeof requestedBucket === 'string' &&
      summaryBuckets.value.includes(requestedBucket as Bucket)
        ? (requestedBucket as Bucket)
        : 'all'
  }
  applied.value = {
    from: fromDate.value,
    as_of: asOf.value,
    bucket: ledgerBucket.value,
  }
  try {
    const result = await auth.api<{ data: Detail }>(
      path.value +
        '/' +
        id +
        '?invoice_page=' +
        invoices +
        '&payment_page=' +
        payments,
    )
    detail.value = result.data
    await fetchLedger(id, 1)
  } catch (cause) {
    detail.value = null
    detailError.value = describe(cause, 'Could not read this record.')
  } finally {
    detailBusy.value = false
  }
}
function ledgerParams() {
  const params = new URLSearchParams({ as_of: applied.value.as_of })
  if (applied.value.from) params.set('from', applied.value.from)
  if (applied.value.bucket !== 'all') params.set('bucket', applied.value.bucket)
  return params
}
async function fetchLedger(id: number, page = 1) {
  detailError.value = ''
  try {
    const r = await auth.api<{
      data: LedgerRow[]
      balances: Partial<Record<Bucket, string>>
      meta: Pagination
      as_of: string
      opening: Partial<Record<Bucket, string>>
      debits: Partial<Record<Bucket, string>>
      credits: Partial<Record<Bucket, string>>
    }>(
      path.value +
        '/' +
        id +
        '/ledger?' +
        new URLSearchParams({
          ...Object.fromEntries(ledgerParams()),
          page: String(page),
        }),
    )
    ledgerRows.value = r.data
    ledgerMeta.value = r.meta
    ledgerBalances.value = r.balances
    ledgerOpening.value = r.opening
    ledgerDebits.value = r.debits
    ledgerCredits.value = r.credits
  } catch (cause) {
    ledgerRows.value = []
    ledgerBalances.value = {}
    ledgerOpening.value = {}
    ledgerDebits.value = {}
    ledgerCredits.value = {}
    detailError.value = describe(cause, 'Could not read the ledger.')
  }
}
async function changeLedger(page = 1, apply = false) {
  if (!detail.value || detailBusy.value) return
  if (apply) {
    if (ledgerDateError.value) return
    applied.value = {
      from: fromDate.value,
      as_of: asOf.value,
      bucket: ledgerBucket.value,
    }
  }
  detailBusy.value = true
  try {
    await fetchLedger(detail.value.id, page)
  } finally {
    detailBusy.value = false
  }
}
const exporting = ref(false)
async function downloadStatement(format: 'csv' | 'pdf' | 'xlsx' = 'csv') {
  if (!detail.value || !canExport.value || exporting.value || detailBusy.value)
    return
  exporting.value = true
  detailError.value = ''
  try {
    const id = detail.value.id
    const cutoff = applied.value.as_of
    const params = ledgerParams()
    params.set('format', format)
    const mime = {
      csv: 'text/csv',
      pdf: 'application/pdf',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }[format]
    const response = await fetch(
      path.value + '/' + id + '/ledger/export?' + params,
      {
        credentials: 'same-origin',
        headers: { Accept: mime + ', application/json' },
        cache: 'no-store',
      },
    )
    if (!response.ok || !response.headers.get('content-type')?.includes(mime)) {
      const reply = await response.json().catch(() => ({}))
      throw { data: reply, statusCode: response.status }
    }
    const href = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = href
    link.download = props.entity + '-' + id + '-' + cutoff + '.' + format
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(href), 3000)
  } catch (cause) {
    detailError.value = describe(
      cause,
      'Could not download statement. Refresh and try again.',
    )
  } finally {
    exporting.value = false
  }
}
onMounted(async () => {
  await load()
  const record = Number(route.query.record)
  if (Number.isSafeInteger(record) && record > 0) await openDetail(record)
})
</script>

<template>
  <section class="space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p
          class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
        >
          {{ party ? t('Transactions') : t('Accounting') }}
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">{{ t(title) }}</h1>
        <p class="mt-2 text-sm text-muted">
          {{
            party
              ? t(
                  'Manage customers and suppliers without netting what they owe and what you owe.',
                )
              : t('Track cash and bank accounts from posted transactions.')
          }}
        </p>
      </div>
      <UButton v-if="canEdit" icon="i-lucide-plus" @click="openForm()"
        >{{ t('New') }} {{ t(singular) }}</UButton
      >
    </div>

    <p
      v-if="error"
      role="alert"
      class="rounded-lg border border-error/40 bg-error/5 p-3 text-sm text-error"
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

    <UCard v-if="editing" class="border border-primary/30">
      <div class="mb-4 flex justify-between gap-3">
        <h2 class="text-lg font-semibold">
          {{ t(editId ? 'Edit ' + singular : 'New ' + singular) }}
        </h2>
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-lucide-x"
          :aria-label="t('Close form')"
          :disabled="saving"
          @click="editing = false"
        />
      </div>
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
        <UFormField :label="t('Name')" name="name" required
          ><UInput v-model="form.name" required maxlength="180" class="w-full"
        /></UFormField>
        <template v-if="party">
          <fieldset class="rounded-lg border border-default p-3">
            <legend class="px-1 text-sm font-medium">
              {{ t('Party roles') }}
            </legend>
            <div class="flex flex-wrap gap-4">
              <label class="flex items-center gap-2 text-sm"
                ><input
                  v-model="form.customer"
                  type="checkbox"
                  class="accent-primary"
                />
                {{ t('Customer') }}</label
              >
              <label class="flex items-center gap-2 text-sm"
                ><input
                  v-model="form.supplier"
                  type="checkbox"
                  class="accent-primary"
                />
                {{ t('Supplier') }}</label
              >
            </div>
          </fieldset>
          <UFormField :label="t('Email')" name="email"
            ><UInput
              v-model="form.email"
              type="email"
              maxlength="254"
              class="w-full"
          /></UFormField>
          <UFormField :label="t('Phone')" name="phone"
            ><UInput v-model="form.phone" maxlength="40" class="w-full"
          /></UFormField>
          <UFormField :label="t('Due terms (days)')" name="due_terms_days"
            ><UInput
              v-model="form.due_terms_days"
              type="number"
              min="0"
              max="365"
              required
              class="w-full"
          /></UFormField>
          <UFormField :label="t('Address')" name="address"
            ><UTextarea v-model="form.address" maxlength="1200" class="w-full"
          /></UFormField>
        </template>
        <template v-else>
          <UFormField :label="t('Account code')" name="code" required
            ><UInput
              v-model="form.code"
              required
              maxlength="40"
              pattern="[A-Za-z0-9][A-Za-z0-9_-]*"
              class="w-full"
          /></UFormField>
          <UFormField :label="t('Account type')" name="kind"
            ><USelect
              v-model="form.kind"
              :items="[
                { label: t('Cash'), value: 'cash' },
                { label: t('Bank'), value: 'bank' },
              ]"
              :disabled="!!editId"
              class="w-full"
          /></UFormField>
        </template>
        <UFormField :label="t('Notes')" name="notes" class="sm:col-span-2"
          ><UTextarea v-model="form.notes" maxlength="4000" class="w-full"
        /></UFormField>
        <fieldset
          v-if="!editId && canPost"
          class="grid gap-3 rounded-xl border border-default bg-elevated/50 p-4 sm:col-span-2 sm:grid-cols-2"
        >
          <legend class="px-2 text-sm font-semibold">
            {{ t('Optional opening balances (PKR)') }}
          </legend>
          <p class="text-xs text-muted sm:col-span-2">
            {{
              t(
                'Brought-forward totals are posted once to Opening Equity, not as sales or expenses. Confirm the amount and date; a posted opening cannot be edited here.',
              )
            }}
          </p>
          <UFormField
            v-if="party && form.customer"
            :label="t('Opening receivable')"
            name="opening_ar"
            ><UInput
              v-model="form.opening_ar"
              inputmode="decimal"
              placeholder="0.00"
              pattern="[0-9]{1,16}(\.[0-9]{1,2})?"
              class="w-full"
          /></UFormField>
          <UFormField
            v-if="party && form.supplier"
            :label="t('Opening payable')"
            name="opening_ap"
            ><UInput
              v-model="form.opening_ap"
              inputmode="decimal"
              placeholder="0.00"
              pattern="[0-9]{1,16}(\.[0-9]{1,2})?"
              class="w-full"
          /></UFormField>
          <UFormField
            v-if="!party"
            :label="t('Opening cash or bank balance')"
            name="opening_cash"
            ><UInput
              v-model="form.opening_cash"
              inputmode="decimal"
              placeholder="0.00"
              pattern="[0-9]{1,16}(\.[0-9]{1,2})?"
              class="w-full"
          /></UFormField>
          <UFormField
            v-if="openingSelected"
            :label="t('Opening date')"
            name="opening_date"
            ><UInput
              v-model="form.opening_date"
              type="date"
              required
              class="w-full"
          /></UFormField>
          <label
            v-if="openingSelected"
            class="flex items-start gap-2 text-sm sm:col-span-2"
            ><input
              v-model="form.confirmed"
              type="checkbox"
              required
              class="mt-1 accent-primary"
            />
            {{
              t('I confirm these opening amounts and effective date.')
            }}</label
          >
        </fieldset>
        <div class="flex gap-2 sm:col-span-2">
          <UButton type="submit" :loading="saving">{{
            t(editId ? 'Save changes' : 'Create ' + singular)
          }}</UButton>
          <UButton
            variant="outline"
            color="neutral"
            :disabled="saving"
            @click="editing = false"
            >{{ t('Cancel') }}</UButton
          >
        </div>
      </form>
    </UCard>
    <UCard>
      <form
        class="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_150px_150px_auto]"
        @submit.prevent="load(1)"
      >
        <UFormField :label="t('Search')" name="search"
          ><UInput
            v-model="search"
            type="search"
            :placeholder="t('Search records')"
            icon="i-lucide-search"
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Type')" name="type"
          ><USelect
            v-model="type"
            :items="
              options(
                party
                  ? ['all', 'customer', 'supplier', 'both']
                  : ['all', 'cash', 'bank'],
              )
            "
            class="w-full"
        /></UFormField>
        <UFormField :label="t('Status')" name="status"
          ><USelect
            v-model="status"
            :items="options(['active', 'archived', 'all'])"
            class="w-full"
        /></UFormField>
        <UButton
          type="submit"
          class="self-end justify-center"
          :loading="loading"
          variant="soft"
          icon="i-lucide-filter"
          >{{ t('Apply filters') }}</UButton
        >
      </form>
      <p class="mb-3 text-xs text-muted">
        {{ meta.total }} {{ t('records · balances as of') }}
        {{ rows[0]?.as_of ?? date() }}
      </p>
      <p v-if="loading" role="status" class="p-6 text-sm text-muted">
        {{ t('Loading records…') }}
      </p>
      <p
        v-else-if="!rows.length"
        class="rounded-lg border border-dashed border-default p-8 text-center text-sm text-muted"
      >
        {{ t('No matching records.') }}
        {{ canEdit ? t('Create a record to get started.') : '' }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[620px] text-start text-sm">
          <thead class="border-b border-default text-xs text-muted">
            <tr>
              <th scope="col" class="p-3">{{ t('Name') }}</th>
              <th scope="col" class="p-3">{{ t('Type') }}</th>
              <th v-if="party" scope="col" class="p-3">
                {{ t('Receivable') }}
              </th>
              <th v-if="party" scope="col" class="p-3">{{ t('Payable') }}</th>
              <th v-else scope="col" class="p-3">{{ t('Balance') }}</th>
              <th scope="col" class="p-3">{{ t('Status') }}</th>
              <th scope="col" class="p-3">{{ t('Actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.id"
              class="border-b border-default last:border-0 hover:bg-elevated/50"
            >
              <td class="p-3">
                <button
                  class="font-semibold text-primary hover:underline"
                  @click="openDetail(row.id)"
                >
                  {{ row.name }}
                </button>
                <p class="text-xs text-muted">
                  {{ party ? row.phone || row.email : row.code }}
                </p>
              </td>
              <td class="p-3">{{ t(recordType(row)) }}</td>
              <td v-if="party" class="p-3 whitespace-nowrap tabular-nums">
                {{ money(row.balances.ar) }}
              </td>
              <td v-if="party" class="p-3 whitespace-nowrap tabular-nums">
                {{ money(row.balances.ap) }}
              </td>
              <td v-else class="p-3 whitespace-nowrap tabular-nums">
                {{ money(row.balances.cash) }}
              </td>
              <td class="p-3">
                <UBadge
                  :color="row.archived_at ? 'neutral' : 'success'"
                  variant="soft"
                  >{{ row.archived_at ? t('Archived') : t('Active') }}</UBadge
                >
              </td>
              <td class="p-3">
                <div class="flex gap-1">
                  <UButton
                    variant="ghost"
                    size="xs"
                    color="neutral"
                    @click="openDetail(row.id)"
                    >{{ t('View') }}</UButton
                  >
                  <UButton
                    v-if="canEdit"
                    variant="ghost"
                    size="xs"
                    color="neutral"
                    @click="openForm(row)"
                    >{{ t('Edit') }}</UButton
                  >
                  <UButton
                    v-if="canPost"
                    variant="ghost"
                    size="xs"
                    color="neutral"
                    :disabled="saving"
                    @click="setArchive(row)"
                    >{{
                      row.archived_at ? t('Restore') : t('Archive')
                    }}</UButton
                  >
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        class="mt-4 flex items-center justify-between gap-2 text-sm text-muted"
      >
        <UButton
          color="neutral"
          variant="outline"
          :disabled="loading || meta.current_page <= 1"
          @click="load(meta.current_page - 1)"
          >{{ t('Previous') }}</UButton
        >
        <span
          >{{ t('Page') }} {{ meta.current_page }} {{ t('of') }}
          {{ meta.last_page }}</span
        >
        <UButton
          color="neutral"
          variant="outline"
          :disabled="loading || meta.current_page >= meta.last_page"
          @click="load(meta.current_page + 1)"
          >{{ t('Next') }}</UButton
        >
      </div>
    </UCard>
    <p v-if="detailError" role="alert" class="text-sm text-error">
      {{ t(detailError) }}
    </p>
    <UCard v-if="detail" class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">
            {{ detail.name }} {{ t('· Statement') }}
          </h2>
          <p class="text-xs text-muted">
            {{ t(recordType(detail)) }} ·
            {{ detail.archived_at ? t('Archived') : t('Active') }}
          </p>
        </div>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('Close statement')"
          @click="detail = null"
        />
      </div>
      <div v-if="party" class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <span>{{ t('Phone:') }} {{ detail.phone || '—' }}</span
        ><span>{{ t('Email:') }} {{ detail.email || '—' }}</span>
        <span
          >{{ t('Due terms:') }} {{ detail.due_terms_days }}
          {{ t('days') }}</span
        ><span>{{ t('Address:') }} {{ detail.address || '—' }}</span>
      </div>
      <p v-if="detail.notes" class="mt-2 text-sm text-muted">
        {{ detail.notes }}
      </p>
      <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div
          v-for="bucket in summaryBuckets"
          :key="bucket"
          class="rounded-xl border border-default bg-elevated/50 p-4"
        >
          <p class="text-xs text-muted">{{ t(bucketLabels[bucket]) }}</p>
          <p
            class="mt-2 break-all text-lg font-bold tracking-tight tabular-nums"
            :data-testid="'balance-' + bucket"
          >
            {{ money(ledgerBalances[bucket]) }}
          </p>
        </div>
      </div>
      <form
        class="mt-4 flex flex-wrap items-end gap-2"
        @submit.prevent="changeLedger(1, true)"
      >
        <UFormField :label="t('Statement from')" name="from"
          ><UInput v-model="fromDate" type="date"
        /></UFormField>
        <UFormField :label="t('Statement as of')" name="as_of"
          ><UInput v-model="asOf" type="date" required
        /></UFormField>
        <label v-if="party" class="text-sm"
          >{{ t('Balance type')
          }}<select
            v-model="ledgerBucket"
            :aria-label="t('Balance type')"
            class="mt-1 block rounded-md border border-default bg-default px-2 py-2 text-sm"
          >
            <option value="all">{{ t('All directions') }}</option>
            <option
              v-for="bucket in summaryBuckets"
              :key="bucket"
              :value="bucket"
            >
              {{ t(bucketLabels[bucket]) }}
            </option>
          </select></label
        >
        <UButton
          type="submit"
          variant="soft"
          :disabled="ledgerDateError"
          :loading="detailBusy"
          >{{ t('Refresh statement') }}</UButton
        >
        <UButton
          v-if="canExport"
          type="button"
          :loading="exporting"
          variant="outline"
          color="neutral"
          icon="i-lucide-download"
          :disabled="detailBusy || ledgerDirty || !!detailError"
          @click="downloadStatement('csv')"
          >{{ t('Export CSV') }}</UButton
        >
        <UButton
          v-if="canExport"
          type="button"
          variant="outline"
          color="neutral"
          :disabled="detailBusy || exporting || ledgerDirty || !!detailError"
          @click="downloadStatement('pdf')"
          >{{ t('Export PDF') }}</UButton
        >
        <UButton
          v-if="canExport"
          type="button"
          variant="outline"
          color="neutral"
          :disabled="detailBusy || exporting || ledgerDirty || !!detailError"
          @click="downloadStatement('xlsx')"
          >{{ t('Export Excel') }}</UButton
        >
      </form>
      <p v-if="ledgerDirty" class="mt-2 text-xs text-muted">
        {{ t('Apply the new filters before exporting.') }}
      </p>
      <p class="mt-3 text-xs text-muted">
        {{ applied.from || t('All history') }} {{ t('to') }} {{ applied.as_of }}
        {{ t('· inclusive business dates.') }}
      </p>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full min-w-[520px] text-sm">
          <thead class="border-b border-default text-start text-xs text-muted">
            <tr>
              <th class="p-2">{{ t('Balance type') }}</th>
              <th class="p-2 text-end">{{ t('Opening') }}</th>
              <th class="p-2 text-end">{{ t('Debit') }}</th>
              <th class="p-2 text-end">{{ t('Credit') }}</th>
              <th class="p-2 text-end">{{ t('Closing') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="bucket in windowBuckets"
              :key="bucket"
              class="border-b border-default"
            >
              <td class="p-2">{{ t(bucketLabels[bucket]) }}</td>
              <td
                class="p-2 whitespace-nowrap text-end tabular-nums"
                :data-testid="'opening-' + bucket"
              >
                {{ money(ledgerOpening[bucket]) }}
              </td>
              <td class="p-2 whitespace-nowrap text-end tabular-nums">
                {{ money(ledgerDebits[bucket]) }}
              </td>
              <td class="p-2 whitespace-nowrap text-end tabular-nums">
                {{ money(ledgerCredits[bucket]) }}
              </td>
              <td
                class="p-2 whitespace-nowrap text-end tabular-nums"
                :data-testid="'closing-' + bucket"
              >
                {{ money(ledgerBalances[bucket]) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-xs text-muted">
        {{
          t(
            'Opening amounts are brought-forward totals, not legacy invoice-level history. Debits, credits and running balances come from posted entries.',
          )
        }}
      </p>
      <div class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[690px] text-start text-sm">
          <thead class="border-b border-default text-xs text-muted">
            <tr>
              <th class="p-2">{{ t('Date') }}</th>
              <th class="p-2">{{ t('Reference / type') }}</th>
              <th class="p-2">{{ t('Balance type') }}</th>
              <th class="p-2">{{ t('Debit') }}</th>
              <th class="p-2">{{ t('Credit') }}</th>
              <th class="p-2">{{ t('Running balance') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in ledgerRows"
              :key="row.id + '-' + row.bucket"
              class="border-b border-default"
            >
              <td class="p-2 whitespace-nowrap">{{ row.date }}</td>
              <td class="p-2">
                <UButton
                  variant="link"
                  class="p-0"
                  @click="journalId = row.id"
                  >{{ row.number }}</UButton
                >
                <p class="text-xs text-muted">
                  {{ row.description
                  }}{{ row.reference ? ' · ' + row.reference : '' }}
                </p>
              </td>
              <td class="p-2">{{ t(bucketLabels[row.bucket]) }}</td>
              <td class="p-2 whitespace-nowrap tabular-nums">
                {{ money(row.debit) }}
              </td>
              <td class="p-2 whitespace-nowrap tabular-nums">
                {{ money(row.credit) }}
              </td>
              <td class="p-2 whitespace-nowrap font-medium tabular-nums">
                {{ money(row.running) }}
              </td>
            </tr>
          </tbody>
        </table>
        <p
          v-if="!ledgerRows.length && !detailBusy"
          class="p-4 text-sm text-muted"
        >
          {{ t('No posted activity in this date window.') }}
        </p>
      </div>
      <div class="mt-3 flex justify-between gap-2 text-sm text-muted">
        <UButton
          color="neutral"
          variant="outline"
          :disabled="detailBusy || ledgerMeta.current_page <= 1"
          @click="changeLedger(ledgerMeta.current_page - 1)"
          >{{ t('Previous entries') }}</UButton
        >
        <span
          >{{ t('Page') }} {{ ledgerMeta.current_page }} {{ t('of') }}
          {{ ledgerMeta.last_page }}</span
        >
        <UButton
          color="neutral"
          variant="outline"
          :disabled="
            detailBusy || ledgerMeta.current_page >= ledgerMeta.last_page
          "
          @click="changeLedger(ledgerMeta.current_page + 1)"
          >{{ t('Next entries') }}</UButton
        >
      </div>
      <template v-if="party">
        <div
          v-for="group in [
            { label: 'Documents', list: detail.documents, kind: 'documents' },
            { label: 'Payments', list: detail.payments, kind: 'payments' },
          ]"
          :key="group.kind"
          class="mt-6 border-t border-default pt-4"
        >
          <h3 class="font-semibold">{{ t(group.label) }} {{ t('history') }}</h3>
          <p v-if="!group.list?.data.length" class="mt-2 text-sm text-muted">
            {{ t('No recorded') }} {{ t(group.label.toLowerCase()) }}.
          </p>
          <ul v-else class="mt-2 divide-y divide-default text-sm">
            <li
              v-for="item in group.list.data"
              :key="item.id"
              class="flex flex-wrap justify-between gap-2 py-2"
            >
              <span
                >{{ item.number ?? t('Draft') }} ·
                {{ t(item.kind ?? item.operation) }} ·
                {{ t(item.direction.toUpperCase()) }} · {{ item.business_date
                }}{{
                  item.reversed_on
                    ? ' · Reversal ' + item.reversed_on
                    : item.status
                      ? ' · ' + item.status
                      : ''
                }}</span
              ><strong>{{ money(item.amount) }}</strong>
            </li>
          </ul>
          <div
            v-if="group.list && group.list.last_page > 1"
            class="mt-2 flex items-center gap-2 text-sm"
          >
            <UButton
              color="neutral"
              variant="outline"
              :disabled="detailBusy || group.list.page <= 1"
              @click="
                openDetail(
                  detail.id,
                  group.kind === 'documents'
                    ? group.list.page - 1
                    : detail.documents?.page,
                  group.kind === 'payments'
                    ? group.list.page - 1
                    : detail.payments?.page,
                  true,
                )
              "
              >{{ t('Previous') }}</UButton
            >
            <span>{{ group.list.page }} / {{ group.list.last_page }}</span>
            <UButton
              color="neutral"
              variant="outline"
              :disabled="detailBusy || group.list.page >= group.list.last_page"
              @click="
                openDetail(
                  detail.id,
                  group.kind === 'documents'
                    ? group.list.page + 1
                    : detail.documents?.page,
                  group.kind === 'payments'
                    ? group.list.page + 1
                    : detail.payments?.page,
                  true,
                )
              "
              >{{ t('Next') }}</UButton
            >
          </div>
        </div>
      </template>
    </UCard>
    <JournalDetail :journal-id="journalId" @close="journalId = null" />
  </section>
</template>
