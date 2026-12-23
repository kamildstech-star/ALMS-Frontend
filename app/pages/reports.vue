<script setup lang="ts">
import { authError, authStatus } from '~/composables/useWorkspaceAuth'
import { businessDate } from '~/utils/workspace'

type Report = {
  key: string
  label: string
  note: string
  asOf?: boolean
  party?: boolean
  account?: boolean
  partyRequired?: boolean
  accountRequired?: boolean
  audit?: boolean
  status?: 'obligation' | 'statement' | 'cash' | 'journal'
}
const reports: Report[] = [
  {
    key: 'receivables',
    label: 'Receivables summary',
    note: 'Customer balances per party',
    asOf: true,
    party: true,
    status: 'obligation',
  },
  {
    key: 'receivables-detail',
    label: 'Receivables detail',
    note: 'Invoice and manual amounts due',
    asOf: true,
    party: true,
    status: 'obligation',
  },
  {
    key: 'payables',
    label: 'Payables summary',
    note: 'Supplier balances per party',
    asOf: true,
    party: true,
    status: 'obligation',
  },
  {
    key: 'payables-detail',
    label: 'Payables detail',
    note: 'Bill and manual amounts due',
    asOf: true,
    party: true,
    status: 'obligation',
  },
  {
    key: 'aging',
    label: 'Aging',
    note: 'Separate overdue AR/AP buckets',
    asOf: true,
    party: true,
    status: 'obligation',
  },
  {
    key: 'payments',
    label: 'Receipts & payments',
    note: 'Effective vouchers and corrections',
    party: true,
    account: true,
    status: 'cash',
  },
  {
    key: 'cash-flow',
    label: 'Cash flow',
    note: 'Real cash movements and seeds',
    party: true,
    account: true,
    status: 'cash',
  },
  {
    key: 'party-statement',
    label: 'Party statement',
    note: 'Dated opening, activity and closing',
    party: true,
    partyRequired: true,
    status: 'statement',
  },
  {
    key: 'cash-ledger',
    label: 'Cash & bank ledger',
    note: 'Account statement and running balance',
    account: true,
    accountRequired: true,
  },
  {
    key: 'journal',
    label: 'Transaction journal',
    note: 'All posted debit and credit legs',
    party: true,
    account: true,
    status: 'journal',
  },
  {
    key: 'reconciliation',
    label: 'Reconciliation',
    note: 'Subledgers versus control accounts',
    asOf: true,
  },
  {
    key: 'audit',
    label: 'Audit history',
    note: 'Company events and actors',
    audit: true,
  },
]
type ReportRow = Record<string, string | number | null>
type Result = {
  report: string
  title: string
  company: string
  currency: string
  timezone: string
  generated: string
  filters: Record<string, string | number>
  columns: Record<string, string>
  totals: Record<string, string>
  note: string
  snapshot_hash: string
  data: ReportRow[]
  meta: {
    total: number
    current_page: number
    last_page: number
    per_page: number
  }
}
type Export = {
  id: string
  format: 'pdf' | 'xlsx' | 'csv'
  row_count: number
  snapshot_hash: string
  expires_at: string
}
const auth = useWorkspaceAuth()
const choices = computed(() =>
  reports.filter((r) => !r.audit || auth.can('users.manage')),
)
const selected = ref('receivables')
const active = computed(
  () => choices.value.find((r) => r.key === selected.value) ?? reports[0]!,
)
const today = businessDate(new Date(), auth.session.value?.company.timezone)
const from = ref(today.slice(0, 7) + '-01')
const to = ref(today)
const partyId = ref('')
const accountId = ref('')
const status = ref('all')
const auditEvent = ref('')
const loading = ref(false)
const exporting = ref(false)
const result = ref<Result | null>(null)
const applied = ref('')
const error = ref('')
const notice = ref('')
const lastExport = ref<Export | null>(null)
const journalId = ref<number | null>(null)
const canExport = computed(() => auth.can('reports.export'))
const statusOptions = computed(() => {
  switch (active.value.status) {
    case 'obligation':
      return [
        ['all', 'All effective documents'],
        ['outstanding', 'Outstanding'],
        ['overdue', 'Overdue'],
        ['not_due', 'Not due'],
        ['brought_forward', 'Brought forward'],
        ['settled', 'Settled'],
      ]
    case 'statement':
      return [
        ['all', 'All directions'],
        ['ar', 'Receivables'],
        ['ap', 'Payables'],
        ['customer_advance', 'Customer advances'],
        ['supplier_advance', 'Supplier advances'],
      ]
    case 'cash':
      return [
        ['all', 'All events'],
        ['receipt', 'Customer receipts'],
        ['payment', 'Supplier payments'],
        ['customer_refund', 'Customer refunds'],
        ['supplier_refund', 'Supplier refunds'],
        ['reversal', 'Reversals'],
        ...(selected.value === 'cash-flow'
          ? [['opening', 'Opening cash']]
          : []),
      ]
    case 'journal':
      return [
        ['all', 'All operations'],
        ['post', 'Document posting'],
        ['opening_cash', 'Opening cash'],
        ['payment', 'Payment'],
        ['allocate', 'Allocation'],
        ['credit', 'Credit'],
        ['refund', 'Refund'],
        ['reverse', 'Reversal'],
      ]
    default:
      return []
  }
})
const invalid = computed(
  () =>
    !to.value ||
    (!active.value.asOf && (!from.value || from.value > to.value)) ||
    (active.value.partyRequired && !partyId.value) ||
    (active.value.accountRequired && !accountId.value),
)
const requestFilters = computed(() => {
  const filters: Record<string, string> = {
    to: to.value,
    status: active.value.audit
      ? auditEvent.value.trim() || 'all'
      : active.value.status
        ? status.value
        : 'all',
  }
  if (!active.value.asOf) filters.from = from.value
  if (active.value.party && partyId.value) filters.party_id = partyId.value
  if (active.value.account && accountId.value)
    filters.account_id = accountId.value
  return filters
})
const key = computed(
  () => selected.value + '?' + new URLSearchParams(requestFilters.value),
)
const dirty = computed(() => applied.value !== key.value)
let token = 0
function describe(cause: unknown, fallback: string) {
  if (authStatus(cause) === 409)
    return 'Report changed since preview. Refresh the report before downloading.'
  return authError(cause, fallback)
}
async function run(page = 1) {
  if (invalid.value) return
  const seq = ++token
  const requested = key.value
  const params = new URLSearchParams({
    ...requestFilters.value,
    page: String(page),
    per_page: '20',
  })
  loading.value = true
  error.value = ''
  notice.value = ''
  lastExport.value = null
  if (page === 1) result.value = null
  try {
    const r = await auth.api<{ data: Result }>(
      '/api/v1/reports/' + selected.value + '?' + params,
    )
    if (seq === token) {
      result.value = r.data
      applied.value = requested
    }
  } catch (cause) {
    if (seq === token) {
      result.value = null
      error.value = describe(cause, 'Could not load the report.')
    }
  } finally {
    if (seq === token) loading.value = false
  }
}
function choose(report: string) {
  selected.value = report
  partyId.value = ''
  accountId.value = ''
  status.value = 'all'
  auditEvent.value = ''
  result.value = null
  lastExport.value = null
  notice.value = ''
  error.value = ''
  applied.value = ''
  token++
  loading.value = false
  if (!invalid.value) void run()
}
const printUrl = computed(() =>
  result.value && !dirty.value
    ? '/api/v1/reports/' +
      result.value.report +
      '/print?' +
      new URLSearchParams({
        ...Object.fromEntries(
          Object.entries(result.value.filters).map(([k, v]) => [k, String(v)]),
        ),
        snapshot_hash: result.value.snapshot_hash,
      })
    : undefined,
)
async function printReport() {
  if (!printUrl.value || exporting.value || !canExport.value) return
  const popup = window.open('', '_blank')
  if (!popup) {
    error.value = 'Allow popups to open the print view.'
    return
  }
  popup.opener = null
  exporting.value = true
  error.value = ''
  try {
    const reply = await fetch(printUrl.value, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html, application/json' },
      cache: 'no-store',
    })
    if (
      !reply.ok ||
      !reply.headers.get('content-type')?.includes('text/html')
    ) {
      throw {
        statusCode: reply.status,
        data: await reply.json().catch(() => ({})),
      }
    }
    const html = await reply.text()
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
    popup.focus()
  } catch (cause) {
    popup.close()
    error.value = describe(cause, 'Could not open the print view.')
  } finally {
    exporting.value = false
  }
}
async function saveFile(id: string, format: Export['format']) {
  const reply = await fetch('/api/v1/exports/' + id + '/download', {
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!reply.ok)
    throw {
      statusCode: reply.status,
      data: await reply.json().catch(() => ({})),
    }
  const blob = await reply.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = (result.value?.report ?? 'report') + '.' + format
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 3000)
}
async function exportReport(format: Export['format']) {
  if (!result.value || dirty.value || exporting.value || !canExport.value)
    return
  exporting.value = true
  error.value = ''
  notice.value = ''
  try {
    const r = await auth.mutate<{ data: Export }>('/api/v1/exports', 'POST', {
      ...result.value.filters,
      report: result.value.report,
      format,
      snapshot_hash: result.value.snapshot_hash,
    })
    lastExport.value = r.data
    await saveFile(r.data.id, format)
    notice.value = 'Exported ' + r.data.row_count + ' filtered rows.'
  } catch (cause) {
    error.value = describe(cause, 'Could not export the report.')
  } finally {
    exporting.value = false
  }
}
async function downloadAgain() {
  if (!lastExport.value || exporting.value) return
  exporting.value = true
  try {
    await saveFile(lastExport.value.id, lastExport.value.format)
  } catch (cause) {
    error.value = describe(cause, 'Download expired or unavailable.')
  } finally {
    exporting.value = false
  }
}
function display(v: string | number | null | undefined, key?: string) {
  if (v === null || v === undefined || v === '') return '—'
  const text = String(v)
  if (
    (!key ||
      [
        'amount',
        'settled',
        'outstanding',
        'debit',
        'credit',
        'running',
        'cash_in',
        'cash_out',
        'opening',
        'received',
        'paid',
        'refund_in',
        'refund_out',
        'subledger',
        'control',
        'difference',
        'not_due',
        '1_30',
        '31_60',
        '61_90',
        '91_plus',
        'brought_forward',
      ].includes(key)) &&
    /^-?\d+\.\d{2}$/.test(text)
  ) {
    const [whole, cents] = text.split('.')
    return (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
  }
  return key && ['status', 'kind', 'operation', 'type', 'bucket'].includes(key)
    ? text.replaceAll('_', ' ')
    : text
}
onMounted(() => run())
useSeoMeta({ title: 'Reports | ALMS' })
</script>
<template>
  <section class="space-y-5">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        Accounting
      </p>
      <h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Reports</h1>
      <p class="mt-2 text-sm text-muted">
        Financial reports, dated activity and control-account reconciliation.
      </p>
    </div>
    <div class="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
      <UCard class="min-w-0 self-start">
        <template #header
          ><h2 class="font-semibold">Report catalogue</h2>
          <p class="text-xs text-muted">Choose a financial view</p></template
        >
        <div class="grid grid-cols-2 gap-1 xl:grid-cols-1">
          <button
            v-for="r in choices"
            :key="r.key"
            type="button"
            :aria-pressed="selected === r.key"
            class="rounded-lg border px-3 py-2 text-left transition-colors"
            :class="
              selected === r.key
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-transparent hover:bg-elevated'
            "
            :disabled="exporting"
            @click="choose(r.key)"
          >
            <p class="text-sm font-semibold">{{ r.label }}</p>
            <p class="hidden text-xs text-muted sm:block">{{ r.note }}</p>
          </button>
        </div>
      </UCard>
      <div class="min-w-0 space-y-4">
        <UCard class="min-w-0">
          <template #header
            ><h2 class="text-lg font-semibold">{{ active.label }}</h2>
            <p class="text-xs text-muted">{{ active.note }}</p></template
          >
          <form class="space-y-4" @submit.prevent="run(1)">
            <div class="grid gap-3 sm:grid-cols-2">
              <UFormField v-if="!active.asOf" label="From" name="from"
                ><UInput v-model="from" type="date" required class="w-full"
              /></UFormField>
              <UFormField :label="active.asOf ? 'As of' : 'To'" name="to"
                ><UInput v-model="to" type="date" required class="w-full"
              /></UFormField>
              <ReportRecordPicker
                v-if="active.party"
                :key="selected + 'party'"
                v-model="partyId"
                entity="parties"
                label="Party"
                :required="active.partyRequired"
              />
              <ReportRecordPicker
                v-if="active.account"
                :key="selected + 'account'"
                v-model="accountId"
                entity="accounts"
                label="Account"
                :required="active.accountRequired"
                :controls="selected === 'journal'"
              />
              <label v-if="active.status" class="text-sm font-medium"
                >Status / type<select
                  v-model="status"
                  aria-label="Status / type"
                  class="mt-1 block w-full rounded-md border border-default bg-default px-2 py-2"
                >
                  <option
                    v-for="[value, label] in statusOptions"
                    :key="value"
                    :value="value"
                  >
                    {{ label }}
                  </option>
                </select></label
              >
              <UFormField
                v-if="active.audit"
                label="Event (optional)"
                name="event"
                ><UInput
                  v-model="auditEvent"
                  placeholder="ledger.payment"
                  class="w-full"
              /></UFormField>
            </div>
            <UButton
              type="submit"
              icon="i-lucide-filter"
              :loading="loading"
              :disabled="!!invalid || exporting"
              >Run report</UButton
            >
            <span v-if="dirty && result" class="ml-2 text-xs text-muted"
              >Apply changed filters before exporting.</span
            >
          </form>
        </UCard>
        <p
          v-if="error"
          role="alert"
          class="rounded-lg border border-error/30 p-3 text-sm text-error"
        >
          {{ error }}
        </p>
        <p
          v-if="notice"
          role="status"
          class="rounded-lg bg-primary/10 p-3 text-sm text-primary"
        >
          {{ notice }}
        </p>
        <UCard v-if="result" class="min-w-0">
          <template #header>
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 class="text-lg font-semibold">{{ result.title }}</h2>
                <p class="text-xs text-muted">
                  {{ result.filters.from || 'As of' }}
                  {{ result.filters.from ? 'to ' : ''
                  }}{{ result.filters.to }} · {{ result.currency }} ·
                  {{ result.timezone }}
                </p>
                <p class="text-xs text-muted">
                  Generated {{ result.generated }} ·
                  {{ result.meta.total }} rows
                </p>
              </div>
              <div v-if="canExport" class="flex flex-wrap gap-1">
                <UButton
                  size="sm"
                  variant="outline"
                  color="neutral"
                  :disabled="dirty || loading || exporting"
                  @click="exportReport('pdf')"
                  >PDF</UButton
                >
                <UButton
                  size="sm"
                  variant="outline"
                  color="neutral"
                  :disabled="dirty || loading || exporting"
                  @click="exportReport('xlsx')"
                  >Excel</UButton
                >
                <UButton
                  size="sm"
                  variant="outline"
                  color="neutral"
                  :disabled="dirty || loading || exporting"
                  @click="exportReport('csv')"
                  >CSV</UButton
                >
                <UButton
                  size="sm"
                  variant="outline"
                  color="neutral"
                  :disabled="!printUrl || loading || exporting"
                  @click="printReport"
                  >Print</UButton
                >
              </div>
            </div>
          </template>
          <p class="text-sm text-muted">{{ result.note }}</p>
          <p v-if="exporting" role="status" class="mt-2 text-sm text-muted">
            Creating the complete filtered export…
          </p>
          <UButton
            v-if="lastExport"
            size="xs"
            class="mt-2"
            variant="soft"
            :disabled="exporting"
            @click="downloadAgain"
            >Download last export again</UButton
          >
          <div
            v-if="Object.keys(result.totals).length"
            class="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3"
          >
            <div
              v-for="(value, label) in result.totals"
              :key="label"
              class="min-w-0 rounded-lg border border-default bg-elevated/40 p-3"
            >
              <p class="text-xs text-muted">{{ label }}</p>
              <p
                class="mt-1 break-all font-semibold tabular-nums"
                :data-testid="'report-total-' + label"
              >
                {{ display(value) }}
              </p>
            </div>
          </div>
          <div class="mt-4 overflow-x-auto">
            <table class="w-full min-w-[520px] text-sm">
              <thead
                class="border-b border-default text-left text-xs text-muted"
              >
                <tr>
                  <th v-for="(label, k) in result.columns" :key="k" class="p-2">
                    {{ label }}
                  </th>
                  <th v-if="result.data.some((r) => r.journal_id)" class="p-2">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, index) in result.data"
                  :key="index"
                  class="border-b border-default"
                >
                  <td
                    v-for="(label, k) in result.columns"
                    :key="k"
                    class="p-2 tabular-nums"
                    :class="
                      row[k] === 'discrepancy' ? 'font-semibold text-error' : ''
                    "
                  >
                    {{ display(row[k], String(k)) }}
                  </td>
                  <td v-if="row.journal_id" class="p-2">
                    <UButton
                      size="xs"
                      variant="link"
                      @click="journalId = Number(row.journal_id)"
                      >View journal</UButton
                    >
                  </td>
                </tr>
              </tbody>
            </table>
            <p
              v-if="!result.data.length"
              class="p-5 text-center text-sm text-muted"
            >
              No records match your filters.
            </p>
          </div>
          <div
            class="mt-4 flex items-center justify-between gap-2 text-sm text-muted"
          >
            <UButton
              variant="outline"
              color="neutral"
              :disabled="loading || dirty || result.meta.current_page <= 1"
              @click="run(result.meta.current_page - 1)"
              >Previous</UButton
            ><span
              >Page {{ result.meta.current_page }} of
              {{ result.meta.last_page }}</span
            ><UButton
              variant="outline"
              color="neutral"
              :disabled="
                loading ||
                dirty ||
                result.meta.current_page >= result.meta.last_page
              "
              @click="run(result.meta.current_page + 1)"
              >Next</UButton
            >
          </div>
        </UCard>
        <UCard v-else class="min-w-0"
          ><p class="py-8 text-center text-sm text-muted">
            {{
              loading ? 'Loading report…' : 'Choose filters and run the report.'
            }}
          </p></UCard
        >
      </div>
    </div>
    <JournalDetail :journal-id="journalId" @close="journalId = null" />
  </section>
</template>
