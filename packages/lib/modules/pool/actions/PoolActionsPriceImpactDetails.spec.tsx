import { ChakraProvider } from '@chakra-ui/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { aBalWethPoolElementMock } from '@repo/lib/test/msw/builders/gqlPoolElement.builders'
import { aUserPoolBalance } from '@repo/lib/test/msw/builders/gqlUserBalance.builders'
import { PoolActionsPriceImpactDetails } from './PoolActionsPriceImpactDetails'

const mockPriceImpact = vi.hoisted(() => ({
  priceImpact: 0.5 as number | string | null | undefined,
  priceImpactLevel: 'high' as 'low' | 'medium' | 'high' | 'max' | 'unknown',
  priceImpactColor: 'font.error',
}))

const mockPool = aBalWethPoolElementMock()
mockPool.dynamicData.totalShares = '100'
mockPool.userBalance = aUserPoolBalance({ totalBalance: '10' })

vi.mock('../PoolProvider', () => ({
  usePool: () => ({ pool: mockPool }),
}))

vi.mock('@repo/lib/modules/price-impact/PriceImpactProvider', () => ({
  usePriceImpact: () => ({
    ...mockPriceImpact,
    PriceImpactIcon: () => null,
  }),
}))

vi.mock('@repo/lib/shared/hooks/useCurrency', () => ({
  useCurrency: () => ({
    toCurrency: (value: { toString(): string } | string | number) => `$${Number(value).toFixed(2)}`,
  }),
}))

describe('PoolActionsPriceImpactDetails', () => {
  it('uses totalUsdFromBprPrice for priceImpactUsd on remove-liquidity and totalUSDValue for maxSlippageUsd', () => {
    mockPriceImpact.priceImpact = 0.5

    render(
      <PoolActionsPriceImpactDetails
        bptAmount={10n * 10n ** 18n}
        slippage="1"
        totalUsdFromBprPrice="1000"
        totalUSDValue="500"
      />,
      { wrapper: ChakraProvider }
    )

    expect(screen.getByText(/\$500\.00/)).toBeInTheDocument()
    expect(screen.getByText(/\$5\.00/)).toBeInTheDocument()
  })

  it('falls back to totalUSDValue on remove-liquidity when totalUsdFromBprPrice is zero or omitted', () => {
    mockPriceImpact.priceImpact = 0.5

    const { rerender } = render(
      <PoolActionsPriceImpactDetails
        bptAmount={10n * 10n ** 18n}
        slippage="1"
        totalUsdFromBprPrice="0"
        totalUSDValue="500"
      />,
      { wrapper: ChakraProvider }
    )

    expect(screen.getByText(/\$250\.00/)).toBeInTheDocument()

    rerender(
      <PoolActionsPriceImpactDetails
        bptAmount={10n * 10n ** 18n}
        slippage="1"
        totalUSDValue="500"
      />
    )

    expect(screen.getByText(/\$250\.00/)).toBeInTheDocument()
  })

  it('uses totalUSDValue for priceImpactUsd on add-liquidity even when totalUsdFromBprPrice is provided', () => {
    mockPriceImpact.priceImpact = 0.5

    render(
      <PoolActionsPriceImpactDetails
        bptAmount={10n * 10n ** 18n}
        isAddLiquidity
        slippage="1"
        totalUsdFromBprPrice="1000"
        totalUSDValue="500"
      />,
      { wrapper: ChakraProvider }
    )

    expect(screen.getByText(/\$250\.00/)).toBeInTheDocument()
    expect(screen.getByText(/\$5\.00/)).toBeInTheDocument()
  })
})
