import { AlertProps, HStack } from '@chakra-ui/react'
import { useBreakpoints } from '../../hooks/useBreakpoints'
import { BalAlert } from './BalAlert'
import { BalAlertContent } from './BalAlertContent'
import { StepType, TransactionStep } from '@repo/lib/modules/transactions/transaction-steps/lib'
import { useShouldBatchTransactions } from '@repo/lib/modules/transactions/transaction-steps/tx-batch.hooks'
import {
  buildTxBatch,
  hasSomePendingNestedTxInBatch,
} from '@repo/lib/modules/transactions/transaction-steps/tx-batch.helpers'

type Props = AlertProps & { steps: TransactionStep[] }

const SIGNATURE_STEP_TYPES: StepType[] = ['signPermit', 'signPermit2', 'signature']

export function TxBatchAlert({ steps, ...alertProps }: Props) {
  const { isMobile } = useBreakpoints()
  const shouldBatchTx = useShouldBatchTransactions()

  if (!steps.length || isMobile) return null

  const lastStep = steps[steps.length - 1]!

  const hasAnyBatch =
    shouldBatchTx &&
    steps.some(
      step =>
        step.isBatchEnd && hasSomePendingNestedTxInBatch(step) && buildTxBatch(step).length > 1
    )

  const txStepCount = steps.filter(
    step => !step.details?.gasless && !SIGNATURE_STEP_TYPES.includes(step.stepType)
  ).length

  if (hasAnyBatch) {
    return (
      <BalAlert
        content={<Content batchCount={txStepCount} stepType={lastStep.stepType} />}
        status="info"
        {...alertProps}
      />
    )
  }

  return null
}

type ContentProps = {
  batchCount: number
  stepType: StepType
}

// Claim-type batches bundle contract permissions (relayer/minter approvals), not
// ERC-20 token allowances, so the copy must not mention "token approvals"
const NON_TOKEN_APPROVAL_STEP_TYPES: StepType[] = ['claim', 'claimAndUnstake']

function Content({ batchCount, stepType }: ContentProps) {
  const operationName =
    stepType === 'addLiquidity'
      ? 'add liquidity'
      : stepType === 'removeLiquidity'
        ? 'remove liquidity'
        : stepType === 'initializePool'
          ? 'seed pool liquidity'
          : stepType === 'stakingDeposit'
            ? 'stake'
            : stepType === 'claimAndUnstake'
              ? 'claim and unstake'
              : stepType === 'claim'
                ? 'claim'
                : 'swap'

  const approvalsPhrase = NON_TOKEN_APPROVAL_STEP_TYPES.includes(stepType)
    ? 'the required approvals'
    : 'token approvals'

  const description =
    batchCount > 1
      ? `Your wallet limits calls per bundle, so ${approvalsPhrase} and the ${operationName} operation will execute across ${batchCount} transactions.`
      : `For a better experience, ${approvalsPhrase} and the ${operationName} operation will be bundled into a single transaction.`

  const title =
    batchCount > 1
      ? 'Batched transactions'
      : NON_TOKEN_APPROVAL_STEP_TYPES.includes(stepType)
        ? 'Transaction bundling'
        : 'Token approval bundling'

  return (
    <HStack flexWrap={{ base: 'wrap', md: 'nowrap' }}>
      <BalAlertContent description={description} forceColumnMode title={title} wrapText />
    </HStack>
  )
}
