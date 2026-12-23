<script setup lang="ts">
import VueApexCharts from 'vue3-apexcharts'
import type { ApexOptions } from 'apexcharts'
import { authError } from '~/composables/useWorkspaceAuth'
import { businessDate } from '~/utils/workspace'
const { t } = useAlmsLocale()

type Direction = 'ar' | 'ap'
type Totals = Record<
  | 'ar'
  | 'ap'
  | 'cash'
  | 'customer_advance'
  | 'supplier_advance'
  | 'opening_cash'
  | 'cash_seed'
  | 'received'
  | 'paid'
  | 'refund_in'
  | 'refund_out'
  | 'cash_in'
  | 'cash_out',
  string
>
type Dashboard = {
  from: string
  as_of: string
  currency: string
  timezone: string
  totals: Totals
  aging: Record<Direction, Record<string, string>>
  aging_difference: Record<Direction, string>
  chart: { date: string; in: string; out: string }[]
  chart_unit: string
  top: Record<Direction, { id: number; name: string; balance: string }[]>
  recent: {
    id: number
    number: string
    business_date: string
    operation: string
    amount: string
  }[]
}
const auth = useWorkspaceAuth()
const today = businessDate(new Date(), auth.session.value?.company.timezone)
const from = ref(today.slice(0, 7) + '-01')
const to = ref(today)
const requested = ref({ from: from.value, to: to.value })
const dateError = computed(
  () => !from.value || !to.value || from.value > to.value,
)
const cards = [
  {
    key: 'ar',
    title: 'Outstanding receivables',
    detail: 'As of end date',
    icon: 'i-lucide-arrow-down-left',
    href: '/receivables',
  },
  {
    key: 'ap',
    title: 'Outstanding payables',
    detail: 'As of end date',
    icon: 'i-lucide-arrow-up-right',
    href: '/payables',
  },
  {
    key: 'received',
    title: 'Payments received',
    detail: 'Period · net receipt reversals',
    icon: 'i-lucide-banknote-arrow-down',
    href: '/payments',
  },
  {
    key: 'paid',
    title: 'Payments made',
    detail: 'Period · net payment reversals',
    icon: 'i-lucide-banknote-arrow-up',
    href: '/payments',
  },
] as const
const data = ref<Dashboard | null>(null)
const busy = ref(false)
const error = ref('')
const journalId = ref<number | null>(null)
const colorMode = useColorMode()
const ages = [
  ['not_due', 'Not due'],
  ['1_30', '1–30 days'],
  ['31_60', '31–60 days'],
  ['61_90', '61–90 days'],
  ['91_plus', '91+ days'],
  ['brought_forward', 'Brought forward (age unknown)'],
] as const
const directions = [
  { key: 'ar', label: 'Receivables', top: 'Top debtors' },
  { key: 'ap', label: 'Payables', top: 'Top creditors' },
] as const
const cashItems = [
  { key: 'opening_cash', label: 'Opening cash' },
  { key: 'cash_seed', label: 'Cash brought forward in period' },
  { key: 'cash_in', label: 'Cash inflow' },
  { key: 'cash_out', label: 'Cash outflow' },
  { key: 'refund_in', label: 'Supplier refunds (net)' },
  { key: 'refund_out', label: 'Customer refunds (net)' },
] as const
function money(value?: string) {
  if (value === undefined) return '—'
  const [whole, cents = '00'] = value.split('.')
  return (
    (data.value?.currency ?? 'PKR') +
    ' ' +
    (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    '.' +
    cents
  )
}
let seq = 0
async function load(apply = false) {
  if (apply) {
    if (dateError.value) return
    requested.value = { from: from.value, to: to.value }
  }
  const token = ++seq
  busy.value = true
  data.value = null
  error.value = ''
  try {
    const r = await auth.api<{ data: Dashboard }>(
      '/api/v1/dashboard?' + new URLSearchParams(requested.value),
    )
    if (token === seq) data.value = r.data
  } catch (cause) {
    if (token === seq)
      error.value = authError(
        cause,
        'Could not load live balances. Check the connection and retry.',
      )
  } finally {
    if (token === seq) busy.value = false
  }
}
const series = computed(() => [
  {
    name: t('Cash inflow'),
    data: (data.value?.chart ?? []).map((v) => Number(v.in)),
  },
  {
    name: t('Cash outflow'),
    data: (data.value?.chart ?? []).map((v) => Number(v.out)),
  },
])
const chartOptions = computed<ApexOptions>(() => ({
  chart: {
    type: 'bar',
    toolbar: { show: false },
    animations: { enabled: false },
    background: 'transparent',
    fontFamily: 'inherit',
    foreColor: colorMode.value === 'dark' ? '#cbd5e1' : '#475569',
  },
  colors: ['#0d9488', '#d97706'],
  plotOptions: { bar: { borderRadius: 3, columnWidth: '65%' } },
  dataLabels: { enabled: false },
  stroke: { width: 0 },
  grid: { borderColor: colorMode.value === 'dark' ? '#334155' : '#e2e8f0' },
  theme: { mode: colorMode.value === 'dark' ? 'dark' : 'light' },
  xaxis: {
    categories: (data.value?.chart ?? []).map((row) => row.date),
    labels: { rotate: -45, hideOverlappingLabels: true, trim: true },
  },
  yaxis: {
    labels: {
      formatter: (value) =>
        new Intl.NumberFormat('en', {
          notation: 'compact',
          maximumFractionDigits: 1,
        }).format(value),
    },
  },
  legend: { position: 'top' },
  tooltip: {
    y: {
      formatter: (_value, options) =>
        money(
          data.value?.chart[options?.dataPointIndex ?? 0]?.[
            options?.seriesIndex === 0 ? 'in' : 'out'
          ],
        ),
    },
  },
}))
const refreshOnFocus = () => {
  if (!busy.value) void load()
}
onMounted(() => {
  void load()
  window.addEventListener('focus', refreshOnFocus)
})
onUnmounted(() => window.removeEventListener('focus', refreshOnFocus))
useSeoMeta({ title: () => t('Dashboard | ALMS') })
</script>

<template>
  <section class="space-y-6">
    <div class="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
      <div>
        <p
          class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
        >
          {{ t('Overview') }}
        </p>
        <h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">
          {{ t('Accounts dashboard') }}
        </h1>
        <p class="mt-2 text-sm text-muted">
          {{ t('Live posted balances and cash activity, in one place.') }}
        </p>
      </div>
      <form
        class="grid grid-cols-2 gap-2 sm:flex sm:items-end"
        :aria-label="t('Dashboard date range')"
        @submit.prevent="load(true)"
      >
        <UFormField :label="t('From')" name="from"
          ><UInput v-model="from" type="date" required class="w-full"
        /></UFormField>
        <UFormField
          :label="t('To')"
          name="to"
          :error="
            dateError && from && to ? 'Use a date on or after From.' : undefined
          "
          ><UInput v-model="to" type="date" required class="w-full"
        /></UFormField>
        <UButton
          type="submit"
          variant="outline"
          color="neutral"
          icon="i-lucide-calendar-range"
          :disabled="dateError"
          :loading="busy"
          class="col-span-2 justify-center"
          >{{ t('Apply dates') }}</UButton
        >
      </form>
    </div>
    <div
      class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
    >
      <p aria-live="polite">
        {{ requested.from }} {{ t('to') }} {{ requested.to }} ·
        {{ data?.currency ?? auth.session.value?.company.currency ?? 'PKR' }} ·
        {{
          data?.timezone ??
          auth.session.value?.company.timezone ??
          'Asia/Karachi'
        }}
      </p>
      <div class="flex items-center gap-2">
        <span role="status">{{
          busy
            ? t('Loading balances…')
            : data
              ? t('Live data')
              : t('API not connected')
        }}</span><UButton
          size="xs"
          variant="ghost"
          icon="i-lucide-refresh-cw"
          :loading="busy"
          @click="load()"
          >{{ t('Refresh') }}</UButton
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
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <UCard v-for="card in cards" :key="card.key" class="min-w-0 bg-default">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold">{{ t(card.title) }}</h2>
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
            ><UIcon :name="card.icon" class="size-4"
          /></span>
        </div>
        <p
          class="mt-4 break-all text-2xl font-semibold tabular-nums"
          :data-testid="'kpi-' + card.key"
          :aria-label="data ? undefined : t('Data not yet available')"
        >
          {{ money(data?.totals[card.key]) }}
        </p>
        <div class="mt-2 flex items-center justify-between gap-2 text-xs">
          <p class="text-muted">{{ t(card.detail) }}</p>
          <NuxtLink
            :to="card.href"
            class="font-medium text-primary hover:underline"
            >{{ t('View') }}</NuxtLink
          >
        </div>
      </UCard>
    </div>
    <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <UCard class="min-w-0 xl:col-span-8">
        <template #header
          ><h2 class="font-semibold">{{ t('Cash flow') }}</h2>
          <p class="mt-1 text-xs text-muted">
            {{
              t(
                'Actual inflows and outflows, including refunds and dated reversals. Opening cash is separate.',
              )
            }}
          </p></template
        >
        <div
          v-if="
            data && data.chart.some((v) => v.in !== '0.00' || v.out !== '0.00')
          "
          class="min-w-0"
        >
          <VueApexCharts
            type="bar"
            height="270"
            :options="chartOptions"
            :series="series"
          />
          <details class="mt-2">
            <summary class="cursor-pointer text-sm text-primary">
              {{ t('View exact chart values') }}
            </summary>
            <div class="max-h-64 overflow-auto">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-start">
                    <th>{{ t('Date') }}</th>
                    <th class="text-end">{{ t('In') }}</th>
                    <th class="text-end">{{ t('Out') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in data.chart"
                    :key="row.date"
                    class="border-b border-default"
                  >
                    <td>{{ row.date }}</td>
                    <td class="text-end tabular-nums">{{ money(row.in) }}</td>
                    <td class="text-end tabular-nums">
                      {{ money(row.out) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </div>
        <div
          v-else
          class="grid min-h-48 place-items-center rounded-xl border border-dashed border-default bg-elevated/30 p-4 text-center text-sm text-muted"
        >
          {{
            data
              ? t('No cash movements in this period.')
              : t('Cash flow unavailable.')
          }}
        </div>
        <div class="mt-4 grid grid-cols-2 gap-2 border-t border-default pt-3">
          <div v-for="item in cashItems" :key="item.key">
            <p class="text-xs text-muted">{{ t(item.label) }}</p>
            <p class="break-all text-sm font-semibold tabular-nums">
              {{ money(data?.totals[item.key]) }}
            </p>
          </div>
        </div>
      </UCard>
      <UCard class="min-w-0 xl:col-span-4">
        <template #header
          ><h2 class="font-semibold">{{ t('Cash & bank balance') }}</h2>
          <p class="mt-1 text-xs text-muted">
            {{ t('Closing balance at end date') }}
          </p></template
        >
        <p
          class="break-all text-2xl font-semibold tabular-nums"
          data-testid="cash-closing"
        >
          {{ money(data?.totals.cash) }}
        </p>
        <NuxtLink
          to="/accounts"
          class="mt-2 inline-block text-sm text-primary"
          >{{ t('Account statements →') }}</NuxtLink
        >
        <div class="mt-5 space-y-4 border-t border-default pt-4">
          <div>
            <p class="text-xs text-muted">{{ t('Customer advances') }}</p>
            <p class="break-all font-semibold tabular-nums">
              {{ money(data?.totals.customer_advance) }}
            </p>
          </div>
          <div>
            <p class="text-xs text-muted">{{ t('Supplier advances') }}</p>
            <p class="break-all font-semibold tabular-nums">
              {{ money(data?.totals.supplier_advance) }}
            </p>
          </div>
        </div>
        <p class="mt-3 text-xs text-muted">
          {{ t('Advances are reported separately, not netted against dues.') }}
        </p>
      </UCard>
    </div>
    <div class="grid gap-4 xl:grid-cols-2">
      <UCard
        v-for="direction in directions"
        :key="direction.key"
        class="min-w-0"
      >
        <template #header
          ><h2 class="font-semibold">
            {{ t(direction.label) }} {{ t('aging') }}
          </h2>
          <p class="text-xs text-muted">
            {{ t('Remaining due at cutoff, grouped by overdue days') }}
          </p></template
        >
        <dl class="divide-y divide-default">
          <div
            v-for="[key, label] in ages"
            :key="key"
            class="flex items-center justify-between gap-2 py-2.5 text-sm"
          >
            <dt class="text-muted">{{ t(label) }}</dt>
            <dd
              class="break-all text-end tabular-nums"
              :data-testid="'age-' + direction.key + '-' + key"
            >
              {{ money(data?.aging[direction.key][key]) }}
            </dd>
          </div>
        </dl>
        <p
          v-if="data && data.aging_difference[direction.key] !== '0.00'"
          role="alert"
          class="mt-3 text-sm text-error"
        >
          {{ t('Aging does not reconcile with the ledger. Difference:') }}
          {{ money(data.aging_difference[direction.key]) }}
        </p>
      </UCard>
    </div>
    <div class="grid gap-4 xl:grid-cols-2">
      <UCard
        v-for="direction in directions"
        :key="direction.key"
        class="min-w-0"
      >
        <template #header
          ><h2 class="font-semibold">{{ t(direction.top) }}</h2></template
        >
        <ul
          v-if="data?.top[direction.key].length"
          class="divide-y divide-default"
        >
          <li
            v-for="party in data.top[direction.key]"
            :key="party.id"
            class="flex items-center justify-between gap-2 py-2 text-sm"
          >
            <NuxtLink
              class="text-primary hover:underline"
              :to="{
                path: '/parties',
                query: {
                  record: party.id,
                  from: requested.from,
                  to: requested.to,
                  bucket: direction.key,
                },
              }"
              >{{ party.name }}</NuxtLink><strong
              class="break-all tabular-nums"
              >{{ money(party.balance) }}</strong
            >
          </li>
        </ul>
        <p v-else class="text-sm text-muted">
          {{ data ? t('No outstanding balances.') : t('Unavailable.') }}
        </p>
      </UCard>
    </div>
    <UCard class="min-w-0">
      <template #header
        ><h2 class="font-semibold">{{ t('Recent transactions') }}</h2>
        <p class="text-xs text-muted">
          {{ t('Latest posted journals within selected dates') }}
        </p></template
      >
      <div class="overflow-x-auto">
        <table class="w-full min-w-96 text-sm">
          <thead class="border-b border-default text-start text-xs text-muted">
            <tr>
              <th class="p-2">{{ t('Date') }}</th>
              <th class="p-2">{{ t('Reference') }}</th>
              <th class="p-2">{{ t('Type') }}</th>
              <th class="p-2 text-end">{{ t('Amount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in data?.recent ?? []"
              :key="row.id"
              class="border-b border-default"
            >
              <td class="p-2 whitespace-nowrap">{{ row.business_date }}</td>
              <td class="p-2">
                <UButton variant="link" @click="journalId = row.id">{{
                  row.number
                }}</UButton>
              </td>
              <td class="p-2">{{ t(row.operation.replaceAll('_', ' ')) }}</td>
              <td class="p-2 text-end tabular-nums">
                {{ money(row.amount) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!data?.recent.length" class="p-4 text-center text-sm text-muted">
        {{
          data
            ? t('No posted transactions in this period.')
            : t('Transaction history unavailable.')
        }}
      </p>
    </UCard>
    <JournalDetail :journal-id="journalId" @close="journalId = null" />
  </section>
</template>
