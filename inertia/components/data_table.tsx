import { useState, type ReactNode } from 'react'
import { Button, Pagination, Skeleton, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import EmptyState from '~/components/empty_state'
import ErrorState from '~/components/error_state'
import { useMediaQuery } from '~/lib/hooks'

type DataTableProps<T> = {
  rows: T[]
  columns: ColumnsType<T>
  rowKey: keyof T | ((row: T) => string)
  loading?: boolean
  error?: Error | null
  onRetry?: () => void
  emptyTitle?: string
  emptyDescription?: ReactNode
  emptyAction?: ReactNode
  isFiltered?: boolean
  mobileCard: (row: T) => ReactNode
  pageSize?: number
  showPagination?: boolean
  scrollX?: number
  virtual?: boolean
}

function keyOf<T>(row: T, rowKey: keyof T | ((row: T) => string)) {
  return typeof rowKey === 'function' ? rowKey(row) : String(row[rowKey])
}

function TableSkeleton({ pageSize, mobile }: { pageSize: number; mobile: boolean }) {
  if (mobile) {
    return (
      <div className="data-card-list" aria-hidden="true">
        {Array.from({ length: Math.min(pageSize, 5) }).map((_, index) => (
          <div className="data-card data-card--skeleton" key={index}>
            <Skeleton
              active
              title={{ width: '55%' }}
              paragraph={{ rows: 2, width: ['75%', '45%'] }}
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="table-skeleton" aria-hidden="true">
      <div className="table-skeleton__head" />
      {Array.from({ length: Math.min(pageSize, 6) }).map((_, index) => (
        <div className="table-skeleton__row" key={index}>
          <Skeleton.Input active size="small" block />
        </div>
      ))}
    </div>
  )
}

export default function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading = false,
  error,
  onRetry,
  emptyTitle = 'Belum ada data',
  emptyDescription,
  emptyAction,
  isFiltered = false,
  mobileCard,
  pageSize = 10,
  showPagination = true,
  scrollX,
  virtual = false,
}: DataTableProps<T>) {
  const mobile = useMediaQuery('(max-width: 1023px)')
  const wideDesktop = useMediaQuery('(min-width: 1200px)')
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(pageSize)

  const lastPage = Math.max(1, Math.ceil(rows.length / size))
  const safePage = Math.min(page, lastPage)

  if (error) {
    return (
      <ErrorState
        title="Data gagal dimuat"
        description={error.message}
        action={onRetry ? <Button onClick={onRetry}>Coba lagi</Button> : undefined}
      />
    )
  }

  if (loading) return <TableSkeleton pageSize={pageSize} mobile={mobile} />

  if (rows.length === 0) {
    if (isFiltered) {
      return (
        <EmptyState
          title="Tidak ada hasil"
          description="Coba ubah kata kunci atau reset filter untuk melihat data lainnya."
        />
      )
    }
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
  }

  if (virtual && wideDesktop && rows.length > 200) {
    return (
      <div className="data-table data-table--virtual">
        <Table<T>
          virtual
          rowKey={rowKey as never}
          columns={columns}
          dataSource={rows}
          pagination={false}
          scroll={{ x: scrollX ?? 1060, y: 620 }}
          tableLayout="fixed"
        />
      </div>
    )
  }

  if (mobile) {
    const start = (safePage - 1) * size
    const paged = rows.slice(start, start + size)

    return (
      <div className="data-table-mobile">
        <div className="data-card-list">
          {paged.map((row) => (
            <article className="data-card" key={keyOf(row, rowKey)}>
              {mobileCard(row)}
            </article>
          ))}
        </div>
        {showPagination && rows.length > size && (
          <div className="data-pagination">
            <Pagination
              simple
              current={safePage}
              pageSize={size}
              total={rows.length}
              onChange={setPage}
              showSizeChanger={false}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="data-table">
      <Table<T>
        rowKey={rowKey as never}
        columns={columns}
        dataSource={rows}
        pagination={
          showPagination
            ? {
                current: safePage,
                pageSize: size,
                total: rows.length,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total, range) => `${range[0]}–${range[1]} dari ${total} data`,
                onChange: (nextPage, nextSize) => {
                  setPage(nextPage)
                  if (nextSize) setSize(nextSize)
                },
              }
            : false
        }
        scroll={scrollX ? { x: scrollX } : undefined}
        tableLayout="auto"
      />
    </div>
  )
}
