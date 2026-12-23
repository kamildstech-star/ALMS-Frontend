<script setup lang="ts">
import { authError, authStatus } from '~/composables/useWorkspaceAuth'
import { businessDate } from '~/utils/workspace'
const { t, options } = useAlmsLocale()

type Kind = 'invoice' | 'bill' | 'manual' | 'opening'
type Direction = 'ar' | 'ap'
type DocumentState =
  | 'draft'
  | 'void'
  | 'scheduled'
  | 'outstanding'
  | 'overdue'
  | 'settled'
  | 'reversed'
type Item = {
  description: string
  quantity: string
  unit_price: string
  discount: string
  amount?: string
}
type Settlement = {
  id: number
  kind: 'allocation' | 'credit'
  number: string
  date: string
  amount: string
  effective: boolean
  reversed_on: string | null
  reason: string | null
}
type Doc = {
  id: number
  party_id: number
  party_name: string
  kind: Kind
  direction: Direction
  status: string
  state: DocumentState
  as_of: string
  business_date: string
  due_date: string
  amount: string
  due: string
  number: string | null
  description: string | null
  reference: string | null
  revision: number
  reversed_on: string | null
  items?: Item[]
  settlements?: Settlement[]
  payment_total?: string
  credit_total?: string
}
type Contact = { id: number; name: string; due_terms_days: number }
type Meta = { current_page: number; last_page: number; total: number }
const props = defineProps<{ mode: 'invoice' | 'bill' | 'ar' | 'ap' }>()
const auth = useWorkspaceAuth()
const canDraft = computed(() => auth.can('records.draft'))
const canPost = computed(() => auth.can('records.post'))
const canCorrect = computed(() => auth.can('records.reverse'))
const canExport = computed(() => auth.can('reports.export'))
const heading = computed(
  () =>
    ({
      invoice: 'Sales invoices',
      bill: 'Supplier bills',
      ar: 'Receivables',
      ap: 'Payables',
    })[props.mode],
)
const side = computed<Direction>(() =>
  props.mode === 'bill' || props.mode === 'ap' ? 'ap' : 'ar',
)
const fixedKind = computed<Kind | null>(() =>
  props.mode === 'invoice' || props.mode === 'bill' ? props.mode : null,
)
const labels: Record<Kind, string> = {
  invoice: 'Sales invoice',
  bill: 'Supplier bill',
  manual: 'Manual entry',
  opening: 'Brought forward',
}
const today = () =>
  businessDate(
    new Date(),
    auth.session.value?.company.timezone ?? 'Asia/Karachi',
  )
