<script setup lang="ts">
import { authError, type WorkspaceMember } from '~/composables/useWorkspaceAuth'
const auth = useWorkspaceAuth()
const allowed = computed(() => auth.can('users.manage'))
const owner = computed(
  () => auth.session.value?.roles.includes('owner') ?? false,
)
const roles = computed(() =>
  owner.value
    ? ['admin', 'accountant', 'staff', 'viewer']
    : ['accountant', 'staff', 'viewer'],
)
const page = ref(1)
const rows = ref<WorkspaceMember[]>([])
const lastPage = ref(1)
const error = ref('')
const notice = ref('')
const loading = ref(false)
const saving = ref(false)
const form = reactive({ name: '', email: '', password: '', role: 'viewer' })
const roleSelection = reactive<Record<number, string>>({})
useSeoMeta({ title: 'Users | ALMS' })
async function load() {
  if (!allowed.value) return
  loading.value = true
  error.value = ''
  try {
    const r = await auth.api<{
      data: WorkspaceMember[]
      meta: { last_page: number }
    }>('/api/v1/users?page=' + page.value)
    rows.value = r.data
    lastPage.value = r.meta.last_page
    for (const member of r.data)
      roleSelection[member.id] = member.roles[0] ?? 'viewer'
  } catch (cause) {
    rows.value = []
    error.value = authError(cause, 'Could not read workspace users.')
  } finally {
    loading.value = false
  }
}
async function add() {
  if (!allowed.value || saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await auth.mutate('/api/v1/users', 'POST', { ...form })
    Object.assign(form, { name: '', email: '', role: 'viewer' })
    notice.value = 'Workspace member created.'
    await load()
  } catch (cause) {
    error.value = authError(cause, 'Could not create the workspace member.')
  } finally {
    form.password = ''
    saving.value = false
  }
}
function canChange(member: WorkspaceMember) {
  return (
    member.id !== auth.session.value?.user.id &&
    !member.roles.includes('owner') &&
    (owner.value || !member.roles.includes('admin'))
  )
}
async function saveRole(member: WorkspaceMember) {
  if (!canChange(member) || saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await auth.mutate('/api/v1/users/' + member.id + '/role', 'PATCH', {
      role: roleSelection[member.id],
    })
    notice.value = 'Role updated.'
    await load()
  } catch (cause) {
    error.value = authError(cause, 'Could not update the role.')
  } finally {
    saving.value = false
  }
}
function changePage(value: number) {
  if (loading.value || value < 1 || value > lastPage.value) return
  page.value = value
  return load()
}
onMounted(load)
</script>

<template>
  <section class="space-y-5">
    <div>
      <p
        class="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary"
      >
        Administration
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">Users and roles</h1>
      <p class="mt-2 text-sm text-muted">
        Access is scoped to the active company.
      </p>
    </div>
    <p v-if="!allowed" role="status" class="text-sm text-muted">
      You do not have permission to manage users.
    </p>
    <template v-else>
      <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
      <p v-if="notice" role="status" class="text-sm text-success">
        {{ notice }}
      </p>
      <UCard>
        <h2 class="mb-3 font-semibold">Add a workspace member</h2>
        <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="add">
          <UFormField name="name" label="Name" required
            ><UInput
              v-model="form.name"
              required
              maxlength="120"
              class="w-full"
          /></UFormField>
          <UFormField name="email" label="Email" required
            ><UInput
              v-model="form.email"
              required
              type="email"
              maxlength="254"
              class="w-full"
          /></UFormField>
          <UFormField
            name="password"
            label="Password"
            hint="12 characters or more"
            required
            ><UInput
              v-model="form.password"
              required
              type="password"
              autocomplete="new-password"
              minlength="12"
              maxlength="72"
              class="w-full"
          /></UFormField>
          <UFormField name="role" label="Role" required
            ><USelect v-model="form.role" :items="roles" class="w-full"
          /></UFormField>
          <div class="sm:col-span-2">
            <UButton type="submit" :loading="saving">Add member</UButton>
          </div>
        </form>
      </UCard>
      <UCard>
        <h2 class="mb-3 font-semibold">Workspace members</h2>
        <p v-if="loading" role="status" class="text-sm text-muted">
          Loading members…
        </p>
        <div v-else class="overflow-x-auto">
          <table class="w-full min-w-[480px] text-left text-sm">
            <thead class="border-b border-default text-muted">
              <tr>
                <th scope="col" class="p-2">Name</th>
                <th scope="col" class="p-2">Email</th>
                <th scope="col" class="p-2">Role</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr v-for="member in rows" :key="member.id">
                <td class="p-2">{{ member.name }}</td>
                <td class="p-2">{{ member.email }}</td>
                <td class="p-2">
                  <div v-if="canChange(member)" class="flex items-center gap-2">
                    <USelect
                      v-model="roleSelection[member.id]"
                      :items="roles"
                      :aria-label="'Role for ' + member.name"
                    />
                    <UButton
                      variant="outline"
                      size="sm"
                      :disabled="
                        saving || roleSelection[member.id] === member.roles[0]
                      "
                      @click="saveRole(member)"
                      >Save role</UButton
                    >
                  </div>
                  <UBadge v-else variant="soft">{{
                    member.roles.join(', ')
                  }}</UBadge>
                </td>
              </tr>
              <tr v-if="!rows.length">
                <td colspan="3" class="p-3 text-muted">
                  No members to display.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="lastPage > 1" class="mt-4 flex items-center gap-3 text-sm">
          <UButton
            variant="outline"
            :disabled="loading || page === 1"
            @click="changePage(page - 1)"
            >Previous</UButton
          >
          <span>Page {{ page }} of {{ lastPage }}</span>
          <UButton
            variant="outline"
            :disabled="loading || page === lastPage"
            @click="changePage(page + 1)"
            >Next</UButton
          >
        </div>
      </UCard>
    </template>
  </section>
</template>
