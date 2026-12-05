import { ChakraProvider } from '@chakra-ui/react'
import { GqlChainValues, GqlPoolEventTypeValues } from '@repo/lib/shared/services/api/graphql-enums'
import { aGqlPoolMinimalMock } from '@repo/lib/test/msw/builders/gqlPoolMinimal.builders'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PoolEventItem } from '../pool/usePoolEvents'
import { ActivityPage } from './ActivityPage'

const mockUseMultiChainPoolEvents = vi.fn()
const mockUseQuery = vi.fn()
const mockUseSupportedNetworks = vi.fn()

vi.mock('./useMultiChainPoolEvents', () => ({
  useMultiChainPoolEvents: (...args: unknown[]) => mockUseMultiChainPoolEvents(...args),
}))

vi.mock('@apollo/client/react', async importOriginal => {
  const actual = await importOriginal<typeof import('@apollo/client/react')>()
  return {
    ...actual,
    useQuery: (...args: unknown[]) => mockUseQuery(...args),
  }
})

vi.mock('../chains/useSupportedNetworks', () => ({
  useSupportedNetworks: () => mockUseSupportedNetworks(),
}))

vi.mock('../tokens/TokensProvider', () => ({
  useTokens: () => ({
    getToken: () => undefined,
  }),
}))

vi.mock('../pool/metadata/usePoolMetadata', () => ({
  usePoolMetadata: () => ({ name: undefined, iconUrl: undefined }),
}))

vi.mock('../user/EnsOrAddress', () => ({
  EnsOrAddress: ({ userAddress }: { userAddress: string }) => (
    <span data-testid="ens-address">{userAddress.slice(0, 6)}</span>
  ),
}))

vi.mock('@repo/lib/shared/hooks/useCurrency', () => ({
  useCurrency: () => ({
    toCurrency: (val: string | number) => `$${Number(val).toFixed(2)}`,
  }),
}))

