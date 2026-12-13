import { Select, type SelectProps } from 'antd'
import { currencyOptions } from '@shared/currencies'

export function CurrencySelect(props: SelectProps) {
  return (
    <Select
      {...props}
      showSearch
      optionFilterProp="label"
      options={currencyOptions}
      style={{ width: '100%', ...props.style }}
    />
  )
}
