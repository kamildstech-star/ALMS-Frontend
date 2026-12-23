<script setup lang="ts">
import { authError } from '~/composables/useWorkspaceAuth'
const { t } = useAlmsLocale()
const props = defineProps<{
  entity: 'parties' | 'accounts'
  label: string
  required?: boolean
  controls?: boolean
}>()
const selected = defineModel<string>({ required: true })
type Option = { id: number; name: string }
const options = ref<Option[]>([])
const current = ref<Option | null>(null)
const search = ref('')
const busy = ref(false)
const error = ref('')
const meta = ref({ current_page: 1, last_page: 1 })
const auth = useWorkspaceAuth()
let seq = 0
async function load(page = 1) {
  const token = ++seq
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({
      entity: props.entity,
      search: search.value,
      page: String(page),
      controls: props.controls ? '1' : '0',
    })
    const r = await auth.api<{ data: Option[]; meta: typeof meta.value }>(
      '/api/v1/report-options?' + query,
    )
    if (token === seq) {
      options.value = r.data
      meta.value = r.meta
    }
  } catch (cause) {
    if (token === seq) error.value = authError(cause, 'Could not load choices.')
  } finally {
    if (token === seq) busy.value = false
  }
}
watch(selected, (value) => {
  current.value =
    options.value.find((o) => String(o.id) === value) ??
    (current.value && String(current.value.id) === value ? current.value : null)
})
const list = computed(() =>
  current.value && !options.value.some((o) => o.id === current.value?.id)
    ? [current.value, ...options.value]
    : options.value,
)
onMounted(() => load())
</script>
<template>
  <div class="min-w-0 space-y-1">
    <label
      class="block text-xs font-medium text-muted"
      :for="'report-search-' + entity"
      >{{ t('Search') }} {{ t(label.toLowerCase()) }}</label
    >
    <div class="flex gap-1">
      <UInput
        :id="'report-search-' + entity"
        v-model="search"
        :placeholder="t('Type a name')"
        class="min-w-0 flex-1"
        @keydown.enter.prevent="load()"
      /><UButton
        type="button"
        size="sm"
        variant="outline"
        color="neutral"
        :loading="busy"
        @click="load()"
        >{{ t('Find') }}</UButton
      >
    </div>
    <label class="block text-sm font-medium" :for="'report-select-' + entity">{{
      t(label)
    }}</label>
    <select
      :id="'report-select-' + entity"
      v-model="selected"
      :required="required"
      class="w-full rounded-md border border-default bg-default px-2 py-2 text-sm"
    >
      <option value="">
        {{ required ? t('Select a record') : t('All records') }}
      </option>
      <option v-for="o in list" :key="o.id" :value="String(o.id)">
        {{ o.name }}
      </option>
    </select>
    <p v-if="error" role="alert" class="text-xs text-error">{{ t(error) }}</p>
    <div v-if="meta.last_page > 1" class="flex items-center gap-2 text-xs">
      <UButton
        type="button"
        size="xs"
        variant="ghost"
        :disabled="busy || meta.current_page <= 1"
        @click="load(meta.current_page - 1)"
        >{{ t('Prev') }}</UButton><span
        >{{ meta.current_page }} / {{ meta.last_page }}</span
      ><UButton
        type="button"
        size="xs"
        variant="ghost"
        :disabled="busy || meta.current_page >= meta.last_page"
        @click="load(meta.current_page + 1)"
        >{{ t('Next') }}</UButton
      >
    </div>
  </div>
</template>
