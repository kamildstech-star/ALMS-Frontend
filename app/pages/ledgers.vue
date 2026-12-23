<script setup lang="ts">
const { t } = useAlmsLocale()
const entity = ref<'parties' | 'accounts'>('parties')
useSeoMeta({ title: () => t('Ledgers | ALMS') })
</script>
<template>
  <section class="space-y-5">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        {{ t('Accounting') }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">{{ t('Ledgers') }}</h1>
      <p class="mt-2 text-sm text-muted">
        {{
          t('Choose a party or cash/bank account to review dated statements.')
        }}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <UButton
        :variant="entity === 'parties' ? 'solid' : 'outline'"
        @click="entity = 'parties'"
        >{{ t('Party ledgers') }}</UButton><UButton
        :variant="entity === 'accounts' ? 'solid' : 'outline'"
        @click="entity = 'accounts'"
        >{{ t('Cash & bank ledgers') }}</UButton
      >
    </div>
    <DirectoryWorkspace :key="entity" :entity="entity" />
  </section>
</template>
