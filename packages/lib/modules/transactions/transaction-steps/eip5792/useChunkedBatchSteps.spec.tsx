import { act, renderHook } from '@testing-library/react'
import { isValidElement } from 'react'
import { Address } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ManagedResult, TransactionLabels, TransactionStep } from '../lib'
import {
  buildChunkedApprovalAndActionSteps,
  useChunkedBatchSteps,
  useEip5792BatchErrorHandler,
} from './useChunkedBatchSteps'

const { toastMock, accountState, lastBatchButtonPropsByStep } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  accountState: {
    userAddress: '0xcA1452451d642d7FAd097896337218B7E5f4A711' as Address,
    connector: { id: 'io.metamask', name: 'MetaMask' } as
      { id?: string; name?: string } | undefined,
  },
  lastBatchButtonPropsByStep: new Map<
    string,
    { labels: TransactionLabels; onTransactionChange: (tx: ManagedResult) => void }
  >(),
}))

vi.mock('@chakra-ui/react', async () => {
  const actual = await vi.importActual<typeof import('@chakra-ui/react')>('@chakra-ui/react')
  return { ...actual, useToast: () => toastMock }
})

vi.mock('@repo/lib/modules/web3/UserAccountProvider', () => ({
  useUserAccount: () => ({
    userAddress: accountState.userAddress,
    connector: accountState.connector,
  }),
}))

function makeApprovalStep(
  idOrIndex: number | string,
  overrides: Partial<TransactionStep> = {}
): TransactionStep {
  const id = typeof idOrIndex === 'number' ? `approval-${idOrIndex}` : idOrIndex
  const suffix = typeof idOrIndex === 'number' ? idOrIndex.toString(16).padStart(2, '0') : 'ff'

  return {
    id,
    stepType: 'tokenApproval',
    labels: {
      init: `Approve ${id}`,
      title: `Approve ${id}`,
      tooltip: `Approve ${id}`,
    },
    isComplete: () => false,
    renderAction: () => null,
    batchableTxCall: {
      to: `0x00000000000000000000000000000000000000${suffix}` as Address,
      data: '0x095ea7b3',
    },
    ...overrides,
  }
}

function makeActionStep(overrides: Partial<TransactionStep> = {}): TransactionStep {
  return {
    id: 'add-liquidity',
    stepType: 'addLiquidity',
    labels: {
      init: 'Add liquidity',
      title: 'Add liquidity',
      tooltip: 'Add liquidity',
    },
    isComplete: () => false,
    isBatchEnd: true,
    renderAction: () => null,
    batchableTxCall: { to: '0xrouter' as Address, data: '0xadd1' },
    transaction: {
      chainId: 143,
      result: { status: 'pending', isSuccess: false, isError: false, isLoading: false, data: null },
    } as unknown as ManagedResult,
    ...overrides,
  }
}

function makeSignStep(): TransactionStep {
  return {
    id: 'sign-permit2',
    stepType: 'signPermit2',
    details: { gasless: true },
    labels: { init: 'Sign permit', title: 'Sign permit', tooltip: 'Sign permit' },
    isComplete: () => false,
    renderAction: () => null,
  }
}

function makeConfirmedTx(hash = '0xabc'): ManagedResult {
  return {
    chainId: 143,
    result: {
      status: 'success',
      isSuccess: true,
      isError: false,
      isLoading: false,
      data: { transactionHash: hash },
    },
  } as unknown as ManagedResult
}

function mockBatchBuilder(
  members: TransactionStep[],
  index: number,
  total: number
): TransactionStep {
  const memberIds = members.map(m => m.id)

  return {
    id: `approval-batch-${memberIds[0]}-${memberIds.length}`,
    stepType: 'tokenApproval',
    labels: {
      init: `Approve tokens (${index + 1} of ${total})`,
      title: members[members.length - 1]!.labels.title,
      tooltip: 'batch',
    },
    isComplete: () => false,
    isBatchEnd: true,
    renderAction: () => null,
    batchableTxCall: members[members.length - 1]!.batchableTxCall,
    nestedSteps: members.slice(0, -1),
  }
}

function getOnTransactionChange(step: TransactionStep) {
  const element = step.renderBatchAction?.(step)

  if (!isValidElement(element)) {
    throw new Error(`Expected batch button element for step ${step.id}`)
  }

  const props = element.props as {
    labels: TransactionLabels
    onTransactionChange: (tx: ManagedResult) => void
  }

  lastBatchButtonPropsByStep.set(step.id, props)
  return props
}

