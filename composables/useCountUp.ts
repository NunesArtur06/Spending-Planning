import { ref, watch, onMounted, type Ref } from 'vue'

export function useCountUp(target: Ref<number> | (() => number), duration = 450) {
  const initial = typeof target === 'function' ? target() : target.value
  const display = ref<number>(initial)
  let rafId = 0

  const animateTo = (nextVal: number) => {
    if (typeof window === 'undefined') {
      display.value = nextVal
      return
    }
    if (rafId) cancelAnimationFrame(rafId)
    const startVal = display.value
    const diff = nextVal - startVal
    if (Math.abs(diff) < 0.005) {
      display.value = nextVal
      return
    }
    const startTime = performance.now()
    const step = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      display.value = startVal + diff * eased
      if (progress < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        display.value = nextVal
      }
    }
    rafId = requestAnimationFrame(step)
  }

  onMounted(() => {
    const val = typeof target === 'function' ? target() : target.value
    display.value = 0
    animateTo(val)
  })

  watch(
    typeof target === 'function' ? target : () => target.value,
    (val) => {
      animateTo(val)
    }
  )

  return display
}