const rows = ref<Doc[]>([])
const meta = ref<Meta>({ current_page: 1, last_page: 1, total: 0 })
const search = ref('')
const filter = ref('all')
const asOf = ref(today())
const detail = ref<Doc | null>(null)
const error = ref('')
const notice = ref('')
const loading = ref(false)
const saving = ref(false)
const printing = ref(false)
const editing = ref(false)
const editingId = ref<number | null>(null)
const requestKey = ref('')
const contacts = ref<Contact[]>([])
const partySearch = ref('')
const contactsBusy = ref(false)
const items = ref<Item[]>([])
const form = reactive({
  kind: 'invoice' as Kind,
  party_id: 0,
  business_date: today(),
  due_date: '',
  reference: '',
  description: '',
  amount: '',
  revision: 1,
})
const correction = reactive({
  action: '' as '' | 'credit' | 'reverse' | 'reverse-credit',
  creditId: 0,
  date: today(),
  reason: '',
  amount: '',
  key: '',
})
const newKind = computed<Kind>(() => fixedKind.value ?? 'manual')
useSeoMeta({ title: () => t(heading.value) + ' | ALMS' })
function money(value: string | undefined) {
  if (value === undefined) return '—'
  const [whole, cents = '00'] = value.split('.')
  return (
    'PKR ' + (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
  )
}
function quantity(value: string) {
  return value.includes('.')
    ? value.replace(/0+$/, '').replace(/\.$/, '')
    : value
}
function describe(cause: unknown, fallback: string) {
  if (authStatus(cause) === 409)
    return (cause as { data?: { message?: string } }).data?.message ?? fallback
  return authError(cause, fallback)
}
function units(value: string) {
  if (!/^\d{1,14}(\.\d{1,4})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole ?? '0') * 10000n + BigInt(fraction.padEnd(4, '0'))
}
function lineCents(item: Item) {
  const qty = units(item.quantity),
    price = units(item.unit_price),
    discount = units(item.discount || '0')
  if (qty === null || price === null || discount === null || qty <= 0n)
    return null
  const scaled = qty * price - discount * 10000n
  if (scaled < 0n) return null
  const cents = (scaled + 500000n) / 1000000n
  return cents <= 999999999999999999n ? cents : null
}
function centsString(cents: bigint) {
  return (
    (cents / 100n).toString() + '.' + (cents % 100n).toString().padStart(2, '0')
  )
}
const preview = computed(() => {
  if (form.kind === 'manual')
    return /^\d{1,16}(\.\d{1,2})?$/.test(form.amount)
      ? form.amount.includes('.')
        ? form.amount.padEnd(form.amount.indexOf('.') + 3, '0')
        : form.amount + '.00'
      : null
  let sum = 0n
  for (const item of items.value) {
    const cents = lineCents(item)
    if (cents === null) return null
    sum += cents
  }
  return sum > 0n && sum <= 999999999999999999n ? centsString(sum) : null
})
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const q = new URLSearchParams({
      direction: side.value,
      page: String(page),
      as_of: asOf.value,
    })
    if (fixedKind.value) q.set('kind', fixedKind.value)
    if (search.value.trim()) q.set('search', search.value.trim())
    if (filter.value !== 'all') q.set('state', filter.value)
    const result = await auth.api<{ data: Doc[]; meta: Meta }>(
      '/api/v1/obligations?' + q,
    )
    rows.value = result.data
    meta.value = result.meta
  } catch (cause) {
    rows.value = []
    error.value = describe(cause, 'Could not load documents.')
  } finally {
    loading.value = false
  }
}
async function loadContacts() {
  contactsBusy.value = true
  try {
    const q = new URLSearchParams({
      type: side.value === 'ar' ? 'customer' : 'supplier',
      per_page: '100',
      status: 'active',
    })
    if (partySearch.value) q.set('search', partySearch.value)
    const result = await auth.api<{ data: Contact[] }>('/api/v1/parties?' + q)
    contacts.value = result.data
    if (
      form.party_id &&
      !contacts.value.some((p) => p.id === form.party_id) &&
      detail.value?.party_id === form.party_id
    )
      contacts.value.push({
        id: form.party_id,
        name: detail.value.party_name,
        due_terms_days: 0,
      })
  } catch (cause) {
    error.value = describe(cause, 'Could not load contacts.')
  } finally {
    contactsBusy.value = false
  }
}
function addLine() {
  if (items.value.length < 100)
    items.value.push({
      description: '',
      quantity: '1',
      unit_price: '0',
      discount: '0',
    })
}
async function begin(doc?: Doc, kind = newKind.value) {
  if (!canDraft.value || saving.value) return
  editingId.value = doc?.id ?? null
  requestKey.value = crypto.randomUUID()
  Object.assign(form, {
    kind: doc?.kind ?? kind,
    party_id: doc?.party_id ?? 0,
    business_date: doc?.business_date ?? today(),
    due_date: doc?.due_date ?? '',
    reference: doc?.reference ?? '',
    description: doc?.description ?? '',
    amount: doc?.kind === 'manual' ? doc.amount : '',
    revision: doc?.revision ?? 1,
  })
  items.value =
    doc?.items?.map((i) => ({
      ...i,
      quantity: quantity(i.quantity),
      unit_price: quantity(i.unit_price),
      discount: quantity(i.discount),
    })) ?? []
  if (form.kind !== 'manual' && !items.value.length) addLine()
  partySearch.value = ''
  editing.value = true
  notice.value = ''
  error.value = ''
  await loadContacts()
}
async function save() {
  if (saving.value || !canDraft.value) return
  if (!form.party_id) {
    error.value = 'Choose an active party.'
    return
  }
  if (!preview.value || /^0+\.0+$/.test(preview.value)) {
    error.value = 'Provide a positive valid document total.'
    return
  }
  const payload: Record<string, unknown> = {
    party_id: form.party_id,
    business_date: form.business_date,
    due_date: form.due_date || null,
    reference: form.reference || null,
    description: form.description || null,
  }
  if (form.kind === 'manual') payload.amount = form.amount
  else
    payload.items = items.value.map(
      ({ description, quantity, unit_price, discount }) => ({
        description,
        quantity,
        unit_price,
        discount: discount || '0',
      }),
    )
  if (editingId.value) payload.revision = form.revision
  else
    Object.assign(payload, {
      kind: form.kind,
      direction: side.value,
      idempotency_key: requestKey.value,
    })
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await auth.mutate<{ data: Doc }>(
      '/api/v1/obligations' + (editingId.value ? '/' + editingId.value : ''),
      editingId.value ? 'PATCH' : 'POST',
      payload,
    )
    detail.value = result.data
    editing.value = false
    notice.value = 'Draft saved. No ledger entry has been posted.'
    await load(1)
  } catch (cause) {
    error.value = describe(cause, 'Could not save the draft.')
  } finally {
    saving.value = false
  }
}
function closeDetail() {
  detail.value = null
  correction.action = ''
}
async function open(id: number) {
  if (saving.value) return
  error.value = ''
  correction.action = ''
  try {
    const r = await auth.api<{ data: Doc }>(
      '/api/v1/obligations/' +
        id +
        '?' +
        new URLSearchParams({ as_of: asOf.value }),
    )
    detail.value = r.data
  } catch (cause) {
    detail.value = null
    error.value = describe(cause, 'Could not read document.')
  }
}
const postKeys = reactive<Record<string, string>>({})
async function postDraft(action: 'post' | 'void') {
  if (!detail.value || saving.value) return
  const doc = detail.value
  if (action === 'post' && !canPost.value) return
  if (action === 'void' && !canDraft.value) return
  if (
    !window.confirm(
      action === 'post'
        ? t('Post') +
            ' ' +
            money(doc.amount) +
            ' ' +
            t('effective') +
            ' ' +
            doc.business_date +
            '؟ ' +
            t('Posted amounts cannot be edited.')
        : t('Void this draft? It will have no ledger effect.'),
    )
  )
    return
  const body: Record<string, unknown> = { revision: doc.revision }
  if (action === 'post') {
    const key = doc.id + ':' + doc.revision
    postKeys[key] ??= crypto.randomUUID()
    body.idempotency_key = postKeys[key]
  }
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const r = await auth.mutate<{ data: Doc }>(
      '/api/v1/obligations/' + doc.id + '/' + action,
      'POST',
      body,
    )
    detail.value = r.data
    notice.value =
      action === 'post' ? 'Document posted to the ledger.' : 'Draft voided.'
    await load(1)
  } catch (cause) {
    error.value = describe(cause, 'Could not change the document.')
  } finally {
    saving.value = false
  }
}
function correct(
  action: 'credit' | 'reverse' | 'reverse-credit',
  creditId = 0,
) {
  Object.assign(correction, {
    action,
    creditId,
    date: today(),
    reason: '',
    amount: '',
    key: crypto.randomUUID(),
  })
  error.value = ''
  notice.value = ''
}
async function submitCorrection() {
  if (!detail.value || !canCorrect.value || saving.value || !correction.action)
    return
  if (
    !window.confirm(
      t(
        'Post this dated accounting correction? The original history is retained.',
      ),
    )
  )
    return
  const doc = detail.value
  const action =
    correction.action === 'reverse-credit'
      ? 'credits/' + correction.creditId + '/reverse'
      : correction.action
  const payload: Record<string, unknown> = {
    date: correction.date,
    reason: correction.reason,
    idempotency_key: correction.key,
  }
  if (correction.action === 'credit') payload.amount = correction.amount
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const r = await auth.mutate<{ data: Doc }>(
      '/api/v1/obligations/' + doc.id + '/' + action,
      'POST',
      payload,
    )
    detail.value = r.data
    correction.action = ''
    notice.value = 'Correction posted. Original history retained.'
    await load(1)
  } catch (cause) {
    error.value = describe(cause, 'Could not post correction.')
  } finally {
    saving.value = false
  }
}
async function paper(kind: 'pdf' | 'print') {
  if (!detail.value || !canExport.value || printing.value) return
  const doc = detail.value
  const popup = kind === 'print' ? window.open('', '_blank') : null
  if (kind === 'print' && !popup) {
    error.value = 'Allow popups to open the print view.'
    return
  }
  if (popup) popup.opener = null
  printing.value = true
  error.value = ''
  try {
    const result = await fetch(
      '/api/v1/obligations/' +
        doc.id +
        '/' +
        kind +
        '?' +
        new URLSearchParams({ as_of: doc.as_of }),
      {
        credentials: 'same-origin',
        headers: {
          Accept:
            kind === 'pdf'
              ? 'application/pdf, application/json'
              : 'text/html, application/json',
        },
        cache: 'no-store',
      },
    )
    if (
      !result.ok ||
      !result.headers
        .get('content-type')
        ?.includes(kind === 'pdf' ? 'application/pdf' : 'text/html')
    )
      throw new Error('Protected document request failed.')
    if (kind === 'pdf') {
      const href = URL.createObjectURL(await result.blob())
      const link = document.createElement('a')
      link.href = href
      link.download = (doc.number ?? 'document') + '.pdf'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(href), 3000)
    } else if (popup) {
      const html = await result.text()
      popup.document.open()
      popup.document.write(html)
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
    error.value = describe(cause, 'Could not open the issued document.')
  } finally {
    printing.value = false
  }
}
async function refresh() {
  await load(1)
  if (detail.value) await open(detail.value.id)
}
onMounted(() => load())
</script>

