<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { copy, localizeError } from '~/utils/copy'

const auth = useAuthStore()
auth.error = ''

const email = ref('')
const password = ref('')
const { isMock } = useApi()

async function submit(event: Event) {
  if (!(event.currentTarget as HTMLFormElement).checkValidity()) {
    auth.error = copy.registerInvalid
    return
  }

  await auth.register(email.value, password.value)
}
</script>

<template>
  <div class="flex h-full items-center justify-center overflow-y-auto p-4">
    <div class="w-full max-w-md rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-7 shadow-sm">
      <div class="mb-6 flex size-11 items-center justify-center rounded-xl bg-[var(--ui-primary)] text-white">
        <UIcon name="i-lucide-user-round-plus" class="text-2xl" />
      </div>

      <h1 class="text-2xl">{{ copy.registerTitle }}</h1>
      <p class="mt-2 text-sm text-[var(--ui-text-muted)]">{{ copy.registerSubtitle }}</p>

      <form novalidate class="mt-7 space-y-4" @submit.prevent="submit">
        <label class="block text-sm font-medium">
          {{ copy.email }}
          <input v-model="email" class="app-input mt-2" type="email" autocomplete="email" required />
        </label>

        <label class="block text-sm font-medium">
          {{ copy.password }}
          <input v-model="password" class="app-input mt-2" type="password" autocomplete="new-password" minlength="1" required />
        </label>

        <p v-if="auth.error" role="alert" class="text-sm text-red-600">
          {{ localizeError(auth.error) }}
        </p>

        <UButton type="submit" block size="lg" :loading="auth.busy">
          {{ copy.register }}
        </UButton>
      </form>

      <p class="mt-6 text-center text-sm text-[var(--ui-text-muted)]">
        {{ copy.hasAccount }}
        <NuxtLink to="/login" class="font-semibold text-[var(--ui-primary)] hover:underline">
          {{ copy.login }}
        </NuxtLink>
      </p>

      <p v-if="isMock" class="mt-5 text-xs text-[var(--ui-text-dimmed)]">
        {{ copy.mockNotice }}
      </p>
    </div>
  </div>
</template>