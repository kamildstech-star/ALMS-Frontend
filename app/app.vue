<script setup lang="ts">
const { status, data, refresh } = useFetch<{ data: { status: string } }>(
  '/api/v1/health',
  { server: false, retry: 0 },
)
const statusMessage = computed(() => {
  if (status.value === 'pending') return 'Checking API and database…'
  if (data.value?.data.status === 'ready') return 'API and database are ready.'
  return 'API or database unavailable.'
})
</script>

<template>
  <UApp>
    <main class="min-h-screen bg-elevated/40 px-5 py-14 sm:py-24">
      <section class="mx-auto max-w-xl space-y-6">
        <div class="flex items-center justify-between">
          <UIcon name="i-lucide-book-open-check" class="size-8 text-primary" />
          <UColorModeButton />
        </div>
        <h1 class="text-3xl font-semibold tracking-tight">
          Accounts &amp; Ledger Management
        </h1>
        <UCard>
          <p class="mb-3 font-medium">System readiness</p>
          <p class="text-muted" role="status">{{ statusMessage }}</p>
          <UButton
            class="mt-4"
            variant="soft"
            :loading="status === 'pending'"
            @click="refresh()"
          >
            Check again
          </UButton>
        </UCard>
      </section>
    </main>
  </UApp>
</template>
