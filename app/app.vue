<script setup lang="ts">
const route = useRoute()
const publicPage = computed(() => ['/sign-in', '/reset'].includes(route.path))
</script>

<template>
  <UApp>
    <NuxtRouteAnnouncer />
    <NuxtPage v-if="publicPage" />
    <WorkspaceShell v-else>
      <NuxtPage />
    </WorkspaceShell>
  </UApp>
</template>
