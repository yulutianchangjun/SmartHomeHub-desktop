import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { api, type OperationLogQuery } from '@/services/api'
import { friendlyError, isUnauthorized } from '@/services/http'
import type { OperationLog } from '@/types/contracts'
import { useAuthStore } from './auth'

export const useOperationsStore = defineStore('operations', () => {
  const auth = useAuthStore()
  const logs = ref<OperationLog[]>([])
  const total = ref(0)
  const page = ref(1)
  const size = ref(20)
  const totalPages = ref(0)
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)
  let seq = 0

  watch(
    () => auth.sessionKey,
    () => reset(),
  )

  function reset() {
    seq++
    logs.value = []
    total.value = 0
    page.value = 1
    totalPages.value = 0
    loading.value = false
    loaded.value = false
    error.value = null
  }

  async function load(query: OperationLogQuery = {}): Promise<void> {
    if (!auth.isAuthenticated) return
    const current = ++seq
    loading.value = true
    error.value = null
    try {
      const result = await api.getOperationLogs({ page: page.value, size: size.value, ...query })
      if (current !== seq) return
      logs.value = result.items
      total.value = result.total
      totalPages.value = result.totalPages
      if (result.page > 0) page.value = result.page
      if (result.size > 0) size.value = result.size
      loaded.value = true
      loading.value = false
    } catch (caught) {
      if (current !== seq) return
      loading.value = false
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      error.value = friendlyError(caught)
    }
  }

  return { logs, total, page, size, totalPages, loading, loaded, error, load, reset }
})
