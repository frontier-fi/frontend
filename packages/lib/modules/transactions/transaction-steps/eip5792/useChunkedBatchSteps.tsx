'use client'

import { useToast } from '@chakra-ui/react'
import { useUserAccount } from '@repo/lib/modules/web3/UserAccountProvider'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ManagedResult, TransactionLabels, TransactionStep } from '../lib'
import { isTransactionSuccess } from '../transaction.helper'
import { TransactionBatchButton } from '../TransactionBatchButton'
import { DisabledTransactionButton } from '../TransactionStepButton'
import { buildTxBatch } from '../tx-batch.helpers'
import { chunkSteps, getReducedMaxBatchCalls, isBundleTooLargeError } from './eip5792.batching'

function getApprovalBatchStepId(memberIds: string[]): string {
  return `approval-batch-${memberIds[0]}-${memberIds.length}`
}

export type LatchedBatchChunk = {
  id: string
  memberIds: string[]
  stepType: TransactionStep['stepType']
  transaction: ManagedResult
}

function buildLatchedBatchStep(
  chunk: LatchedBatchChunk,
  index: number,
  total: number
): TransactionStep {
  const name = total > 1 ? `Approve tokens (${index + 1} of ${total})` : 'Approve tokens'

  const labels: TransactionLabels = {
    init: name,
    title: name,
    confirming: 'Confirming approvals...',
    confirmed: 'Approvals confirmed!',
    tooltip: `Sent ${chunk.memberIds.length} approval calls as one transaction`,
    description: `Sent ${chunk.memberIds.length} approval calls as one transaction`,
  }

  return {
    id: chunk.id,
    stepType: chunk.stepType,
    labels,
    details: { gasless: false, type: 'Gas transaction' },
    transaction: chunk.transaction,
    isComplete: () => true,
    renderAction: () => <DisabledTransactionButton />,
    isBatchEnd: true,
    nestedSteps: [],
  }
}

export function useEip5792BatchErrorHandler(
  setMaxBatchCalls: (maxCalls: number) => void,
  toastTitle = 'Splitting into smaller batches'
) {
  const toast = useToast()

  return useCallback(
    (error: Error, currentStep: TransactionStep) => {
      if (!isBundleTooLargeError(error)) return
      const failedSize = buildTxBatch(currentStep).length
      const nextLimit = getReducedMaxBatchCalls(failedSize, error)
      setMaxBatchCalls(nextLimit)

      toast({
        title: toastTitle,
        description:
          nextLimit === 1
            ? `Your wallet limited this bundle (${failedSize} calls). Retrying as individual transactions.`
            : `Your wallet limited this bundle (${failedSize} calls). Retrying in batches of up to ${nextLimit} calls.`,
        status: 'info',
        duration: 6000,
        isClosable: true,
      })
    },
    [setMaxBatchCalls, toast, toastTitle]
  )
}

export type BuildChunkedApprovalAndActionStepsParams = {
  approvalSteps: TransactionStep[]
  actionStep: TransactionStep
  shouldBatchTransactions: boolean
  maxBatchCalls: number | undefined
  sentChunks: LatchedBatchChunk[]
  isApprovalDone: (step: TransactionStep) => boolean
  buildApprovalBatchStep: (
    members: TransactionStep[],
    index: number,
    total: number
  ) => TransactionStep
  signStep?: TransactionStep
}

export type BuildChunkedApprovalAndActionStepsResult = {
  steps: TransactionStep[]
  pendingChunks: TransactionStep[][]
  latchedCount: number
}

