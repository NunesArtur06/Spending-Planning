<script setup lang="ts">
const activeTab = ref<'router' | 'rules'>('router')
</script>

<template>
  <div class="grid gap-4">
    <section class="card flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="caption">Automação Determinística</div>
        <h1 class="h2 mt-0.5">Roteador de Salário &amp; Motor de Regras</h1>
      </div>

      <!-- Abas Pill -->
      <div class="inline-flex p-1 rounded-[18px] bg-[var(--color-canvas)] border border-[var(--color-hairline)] gap-1">
        <button
          class="btn btn-sm"
          :class="activeTab === 'router' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'router'"
        >
          Roteador de Salário
        </button>
        <button
          class="btn btn-sm"
          :class="activeTab === 'rules' ? 'btn-primary' : 'btn-ghost'"
          @click="activeTab = 'rules'"
        >
          Motor de Regras SE -&gt; ENTÃO
        </button>
      </div>
    </section>

    <AutomationPaycheckRouterBuilder v-if="activeTab === 'router'" />
    <AutomationRuleEngineBuilder v-else />
  </div>
</template>
