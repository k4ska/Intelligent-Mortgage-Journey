<script setup lang="ts">
import { useAdvisorStore } from '~/stores/advisor'
import { useAuthStore } from '~/stores/auth'
import { useInboxStore } from '~/stores/inbox'
import { copy, formatUnreadCount, language, setLanguage } from '~/utils/copy'

const auth = useAuthStore()
const inbox = useInboxStore()
const advisor = useAdvisorStore()

const selectedLanguage = computed({
  get: () => language.value,
  set: setLanguage,
})

const confirmingStartOver = ref(false)
const startingOver = ref(false)

async function startOver() {
  startingOver.value = true
  const done = await advisor.startOver()
  startingOver.value = false
  confirmingStartOver.value = false

  if (!done) {
    useToast().add({
      title: copy.startOverError,
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
    return
  }

  await navigateTo('/')
}

watch(() => auth.isAuthenticated, (authenticated) => {
  if (authenticated) void inbox.load()
}, { immediate: true })
</script>

<template>
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--ui-bg-muted)]">
    <header class="shrink-0 border-b border-[var(--ui-border)] bg-[var(--ui-bg)]">
      <div class="mx-auto flex min-h-16 w-full max-w-[1800px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:h-16 sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-0 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6">
        <NuxtLink to="/" class="flex min-w-0 items-center gap-2.5">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ui-primary)]">
            <UIcon name="i-lucide-house" class="text-lg text-white" />
          </span>
          <span class="hidden truncate font-semibold lg:block">{{ copy.appName }}</span>
        </NuxtLink>

        <nav
          v-if="auth.isAuthenticated"
          :aria-label="copy.appName"
          class="order-last flex w-full items-center justify-center gap-1 rounded-xl bg-[var(--ui-bg-muted)] p-1 sm:order-none sm:w-auto lg:col-start-2 lg:justify-self-center"
        >
          <NuxtLink to="/" class="app-nav-link" active-class="app-nav-link-active" exact-active-class="app-nav-link-active">
            <UIcon name="i-lucide-messages-square" />{{ copy.chatTab }}
          </NuxtLink>

          <NuxtLink to="/inbox" class="app-nav-link" active-class="app-nav-link-active">
            <UIcon name="i-lucide-mail" />{{ copy.inboxTab }}
            <span v-if="inbox.unreadCount" class="rounded-full bg-[var(--ui-primary)] px-1.5 text-xs font-semibold text-white">
              <span aria-hidden="true">{{ inbox.unreadCount }}</span>
              <span class="sr-only">{{ formatUnreadCount(inbox.unreadCount) }}</span>
            </span>
          </NuxtLink>
        </nav>

        <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 lg:col-start-3 lg:ml-0 lg:justify-self-end">
          <select
            v-model="selectedLanguage"
            :aria-label="copy.languageLabel"
            :title="copy.languageLabel"
            class="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-2 py-1 text-sm font-medium text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-[var(--ui-primary)]"
          >
            <option value="en" lang="en">EN</option>
            <option value="et" lang="et">ET</option>
            <option value="ru" lang="ru">RU</option>
          </select>

          <ChatHistoryMenu v-if="auth.isAuthenticated" />

          <UColorModeButton :aria-label="copy.theme" />

          <UDropdownMenu
            v-if="auth.isAuthenticated"
            :items="[
              [{ label: auth.user?.email || '', disabled: true }],
              [{ label: copy.startOver, icon: 'i-lucide-rotate-ccw', onSelect: () => { confirmingStartOver = true } }],
              [{ label: copy.logout, icon: 'i-lucide-log-out', onSelect: () => auth.logout() }],
            ]"
          >
            <UButton
              color="neutral"
              variant="ghost"
              trailing-icon="i-lucide-chevron-down"
              :aria-label="auth.user?.email || copy.logout"
            >
              <UIcon name="i-lucide-circle-user-round" class="text-xl" />
              <span class="hidden max-w-36 truncate xl:inline">{{ auth.user?.email }}</span>
            </UButton>
          </UDropdownMenu>
        </div>
      </div>
    </header>

    <main class="min-h-0 flex-1">
      <slot />
    </main>

    <UModal
      v-model:open="confirmingStartOver"
      :title="copy.startOverTitle"
      :description="copy.startOverBody"
      :dismissible="!startingOver"
      :close="false"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :label="copy.startOverCancel"
            :disabled="startingOver"
            @click="confirmingStartOver = false"
          />
          <UButton
            color="error"
            icon="i-lucide-rotate-ccw"
            :label="copy.startOverConfirm"
            :loading="startingOver"
            @click="startOver"
          />
        </div>
      </template>
    </UModal>

    <footer class="shrink-0 border-t border-[var(--ui-border)] bg-[var(--ui-bg)] px-2 py-2 text-center text-xs text-[var(--ui-text-dimmed)]">
      {{ copy.prototype }}
    </footer>
  </div>
</template>