export function buildChunkedApprovalAndActionSteps({
  approvalSteps,
  actionStep,
  shouldBatchTransactions,
  maxBatchCalls,
  sentChunks,
  isApprovalDone,
  buildApprovalBatchStep,
  signStep,
}: BuildChunkedApprovalAndActionStepsParams): BuildChunkedApprovalAndActionStepsResult {
  const pendingApprovalCount = approvalSteps.filter(step => !isApprovalDone(step)).length
  // On the fast path all approvals are nested into actionStep, so total calls always includes +1 for actionStep.
  const totalPendingCalls = pendingApprovalCount + 1

  const shouldUseFastPath =
    !shouldBatchTransactions ||
    (sentChunks.length === 0 &&
      (pendingApprovalCount === 0 ||
        maxBatchCalls === undefined ||
        totalPendingCalls <= maxBatchCalls))

  if (shouldUseFastPath) {
    const actionStepWithNested: TransactionStep = {
      ...actionStep,
      nestedSteps: approvalSteps,
    }

    const hasPendingApprovals = pendingApprovalCount > 0
    const shouldDisplayBatch = shouldBatchTransactions && hasPendingApprovals

    if (signStep) {
      const steps = shouldDisplayBatch
        ? [signStep, actionStepWithNested]
        : [...approvalSteps, signStep, actionStepWithNested]

      return { steps, pendingChunks: [], latchedCount: 0 }
    }

    const steps = shouldDisplayBatch
      ? [actionStepWithNested]
      : [...approvalSteps, actionStepWithNested]

    return { steps, pendingChunks: [], latchedCount: 0 }
  }

  const effectiveMaxCalls = maxBatchCalls ?? Infinity
  const sentIds = new Set(sentChunks.flatMap(chunk => chunk.memberIds))

  const pendingApprovals = approvalSteps.filter(
    step => !sentIds.has(step.id) && !isApprovalDone(step)
  )

  if (signStep) {
    const pendingChunks = chunkSteps(pendingApprovals, effectiveMaxCalls)
    const totalApprovalChunks = sentChunks.length + pendingChunks.length

    const latchedSteps = sentChunks.map((chunk, i) =>
      buildLatchedBatchStep(chunk, i, totalApprovalChunks)
    )

    const pendingResultSteps = pendingChunks.map((chunk, j) =>
      chunk.length === 1
        ? chunk[0]!
        : buildApprovalBatchStep(chunk, sentChunks.length + j, totalApprovalChunks)
    )

    return {
      steps: [...latchedSteps, ...pendingResultSteps, signStep, { ...actionStep, nestedSteps: [] }],
      pendingChunks,
      latchedCount: sentChunks.length,
    }
  }

  const pendingChunks = chunkSteps([...pendingApprovals, actionStep], effectiveMaxCalls)
  const total = sentChunks.length + pendingChunks.length

  const latchedSteps = sentChunks.map((chunk, i) => buildLatchedBatchStep(chunk, i, total))

  const pendingResultSteps = pendingChunks.map((chunk, j) => {
    const i = sentChunks.length + j
    const last = chunk[chunk.length - 1]
    const containsAction = last?.id === actionStep.id

    if (containsAction) {
      const nestedApprovals = chunk.slice(0, -1)

      return {
        ...actionStep,
        nestedSteps: nestedApprovals,
        labels:
          nestedApprovals.length > 0 && total > 1
            ? {
                ...actionStep.labels,
                init: `${actionStep.labels.init} (${i + 1} of ${total})`,
              }
            : actionStep.labels,
      }
    }

    if (chunk.length === 1) return chunk[0]!
    return buildApprovalBatchStep(chunk, i, total)
  })

  return {
    steps: [...latchedSteps, ...pendingResultSteps],
    pendingChunks,
    latchedCount: sentChunks.length,
  }
}

export type UseChunkedBatchStepsParams = {
  chainId: number
  approvalSteps: TransactionStep[]
  actionStep: TransactionStep
  shouldBatchTransactions: boolean
  maxBatchCalls: number | undefined
  onBatchSubmitError: (error: Error, currentStep: TransactionStep) => void
  signStep?: TransactionStep
  /** Changes when the underlying pool/inputs reset so latched batches don't leak across edits. */
  resetKey?: string
}

