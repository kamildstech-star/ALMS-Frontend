<script setup lang="ts">
import { en, ur } from '@nuxt/ui/locale'
const { language, direction, isUrdu } = useAlmsLocale()
useHead({ htmlAttrs: { lang: language, dir: direction } })
const route = useRoute()
const publicPage = computed(() => ['/sign-in', '/reset'].includes(route.path))
</script>

<template>
  <UApp :locale="isUrdu ? ur : en" :dir="direction">
    <NuxtRouteAnnouncer />
    <NuxtPage v-if="publicPage" />
    <WorkspaceShell v-else>
      <NuxtPage />
    </WorkspaceShell>
  </UApp>
</template>
