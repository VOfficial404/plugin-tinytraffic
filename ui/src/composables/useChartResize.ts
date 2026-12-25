import { ref, watch } from 'vue'

export function useChartResize() {
  const container = ref<HTMLElement | null>(null)
  const width = ref(0)
  watch(
    container,
    (element, _, onCleanup) => {
      width.value = element?.clientWidth ?? 0
      if (!element || typeof ResizeObserver === 'undefined') return

      const observer = new ResizeObserver(([entry]) => {
        if (entry && container.value === element) width.value = entry.contentRect.width
      })
      observer.observe(element)
      onCleanup(() => observer.disconnect())
    },
    { flush: 'post' },
  )
  return { container, width }
}
