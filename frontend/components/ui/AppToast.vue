<script setup lang="ts">
import { X, AlertCircle, CheckCircle2 } from 'lucide-vue-next'

const ui = useUiStore()
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0 translate-y-3"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-3"
  >
    <div
      v-if="ui.toast"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[500] bg-[var(--color-paper)] border border-[var(--color-hairline)] rounded-[18px] px-4 py-2.5 flex flex-wrap items-center gap-3 max-w-[92vw]"
      style="box-shadow: var(--shadow-subtle)"
      role="status"
      aria-live="polite"
    >
      <component
        :is="ui.toast.tone === 'danger' ? AlertCircle : CheckCircle2"
        :size="16"
        :stroke-width="1.75"
        :class="ui.toast.tone === 'danger' ? 'text-[var(--color-ember)]' : 'text-[var(--color-ink)]'"
      />
      <span class="text-[13px] font-medium text-[var(--color-ink)]">{{ ui.toast.message }}</span>
      <button
        v-if="ui.toast.action"
        class="btn btn-primary btn-sm"
        @click="ui.toast.action.fn(); ui.dismiss()"
      >
        {{ ui.toast.action.label }}
      </button>
      <button
        class="btn btn-ghost btn-sm !px-2"
        aria-label="Fechar notificação"
        @click="ui.dismiss()"
      >
        <X :size="14" :stroke-width="1.75" />
      </button>
    </div>
  </Transition>
</template>
