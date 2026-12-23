<script setup lang="ts">
import { navigation } from '~/utils/workspace'
import { authError } from '~/composables/useWorkspaceAuth'
const { t, isUrdu } = useAlmsLocale()

const route = useRoute()
const auth = useWorkspaceAuth()
const actionError = ref('')
const busy = ref(false)
async function changeCompany(id: string | number) {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await auth.selectCompany(Number(id))
    await navigateTo('/')
  } catch (error) {
    actionError.value = authError(error, 'Could not switch the workspace.')
  } finally {
    busy.value = false
  }
}
async function signOut() {
  busy.value = true
  actionError.value = ''
  try {
    await auth.logout()
  } catch (error) {
    actionError.value = authError(error, 'Could not sign out. Try again.')
  } finally {
    busy.value = false
  }
}
const compact = ref(false)
const drawer = ref(false)
const search = ref(false)
const query = ref('')
const current = computed(() =>
  navigation.find((item) => item.to === route.path),
)
const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  return navigation.filter(
    (item) =>
      (item.label.toLowerCase().includes(term) ||
        t(item.label).toLowerCase().includes(term)) &&
      (item.to !== '/users' || auth.can('users.manage')),
  )
})
watch(search, (isOpen) => {
  if (!isOpen) query.value = ''
})
watch(
  () => route.path,
  () => {
    search.value = false
    drawer.value = false
  },
)
</script>

<template>
  <div class="min-h-screen bg-elevated/45 print:bg-white">
    <a
      href="#workspace-content"
      class="sr-only z-50 rounded-lg bg-default px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:start-2"
      >{{ t('Skip to content') }}</a
    >
    <aside
      class="fixed inset-y-0 start-0 z-20 hidden flex-col border-e border-default bg-default px-3 py-4 lg:flex print:hidden"
      :class="compact ? 'w-[72px]' : 'w-[240px]'"
    >
      <NuxtLink
        to="/"
        :aria-label="t('ALMS dashboard')"
        class="mb-7 flex items-center gap-3 rounded-lg p-2 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span
          class="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-inverted"
        >
          <UIcon name="i-lucide-book-open-check" class="size-[19px]" />
        </span>
        <span v-if="!compact"
          ><strong class="block text-sm tracking-tight">ALMS</strong
          ><span class="block text-xs text-muted">{{
            auth.session.value?.company.display_name ?? t('Accounts workspace')
          }}</span></span
        >
      </NuxtLink>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <WorkspaceNav :collapsed="compact" />
      </div>
      <div
        v-if="!compact"
        class="mt-4 flex items-center gap-2 border-t border-default px-2 pt-4 text-xs text-muted"
      >
        <UIcon name="i-lucide-building-2" class="size-4" />
        {{ t('Single-company workspace') }}
      </div>
    </aside>
    <div
      :class="compact ? 'lg:ps-[72px]' : 'lg:ps-[240px]'"
      class="min-w-0 print:ps-0"
    >
      <header
        class="sticky top-0 z-10 flex h-16 items-center justify-between gap-3 border-b border-default bg-default px-4 sm:px-7 print:hidden"
      >
        <div class="flex min-w-0 items-center gap-2">
          <USlideover
            v-model:open="drawer"
            :side="isUrdu ? 'right' : 'left'"
            :title="t('Workspace navigation')"
            :description="t('Browse ALMS sections.')"
          >
            <UButton
              class="lg:hidden"
              variant="ghost"
              color="neutral"
              icon="i-lucide-menu"
              :aria-label="t('Open navigation')"
            />
            <template #body
              ><WorkspaceNav @navigate="drawer = false"
            /></template>
          </USlideover>
          <UButton
            class="hidden lg:inline-flex"
            variant="ghost"
            color="neutral"
            icon="i-lucide-panel-left"
            :aria-label="compact ? t('Expand sidebar') : t('Collapse sidebar')"
            :aria-pressed="compact"
            @click="compact = !compact"
          />
          <span class="hidden text-sm text-muted sm:inline">{{
            t('Workspace')
          }}</span>
          <UIcon
            name="i-lucide-chevron-right"
            class="hidden size-3.5 text-muted sm:block rtl:rotate-180"
          />
          <span class="truncate text-sm font-semibold">{{
            t(current?.label ?? 'Workspace')
          }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          <UModal
            v-model:open="search"
            :title="t('Find a section')"
            :description="t('Search workspace pages.')"
          >
            <UButton
              variant="ghost"
              color="neutral"
              icon="i-lucide-search"
              :aria-label="t('Search workspace')"
              ><span class="hidden sm:inline">{{
                t('Find a section')
              }}</span></UButton
            >
            <template #body>
              <UInput
                v-model="query"
                type="search"
                icon="i-lucide-search"
                :placeholder="t('Try Invoices or Reports')"
                :aria-label="t('Search sections')"
                class="w-full"
                autofocus
              />
              <ul class="mt-3 max-h-72 space-y-1 overflow-auto">
                <li v-for="item in matches" :key="item.to">
                  <NuxtLink
                    :to="item.to"
                    class="flex rounded-md px-3 py-2 text-sm hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary"
                    @click="search = false"
                    >{{ t(item.label) }}</NuxtLink
                  >
                </li>
              </ul>
              <p
                v-if="!matches.length"
                class="mt-4 text-sm text-muted"
                role="status"
              >
                {{ t('No sections match your search.') }}
              </p>
            </template>
          </UModal>
          <LanguageToggle />
          <UColorModeButton />
          <UDropdownMenu
            :items="[
              [
                {
                  label: t('Workspace settings'),
                  icon: 'i-lucide-settings',
                  to: '/settings',
                },
                {
                  label: t('Sign out'),
                  icon: 'i-lucide-log-out',
                  onSelect: signOut,
                  disabled: busy,
                },
              ],
            ]"
          >
            <UButton
              variant="soft"
              color="neutral"
              icon="i-lucide-user-round"
              :aria-label="t('Workspace menu')"
            />
          </UDropdownMenu>
        </div>
      </header>
      <main
        id="workspace-content"
        tabindex="-1"
        class="mx-auto max-w-[1600px] p-4 focus:outline-none sm:p-7 lg:p-9 print:p-0"
      >
        <div
          v-if="(auth.session.value?.companies.length ?? 0) > 1"
          class="mb-4 max-w-xs print:hidden"
        >
          <UFormField :label="t('Active company')" name="active_company">
            <USelect
              :model-value="auth.session.value?.company.id"
              :items="
                auth.session.value?.companies.map((company) => ({
                  label: company.display_name,
                  value: company.id,
                }))
              "
              :disabled="busy"
              class="w-full"
              @update:model-value="changeCompany"
            />
          </UFormField>
        </div>
        <p v-if="actionError" role="alert" class="mb-4 text-sm text-error">
          {{ t(actionError) }}
        </p>
        <slot />
      </main>
    </div>
  </div>
</template>
