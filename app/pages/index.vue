<script setup lang="ts">
import { businessDate } from '~/utils/workspace'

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
    title: 'Outstanding receivables',
    detail: 'As of end date',
    icon: 'i-lucide-arrow-down-left',
    href: '/receivables',
  },
  {
    title: 'Outstanding payables',
    detail: 'As of end date',
    icon: 'i-lucide-arrow-up-right',
    href: '/payables',
  },
  {
    title: 'Payments received',
    detail: 'Over selected period',
    icon: 'i-lucide-banknote-arrow-down',
    href: '/payments',
  },
  {
    title: 'Payments made',
    detail: 'Over selected period',
    icon: 'i-lucide-banknote-arrow-up',
    href: '/payments',
  },
] as const
const { data, status, refresh } = useFetch<{ data: { status: string } }>(
  '/api/v1/health',
  { server: false, retry: 0 },
)
const available = computed(() => data.value?.data.status === 'ready')
useSeoMeta({ title: 'Dashboard | ALMS' })
</script>

<template>
  <section class="space-y-6">
    <div class="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
      <div>
        <p
          class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
        >
          Overview
        </p>
        <h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">
          Accounts dashboard
        </h1>
        <p class="mt-2 max-w-prose text-sm text-muted">
          Review money owed, payments, and activity in one place.
        </p>
      </div>
      <form
        class="grid grid-cols-2 gap-2 sm:flex sm:items-end"
        aria-label="Dashboard date range"
        @submit.prevent="!dateError && (requested = { from, to })"
      >
        <UFormField label="From" name="from"
          ><UInput v-model="from" type="date" required class="w-full"
        /></UFormField>
        <UFormField
          label="To"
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
          class="col-span-2 justify-center"
          >Apply dates</UButton
        >
      </form>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
    >
      <p aria-live="polite">
        {{ requested.from }} to {{ requested.to }} ·
        {{ auth.session.value?.company.currency ?? 'PKR' }} ·
        {{ auth.session.value?.company.timezone ?? 'Asia/Karachi' }}
      </p>
      <p aria-live="polite">
        <span
          class="mr-1.5 inline-block size-2 rounded-full"
          :class="available ? 'bg-primary' : 'bg-muted'"
        />{{
          status === 'pending'
            ? 'Checking connection…'
            : available
              ? 'API connected'
              : 'API not connected'
        }}
      </p>
    </div>

    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <UCard v-for="card in cards" :key="card.title" class="bg-default">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold">{{ card.title }}</h2>
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
            ><UIcon :name="card.icon" class="size-4"
          /></span>
        </div>
        <p
          class="mt-4 text-3xl font-semibold tabular-nums"
          aria-label="Data not yet available"
        >
          —
        </p>
        <div class="mt-2 flex items-center justify-between gap-2 text-xs">
          <p class="text-muted">{{ card.detail }}</p>
          <NuxtLink
            :to="card.href"
            class="font-medium text-primary hover:underline"
            >View section</NuxtLink
          >
        </div>
      </UCard>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <UCard class="bg-default xl:col-span-8">
        <template #header
          ><h2 class="font-semibold">Cash flow</h2>
          <p class="mt-1 text-xs text-muted">
            Receipts and payments in the selected period
          </p></template
        >
        <div
          class="grid min-h-48 place-items-center rounded-xl border border-dashed border-default bg-elevated/30 px-4 text-center"
        >
          <div>
            <UIcon
              name="i-lucide-chart-no-axes-combined"
              class="mx-auto mb-2 size-7 text-muted"
            />
            <p class="text-sm font-medium">
              Cash flow data isn’t available yet
            </p>
            <p class="mt-1 text-xs text-muted">
              No values are shown until reporting is connected.
            </p>
          </div>
        </div>
      </UCard>
      <UCard class="bg-default xl:col-span-4">
        <template #header
          ><h2 class="font-semibold">Outstanding by age</h2>
          <p class="mt-1 text-xs text-muted">
            Open amounts as of the end date
          </p></template
        >
        <dl class="divide-y divide-default">
          <div
            v-for="bucket in [
              'Not due',
              '1–30 days',
              '31–60 days',
              '61–90 days',
              '91+ days',
            ]"
            :key="bucket"
            class="flex justify-between py-2.5 text-sm"
          >
            <dt class="text-muted">{{ bucket }}</dt>
            <dd class="tabular-nums" aria-label="Data not yet available">—</dd>
          </div>
        </dl>
      </UCard>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <UCard class="min-w-0 bg-default xl:col-span-8">
        <template #header
          ><h2 class="font-semibold">Recent transactions</h2></template
        >
        <div class="overflow-x-auto">
          <table class="w-full min-w-72 text-left text-sm">
            <thead class="border-b border-default text-xs text-muted">
              <tr>
                <th scope="col" class="pb-3">Date</th>
                <th scope="col" class="pb-3">Reference</th>
                <th scope="col" class="pb-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colspan="3" class="py-6 text-center text-muted">
                  Transaction history isn’t available yet.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>
      <UCard class="bg-default xl:col-span-4">
        <template #header><h2 class="font-semibold">Quick links</h2></template>
        <div class="flex flex-wrap gap-2">
          <UButton
            to="/parties"
            color="neutral"
            variant="outline"
            icon="i-lucide-contact-round"
            >Parties</UButton
          >
          <UButton
            to="/invoices"
            color="neutral"
            variant="outline"
            icon="i-lucide-file-text"
            >Invoices</UButton
          >
          <UButton
            to="/payments"
            color="neutral"
            variant="outline"
            icon="i-lucide-credit-card"
            >Payments</UButton
          >
          <UButton
            variant="ghost"
            icon="i-lucide-refresh-cw"
            :loading="status === 'pending'"
            @click="refresh()"
            >Check connection</UButton
          >
        </div>
      </UCard>
    </div>
  </section>
</template>
