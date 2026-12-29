'use client'

import { LS_KEYS } from '@repo/lib/modules/local-storage/local-storage.constants'
import { useIsSafeApp } from '@repo/lib/modules/web3/safe.hooks'
import { useUserAccount } from '@repo/lib/modules/web3/UserAccountProvider'
import { useCallback, useState } from 'react'
import { useLocalStorage } from 'usehooks-ts'
import { getDefaultMaxBatchCalls } from './eip5792.batching'

const MAX_BATCH_CALLS_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

type StoredBatchLimit = {
  maxCalls: number
  updatedAt: number
}

/**
 * Returns the effective EIP-5792 max calls per batch for the connected account + wallet.
 * Applies known upfront wallet limits (e.g. MetaMask's 10-call cap) and remembers reduced
 * limits per account/connector after a wallet refuses a bundle with 5740 (7-day TTL).
 */
export function useEip5792MaxBatchCalls() {
  const { userAddress, connector } = useUserAccount()
  const isSafeApp = useIsSafeApp()
  const [mountedAt] = useState(() => Date.now())
  const key = `${LS_KEYS.Eip5792.MaxBatchCalls}.${(userAddress || 'disconnected').toLowerCase()}.${(connector?.id || 'unknown').toLowerCase()}`

  const [stored, setStored] = useLocalStorage<StoredBatchLimit | null>(key, null, {
    initializeWithValue: false,
  })

  const defaultMax = getDefaultMaxBatchCalls(connector, isSafeApp)
  const hasValidUpdatedAt =
    typeof stored?.updatedAt === 'number' && Number.isFinite(stored.updatedAt)

  const isExpired = hasValidUpdatedAt
    ? mountedAt - stored.updatedAt > MAX_BATCH_CALLS_TTL_MS
    : true

  const hasValidMaxCalls =
    typeof stored?.maxCalls === 'number' &&
    Number.isFinite(stored.maxCalls) &&
    stored.maxCalls > 0

  const storedMax = !isExpired && hasValidMaxCalls ? stored.maxCalls : undefined

  const maxBatchCalls = isSafeApp
    ? undefined
    : defaultMax !== undefined && storedMax !== undefined
      ? Math.min(defaultMax, storedMax)
      : (storedMax ?? defaultMax)

  const setMaxBatchCalls = useCallback(
    (maxCalls: number) => {
      setStored({ maxCalls, updatedAt: Date.now() })
    },
    [setStored]
  )

  const resetMaxBatchCalls = useCallback(() => {
    setStored(null)
  }, [setStored])

  return [maxBatchCalls, setMaxBatchCalls, resetMaxBatchCalls] as const
}
