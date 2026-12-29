import { TransactionStep } from '@repo/lib/modules/transactions/transaction-steps/lib'
import { buildChunkedApprovalAndActionSteps } from '@repo/lib/modules/transactions/transaction-steps/eip5792/useChunkedBatchSteps'

const mockTransactionStep = (id: string, completed = false): TransactionStep =>
  ({
    id,
    stepType: 'tokenApproval',
    labels: { init: id, title: id, tooltip: id },
    isComplete: () => completed,
    nestedSteps: [],
    renderAction: () => null,
  }) as unknown as TransactionStep

const makeAddStep = (): TransactionStep =>
  ({
    id: 'addLiquidityStep',
    stepType: 'addLiquidity',
    labels: { init: 'Add liquidity', title: 'Add liquidity', tooltip: 'Add liquidity' },
    isComplete: () => false,
    isBatchEnd: true,
    nestedSteps: [],
    renderAction: () => null,
  }) as unknown as TransactionStep

const signPermit2Step = mockTransactionStep('signPermit2Step')

const tokenApprovalSteps = [
  mockTransactionStep('tokenApprovalStep1'),
  mockTransactionStep('tokenApprovalStep2'),
]

const permit2ApprovalSteps = [
  mockTransactionStep('permit2ApprovalStep1'),
  mockTransactionStep('permit2ApprovalStep2'),
]

const buildBatch = (members: TransactionStep[], index: number, total: number): TransactionStep => ({
  id: `approval-batch-${members[0]!.id}-${members.length}`,
  stepType: 'tokenApproval',
  labels: {
    init: `Approve tokens (${index + 1} of ${total})`,
    title: members[members.length - 1]!.labels.title,
    tooltip: 'batch',
  },
  isComplete: () => false,
  isBatchEnd: true,
  renderAction: () => null,
  nestedSteps: members.slice(0, -1),
})

describe('useAddLiquiditySteps (via buildChunkedApprovalAndActionSteps)', () => {
  describe('v3 pools', () => {
    it('permit2 add with enabled signatures', () => {
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: tokenApprovalSteps,
        actionStep: addLiquidityStep,
        shouldBatchTransactions: false,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
        signStep: signPermit2Step,
      })

      expect(steps.map(s => s.id)).toEqual([
        'tokenApprovalStep1',
        'tokenApprovalStep2',
        'signPermit2Step',
        'addLiquidityStep',
      ])
    })

    it('permit2 add with disabled signatures', () => {
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: [...tokenApprovalSteps, ...permit2ApprovalSteps],
        actionStep: addLiquidityStep,
        shouldBatchTransactions: false,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
      })

      expect(steps.map(s => s.id)).toEqual([
        'tokenApprovalStep1',
        'tokenApprovalStep2',
        'permit2ApprovalStep1',
        'permit2ApprovalStep2',
        'addLiquidityStep',
      ])
    })

    it('permit2 add with Safe tx batch', () => {
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: tokenApprovalSteps,
        actionStep: addLiquidityStep,
        shouldBatchTransactions: true,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
        signStep: signPermit2Step,
      })

      expect(steps.map(s => s.id)).toEqual(['signPermit2Step', 'addLiquidityStep'])
      expect(steps[1]!.nestedSteps).toEqual([...tokenApprovalSteps])
    })

    it('permit2 add with Safe tx batch and one of the token approvals completed', () => {
      const pendingTokenApproval = mockTransactionStep('tokenApprovalStep1', false)
      const completedTokenApproval = mockTransactionStep('tokenApprovalStep2', true)
      const mixedApprovals = [pendingTokenApproval, completedTokenApproval]
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: mixedApprovals,
        actionStep: addLiquidityStep,
        shouldBatchTransactions: true,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
        signStep: signPermit2Step,
      })

      expect(steps.map(s => s.id)).toEqual(['signPermit2Step', 'addLiquidityStep'])
      expect(steps[1]!.nestedSteps).toEqual(mixedApprovals)
    })

    it('permit2 add with Safe tx batch and all token approvals completed', () => {
      const completedTokenApproval1 = mockTransactionStep('tokenApprovalStep1', true)
      const completedTokenApproval2 = mockTransactionStep('tokenApprovalStep2', true)
      const completedApprovals = [completedTokenApproval1, completedTokenApproval2]
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: completedApprovals,
        actionStep: addLiquidityStep,
        shouldBatchTransactions: true,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
        signStep: signPermit2Step,
      })

      expect(steps.map(s => s.id)).toEqual([
        'tokenApprovalStep1',
        'tokenApprovalStep2',
        'signPermit2Step',
        'addLiquidityStep',
      ])
    })

    it('permit2 add with Safe tx batch and disabled signatures', () => {
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: [...tokenApprovalSteps, ...permit2ApprovalSteps],
        actionStep: addLiquidityStep,
        shouldBatchTransactions: true,
        maxBatchCalls: undefined,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
      })

      expect(steps.map(s => s.id)).toEqual(['addLiquidityStep'])
      expect(steps[0]!.nestedSteps).toEqual([...tokenApprovalSteps, ...permit2ApprovalSteps])
    })

    it('chunks MetaMask add liquidity (>10 calls) into multiple batches', () => {
      const manyApprovals = Array.from({ length: 11 }, (_, i) => mockTransactionStep(`a-${i}`))
      const addLiquidityStep = makeAddStep()

      const { steps } = buildChunkedApprovalAndActionSteps({
        approvalSteps: manyApprovals,
        actionStep: addLiquidityStep,
        shouldBatchTransactions: true,
        maxBatchCalls: 10,
        sentChunks: [],
        isApprovalDone: s => s.isComplete(),
        buildApprovalBatchStep: buildBatch,
      })

      expect(steps).toHaveLength(2)
      expect(steps[0]!.nestedSteps).toHaveLength(9)
      expect(steps[1]!.id).toBe('addLiquidityStep')
      expect(steps[1]!.nestedSteps).toHaveLength(1)
      expect(steps[1]!.labels.init).toBe('Add liquidity (2 of 2)')
    })
  })
})
