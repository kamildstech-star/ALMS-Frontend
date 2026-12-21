<script setup lang="ts">
import { navigation } from '~/utils/workspace'

const route = useRoute()
const section = computed(() =>
  navigation.find((item) => item.to === route.path && item.to !== '/'),
)
useSeoMeta({
  title: () =>
    (section.value ? section.value.label : 'Page not found') + ' | ALMS',
})
</script>

<template>
  <section class="space-y-6">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        {{ section?.group ?? 'Workspace' }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ section?.label ?? 'Page not found' }}
      </h1>
      <p v-if="section" class="mt-2 text-sm text-muted">
        {{ section.description }}
      </p>
    </div>
    <UCard class="bg-default">
      <div class="grid min-h-48 place-items-center px-4 text-center">
        <div>
          <UIcon
            :name="section?.icon ?? 'i-lucide-map-pin-off'"
            class="mx-auto mb-3 size-8 text-muted"
          />
          <p class="font-medium">
            {{
              section
                ? 'This section is not connected yet'
                : 'This address is not a workspace section'
            }}
          </p>
          <p v-if="section" class="mt-1 text-sm text-muted">
            No records can be added or changed from this view.
          </p>
          <UButton to="/" variant="soft" icon="i-lucide-arrow-left" class="mt-4"
            >Dashboard</UButton
          >
        </div>
      </div>
    </UCard>
  </section>
</template>
