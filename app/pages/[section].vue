<script setup lang="ts">
import { navigation } from '~/utils/workspace'
const { t } = useAlmsLocale()

const route = useRoute()
const section = computed(() =>
  navigation.find((item) => item.to === route.path && item.to !== '/'),
)
useSeoMeta({
  title: () =>
    t(section.value ? section.value.label : 'Page not found') + ' | ALMS',
})
</script>

<template>
  <section class="space-y-6">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        {{ t(section?.group ?? 'Workspace') }}
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ t(section?.label ?? 'Page not found') }}
      </h1>
      <p v-if="section" class="mt-2 text-sm text-muted">
        {{ t(section.description) }}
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
                ? t('This section is not connected yet')
                : t('This address is not a workspace section')
            }}
          </p>
          <p v-if="section" class="mt-1 text-sm text-muted">
            {{ t('No records can be added or changed from this view.') }}
          </p>
          <UButton
            to="/"
            variant="soft"
            icon="i-lucide-arrow-left"
            class="mt-4"
            >{{ t('Dashboard') }}</UButton
          >
        </div>
      </div>
    </UCard>
  </section>
</template>