vi.mock('@repo/lib/shared/components/containers/FadeInOnView', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

function renderActivityPage(searchParams?: string) {
  return render(
    <NuqsTestingAdapter searchParams={searchParams}>
      <ChakraProvider>
        <ActivityPage />
      </ChakraProvider>
    </NuqsTestingAdapter>
  )
}

function makeSwapEvent(index: number, overrides: Partial<PoolEventItem> = {}): PoolEventItem {
  const baseTimestamp = Math.floor(Date.now() / 1000) - index * 60
  return {
    __typename: 'GqlPoolSwapEventV3',
    id: `evt-${index}`,
    poolId: '0x0000000000000000000000000000000000001111',
    chain: GqlChainValues.Base,
    timestamp: baseTimestamp,
    tx: `0xtx${index}`,
    type: GqlPoolEventTypeValues.Swap,
    valueUSD: 100 + index,
    userAddress: `0x00000000000000000000000000000000000000${String(index).padStart(2, '0')}`,
    sender: `0x00000000000000000000000000000000000000${String(index).padStart(2, '0')}`,
    tokenIn: {
      __typename: 'GqlPoolEventAmount',
      address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      amount: '1',
    },
    tokenOut: {
      __typename: 'GqlPoolEventAmount',
      address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      amount: '2',
    },
    ...overrides,
  } as PoolEventItem
}

describe('ActivityPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    mockUseSupportedNetworks.mockReturnValue([
      GqlChainValues.Mainnet,
      GqlChainValues.Base,
      GqlChainValues.Monad,
    ])
  })

  it('queries up to 100 events across active networks and renders pool pills linked to the pool page', () => {
    const pool = aGqlPoolMinimalMock({
      id: '0x0000000000000000000000000000000000001111',
      address: '0x0000000000000000000000000000000000001111',
      chain: GqlChainValues.Base,
      protocolVersion: 3,
      poolTokens: [
        {
          __typename: 'GqlPoolTokenDetail',
          id: 'pt-weth',
          address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          symbol: 'WETH',
          name: 'Wrapped Ether',
          decimals: 18,
          index: 0,
          balance: '10',
          balanceUSD: '20000',
          priceRate: '1',
          weight: '0.5',
          hasNestedPool: false,
          isAllowed: true,
          isErc4626: false,
          chain: GqlChainValues.Base,
          chainId: 8453,
          logoURI: null,
          canUseBufferForSwaps: null,
          useWrappedForAddRemove: null,
          useUnderlyingForAddRemove: null,
          priceRateProvider: null,
          priceRateProviderData: null,
          nestedPool: null,
          maxDeposit: null,
          maxWithdraw: null,
          underlyingToken: null,
          erc4626ReviewData: null,
        },
        {
          __typename: 'GqlPoolTokenDetail',
          id: 'pt-usdc',
          address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
          index: 1,
          balance: '20000',
          balanceUSD: '20000',
          priceRate: '1',
          weight: '0.5',
          hasNestedPool: false,
          isAllowed: true,
          isErc4626: false,
          chain: GqlChainValues.Base,
          chainId: 8453,
          logoURI: null,
          canUseBufferForSwaps: null,
          useWrappedForAddRemove: null,
          useUnderlyingForAddRemove: null,
          priceRateProvider: null,
          priceRateProviderData: null,
          nestedPool: null,
          maxDeposit: null,
          maxWithdraw: null,
          underlyingToken: null,
          erc4626ReviewData: null,
        },
      ],
    })

    const eventWithPool = makeSwapEvent(1, { poolId: pool.id, chain: GqlChainValues.Base })

    const eventWithoutPool = makeSwapEvent(2, {
      poolId: '0x0000000000000000000000000000000000002222',
      chain: GqlChainValues.Monad,
    })

    mockUseMultiChainPoolEvents.mockReturnValue({
      loading: false,
      poolEvents: [eventWithPool, eventWithoutPool],
      error: undefined,
    })

    mockUseQuery.mockReturnValue({
      loading: false,
      data: { pools: [pool] },
      previousData: undefined,
    })

    renderActivityPage()

    expect(mockUseMultiChainPoolEvents).toHaveBeenCalledWith({
      chains: [GqlChainValues.Mainnet, GqlChainValues.Base, GqlChainValues.Monad],
      first: 100,
      type: undefined,
    })

    // Hydrated pool renders token pills wrapped in a link to the pool detail page
    const poolLinks = screen.getAllByRole('link')

    const hydratedPoolLink = poolLinks.find(
      link => link.getAttribute('href') === `/pools/base/v3/${pool.id}`
    )

    expect(hydratedPoolLink).toBeDefined()
    expect(within(hydratedPoolLink!).getAllByText('WETH').length).toBeGreaterThan(0)
    expect(within(hydratedPoolLink!).getAllByText('USDC').length).toBeGreaterThan(0)

    // Fallback pool (not returned by GetPools) still renders a link to its v3 pool page
    expect(
      poolLinks.some(
        link =>
          link.getAttribute('href') === '/pools/monad/v3/0x0000000000000000000000000000000000002222'
      )
    ).toBe(true)
  })

  it('filters by action tab and by network query param, strips disabled chains, and paginates 10 rows per page', () => {
    const events = Array.from({ length: 12 }, (_, i) => makeSwapEvent(i + 1))

    mockUseMultiChainPoolEvents.mockReturnValue({
      loading: false,
      poolEvents: events,
      error: undefined,
    })

    mockUseQuery.mockReturnValue({
      loading: false,
      data: { pools: [] },
      previousData: undefined,
    })

    // SEPOLIA is not in supportedNetworks and should be ignored
    renderActivityPage('?networks=SEPOLIA,BASE')

    expect(mockUseMultiChainPoolEvents).toHaveBeenCalledWith({
      chains: [GqlChainValues.Base],
      first: 100,
      type: undefined,
    })

    // 10 rows shown on page 1 out of 12 total
    expect(screen.getAllByTestId('ens-address')).toHaveLength(10)

    // Navigate to page 2 -> 2 remaining rows
    fireEvent.click(screen.getByRole('button', { name: 'next page' }))
    expect(screen.getAllByTestId('ens-address')).toHaveLength(2)

    // Switching tab to Swaps resets pagination to page 1 and queries with type=SWAP
    fireEvent.click(screen.getByText('Swaps'))

    expect(mockUseMultiChainPoolEvents).toHaveBeenLastCalledWith({
      chains: [GqlChainValues.Base],
      first: 100,
      type: GqlPoolEventTypeValues.Swap,
    })

    expect(screen.getAllByTestId('ens-address')).toHaveLength(10)
  })

  it('sorts rows by value when clicking the Value header', () => {
    const smallEvent = makeSwapEvent(1, { valueUSD: 50 })
    const bigEvent = makeSwapEvent(2, { valueUSD: 9999 })

    mockUseMultiChainPoolEvents.mockReturnValue({
      loading: false,
      poolEvents: [smallEvent, bigEvent],
      error: undefined,
    })

    mockUseQuery.mockReturnValue({
      loading: false,
      data: { pools: [] },
      previousData: undefined,
    })

    renderActivityPage()

    // Default sort is Time desc: event 1 is newer than event 2
    const rowsBefore = screen.getAllByText(/\$\d+\.\d{2}/).map(el => el.textContent)
    expect(rowsBefore).toEqual(['$50.00', '$9999.00'])

    fireEvent.click(screen.getByRole('button', { name: 'Value' }))
    const rowsAfterDesc = screen.getAllByText(/\$\d+\.\d{2}/).map(el => el.textContent)
    expect(rowsAfterDesc).toEqual(['$9999.00', '$50.00'])

    fireEvent.click(screen.getByRole('button', { name: 'Value' }))
    const rowsAfterAsc = screen.getAllByText(/\$\d+\.\d{2}/).map(el => el.textContent)
    expect(rowsAfterAsc).toEqual(['$50.00', '$9999.00'])
  })
})