describe('buildChunkedApprovalAndActionSteps', () => {
  it('splits 12 calls (11 approvals + addLiquidity) with maxBatchCalls=10 into [10, 2]', () => {
    const approvals = Array.from({ length: 11 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { steps, pendingChunks } = buildChunkedApprovalAndActionSteps({
      approvalSteps: approvals,
      actionStep: action,
      shouldBatchTransactions: true,
      maxBatchCalls: 10,
      sentChunks: [],
      isApprovalDone: s => s.isComplete(),
      buildApprovalBatchStep: mockBatchBuilder,
    })

    expect(pendingChunks.map(c => c.length)).toEqual([10, 2])
    expect(steps).toHaveLength(2)
    expect(steps[0]!.nestedSteps).toHaveLength(9)
    expect(steps[0]!.labels.init).toBe('Approve tokens (1 of 2)')
    expect(steps[1]!.id).toBe('add-liquidity')
    expect(steps[1]!.nestedSteps).toHaveLength(1)
    expect(steps[1]!.nestedSteps![0]!.id).toBe('approval-10')
    expect(steps[1]!.transaction).toBe(action.transaction)
    expect(steps[1]!.labels.init).toBe('Add liquidity (2 of 2)')
    // Must not mutate the original actionStep
    expect(action.nestedSteps).toBeUndefined()
  })

  it('does not mutate actionStep on the fast path either', () => {
    const approvals = Array.from({ length: 3 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { steps, pendingChunks } = buildChunkedApprovalAndActionSteps({
      approvalSteps: approvals,
      actionStep: action,
      shouldBatchTransactions: true,
      maxBatchCalls: 10,
      sentChunks: [],
      isApprovalDone: s => s.isComplete(),
      buildApprovalBatchStep: mockBatchBuilder,
    })

    expect(pendingChunks).toEqual([])
    expect(steps).toHaveLength(1)
    expect(steps[0]!.nestedSteps).toHaveLength(3)
    expect(action.nestedSteps).toBeUndefined()
  })

  it('enforces pendingApprovalCount + 1 <= maxBatchCalls on the signStep fast path', () => {
    const approvals = Array.from({ length: 10 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()
    const signStep = makeSignStep()

    // 10 approvals + 1 actionStep = 11 calls > maxBatchCalls(10) -> must split!
    const { steps, pendingChunks } = buildChunkedApprovalAndActionSteps({
      approvalSteps: approvals,
      actionStep: action,
      shouldBatchTransactions: true,
      maxBatchCalls: 10,
      sentChunks: [],
      isApprovalDone: s => s.isComplete(),
      buildApprovalBatchStep: mockBatchBuilder,
      signStep,
    })

    expect(pendingChunks).toHaveLength(1)

    expect(steps.map(s => s.id)).toEqual([
      'approval-batch-approval-0-10',
      'sign-permit2',
      'add-liquidity',
    ])

    expect(steps[2]!.nestedSteps).toEqual([])
  })

  it('splits 11 calls (10 approvals + addLiquidity) with maxBatchCalls=10 into [10, unbatched 1]', () => {
    const approvals = Array.from({ length: 10 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { steps, pendingChunks } = buildChunkedApprovalAndActionSteps({
      approvalSteps: approvals,
      actionStep: action,
      shouldBatchTransactions: true,
      maxBatchCalls: 10,
      sentChunks: [],
      isApprovalDone: s => s.isComplete(),
      buildApprovalBatchStep: mockBatchBuilder,
    })

    expect(pendingChunks.map(c => c.length)).toEqual([10, 1])
    expect(steps).toHaveLength(2)
    expect(steps[0]!.nestedSteps).toHaveLength(9)
    expect(steps[1]!.id).toBe('add-liquidity')
    expect(steps[1]!.nestedSteps).toEqual([])
    expect(steps[1]!.labels.init).toBe('Add liquidity')
  })

  it('falls back to sequential individual steps when maxBatchCalls=1', () => {
    const approvals = Array.from({ length: 3 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { steps } = buildChunkedApprovalAndActionSteps({
      approvalSteps: approvals,
      actionStep: action,
      shouldBatchTransactions: true,
      maxBatchCalls: 1,
      sentChunks: [],
      isApprovalDone: s => s.isComplete(),
      buildApprovalBatchStep: mockBatchBuilder,
    })

    expect(steps.map(s => s.id)).toEqual([
      'approval-0',
      'approval-1',
      'approval-2',
      'add-liquidity',
    ])

    expect(steps[3]!.nestedSteps).toEqual([])
  })
})

describe('useChunkedBatchSteps', () => {
  beforeEach(() => {
    toastMock.mockClear()
    lastBatchButtonPropsByStep.clear()
    accountState.userAddress = '0xcA1452451d642d7FAd097896337218B7E5f4A711' as Address
    accountState.connector = { id: 'io.metamask', name: 'MetaMask' }
  })

  it('latches confirmed batch, runs member onSuccess callbacks, and forwards currentStep.labels', async () => {
    const onSuccessFns = Array.from({ length: 11 }, () => vi.fn())

    const approvals = Array.from({ length: 11 }, (_, i) =>
      makeApprovalStep(i, { onSuccess: onSuccessFns[i] })
    )

    const action = makeActionStep()
    const batch1Id = 'approval-batch-approval-0-10'

    const { result } = renderHook(() =>
      useChunkedBatchSteps({
        chainId: 143,
        approvalSteps: approvals,
        actionStep: action,
        shouldBatchTransactions: true,
        maxBatchCalls: 10,
        onBatchSubmitError: vi.fn(),
        resetKey: 'pool1:100',
      })
    )

    expect(result.current).toHaveLength(2)
    expect(result.current[0]!.id).toBe(batch1Id)
    expect(result.current[0]!.isComplete()).toBe(false)

    const batch1Props = getOnTransactionChange(result.current[0]!)
    expect(batch1Props.labels.init).toBe('Approve tokens (1 of 2)')

    await act(async () => {
      batch1Props.onTransactionChange(makeConfirmedTx('0xbatch1'))
    })

    expect(result.current).toHaveLength(2)
    expect(result.current[0]!.id).toBe(batch1Id)
    expect(result.current[0]!.isComplete()).toBe(true)
    expect(result.current[0]!.transaction?.result.data?.transactionHash).toBe('0xbatch1')
    expect(result.current[1]!.id).toBe('add-liquidity')

    for (let i = 0; i < 10; i++) {
      expect(onSuccessFns[i]).toHaveBeenCalledTimes(1)
    }

    expect(onSuccessFns[10]).not.toHaveBeenCalled()
  })

  it('resets latched batches and batch transactions on account switch, connector switch, or resetKey change', async () => {
    const approvals = Array.from({ length: 11 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: string }) =>
        useChunkedBatchSteps({
          chainId: 143,
          approvalSteps: approvals,
          actionStep: action,
          shouldBatchTransactions: true,
          maxBatchCalls: 10,
          onBatchSubmitError: vi.fn(),
          resetKey,
        }),
      { initialProps: { resetKey: 'pool1:100' } }
    )

    const batch1Props = getOnTransactionChange(result.current[0]!)

    await act(async () => {
      batch1Props.onTransactionChange(makeConfirmedTx('0xacctA'))
    })

    expect(result.current[0]!.isComplete()).toBe(true)

    // Switch account: Account B must NOT inherit Account A's confirmed Batch 1
    accountState.userAddress = '0x2222222222222222222222222222222222222222' as Address
    rerender({ resetKey: 'pool1:100' })
    expect(result.current[0]!.isComplete()).toBe(false)
    expect(result.current[0]!.transaction).toBeUndefined()

    // Late callback from Account A's session must be ignored
    await act(async () => {
      batch1Props.onTransactionChange(makeConfirmedTx('0xacctA-late'))
    })

    expect(result.current[0]!.isComplete()).toBe(false)

    // Confirm on Account B, then change resetKey (amount edited) -> must reset
    const acctBProps = getOnTransactionChange(result.current[0]!)

    await act(async () => {
      acctBProps.onTransactionChange(makeConfirmedTx('0xacctB'))
    })

    expect(result.current[0]!.isComplete()).toBe(true)

    rerender({ resetKey: 'pool1:200' })
    expect(result.current[0]!.isComplete()).toBe(false)
  })

  it('preserves latched Batch 1 id and tx when a USDT reset-to-0 step disappears after refetch', async () => {
    const initialApprovals = [
      makeApprovalStep('usdt-0'),
      makeApprovalStep('usdt'),
      ...Array.from({ length: 9 }, (_, i) => makeApprovalStep(i)),
    ]

    const action = makeActionStep()
    const batch1Id = 'approval-batch-usdt-0-10'

    const { result, rerender } = renderHook(
      ({ approvals }: { approvals: TransactionStep[] }) =>
        useChunkedBatchSteps({
          chainId: 1,
          approvalSteps: approvals,
          actionStep: action,
          shouldBatchTransactions: true,
          maxBatchCalls: 10,
          onBatchSubmitError: vi.fn(),
          resetKey: 'pool1:100',
        }),
      { initialProps: { approvals: initialApprovals } }
    )

    const batch1Props = getOnTransactionChange(result.current[0]!)

    await act(async () => {
      batch1Props.onTransactionChange(makeConfirmedTx('0xusdtbatch'))
    })

    // Simulate allowance refetch dropping 'usdt-0'
    rerender({ approvals: initialApprovals.slice(1) })

    expect(result.current).toHaveLength(2)
    expect(result.current[0]!.id).toBe(batch1Id)
    expect(result.current[0]!.isComplete()).toBe(true)
    expect(result.current[0]!.transaction?.result.data?.transactionHash).toBe('0xusdtbatch')
    expect(result.current[1]!.id).toBe('add-liquidity')
  })

  it('keeps remaining steps and actionStep when maxBatchCalls becomes undefined after Batch 1 confirms', async () => {
    const approvals = Array.from({ length: 11 }, (_, i) => makeApprovalStep(i))
    const action = makeActionStep()

    const { result, rerender } = renderHook(
      ({ maxBatchCalls }: { maxBatchCalls: number | undefined }) =>
        useChunkedBatchSteps({
          chainId: 143,
          approvalSteps: approvals,
          actionStep: action,
          shouldBatchTransactions: true,
          maxBatchCalls,
          onBatchSubmitError: vi.fn(),
          resetKey: 'pool1:100',
        }),
      { initialProps: { maxBatchCalls: 10 as number | undefined } }
    )

    const batch1Props = getOnTransactionChange(result.current[0]!)

    await act(async () => {
      batch1Props.onTransactionChange(makeConfirmedTx('0xbatch1'))
    })

    // Transition maxBatchCalls to undefined without resetting session
    rerender({ maxBatchCalls: undefined })

    expect(result.current).toHaveLength(2)
    expect(result.current[1]!.id).toBe('add-liquidity')
    expect(result.current[1]!.nestedSteps?.map(s => s.id)).toEqual(['approval-10'])
  })
})

describe('useEip5792BatchErrorHandler', () => {
  beforeEach(() => {
    toastMock.mockClear()
  })

  it('reduces maxBatchCalls using wallet-reported limit and toasts on 5740 errors', () => {
    const setMaxBatchCalls = vi.fn()
    const { result } = renderHook(() => useEip5792BatchErrorHandler(setMaxBatchCalls))

    const step = makeActionStep({
      nestedSteps: Array.from({ length: 11 }, (_, i) => makeApprovalStep(i)),
    })

    const error = Object.assign(
      new Error('The call bundle is too large for the Wallet to process.'),
      { code: 5740, details: 'Batch size cannot exceed 10. got: 12' }
    )

    act(() => {
      result.current(error, step)
    })

    expect(setMaxBatchCalls).toHaveBeenCalledWith(10)

    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        description:
          'Your wallet limited this bundle (12 calls). Retrying in batches of up to 10 calls.',
      })
    )
  })

  it('uses singular individual-transactions copy when nextLimit is 1', () => {
    const setMaxBatchCalls = vi.fn()
    const { result } = renderHook(() => useEip5792BatchErrorHandler(setMaxBatchCalls))

    const step = makeActionStep({ nestedSteps: [makeApprovalStep(0)] })
    const error = Object.assign(new Error('The call bundle is too large.'), { code: 5740 })

    act(() => {
      result.current(error, step)
    })

    expect(setMaxBatchCalls).toHaveBeenCalledWith(1)

    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        description:
          'Your wallet limited this bundle (2 calls). Retrying as individual transactions.',
      })
    )
  })

  it('ignores non-5740 errors', () => {
    const setMaxBatchCalls = vi.fn()
    const { result } = renderHook(() => useEip5792BatchErrorHandler(setMaxBatchCalls))

    const step = makeActionStep({
      nestedSteps: Array.from({ length: 11 }, (_, i) => makeApprovalStep(i)),
    })

    act(() => {
      result.current(new Error('User rejected transaction'), step)
    })

    expect(setMaxBatchCalls).not.toHaveBeenCalled()
    expect(toastMock).not.toHaveBeenCalled()
  })
})
