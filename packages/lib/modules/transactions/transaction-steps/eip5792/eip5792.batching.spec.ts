import { describe, expect, it } from 'vitest'
import {
  BUNDLE_TOO_LARGE_CODE,
  METAMASK_MAX_BATCH_CALLS,
  chunkSteps,
  getDefaultMaxBatchCalls,
  getReducedMaxBatchCalls,
  isBundleTooLargeError,
  isMetaMaskConnector,
  parseMaxBatchCallsFromError,
} from './eip5792.batching'

describe('isMetaMaskConnector', () => {
  it('matches MetaMask connector IDs and names', () => {
    expect(isMetaMaskConnector({ id: 'io.metamask' })).toBe(true)
    expect(isMetaMaskConnector({ id: 'io.metamask.flask' })).toBe(true)
    expect(isMetaMaskConnector({ id: 'metaMask' })).toBe(true)
    expect(isMetaMaskConnector({ id: 'metaMaskSDK' })).toBe(true)
    expect(isMetaMaskConnector({ id: 'injected', name: 'MetaMask' })).toBe(true)
  })

  it('ignores non-MetaMask and missing connectors', () => {
    expect(isMetaMaskConnector({ id: 'io.rabby', name: 'Rabby Wallet' })).toBe(false)
    expect(isMetaMaskConnector({ id: 'coinbaseWalletSDK', name: 'Coinbase Wallet' })).toBe(false)
    expect(isMetaMaskConnector(undefined)).toBe(false)
    expect(isMetaMaskConnector(null)).toBe(false)
  })
})

describe('getDefaultMaxBatchCalls', () => {
  it('returns 10 for MetaMask wallets', () => {
    expect(getDefaultMaxBatchCalls({ id: 'io.metamask' })).toBe(METAMASK_MAX_BATCH_CALLS)
    expect(getDefaultMaxBatchCalls({ id: 'metaMaskSDK' })).toBe(10)
  })

  it('returns undefined for Safe Apps even if connector looks like MetaMask', () => {
    expect(getDefaultMaxBatchCalls({ id: 'io.metamask' }, true)).toBeUndefined()
  })

  it('returns undefined for other wallets', () => {
    expect(getDefaultMaxBatchCalls({ id: 'io.rabby', name: 'Rabby' })).toBeUndefined()
  })
})

describe('isBundleTooLargeError', () => {
  it('detects EIP-5792 code 5740 anywhere in the cause chain', () => {
    const inner = Object.assign(new Error('rpc error'), { code: BUNDLE_TOO_LARGE_CODE })
    const outer = new Error('TransactionExecutionError', { cause: inner })

    expect(isBundleTooLargeError(outer)).toBe(true)
  })

  it('detects wallet bundle-size messages and details', () => {
    expect(
      isBundleTooLargeError(new Error('The call bundle is too large for the Wallet to process.'))
    ).toBe(true)

    expect(
      isBundleTooLargeError({
        message: 'Wallet error',
        details: 'Batch size cannot exceed 10. got: 12',
      })
    ).toBe(true)
  })

  it('handles viem walk() and cyclic causes safely', () => {
    const leaf = { details: 'Batch size cannot exceed 10. got: 12' }
    const err: Record<string, unknown> = { message: 'Outer', walk: () => leaf }
    err.cause = err

    expect(isBundleTooLargeError(err)).toBe(true)
  })

  it('ignores unrelated errors', () => {
    expect(isBundleTooLargeError(new Error('User rejected transaction'))).toBe(false)
    expect(isBundleTooLargeError(undefined)).toBe(false)
  })
})

describe('parseMaxBatchCallsFromError', () => {
  it('extracts explicit batch size limits from details or message', () => {
    expect(
      parseMaxBatchCallsFromError({
        details: 'Batch size cannot exceed 10. got: 12',
      })
    ).toBe(10)

    expect(
      parseMaxBatchCallsFromError(
        new Error('The call bundle is too large. Details: Batch size cannot exceed 8. got: 12')
      )
    ).toBe(8)
  })

  it('returns undefined when no limit is present or invalid', () => {
    expect(parseMaxBatchCallsFromError(new Error('The call bundle is too large.'))).toBeUndefined()
    expect(parseMaxBatchCallsFromError({ details: 'Batch size cannot exceed 0.' })).toBeUndefined()
  })
})

describe('getReducedMaxBatchCalls', () => {
  it('prefers the wallet-reported limit when lower than failedBatchSize', () => {
    expect(
      getReducedMaxBatchCalls(12, { details: 'Batch size cannot exceed 10. got: 12' })
    ).toBe(10)

    expect(
      getReducedMaxBatchCalls(12, { details: 'Batch size cannot exceed 8. got: 12' })
    ).toBe(8)
  })

  it('drops large bundles to fallback size, then halves down to 1', () => {
    expect(getReducedMaxBatchCalls(16)).toBe(10)
    expect(getReducedMaxBatchCalls(10)).toBe(5)
    expect(getReducedMaxBatchCalls(5)).toBe(3)
    expect(getReducedMaxBatchCalls(1)).toBe(1)
  })
})

describe('chunkSteps', () => {
  it('splits steps in order into chunks of at most maxCalls', () => {
    const steps = Array.from({ length: 12 }, (_, i) => i)

    expect(chunkSteps(steps, 10)).toEqual([
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [10, 11],
    ])
  })

  it('keeps all steps in one chunk for non-finite maxCalls (Infinity or NaN) and returns [] for empty input', () => {
    expect(chunkSteps([1, 2, 3], Infinity)).toEqual([[1, 2, 3]])
    expect(chunkSteps([1, 2, 3], Number.NaN)).toEqual([[1, 2, 3]])
    expect(chunkSteps([], 10)).toEqual([])
  })
})
