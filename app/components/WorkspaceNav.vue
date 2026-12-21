<script setup lang="ts">
import { navigation } from '~/utils/workspace'
defineProps<{ collapsed?: boolean }>()
defineEmits<{ navigate: [] }>()
const route = useRoute()
const auth = useWorkspaceAuth()
const visible = computed(() =>
  navigation.filter((item) => item.to !== '/users' || auth.can('users.manage')),
)
const groups = [...new Set(navigation.map((item) => item.group))]
</script>

<template>
  <nav class="space-y-5" aria-label="Workspace">
    <section v-for="group in groups" :key="group">
      <h2
        v-if="!collapsed"
        class="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-muted"
      >
        {{ group }}
      </h2>
      <ul class="space-y-0.5">
        <li
          v-for="item in visible.filter((entry) => entry.group === group)"
          :key="item.to"
        >
          <NuxtLink
            :to="item.to"
            :aria-label="item.label"
            :title="collapsed ? item.label : undefined"
            :aria-current="route.path === item.to ? 'page' : undefined"
            class="flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-muted hover:bg-elevated hover:text-default focus-visible:outline-2 focus-visible:outline-primary"
            :class="[
              route.path === item.to && '!bg-primary/10 !text-primary',
              collapsed && 'justify-center px-0',
            ]"
            @click="$emit('navigate')"
          >
            <UIcon :name="item.icon" class="size-4 shrink-0" />
            <span v-if="!collapsed">{{ item.label }}</span>
          </NuxtLink>
        </li>
      </ul>
    </section>
  </nav>
</template>
