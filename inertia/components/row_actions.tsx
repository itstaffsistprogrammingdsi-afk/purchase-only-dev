import { Button, Dropdown, type MenuProps } from 'antd'
import { MoreHorizontal } from 'lucide-react'

export type RowAction = {
  key: string
  label: string
  danger?: boolean
  disabled?: boolean
  onClick: () => void
}

export default function RowActions({
  items,
  label = 'Aksi baris',
}: {
  items: RowAction[]
  label?: string
}) {
  if (items.length === 0) return <span className="muted">—</span>

  const menu: MenuProps = {
    items: items.map((item) => ({
      key: item.key,
      label: item.label,
      danger: item.danger,
      disabled: item.disabled,
    })),
    onClick: ({ key }) => {
      const item = items.find((candidate) => candidate.key === key)
      item?.onClick()
    },
  }

  return (
    <Dropdown menu={menu} trigger={['click']} placement="bottomRight">
      <Button
        type="text"
        className="row-actions"
        icon={<MoreHorizontal size={18} />}
        aria-label={label}
      />
    </Dropdown>
  )
}
