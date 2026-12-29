import { act, renderHook } from '@testing-library/react'
import { LS_KEYS } from '@repo/lib/modules/local-storage/local-storage.constants'
import { Address } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEip5792MaxBatchCalls } from './useEip5792MaxBatchCalls'

const mockState = {
  userAddress: '0xcA1452451d642d7FAd097896337218B7E5f4A711' as Address,
  connector: undefined as { id?: string; name?: string } | undefined,
  isSafeApp: false,
}

vi.mock('@repo/lib/modules/web3/UserAccountProvider', () => ({
  useUserAccount: () => ({
    userAddress: mockState.userAddress,
    connector: mockState.connector,
  }),
}))

vi.mock('@repo/lib/modules/web3/safe.hooks', () => ({
  useIsSafeApp: () => mockState.isSafeApp,
}))

describe('useEip5792MaxBatchCalls', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockState.userAddress = '0xcA1452451d642d7FAd097896337218B7E5f4A711' as Address
    mockState.connector = undefined
    mockState.isSafeApp = false
  })

  it('returns 10 upfront for MetaMask with empty localStorage', () => {
    mockState.connector = { id: 'io.metamask', name: 'MetaMask' }

    const { result } = renderHook(() => useEip5792MaxBatchCalls())

    expect(result.current[0]).toBe(10)
  })

  it('returns undefined for non-MetaMask wallets until setMaxBatchCalls is called', () => {
    mockState.connector = { id: 'io.rabby', name: 'Rabby' }

    const { result } = renderHook(() => useEip5792MaxBatchCalls())
    expect(result.current[0]).toBeUndefined()

    act(() => {
      result.current[1](8)
    })

    expect(result.current[0]).toBe(8)
  })

  it('uses Math.min(defaultMax, storedMax) when MetaMask stores a smaller limit', () => {
    mockState.connector = { id: 'io.metamask', name: 'MetaMask' }

    const { result } = renderHook(() => useEip5792MaxBatchCalls())
    expect(result.current[0]).toBe(10)

    act(() => {
      result.current[1](6)
    })

    expect(result.current[0]).toBe(6)
  })

  it('returns undefined when isSafeApp is true even if connector looks like MetaMask', () => {
    mockState.connector = { id: 'io.metamask', name: 'MetaMask' }
    mockState.isSafeApp = true

    const { result } = renderHook(() => useEip5792MaxBatchCalls())
    expect(result.current[0]).toBeUndefined()
  })

  it('scopes stored limits per account and connector ID', () => {
    mockState.connector = { id: 'io.rabby', name: 'Rabby' }

    const { result, rerender } = renderHook(() => useEip5792MaxBatchCalls())
    act(() => {
      result.current[1](5)
    })

    expect(result.current[0]).toBe(5)

    // Verify key includes both lowercased address and connector id
    const storedKey = `${LS_KEYS.Eip5792.MaxBatchCalls}.${mockState.userAddress.toLowerCase()}.io.rabby`
    expect(window.localStorage.getItem(storedKey)).toBeTruthy()

    // Different connector starts fresh
    mockState.connector = { id: 'coinbaseWalletSDK', name: 'Coinbase Wallet' }
    rerender()
    expect(result.current[0]).toBeUndefined()

    // Different account on Rabby starts fresh
    mockState.connector = { id: 'io.rabby', name: 'Rabby' }
    mockState.userAddress = '0x2222222222222222222222222222222222222222' as Address
    rerender()
    expect(result.current[0]).toBeUndefined()
  })

  it('expires stored limits after 7 days and supports resetMaxBatchCalls', () => {
    mockState.connector = { id: 'io.rabby', name: 'Rabby' }
    const storedKey = `${LS_KEYS.Eip5792.MaxBatchCalls}.${mockState.userAddress.toLowerCase()}.io.rabby`
    const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000
    window.localStorage.setItem(storedKey, JSON.stringify({ maxCalls: 5, updatedAt: eightDaysAgo }))

    const { result } = renderHook(() => useEip5792MaxBatchCalls())
    expect(result.current[0]).toBeUndefined()

    act(() => {
      result.current[1](4)
    })

    expect(result.current[0]).toBe(4)

    act(() => {
      result.current[2]()
    })

    expect(result.current[0]).toBeUndefined()
  })

  it('ignores malformed localStorage payloads missing numeric updatedAt or maxCalls', () => {
    mockState.connector = { id: 'io.rabby', name: 'Rabby' }
    const storedKey = `${LS_KEYS.Eip5792.MaxBatchCalls}.${mockState.userAddress.toLowerCase()}.io.rabby`

    window.localStorage.setItem(storedKey, JSON.stringify({ maxCalls: 3 }))
    const { result: missingUpdatedAt } = renderHook(() => useEip5792MaxBatchCalls())
    expect(missingUpdatedAt.current[0]).toBeUndefined()

    window.localStorage.setItem(
      storedKey,
      JSON.stringify({ maxCalls: '3', updatedAt: Date.now() })
    )

    const { result: stringMaxCalls } = renderHook(() => useEip5792MaxBatchCalls())
    expect(stringMaxCalls.current[0]).toBeUndefined()

    window.localStorage.setItem(
      storedKey,
      JSON.stringify({ maxCalls: -2, updatedAt: Date.now() })
    )

    const { result: negativeMaxCalls } = renderHook(() => useEip5792MaxBatchCalls())
    expect(negativeMaxCalls.current[0]).toBeUndefined()
  })
})
