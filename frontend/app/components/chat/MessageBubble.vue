<script setup lang="ts">
import type { ChatMessage } from '~/types/api'
import {
  copy,
  localizeChartTitle,
  localizeFixedAdvisorMessage,
  localizeSystemMessage,
} from '~/utils/copy'

const props = defineProps<{
  message: ChatMessage
  streaming?: boolean
}>()

const displayedText = computed(() => {
  const message = props.message

  if (message.role === 'system') {
    return localizeSystemMessage(message.text)
  }

  if (message.role === 'advisor') {
    return localizeFixedAdvisorMessage(message.text)
  }

  return message.text
})
</script>

<template>
  <div :class="['flex', message.role === 'user' ? 'justify-end' : 'justify-start']">
    <p
      v-if="message.role === 'system'"
      class="mx-auto max-w-[90%] rounded-lg bg-[var(--ui-bg-muted)] px-3 py-1.5 text-center text-xs leading-5 text-[var(--ui-text-muted)]"
      role="note"
    >
      {{ displayedText }}
    </p>

    <div :class="['max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap break-words', message.role === 'user' ? 'rounded-br-sm bg-[var(--ui-primary)] text-white' : 'rounded-bl-sm bg-[var(--ui-bg-muted)] text-[var(--ui-text)]']"
      v-else
    >
      <div>
        {{ displayedText || (streaming && message.role === 'advisor' ? '…' : '') }}
      </div>

      <ChatRateChart
        v-if="message.chart?.chartType === 'rate_payment'"
        :title="localizeChartTitle(message.chart.title)"
        :chart="message.chart.data"
      />

      <ChatCostChart
        v-else-if="message.chart?.chartType === 'cost_breakdown'"
        :title="localizeChartTitle(message.chart.title)"
        :chart="message.chart.data"
      />

      <span
        v-if="message.role === 'advisor' && message.corrected"
        class="mt-2 inline-flex items-center gap-1 rounded-md border border-[var(--ui-border)] px-2 py-0.5 text-xs text-[var(--ui-text-muted)]"
        :title="copy.correctedTooltip"
        :aria-label="`${copy.correctedLabel}. ${copy.correctedTooltip}`"
        role="note"
        tabindex="0"
      >
        <UIcon name="i-lucide-info" aria-hidden="true" />
        {{ copy.correctedLabel }}
      </span>
    </div>
  </div>
</template>