<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    value: number
    duration?: number
  }>(),
  {
    duration: 450
  }
)

const { brl } = useCurrency()
const animated = useCountUp(() => props.value, props.duration)
</script>

<template>
  <span class="num money">{{ brl(animated) }}</span>
</template>
