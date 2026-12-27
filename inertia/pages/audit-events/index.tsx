import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import { apiGet, formatDateTime } from '~/lib/api'
import { auditActionLabel, auditResourceLabel } from '~/lib/audit_labels'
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
      return [
        row.action,
        auditActionLabel(row.action),
        row.resourceType,
        auditResourceLabel(row.resourceType),
        row.resourceId,
        row.actor?.username,
      ]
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
      title: 'Aktivitas',
      dataIndex: 'action',
      key: 'action',
      width: 280,
      render: (value: string) => <span style={{ fontWeight: 500 }}>{auditActionLabel(value)}</span>,
    },
    {
      title: 'Jenis data',
      key: 'resource',
      width: 220,
      render: (_, row) => (
        <div className="product-cell__text">
          <span>{auditResourceLabel(row.resourceType)}</span>
          <span className="product-cell__meta mono">
            {row.resourceId ? row.resourceId.slice(0, 8) : '-'}
          </span>
        </div>
      ),
    },
    {
      title: 'Pelaku',
      key: 'actor',
      width: 160,
      render: (_, row) => row.actor?.fullName ?? row.actor?.username ?? 'Sistem',
    },
    {
      title: 'Alamat IP',
      dataIndex: 'ipAddress',
      key: 'ipAddress',
      width: 130,
      render: (value: string | null) => value ?? '-',
    },
    {
      title: '',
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
      title="Riwayat Aktivitas"
      description="Catatan perubahan permintaan, batch, pembelian, data master, kode label, dan rekonsiliasi."
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari aktivitas, jenis data, atau pelaku"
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
              placeholder="Semua aktivitas"
              value={action}
              onChange={setAction}
              options={(facets.data?.actions ?? []).map((value) => ({
                value,
                label: auditActionLabel(value),
              }))}
              style={{ width: 220 }}
              aria-label="Filter aktivitas"
            />
            <Select
              allowClear
              showSearch
              placeholder="Semua jenis data"
              value={resourceType}
              onChange={setResourceType}
              options={(facets.data?.resourceTypes ?? []).map((value) => ({
                value,
                label: auditResourceLabel(value),
              }))}
              style={{ width: 190 }}
              aria-label="Filter jenis data"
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
        emptyTitle="Belum ada riwayat aktivitas"
        emptyDescription="Setiap perubahan data dari aplikasi akan tercatat di sini."
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Riwayat aktivitas</span>
                <span className="data-card__title">{auditActionLabel(row.action)}</span>
                <span className="data-card__subtitle">{auditResourceLabel(row.resourceType)}</span>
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
                <span className="value">{row.ipAddress ?? '-'}</span>
              </div>
            </div>
            <div className="data-card__actions">
              <Button onClick={() => setSelected(row)}>Lihat perubahan</Button>
            </div>
          </>
        )}
      />

      <Drawer
        title="Detail aktivitas"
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
                <span className="drawer-summary__label">Aktivitas</span>
                <span className="drawer-summary__value">{auditActionLabel(selected.action)}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Jenis data</span>
                <span className="drawer-summary__value">
                  {auditResourceLabel(selected.resourceType)}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">ID data</span>
                <span className="drawer-summary__value mono" style={{ fontSize: 12 }}>
                  {selected.resourceId ?? '-'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Pelaku</span>
                <span className="drawer-summary__value">
                  {selected.actor?.fullName ?? selected.actor?.username ?? 'Sistem'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Waktu</span>
                <span className="drawer-summary__value">{formatDateTime(selected.createdAt)}</span>
              </div>
            </div>

            <section className="drawer-section">
              <details className="audit-raw-details">
                <summary>Detail teknis (JSON)</summary>
                {selected.oldValues && (
                  <>
                    <h4>Nilai sebelumnya</h4>
                    <pre className="json-block">{JSON.stringify(selected.oldValues, null, 2)}</pre>
                  </>
                )}
                <h4>Nilai sesudah</h4>
                <pre className="json-block">
                  {JSON.stringify(selected.newValues ?? {}, null, 2)}
                </pre>
              </details>
            </section>
          </>
        )}
      </Drawer>
    </Page>
  )
}

AuditEventsPage.layout = [AppLayout]
