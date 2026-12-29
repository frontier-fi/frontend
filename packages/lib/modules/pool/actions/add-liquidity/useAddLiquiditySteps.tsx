import { useTokenApprovalSteps } from '@repo/lib/modules/tokens/approvals/useTokenApprovalSteps'
import { getSpenderForAddLiquidity } from '@repo/lib/modules/tokens/token.helpers'
import { useMemo } from 'react'
import { usePool } from '../../PoolProvider'
import { isBoosted } from '../../pool.helpers'
import { LiquidityActionHelpers } from '../LiquidityActionHelpers'
import { AddLiquidityStepParams, useAddLiquidityStep } from './useAddLiquidityStep'
import { useSignPermit2AddStep } from './useSignPermit2AddStep'
import { useShouldBatchTransactions } from '@repo/lib/modules/transactions/transaction-steps/tx-batch.hooks'
import { useEip5792MaxBatchCalls } from '@repo/lib/modules/transactions/transaction-steps/eip5792/useEip5792MaxBatchCalls'
import {
  useChunkedBatchSteps,
  useEip5792BatchErrorHandler,
} from '@repo/lib/modules/transactions/transaction-steps/eip5792/useChunkedBatchSteps'
import { TransactionStep } from '@repo/lib/modules/transactions/transaction-steps/lib'
import { usePermit2ApprovalSteps } from '@repo/lib/modules/tokens/approvals/permit2/usePermit2ApprovalSteps'
import { useUserSettings } from '@repo/lib/modules/user/settings/UserSettingsProvider'
import { useContractWallet } from '@repo/lib/modules/web3/wallets/useContractWallet'
import { getNetworkConfig } from '@repo/lib/config/app.config'

export type AddLiquidityStepsParams = AddLiquidityStepParams & {
  helpers: LiquidityActionHelpers
}

export function useAddLiquiditySteps({
  helpers,
  handler,
  humanAmountsIn,
  simulationQuery,
  slippage,
  wantsProportional,
  refetchQuote,
}: AddLiquidityStepsParams) {
  const { pool, chainId, chain } = usePool()
  const shouldBatchTransactions = useShouldBatchTransactions()
  const [maxBatchCalls, setMaxBatchCalls] = useEip5792MaxBatchCalls()
  const handleBatchSubmitError = useEip5792BatchErrorHandler(setMaxBatchCalls)
  const { shouldUseSignatures: userShouldUseSignatures } = useUserSettings()

  const {
    isContractWallet,
    isLoading: isLoadingContractWallet,
    isError: isContractWalletError,
  } = useContractWallet(chainId)

  // Force gas-tx approvals when batching, using a smart contract wallet, or bytecode lookup fails.
  const shouldUseSignatures =
    shouldBatchTransactions || isContractWallet || isContractWalletError
      ? false
      : userShouldUseSignatures

  const inputAmounts = useMemo(
    () => helpers.toInputAmounts(humanAmountsIn),
    [humanAmountsIn, helpers]
  )

  const isPermit2 = true

  const { isLoading: isLoadingTokenApprovalSteps, steps: tokenApprovalSteps } =
    useTokenApprovalSteps({
      spenderAddress: getSpenderForAddLiquidity(pool),
      chain: pool.chain,
      approvalAmounts: inputAmounts,
      actionType: 'AddLiquidity',
      isPermit2,
    })

  const wethIsEth = helpers.isNativeAssetIn(humanAmountsIn)

  const signPermit2Step = useSignPermit2AddStep({
    wethIsEth,
    humanAmountsIn,
    simulationQuery,
  })

  // If the user has selected to not use signatures, we allow them to do permit2
  // approvals with transactions.
  const networkConfig = getNetworkConfig(chain)

  const defaultRouter = isBoosted(pool)
    ? networkConfig.contracts.balancer.compositeLiquidityRouterBoosted
    : networkConfig.contracts.balancer.router

  const router = simulationQuery.data?.to || defaultRouter

  const { steps: permit2ApprovalSteps, isLoading: isLoadingPermit2ApprovalSteps } =
    usePermit2ApprovalSteps({
      chain: pool.chain,
      approvalAmounts: inputAmounts,
      actionType: 'AddLiquidity',
      enabled: isPermit2 && !shouldUseSignatures,
      router,
    })

  const isSignPermit2Loading = isPermit2 && !signPermit2Step

  const addLiquidityStep = useAddLiquidityStep({
    handler,
    humanAmountsIn,
    simulationQuery,
    slippage,
    wantsProportional,
    refetchQuote,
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
      `${pool.id}:${inputAmounts
        .map(amount => `${amount.address.toLowerCase()}:${amount.rawAmount.toString()}`)
        .join(',')}`,
    [pool.id, inputAmounts]
  )

  const steps = useChunkedBatchSteps({
    chainId,
    approvalSteps,
    actionStep: addLiquidityStep,
    shouldBatchTransactions,
    maxBatchCalls,
    onBatchSubmitError: handleBatchSubmitError,
    signStep: shouldUsePermit2Signatures ? signPermit2Step : undefined,
    resetKey,
  })

  return {
    isLoadingSteps:
      isLoadingTokenApprovalSteps ||
      isLoadingPermit2ApprovalSteps ||
      isSignPermit2Loading ||
      isLoadingContractWallet,
    steps,
  }
}