<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p
          class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
        >
          {{ t('Transactions') }}
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">{{ t(heading) }}</h1>
        <p class="mt-2 text-sm text-muted">
          {{
            t(
              'Draft, review and post. All balances are calculated from the ledger; drafts have no ledger effect.',
            )
          }}
        </p>
      </div>
      <div v-if="canDraft" class="flex flex-wrap gap-2">
        <UButton icon="i-lucide-plus" @click="begin()"
          >{{ t('New') }} {{ t(labels[newKind].toLowerCase()) }}</UButton
        >
        <UButton
          v-if="!fixedKind"
          variant="soft"
          @click="begin(undefined, side === 'ar' ? 'invoice' : 'bill')"
          >{{ side === 'ar' ? t('New invoice') : t('New bill') }}</UButton
        >
      </div>
    </header>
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
    <UCard v-if="editing">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">
          {{ editingId ? t('Edit draft') : t('New draft') }} ·
          {{ t(labels[form.kind]) }}
        </h2>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('Close draft')"
          @click="editing = false"
        />
      </div>
      <form class="space-y-4" @submit.prevent="save">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="space-y-2">
            <UFormField :label="t('Find party')" name="partySearch"
              ><div class="flex gap-2">
                <UInput
                  v-model="partySearch"
                  :placeholder="t('Search active parties')"
                  class="min-w-0 flex-1"
                /><UButton
                  type="button"
                  variant="soft"
                  :loading="contactsBusy"
                  @click="loadContacts"
                  >{{ t('Find') }}</UButton
                >
              </div></UFormField
            >
            <label for="document-party" class="block text-sm font-medium"
              >{{ t('Party') }} <span class="text-error">*</span></label
            >
            <select
              id="document-party"
              v-model.number="form.party_id"
              class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary"
              required
            >
              <option :value="0" disabled>{{ t('Choose party') }}</option>
              <option
                v-for="contact in contacts"
                :key="contact.id"
                :value="contact.id"
              >
                {{ contact.name }}
              </option>
            </select>
            <p class="text-xs text-muted">
              {{ t('Active') }}
              {{ side === 'ar' ? t('customers') : t('suppliers') }}
              {{ t('only. Search to find more records.') }}
            </p>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <UFormField
              :label="t('Document date')"
              name="business_date"
              required
              ><UInput
                v-model="form.business_date"
                type="date"
                required
                class="w-full"
            /></UFormField>
            <UFormField
              :label="t('Due date')"
              name="due_date"
              :hint="t('Optional')"
              ><UInput v-model="form.due_date" type="date" class="w-full"
            /></UFormField>
            <p class="text-xs text-muted sm:col-span-2">
              {{
                t("Leave due date empty to use the party's agreed due terms.")
              }}
            </p>
          </div>
          <UFormField :label="t('Reference')" name="reference"
            ><UInput v-model="form.reference" maxlength="120" class="w-full"
          /></UFormField>
          <UFormField :label="t('Description')" name="description"
            ><UTextarea
              v-model="form.description"
              maxlength="500"
              class="w-full"
          /></UFormField>
        </div>
        <UFormField
          v-if="form.kind === 'manual'"
          :label="t('Amount (PKR)')"
          name="amount"
          required
          ><UInput
            v-model="form.amount"
            inputmode="decimal"
            required
            class="w-full max-w-sm"
        /></UFormField>
        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h3 class="font-semibold">{{ t('Line items') }}</h3>
            <UButton
              type="button"
              variant="soft"
              icon="i-lucide-plus"
              :disabled="items.length >= 100"
              @click="addLine"
              >{{ t('Add item') }}</UButton
            >
          </div>
          <div
            v-for="(item, index) in items"
            :key="index"
            class="grid gap-3 rounded-xl border border-default p-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto]"
          >
            <UFormField
              :label="t('Item ' + (index + 1))"
              :name="'description-' + index"
              required
              ><UInput
                v-model="item.description"
                required
                maxlength="255"
                class="w-full"
            /></UFormField>
            <UFormField
              :label="t('Quantity ' + (index + 1))"
              :name="'quantity-' + index"
              ><UInput
                v-model="item.quantity"
                inputmode="decimal"
                required
                class="w-full"
            /></UFormField>
            <UFormField
              :label="t('Unit price ' + (index + 1))"
              :name="'price-' + index"
              ><UInput
                v-model="item.unit_price"
                inputmode="decimal"
                required
                class="w-full"
            /></UFormField>
            <UFormField
              :label="t('Discount ' + (index + 1))"
              :name="'discount-' + index"
              ><UInput
                v-model="item.discount"
                inputmode="decimal"
                class="w-full"
            /></UFormField>
            <div
              class="flex flex-wrap items-center justify-between gap-2 self-end"
            >
              <span class="text-sm font-semibold">{{
                lineCents(item) === null
                  ? t('Invalid')
                  : money(centsString(lineCents(item)!))
              }}</span><UButton
                v-if="items.length > 1"
                type="button"
                variant="ghost"
                color="neutral"
                icon="i-lucide-trash-2"
                :aria-label="t('Remove item ' + (index + 1))"
                @click="items.splice(index, 1)"
              />
            </div>
          </div>
        </template>
        <div
          class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/20 bg-elevated/70 p-4"
        >
          <div>
            <p class="text-xs text-muted">
              {{ t('Estimated amount · tax not configured') }}
            </p>
            <p class="text-xl font-bold text-primary tabular-nums">
              {{ preview ? money(preview) : t('Check amounts') }}
            </p>
            <p class="text-xs text-muted">
              {{ t('Server calculates authoritative totals before posting.') }}
            </p>
          </div>
          <UButton type="submit" :loading="saving">{{
            t('Save draft')
          }}</UButton>
        </div>
      </form>
    </UCard>
    <UCard>
      <form
        class="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_160px_160px_auto]"
        @submit.prevent="refresh"
      >
        <UFormField :label="t('Search')" name="search"
          ><UInput
            v-model="search"
            type="search"
            :placeholder="t('Party, number, reference')"
            class="w-full"
            icon="i-lucide-search"
        /></UFormField>
        <UFormField :label="t('Status')" name="state"
          ><USelect
            v-model="filter"
            :items="
              options([
                'all',
                'draft',
                'outstanding',
                'overdue',
                'settled',
                'reversed',
                'void',
                'scheduled',
              ])
            "
            class="w-full"
        /></UFormField>
        <UFormField :label="t('As of')" name="as_of"
          ><UInput v-model="asOf" type="date" required class="w-full"
        /></UFormField>
        <UButton
          type="submit"
          variant="soft"
          class="self-end justify-center"
          :loading="loading"
          >{{ t('Apply filters') }}</UButton
        >
      </form>
      <p class="mb-3 text-xs text-muted">
        {{ meta.total }} {{ t('documents · as of') }} {{ asOf }}
      </p>
      <p v-if="loading" role="status" class="p-5 text-sm text-muted">
        {{ t('Loading documents…') }}
      </p>
      <p
        v-else-if="!rows.length"
        class="rounded-xl border border-dashed border-default p-8 text-center text-sm text-muted"
      >
        {{ t('No matching documents.') }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[750px] text-start text-sm">
          <thead class="border-b border-default text-xs text-muted">
            <tr>
              <th class="p-3">{{ t('Document') }}</th>
              <th class="p-3">{{ t('Party') }}</th>
              <th class="p-3">{{ t('Issue / due') }}</th>
              <th class="p-3">{{ t('Status') }}</th>
              <th class="p-3">{{ t('Total') }}</th>
              <th class="p-3">{{ t('Due') }}</th>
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
                  {{ row.number ?? t('Draft') + ' #' + row.id }}
                </button>
                <p class="text-xs text-muted">
                  {{ t(labels[row.kind])
                  }}{{ row.reference ? ' · ' + row.reference : '' }}
                </p>
              </td>
              <td class="p-3">{{ row.party_name }}</td>
              <td class="p-3 whitespace-nowrap">
                {{ row.business_date }}
                <p class="text-xs text-muted">
                  {{
                    row.kind === 'opening' ? t('Carried forward') : row.due_date
                  }}
                </p>
              </td>
              <td class="p-3">
                <UBadge
                  variant="soft"
                  :color="
                    row.state === 'overdue'
                      ? 'error'
                      : row.state === 'settled'
                        ? 'success'
                        : 'neutral'
                  "
                  >{{ t(row.state) }}</UBadge
                >
              </td>
              <td class="p-3 whitespace-nowrap tabular-nums">
                {{ money(row.amount) }}
              </td>
              <td class="p-3 whitespace-nowrap font-medium tabular-nums">
                {{ money(row.due) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        class="mt-4 flex items-center justify-between gap-2 text-sm text-muted"
      >
        <UButton
          variant="outline"
          color="neutral"
          :disabled="meta.current_page <= 1 || loading"
          @click="load(meta.current_page - 1)"
          >{{ t('Previous') }}</UButton><span
          >{{ t('Page') }} {{ meta.current_page }} {{ t('of') }}
          {{ meta.last_page }}</span
        ><UButton
          variant="outline"
          color="neutral"
          :disabled="meta.current_page >= meta.last_page || loading"
          @click="load(meta.current_page + 1)"
          >{{ t('Next') }}</UButton
        >
      </div>
    </UCard>
    <UCard v-if="detail">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">
            {{ detail.number ?? t('Draft') + ' #' + detail.id }} ·
            {{ t(labels[detail.kind]) }}
          </h2>
          <p class="mt-1 text-sm text-muted">
            {{ detail.party_name }} · {{ detail.business_date }} ·
            {{ t(detail.state) }}
          </p>
        </div>
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-lucide-x"
          :aria-label="t('Close document')"
          @click="closeDetail"
        />
      </div>
      <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div
          v-for="card in [
            {
              label: 'Document total',
              amount: detail.amount,
              test: 'document-total',
            },
            {
              label: 'Applied payments',
              amount: detail.payment_total,
              test: 'document-payments',
            },
            {
              label: 'Credits',
              amount: detail.credit_total,
              test: 'document-credits',
            },
            {
              label: 'Remaining due',
              amount: detail.due,
              test: 'document-due',
            },
          ]"
          :key="card.test"
          class="rounded-xl border border-default bg-elevated/45 p-4"
        >
          <p class="text-xs text-muted">
            {{ t(card.label) }} · {{ detail.as_of }}
          </p>
          <p
            :data-testid="card.test"
            class="mt-1 break-all text-lg font-bold tabular-nums"
          >
            {{ money(card.amount) }}
          </p>
        </div>
      </div>
      <p class="mt-3 text-sm text-muted">
        {{ t('Due date:') }}
        {{
          detail.kind === 'opening'
            ? t('Unknown legacy aging')
            : detail.due_date
        }}
        {{ t('· Reference:') }} {{ detail.reference || '—' }}.
        {{ detail.description }}
      </p>
      <div v-if="detail.items?.length" class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[550px] text-start text-sm">
          <thead class="border-b border-default text-xs text-muted">
            <tr>
              <th class="p-2">{{ t('Item') }}</th>
              <th class="p-2">{{ t('Qty') }}</th>
              <th class="p-2">{{ t('Rate') }}</th>
              <th class="p-2">{{ t('Discount') }}</th>
              <th class="p-2">{{ t('Amount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(item, i) in detail.items"
              :key="i"
              class="border-b border-default"
            >
              <td class="p-2">{{ item.description }}</td>
              <td class="p-2">{{ quantity(item.quantity) }}</td>
              <td class="p-2">{{ quantity(item.unit_price) }}</td>
              <td class="p-2">{{ quantity(item.discount) }}</td>
              <td class="p-2 whitespace-nowrap">{{ money(item.amount) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <template v-if="detail.kind !== 'opening' && detail.status === 'draft'">
          <UButton v-if="canDraft" variant="outline" @click="begin(detail)">{{
            t('Edit draft')
          }}</UButton><UButton
            v-if="canPost"
            :loading="saving"
            @click="postDraft('post')"
            >{{ t('Post document') }}</UButton
          ><UButton
            v-if="canDraft"
            color="neutral"
            variant="ghost"
            :disabled="saving"
            @click="postDraft('void')"
            >{{ t('Void draft') }}</UButton
          >
        </template>
        <template v-if="detail.status === 'posted'">
          <UButton
            v-if="
              canCorrect &&
              detail.kind !== 'opening' &&
              detail.reversed_on === null
            "
            variant="outline"
            @click="correct('credit')"
            >{{ t('Credit note') }}</UButton
          >
          <UButton
            v-if="
              canCorrect &&
              detail.kind !== 'opening' &&
              detail.reversed_on === null
            "
            color="neutral"
            variant="outline"
            @click="correct('reverse')"
            >{{ t('Reverse document') }}</UButton
          >
          <template
            v-if="
              canExport && (detail.kind === 'invoice' || detail.kind === 'bill')
            "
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
              >{{
                detail.kind === 'bill' ? t('Print bill') : t('Print invoice')
              }}</UButton
            ></template
          >
        </template>
      </div>
      <form
        v-if="correction.action"
        class="mt-4 grid gap-3 rounded-xl border border-warning/40 p-4 sm:grid-cols-2"
        @submit.prevent="submitCorrection"
      >
        <h3 class="font-semibold sm:col-span-2">
          {{
            correction.action === 'credit'
              ? t('Issue credit note')
              : correction.action === 'reverse-credit'
                ? t('Reverse credit note')
                : t('Reverse document')
          }}
        </h3>
        <UFormField :label="t('Effective date')" name="correction_date" required
          ><UInput
            v-model="correction.date"
            type="date"
            required
            class="w-full" /></UFormField
        ><UFormField
          v-if="correction.action === 'credit'"
          :label="t('Credit amount (PKR)')"
          name="credit_amount"
          required
          ><UInput
            v-model="correction.amount"
            inputmode="decimal"
            required
            class="w-full" /></UFormField
        ><UFormField
          :label="t('Reason')"
          name="reason"
          required
          class="sm:col-span-2"
          ><UTextarea
            v-model="correction.reason"
            required
            maxlength="500"
            class="w-full"
        /></UFormField>
        <div class="flex gap-2">
          <UButton type="submit" :loading="saving">{{
            t('Post correction')
          }}</UButton><UButton
            type="button"
            variant="ghost"
            color="neutral"
            @click="correction.action = ''"
            >{{ t('Cancel') }}</UButton
          >
        </div>
      </form>
      <div class="mt-6 border-t border-default pt-4">
        <h3 class="font-semibold">{{ t('Settlement history') }}</h3>
        <p class="text-xs text-muted">
          {{
            t(
              'Payments and credits are separate. Dated reversals retain the original history.',
            )
          }}
        </p>
        <p v-if="!detail.settlements?.length" class="mt-2 text-sm text-muted">
          {{ t('No settlements recorded.') }}
        </p>
        <div
          v-for="entry in detail.settlements"
          :key="entry.kind + entry.id"
          class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default p-3 text-sm"
        >
          <div>
            <strong>{{ entry.number }} · {{ t(entry.kind) }}</strong>
            <p class="text-xs text-muted">
              {{ entry.date }} ·
              {{
                entry.effective
                  ? t('Effective at cutoff')
                  : t('Not effective at cutoff')
              }}{{
                entry.reversed_on
                  ? ' · ' + t('reversed') + ' ' + entry.reversed_on
                  : ''
              }}{{ entry.reason ? ' · ' + entry.reason : '' }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <span class="whitespace-nowrap tabular-nums">{{
              money(entry.amount)
            }}</span><UButton
              v-if="canCorrect && entry.kind === 'credit' && !entry.reversed_on"
              variant="ghost"
              color="neutral"
              size="xs"
              @click="correct('reverse-credit', entry.id)"
              >{{ t('Reverse credit') }}</UButton
            >
          </div>
        </div>
      </div>
    </UCard>
  </section>
</template>
