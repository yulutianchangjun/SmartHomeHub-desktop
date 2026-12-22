import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

export type ThemePreference = 'auto' | 'light' | 'dark'
const STORAGE_KEY = 'smarthomehub.theme'

function readStored(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'auto') return value
  } catch {
    // Storage can be unavailable in a hardened WebView; auto remains safe.
  }
  return 'auto'
}

export const useAppearanceStore = defineStore('appearance', () => {
  const preference = ref<ThemePreference>(readStored())
  const systemDark = ref(false)
  const query =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null
  systemDark.value = query?.matches ?? false
  query?.addEventListener?.('change', (event) => {
    systemDark.value = event.matches
  })

  const isDark = computed(
    () => preference.value === 'dark' || (preference.value === 'auto' && systemDark.value),
  )

  function setPreference(value: ThemePreference) {
    preference.value = value
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // Persisted preference is optional.
    }
  }

  return { preference, systemDark, isDark, setPreference }
})
