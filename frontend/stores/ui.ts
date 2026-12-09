import { defineStore } from 'pinia'

export interface ToastAction {
  label: string
  fn: () => void
}

export interface ToastState {
  id: number
  message: string
  tone: 'default' | 'danger'
  action?: ToastAction
}

export const useUiStore = defineStore('ui', () => {
  const toast = ref<ToastState | null>(null)
  const sidebarOpen = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null

  function show(
    message: string,
    options: { tone?: 'default' | 'danger'; action?: ToastAction; duration?: number } = {}
  ) {
    if (timer) clearTimeout(timer)
    toast.value = {
      id: Date.now(),
      message,
      tone: options.tone ?? 'default',
      action: options.action
    }
    const ms = options.duration ?? (options.action ? 8000 : 4000)
    timer = setTimeout(() => {
      toast.value = null
    }, ms)
  }

  function dismiss() {
    if (timer) clearTimeout(timer)
    toast.value = null
  }

  return {
    toast,
    sidebarOpen,
    show,
    dismiss
  }
})
