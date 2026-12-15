import { ChakraProvider } from '@chakra-ui/react'
import { PoolType } from '@frontier-fi/sdk'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm, UseFormReturn } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_POOL_CREATION_FORM } from '../../constants'
import type { PoolCreationForm } from '../../types'
import { LiquidityManagement } from './LiquidityManagement'

const mockEnv = vi.hoisted(() => ({ isDev: true }))

const mockHookFlags = vi.hoisted(() => ({
  hookFlags: undefined as { enableHookAdjustedAmounts?: boolean } | undefined,
}))

vi.mock('@repo/lib/config/app.config', async importOriginal => {
  const actual = await importOriginal<typeof import('@repo/lib/config/app.config')>()
  return {
    ...actual,
    get isDev() {
      return mockEnv.isDev
    },
  }
})

vi.mock('./usePoolHooksContract', () => ({
  usePoolHooksContract: () => ({ hookFlags: mockHookFlags.hookFlags }),
}))

let formRef: UseFormReturn<PoolCreationForm>

vi.mock('../../PoolCreationFormProvider', () => ({
  usePoolCreationForm: () => ({
    poolCreationForm: formRef,
  }),
}))

function TestHarness({ initial }: { initial?: Partial<PoolCreationForm> }) {
  formRef = useForm<PoolCreationForm>({
    defaultValues: { ...INITIAL_POOL_CREATION_FORM, ...initial },
    mode: 'all',
  })

  return <LiquidityManagement />
}

describe('LiquidityManagement', () => {
  afterEach(() => {
    mockEnv.isDev = true
    mockHookFlags.hookFlags = undefined
  })

  describe('when isDev is false', () => {
    it('renders nothing and sets disableUnbalancedLiquidity to true for GYROE pools', async () => {
      mockEnv.isDev = false

      render(
        <TestHarness initial={{ poolType: PoolType.GyroE, disableUnbalancedLiquidity: false }} />,
        {
          wrapper: ChakraProvider,
        }
      )

      expect(screen.queryByText('Liquidity management')).toBeNull()
      expect(screen.queryByText('Allow unbalanced joins and removes')).toBeNull()
      expect(screen.queryByText('Allow donations')).toBeNull()

      await waitFor(() => {
        expect(formRef.getValues('disableUnbalancedLiquidity')).toBe(true)
      })
    })

    it('sets disableUnbalancedLiquidity to false for non-GYROE pools unless hook forces it', async () => {
      mockEnv.isDev = false

      const { rerender } = render(
        <TestHarness initial={{ poolType: PoolType.Weighted, disableUnbalancedLiquidity: true }} />,
        { wrapper: ChakraProvider }
      )

      await waitFor(() => {
        expect(formRef.getValues('disableUnbalancedLiquidity')).toBe(false)
      })

      mockHookFlags.hookFlags = { enableHookAdjustedAmounts: true }

      rerender(
        <TestHarness initial={{ poolType: PoolType.Weighted, disableUnbalancedLiquidity: false }} />
      )

      await waitFor(() => {
        expect(formRef.getValues('disableUnbalancedLiquidity')).toBe(true)
      })
    })
  })

  describe('when isDev is true', () => {
    it('renders both toggles, defaults GYROE disableUnbalancedLiquidity to true, and allows toggling', async () => {
      mockEnv.isDev = true

      render(<TestHarness initial={{ poolType: PoolType.GyroE }} />, {
        wrapper: ChakraProvider,
      })

      expect(screen.getByText('Liquidity management')).toBeVisible()

      const unbalancedCheckbox = screen.getByRole('checkbox', {
        name: 'Allow unbalanced joins and removes',
      })

      const donationsCheckbox = screen.getByRole('checkbox', { name: 'Allow donations' })

      expect(unbalancedCheckbox).toBeVisible()
      expect(donationsCheckbox).toBeVisible()

      await waitFor(() => {
        expect(formRef.getValues('disableUnbalancedLiquidity')).toBe(true)
      })

      expect(unbalancedCheckbox).not.toBeChecked()

      fireEvent.click(unbalancedCheckbox)

      await waitFor(() => {
        expect(formRef.getValues('disableUnbalancedLiquidity')).toBe(false)
      })

      expect(unbalancedCheckbox).toBeChecked()
    })
  })
})
