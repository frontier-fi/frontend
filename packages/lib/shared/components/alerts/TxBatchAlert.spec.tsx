import { ChakraProvider } from '@chakra-ui/react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Address } from 'viem'
import { TransactionStep } from '@repo/lib/modules/transactions/transaction-steps/lib'
import { TxBatchAlert } from './TxBatchAlert'

const mockState = {
  isMobile: false,
  shouldBatchTransactions: true,
}

vi.mock('../../hooks/useBreakpoints', () => ({
  useBreakpoints: () => ({ isMobile: mockState.isMobile }),
}))

vi.mock('@repo/lib/modules/transactions/transaction-steps/tx-batch.hooks', () => ({
  useShouldBatchTransactions: () => mockState.shouldBatchTransactions,
}))

function makeApproval(id: string): TransactionStep {
  return {
    id,
    stepType: 'tokenApproval',
    labels: { init: id, title: id, tooltip: id },
    isComplete: () => false,
    renderAction: () => null,
    batchableTxCall: { to: '0x0000000000000000000000000000000000000001' as Address, data: '0x01' },
  }
}

function makeBatchStep(
  id: string,
  stepType: TransactionStep['stepType'],
  nestedSteps: TransactionStep[]
): TransactionStep {
  return {
    id,
    stepType,
    labels: { init: id, title: id, tooltip: id },
    isComplete: () => false,
    isBatchEnd: true,
    renderAction: () => null,
    batchableTxCall: { to: '0x0000000000000000000000000000000000000002' as Address, data: '0x02' },
    nestedSteps,
  }
}

function renderAlert(steps: TransactionStep[]) {
  return render(
    <ChakraProvider>
      <TxBatchAlert steps={steps} />
    </ChakraProvider>
  )
}

describe('TxBatchAlert', () => {
  beforeEach(() => {
    mockState.isMobile = false
    mockState.shouldBatchTransactions = true
  })

  it('renders single-batch copy for one bundled transaction', () => {
    renderAlert([makeBatchStep('add', 'addLiquidity', [makeApproval('a1')])])

    expect(screen.getByText('Token approval bundling')).toBeInTheDocument()

    expect(screen.getByText(/bundled into a single transaction/i)).toBeInTheDocument()
  })

  it('renders multi-batch copy counting actual transaction steps', () => {
    renderAlert([
      makeBatchStep('batch-1', 'tokenApproval', [makeApproval('a1')]),
      makeBatchStep('add', 'addLiquidity', [makeApproval('a2')]),
    ])

    expect(screen.getByText('Batched transactions')).toBeInTheDocument()
    expect(screen.getByText(/will execute across 2 transactions/i)).toBeInTheDocument()
  })

  it('does not count gasless signature steps as extra transactions', () => {
    const signStep: TransactionStep = {
      id: 'sign-permit2',
      stepType: 'signPermit2',
      details: { gasless: true },
      labels: { init: 'Sign', title: 'Sign', tooltip: 'Sign' },
      isComplete: () => false,
      renderAction: () => null,
    }

    renderAlert([signStep, makeBatchStep('add', 'addLiquidity', [makeApproval('a1')])])

    expect(screen.getByText('Token approval bundling')).toBeInTheDocument()
    expect(screen.getByText(/bundled into a single transaction/i)).toBeInTheDocument()
  })

  it('uses seed pool liquidity copy for initializePool steps', () => {
    renderAlert([
      makeBatchStep('batch-1', 'tokenApproval', [makeApproval('a1')]),
      makeBatchStep('init', 'initializePool', [makeApproval('a2')]),
    ])

    expect(
      screen.getByText(/seed pool liquidity operation will execute across 2 transactions/i)
    ).toBeInTheDocument()
  })

  it('hides alert on mobile or when batching is disabled', () => {
    mockState.isMobile = true
    const { rerender } = renderAlert([makeBatchStep('add', 'addLiquidity', [makeApproval('a1')])])
    expect(screen.queryByText('Token approval bundling')).not.toBeInTheDocument()

    mockState.isMobile = false
    mockState.shouldBatchTransactions = false

    rerender(
      <ChakraProvider>
        <TxBatchAlert steps={[makeBatchStep('add', 'addLiquidity', [makeApproval('a1')])]} />
      </ChakraProvider>
    )

    expect(screen.queryByText('Token approval bundling')).not.toBeInTheDocument()
  })
})
