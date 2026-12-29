import { useMemo } from 'react'
import { useTransactionSteps } from '@repo/lib/modules/transactions/transaction-steps/useTransactionSteps'
import { isHash, Address } from 'viem'
import { useParams } from 'next/navigation'
import { useCreatePoolStep } from './useCreatePoolStep'
import { getGqlChain } from '@repo/lib/config/app.config'
import { type ExtendedInitPoolInput } from '@repo/lib/modules/pool/actions/create/types'
import { getSpenderForCreatePool } from '@repo/lib/modules/tokens/token.helpers'
import { useTokenApprovalSteps } from '@repo/lib/modules/tokens/approvals/useTokenApprovalSteps'
import { useIsPoolInitialized } from '@repo/lib/modules/pool/queries/useIsPoolInitialized'
import { useSignPermit2InitializeStep } from '@repo/lib/modules/pool/actions/initialize/useSignPermit2InitializeStep'
import { usePermit2ApprovalSteps } from '@repo/lib/modules/tokens/approvals/permit2/usePermit2ApprovalSteps'
import { useShouldBatchTransactions } from '@repo/lib/modules/transactions/transaction-steps/tx-batch.hooks'
import { useEip5792MaxBatchCalls } from '@repo/lib/modules/transactions/transaction-steps/eip5792/useEip5792MaxBatchCalls'
import {
  useChunkedBatchSteps,
  useEip5792BatchErrorHandler,
} from '@repo/lib/modules/transactions/transaction-steps/eip5792/useChunkedBatchSteps'
import { useUserSettings } from '@repo/lib/modules/user/settings/UserSettingsProvider'
import { useContractWallet } from '@repo/lib/modules/web3/wallets/useContractWallet'
import { useInitializePoolStep } from './useInitializePoolStep'
import { CreatePoolInput } from '../types'

type Props = {
  createPoolInput: CreatePoolInput
  initPoolInput: ExtendedInitPoolInput
  poolAddress: Address | undefined
  setPoolAddress: (poolAddress: Address) => void
}

export function usePoolCreationTransactions({
  createPoolInput,
  initPoolInput,
  poolAddress,
  setPoolAddress,
}: Props) {
  const { poolType, protocolVersion } = createPoolInput
  const { amountsIn, wethIsEth, chainId } = initPoolInput
  const shouldBatchTransactions = useShouldBatchTransactions()
  const [maxBatchCalls, setMaxBatchCalls] = useEip5792MaxBatchCalls()
  const handleBatchSubmitError = useEip5792BatchErrorHandler(setMaxBatchCalls)
  const { shouldUseSignatures: userShouldUseSignatures } = useUserSettings()

  const {
    isContractWallet,
    isLoading: isLoadingContractWallet,
    isError: isContractWalletError,
  } = useContractWallet(chainId)

  const shouldUseSignatures =
    shouldBatchTransactions || isContractWallet || isContractWalletError
      ? false
      : userShouldUseSignatures

  const { isPoolInitialized } = useIsPoolInitialized({ chainId, poolAddress, poolType })
  const createPoolStep = useCreatePoolStep({ createPoolInput, poolAddress, setPoolAddress })
  const chain = getGqlChain(chainId)

  const spenderAddress = getSpenderForCreatePool(chain)

  const isPermit2 = protocolVersion === 3

  const { isLoading: isLoadingTokenApprovalSteps, steps: tokenApprovalSteps } =
    useTokenApprovalSteps({
      spenderAddress,
      chain,
      approvalAmounts: amountsIn,
      actionType: 'InitializePool',
      isPermit2,
      wethIsEth,
    })

  const signPermit2Step = useSignPermit2InitializeStep({
    initPoolInput,
    isComplete: isPoolInitialized,
  })

  const { steps: permit2ApprovalSteps, isLoading: isLoadingPermit2ApprovalSteps } =
    usePermit2ApprovalSteps({
      chain,
      approvalAmounts: amountsIn,
      actionType: 'InitializePool',
      enabled: !shouldUseSignatures,
    })

  const initV3PoolStep = useInitializePoolStep({
    initPoolInput,
    poolAddress,
    poolType,
    onBatchSubmitError: handleBatchSubmitError,
  })

  const shouldUsePermit2Signatures = isPermit2 && shouldUseSignatures && !!signPermit2Step
  const shouldUsePermit2Transactions = isPermit2 && !shouldUseSignatures && !!permit2ApprovalSteps

  const approvalSteps = useMemo(
    () =>
      shouldUsePermit2Transactions
        ? [...tokenApprovalSteps, ...permit2ApprovalSteps]
        : tokenApprovalSteps,
    [shouldUsePermit2Transactions, tokenApprovalSteps, permit2ApprovalSteps]
  )

  const resetKey = useMemo(
    () =>
      `${poolAddress ?? ''}:${amountsIn
        .map(amount => `${amount.address.toLowerCase()}:${amount.rawAmount.toString()}`)
        .join(',')}`,
    [poolAddress, amountsIn]
  )

  const v3Steps = useChunkedBatchSteps({
    chainId,
    approvalSteps,
    actionStep: initV3PoolStep,
    shouldBatchTransactions,
    maxBatchCalls,
    onBatchSubmitError: handleBatchSubmitError,
    signStep: shouldUsePermit2Signatures ? signPermit2Step : undefined,
    resetKey,
  })

  const steps = [createPoolStep, ...v3Steps]

  const isLoadingSteps =
    isLoadingTokenApprovalSteps ||
    !signPermit2Step ||
    isLoadingPermit2ApprovalSteps ||
    isLoadingContractWallet

  const transactionSteps = useTransactionSteps(steps, isLoadingSteps)
  const initPoolTxHash = transactionSteps.lastTransaction?.result?.data?.transactionHash
  const { txHash } = useParams<{ txHash: string }>()

  return {
    transactionSteps,
    lastTransaction: transactionSteps.lastTransaction,
    initPoolTxHash,
    urlTxHash: isHash(txHash) ? txHash : undefined,
  }
}
