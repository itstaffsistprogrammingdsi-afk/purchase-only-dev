import { useState, type ReactNode } from 'react'
import { Badge, Button, Drawer, Input } from 'antd'
import { Search, SlidersHorizontal } from 'lucide-react'

export default function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Cari',
  filters,
  activeCount = 0,
  onReset,
  actions,
}: {
  search: string
  onSearchChange: (value: string) => void
  searchPlaceholder?: string
  filters?: ReactNode
  activeCount?: number
  onReset?: () => void
  actions?: ReactNode
}) {
  const [open, setOpen] = useState(false)

  const reset = () => {
    onSearchChange('')
    onReset?.()
  }

  const searchField = (id: string) => (
    <Input
      id={id}
      allowClear
      value={search}
      onChange={(event) => onSearchChange(event.target.value)}
      placeholder={searchPlaceholder}
      prefix={<Search size={16} aria-hidden="true" />}
      aria-label={searchPlaceholder}
    />
  )

  return (
    <>
      <div className="filter-bar filter-bar--desktop">
        <div className="filter-bar__search">{searchField('filter-search-desktop')}</div>
        {filters && <div className="filter-bar__filters">{filters}</div>}
        {activeCount > 0 && onReset && (
          <Button type="link" className="filter-bar__reset" onClick={reset}>
            Reset
          </Button>
        )}
        {actions && <div className="filter-bar__actions">{actions}</div>}
      </div>

      <div className="filter-bar filter-bar--mobile">
        <Button
          icon={<SlidersHorizontal size={17} />}
          onClick={() => setOpen(true)}
          className="filter-trigger"
        >
          Filter
          {activeCount > 0 && <Badge count={activeCount} size="small" className="filter-badge" />}
        </Button>
        {actions && <div className="filter-bar__actions">{actions}</div>}
      </div>

      <Drawer
        title="Filter dan pencarian"
        placement="bottom"
        size="auto"
        open={open}
        onClose={() => setOpen(false)}
        className="filter-drawer"
        footer={
          <div className="filter-drawer__footer">
            <Button onClick={reset}>Reset</Button>
            <Button type="primary" onClick={() => setOpen(false)}>
              Terapkan
            </Button>
          </div>
        }
      >
        <div className="filter-drawer__body">
          <label className="field-label" htmlFor="mobile-filter-search">
            Pencarian
          </label>
          {searchField('mobile-filter-search')}
          {filters && (
            <div className="filter-drawer__filters">
              <span className="field-label">Filter</span>
              {filters}
            </div>
          )}
        </div>
      </Drawer>
    </>
  )
}