export function useChunkedBatchSteps({
  chainId,
  approvalSteps,
  actionStep,
  shouldBatchTransactions,
  maxBatchCalls,
  onBatchSubmitError,
  signStep,
  resetKey,
}: UseChunkedBatchStepsParams): TransactionStep[] {
  const { userAddress, connector } = useUserAccount()
  const sessionKey = `${chainId}:${(userAddress || '').toLowerCase()}:${(connector?.id || '').toLowerCase()}:${resetKey ?? ''}`
  const sessionKeyRef = useRef(sessionKey)
  sessionKeyRef.current = sessionKey

  const [batchTransactionsState, setBatchTransactionsState] = useState<
    Record<string, ManagedResult>
  >({})

  const [sentChunks, setSentChunks] = useState<LatchedBatchChunk[]>([])
  const handledBatchIdsRef = useRef(new Set<string>())

  useEffect(() => {
    setSentChunks([])
    setBatchTransactionsState({})
    handledBatchIdsRef.current.clear()
  }, [sessionKey])

  const getBatchTransaction = useCallback(
    (stepId: string): ManagedResult | undefined => batchTransactionsState[stepId],
    [batchTransactionsState]
  )

  const setBatchTransactionFn = useCallback(
    (stepId: string) => {
      const capturedSessionKey = sessionKey

      return (transaction: ManagedResult) => {
        if (sessionKeyRef.current !== capturedSessionKey) return

        setBatchTransactionsState(prevState => ({
          ...prevState,
          [stepId]: transaction,
        }))
      }
    },
    [sessionKey]
  )

  const completedInBatchIds = new Set(sentChunks.flatMap(chunk => chunk.memberIds))

  const isApprovalDone = (step: TransactionStep) =>
    completedInBatchIds.has(step.id) || step.isComplete()

  function buildApprovalBatchStep(
    members: TransactionStep[],
    index: number,
    total: number
  ): TransactionStep {
    const memberIds = members.map(step => step.id)
    const id = getApprovalBatchStepId(memberIds)
    const last = members[members.length - 1]!
    const transaction: ManagedResult | undefined = getBatchTransaction(id)
    const isConfirmed = isTransactionSuccess(transaction)
    const name = total > 1 ? `Approve tokens (${index + 1} of ${total})` : 'Approve tokens'

    const labels: TransactionLabels = {
      init: name,
      title: isConfirmed ? name : last.labels.title || last.labels.init,
      confirming: 'Confirming approvals...',
      confirmed: 'Approvals confirmed!',
      tooltip: `Sends ${members.length} approval calls as one transaction`,
      description: `Sends ${members.length} approval calls as one transaction`,
    }

    return {
      id,
      stepType: last.stepType,
      labels,
      details: { gasless: false, type: 'Gas transaction' },
      transaction,
      isComplete: () => isTransactionSuccess(transaction) || members.every(isApprovalDone),
      onActivated: () => members.forEach(member => member.onActivated?.()),
      onDeactivated: () => members.forEach(member => member.onDeactivated?.()),
      // Multi-call batch steps must never fall back to executing only the last call unbatched
      renderAction: () => <DisabledTransactionButton />,
      renderBatchAction: (currentStep: TransactionStep) => (
        <TransactionBatchButton
          chainId={chainId}
          currentStep={currentStep}
          key={id}
          labels={currentStep.labels}
          onSubmitError={error => onBatchSubmitError(error, currentStep)}
          onTransactionChange={setBatchTransactionFn(id)}
        />
      ),
      isBatchEnd: true,
      batchableTxCall: last.batchableTxCall,
      nestedSteps: members
        .slice(0, -1)
        .map(member => ({ ...member, isComplete: () => isApprovalDone(member) })),
    }
  }

  const { steps, pendingChunks, latchedCount } = buildChunkedApprovalAndActionSteps({
    approvalSteps,
    actionStep,
    shouldBatchTransactions,
    maxBatchCalls,
    sentChunks,
    isApprovalDone,
    buildApprovalBatchStep,
    signStep,
  })

  // Latch newly confirmed intermediate approval chunks with their original ID & transaction so
  // completed batches stay stable even if a step (e.g. USDT reset-to-0) vanishes after refetch.
  const newlyLatchedChunks: LatchedBatchChunk[] = pendingChunks
    .map((chunk, j) => {
      const containsAction = chunk[chunk.length - 1]?.id === actionStep.id
      if (containsAction) return undefined
      const step = steps[latchedCount + j]
      if (!step || !step.transaction || !isTransactionSuccess(step.transaction)) return undefined

      return {
        id: step.id,
        memberIds: chunk.map(member => member.id),
        stepType: step.stepType,
        transaction: step.transaction,
      }
    })
    .filter((chunk): chunk is LatchedBatchChunk => !!chunk)
    .filter(chunk => !sentChunks.some(sent => sent.id === chunk.id))

  const newlyLatchedKey = newlyLatchedChunks.map(chunk => chunk.id).join('|')

  useEffect(() => {
    if (!newlyLatchedChunks.length) return

    setSentChunks(current => {
      const existingIds = new Set(current.map(c => c.id))
      const toAdd = newlyLatchedChunks.filter(c => !existingIds.has(c.id))
      return toAdd.length > 0 ? [...current, ...toAdd] : current
    })
  }, [newlyLatchedKey])

  // Run member onSuccess callbacks once per latched intermediate approval batch
  const confirmedBatchKey = sentChunks.map(batch => batch.id).join(',')

  useEffect(() => {
    sentChunks.forEach(batch => {
      if (handledBatchIdsRef.current.has(batch.id)) return
      handledBatchIdsRef.current.add(batch.id)

      void Promise.allSettled(
        batch.memberIds.map(id =>
          Promise.resolve(approvalSteps.find(step => step.id === id)?.onSuccess?.())
        )
      )
    })
  }, [confirmedBatchKey])

  return steps
}
