import { VStack, HStack, Text } from '@chakra-ui/react'
import { InfoIconPopover } from '../../InfoIconPopover'
import { PoolCreationCheckbox } from '../../PoolCreationCheckbox'
import { usePoolCreationForm } from '../../PoolCreationFormProvider'
import { useEffect } from 'react'
import { usePoolHooksContract } from './usePoolHooksContract'
import { isStableSurgePool, isAutoRangePool, isGyroEllipticPool } from '../../helpers'
import { isDev } from '@repo/lib/config/app.config'
import { useWatch } from 'react-hook-form'
import { TooltipWithTouch } from '@repo/lib/shared/components/tooltips/TooltipWithTouch'

export function LiquidityManagement() {
  const { poolCreationForm } = usePoolCreationForm()

  const [poolType, enableDonation, disableUnbalancedLiquidity, poolHooksContract, network] =
    useWatch({
      control: poolCreationForm.control,
      name: [
        'poolType',
        'enableDonation',
        'disableUnbalancedLiquidity',
        'poolHooksContract',
        'network',
      ],
    })

  const { hookFlags } = usePoolHooksContract(poolHooksContract, network)

  useEffect(() => {
    // default to disabling unbalanced liquidity for Gyro E-CLP pools
    if (isGyroEllipticPool(poolType)) {
      poolCreationForm.setValue('disableUnbalancedLiquidity', true)
    }
  }, [poolType])

  useEffect(() => {
    // if contract has this flag set to true, enforce `disableUnbalancedLiquidity: true` to avoid tx revert
    if (hookFlags?.enableHookAdjustedAmounts) {
      poolCreationForm.setValue('disableUnbalancedLiquidity', true)
      return
    }

    // the stable surge pool factory only supports `disableUnbalancedLiquidity: false`
    if (isStableSurgePool(poolType)) {
      poolCreationForm.setValue('disableUnbalancedLiquidity', false)
      return
    }

    // outside dev the toggle is hidden; ensure GYROE stays disabled and other pools stay enabled
    if (!isDev) {
      poolCreationForm.setValue('disableUnbalancedLiquidity', isGyroEllipticPool(poolType))
    }
  }, [hookFlags, poolType])

  const isUnbalancedToggleDisabled =
    isStableSurgePool(poolType) || hookFlags?.enableHookAdjustedAmounts

  const isDonationToggleDisabled = isAutoRangePool(poolType)

  const donationsToolTip = isDonationToggleDisabled
    ? 'The selected pool type does not allow donations to be enabled'
    : 'Option to add liquidity to a pool without minting additional LP tokens. Most pools should NOT allow donations. Only recommended for advanced users.'

  if (!isDev) return null

  return (
    <VStack align="start" spacing="md" w="full">
      <HStack>
        <Text fontWeight="bold" textAlign="start" w="full">
          Liquidity management
        </Text>
        <InfoIconPopover message="Flags related to adding/removing liquidity" />
      </HStack>
      <TooltipWithTouch
        isHidden={!isStableSurgePool(poolType)}
        label="The stable surge pool factory requires unbalanced joins and removes to be enabled"
        placement="right"
      >
        <PoolCreationCheckbox
          isChecked={!disableUnbalancedLiquidity}
          isDisabled={isUnbalancedToggleDisabled}
          label="Allow unbalanced joins and removes"
          onChange={e => poolCreationForm.setValue('disableUnbalancedLiquidity', !e.target.checked)}
        />
      </TooltipWithTouch>
      <TooltipWithTouch label={donationsToolTip} placement="right">
        <PoolCreationCheckbox
          isChecked={enableDonation}
          isDisabled={isDonationToggleDisabled}
          label="Allow donations"
          onChange={e => poolCreationForm.setValue('enableDonation', e.target.checked)}
        />
      </TooltipWithTouch>
    </VStack>
  )
}
