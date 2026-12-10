import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import { apiGet, formatDateTime } from '~/lib/api'
import { useDebouncedValue, useMediaQuery } from '~/lib/hooks'

type AuditEventRow = {
  id: string
  action: string
  resourceType: string
  resourceId: string | null
  requestId: string | null
  ipAddress: string | null
  oldValues: Record<string, unknown> | null
  newValues: Record<string, unknown> | null
  createdAt: string
  actor?: { username: string; fullName: string | null } | null
}

type Facets = { actions: string[]; resourceTypes: string[] }

export default function AuditEventsPage() {
  const mobile = useMediaQuery('(max-width: 1023px)')
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<string | undefined>()
  const [resourceType, setResourceType] = useState<string | undefined>()
  const [selected, setSelected] = useState<AuditEventRow | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const events = useQuery({
    queryKey: ['audit-events'],
    queryFn: () => apiGet<AuditEventRow[]>('/api/audit-events?limit=400'),
  })
  const facets = useQuery({
    queryKey: ['audit-events-facets'],
    queryFn: () => apiGet<Facets>('/api/audit-events/facets'),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (events.data ?? []).filter((row) => {
      if (action && row.action !== action) return false
      if (resourceType && row.resourceType !== resourceType) return false
      if (!needle) return true
      return [row.action, row.resourceType, row.resourceId, row.actor?.username]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [events.data, action, resourceType, debouncedSearch])

  const columns: ColumnsType<AuditEventRow> = [
    {
      title: 'Waktu',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 180,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
    {
      title: 'Aksi',
      dataIndex: 'action',
      key: 'action',
      width: 260,
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: 'Resource',
      key: 'resource',
      width: 220,
      render: (_, row) => (
        <div className="product-cell__text">
          <span>{row.resourceType}</span>
          <span className="product-cell__meta mono">
            {row.resourceId ? row.resourceId.slice(0, 8) : '—'}
          </span>
        </div>
      ),
    },
    {
      title: 'Aktor',
      key: 'actor',
      width: 160,
      render: (_, row) => row.actor?.fullName ?? row.actor?.username ?? 'Sistem',
    },
    {
      title: 'IP',
      dataIndex: 'ipAddress',
      key: 'ipAddress',
      width: 130,
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Button size="small" onClick={() => setSelected(row)}>
          Detail
        </Button>
      ),
    },
  ]

  return (
    <Page
      title="Audit event"
      description="Jejak perubahan purchase, batch, pembelian supplier, master data, dan rekonsiliasi."
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari aksi, resource, atau aktor"
        activeCount={(search ? 1 : 0) + (action ? 1 : 0) + (resourceType ? 1 : 0)}
        onReset={() => {
          setAction(undefined)
          setResourceType(undefined)
        }}
        filters={
          <>
            <Select
              allowClear
              showSearch
              placeholder="Semua aksi"
              value={action}
              onChange={setAction}
              options={(facets.data?.actions ?? []).map((value) => ({ value, label: value }))}
              style={{ width: 220 }}
              aria-label="Filter aksi audit"
            />
            <Select
              allowClear
              showSearch
              placeholder="Semua resource"
              value={resourceType}
              onChange={setResourceType}
              options={(facets.data?.resourceTypes ?? []).map((value) => ({
                value,
                label: value,
              }))}
              style={{ width: 190 }}
              aria-label="Filter resource audit"
            />
          </>
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={events.isLoading}
        error={events.error as Error | null}
        onRetry={() => events.refetch()}
        isFiltered={Boolean(search.trim() || action || resourceType)}
        emptyTitle="Belum ada audit event"
        emptyDescription="Setiap aksi tulis dari aplikasi akan tercatat di sini."
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Audit event</span>
                <span className="data-card__title">{row.action}</span>
                <span className="data-card__subtitle">{row.resourceType}</span>
              </div>
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Aktor</span>
                <span className="value">
                  {row.actor?.fullName ?? row.actor?.username ?? 'Sistem'}
                </span>
              </div>
              <div className="data-card__row">
                <span className="label">Waktu</span>
                <span className="value">{formatDateTime(row.createdAt)}</span>
              </div>
              <div className="data-card__row">
                <span className="label">IP</span>
                <span className="value">{row.ipAddress ?? '—'}</span>
              </div>
            </div>
            <div className="data-card__actions">
              <Button onClick={() => setSelected(row)}>Lihat perubahan</Button>
            </div>
          </>
        )}
      />

      <Drawer
        title="Detail audit event"
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size={mobile ? '100%' : 620}
        destroyOnHidden
        className="app-drawer"
      >
        {selected && (
          <>
            <div className="drawer-summary">
              <div className="drawer-summary__item drawer-summary__item--wide">
                <span className="drawer-summary__label">Aksi</span>
                <span className="drawer-summary__value">{selected.action}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Resource</span>
                <span className="drawer-summary__value">{selected.resourceType}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Resource ID</span>
                <span className="drawer-summary__value mono" style={{ fontSize: 12 }}>
                  {selected.resourceId ?? '—'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Aktor</span>
                <span className="drawer-summary__value">
                  {selected.actor?.fullName ?? selected.actor?.username ?? 'Sistem'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Waktu</span>
                <span className="drawer-summary__value">{formatDateTime(selected.createdAt)}</span>
              </div>
            </div>

            {selected.oldValues && (
              <section className="drawer-section">
                <div className="drawer-section__heading">
                  <h3>Nilai lama</h3>
                </div>
                <pre className="json-block">{JSON.stringify(selected.oldValues, null, 2)}</pre>
              </section>
            )}

            <section className="drawer-section">
              <div className="drawer-section__heading">
                <h3>Nilai baru</h3>
              </div>
              <pre className="json-block">{JSON.stringify(selected.newValues ?? {}, null, 2)}</pre>
            </section>
          </>
        )}
      </Drawer>
    </Page>
  )
}

AuditEventsPage.layout = [AppLayout]
