<script setup lang="ts">
import { en, et, ru } from '@nuxt/ui/locale'
import { language, restoreLanguage } from '~/utils/copy'

const locales = { en, et, ru }

restoreLanguage()

useHead(() => ({
  htmlAttrs: {
    lang: language.value,
  },
}))
</script>

<template>
  <UApp :locale="locales[language]">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>