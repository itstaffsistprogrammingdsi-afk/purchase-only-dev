import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Drawer, Form, Input, Modal, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Play } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import StatusTag from '~/components/status_tag'
import StatCard from '~/components/stat_card'
import { ConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, formatDate, formatDateTime, formatQuantity } from '~/lib/api'
import { useDebouncedValue, useMediaQuery } from '~/lib/hooks'

type RunRow = {
  id: string
  runDate: string
  cutoffAt: string
  startedAt: string
  completedAt: string | null
  status: string
  summary: Record<string, unknown> | null
  exceptionsCount: number
  openCount: number
  starter?: { username: string; fullName: string | null } | null
}

type ExceptionRow = {
  id: string
  exceptionType: string
  orderedQty: string
  receivedQty: string
  storedQty: string
  varianceQty: string
  status: string
  resolutionNotes: string | null
  acknowledgedAt: string | null
  resolvedAt: string | null
  purchaseDetail?: {
    id: string
    product?: { name: string; code: string } | null
  } | null
  owner?: { username: string } | null
}

type RunDetail = RunRow & {
  exceptions: ExceptionRow[]
}

const exceptionLabels: Record<string, string> = {
  over_receipt: 'Barang diterima lebih banyak',
  under_receipt: 'Barang diterima kurang',
  storage_gap: 'Belum semua tersimpan',
  duplicate_candidate: 'Kemungkinan data ganda',
  missing_bridge: 'Data batch/pembelian tidak terhubung',
  missing_master: 'Tujuan barang belum diisi',
  total_mismatch: 'Total nilai tidak cocok',
  orphan_reference: 'Data rincian tidak ditemukan',
}

const runRoles = ['superadmin', 'procurement']

export default function ReconciliationPage() {
  const page = usePage()
  const role = page.props.user?.role ?? ''
  const canRun = runRoles.includes(role)
  const canHandle = [...runRoles, 'main_warehouse_supervisor'].includes(role)
  const mobile = useMediaQuery('(max-width: 1023px)')
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string | undefined>()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [resolving, setResolving] = useState<ExceptionRow | null>(null)
  const [resolveForm] = Form.useForm()
  const debouncedSearch = useDebouncedValue(search)

  const runs = useQuery({
    queryKey: ['reconciliation-runs'],
    queryFn: () => apiGet<RunRow[]>('/api/reconciliation/runs'),
  })
  const detail = useQuery({
    queryKey: ['reconciliation-run', selectedId],
    queryFn: () => apiGet<RunDetail>(`/api/reconciliation/runs/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['reconciliation-runs'] })
    if (selectedId) {
      await queryClient.invalidateQueries({ queryKey: ['reconciliation-run', selectedId] })
    }
  }

  const run = useMutation({
    mutationFn: () => apiSend<RunRow>('POST', '/api/reconciliation/runs'),
    onSuccess: async (created) => {
      message.success('Pemeriksaan selesai dijalankan')
      await refresh()
      setSelectedId(created.id)
    },
    onError: (error: Error) => message.error(error.message),
  })

  const acknowledge = useMutation({
    mutationFn: (exceptionId: string) =>
      apiSend('POST', `/api/reconciliation/exceptions/${exceptionId}/acknowledge`),
    onSuccess: async () => {
      message.success('Pengecualian dikonfirmasi')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const resolve = useMutation({
    mutationFn: ({ exceptionId, notes }: { exceptionId: string; notes: string }) =>
      apiSend('POST', `/api/reconciliation/exceptions/${exceptionId}/resolve`, { notes }),
    onSuccess: async () => {
      message.success('Pengecualian diselesaikan')
      setResolving(null)
      resolveForm.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (runs.data ?? []).filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false
      if (!needle) return true
      return [row.id, row.status, row.runDate, row.starter?.username]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [runs.data, debouncedSearch, statusFilter])

  const openExceptions = (runs.data ?? []).reduce((total, row) => total + row.openCount, 0)

  const columns: ColumnsType<RunRow> = [
    {
      title: 'Tanggal',
      dataIndex: 'runDate',
      key: 'runDate',
      width: 140,
      render: (value: string) => <span className="tabular">{formatDate(value)}</span>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: 'Dijalankan',
      dataIndex: 'startedAt',
      key: 'startedAt',
      width: 180,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
    {
      title: 'Temuan',
      dataIndex: 'exceptionsCount',
      key: 'exceptionsCount',
      align: 'right',
      width: 100,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Terbuka',
      dataIndex: 'openCount',
      key: 'openCount',
      align: 'right',
      width: 100,
      render: (value: number) => (
        <span
          className="tabular"
          style={{ color: value > 0 ? 'var(--tone-warning-fg)' : undefined }}
        >
          {formatQuantity(value)}
        </span>
      ),
    },
    {
      title: 'Oleh',
      key: 'starter',
      width: 160,
      render: (_, row) => row.starter?.fullName ?? row.starter?.username ?? '-',
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Button size="small" onClick={() => setSelectedId(row.id)}>
          Buka
        </Button>
      ),
    },
  ]

  return (
    <Page
      title="Rekonsiliasi"
      description="Bandingkan jumlah yang dipesan, diterima, dan tersimpan. Temuan yang belum selesai akan diperiksa lagi sampai diperbaiki."
      actions={
        canRun ? (
          <ConfirmAction
            title="Jalankan pemeriksaan sekarang?"
            description="Semua rincian pembelian yang sudah selesai akan diperiksa. Temuan yang belum selesai akan diperbarui, bukan diduplikasi."
            okText="Jalankan"
            type="primary"
            icon={<Play size={16} />}
            loading={run.isPending}
            onConfirm={() => run.mutate()}
          >
            Jalankan pemeriksaan
          </ConfirmAction>
        ) : undefined
      }
    >
      <div className="stats-grid monitoring-stats">
        <StatCard
          label="Total pemeriksaan"
          value={runs.data?.length ?? 0}
          hint="Riwayat pemeriksaan"
        />
        <StatCard
          label="Temuan terbuka"
          value={openExceptions}
          hint="Perlu ditindaklanjuti"
          tone={openExceptions > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="Pemeriksaan selesai"
          value={(runs.data ?? []).filter((row) => row.status === 'completed').length}
          hint="Berhasil dieksekusi"
        />
        <StatCard
          label="Terakhir"
          value={runs.data?.[0]?.startedAt ? formatDate(runs.data[0].startedAt) : '-'}
          hint={
            runs.data?.[0]?.startedAt
              ? formatDateTime(runs.data[0].startedAt)
              : 'Waktu pemeriksaan terakhir'
          }
        />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari tanggal, status, atau pelaksana"
        activeCount={(search ? 1 : 0) + (statusFilter ? 1 : 0)}
        onReset={() => setStatusFilter(undefined)}
        filters={
          <Select
            allowClear
            placeholder="Semua status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'completed', label: 'Selesai' },
              { value: 'running', label: 'Berjalan' },
              { value: 'failed', label: 'Gagal' },
            ]}
            style={{ width: 170 }}
            aria-label="Filter status rekonsiliasi"
          />
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={runs.isLoading}
        error={runs.error as Error | null}
        onRetry={() => runs.refetch()}
        isFiltered={Boolean(search.trim() || statusFilter)}
        emptyTitle="Belum ada pemeriksaan"
        emptyDescription="Jalankan pemeriksaan untuk membandingkan penerimaan dan penyimpanan."
        emptyAction={
          canRun ? (
            <ConfirmAction
              title="Jalankan pemeriksaan pertama?"
              description="Seluruh rincian pembelian yang sudah selesai akan diperiksa dan temuannya dicatat."
              okText="Jalankan"
              type="primary"
              icon={<Play size={16} />}
              loading={run.isPending}
              onConfirm={() => run.mutate()}
            >
              Jalankan pemeriksaan
            </ConfirmAction>
          ) : undefined
        }
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Pemeriksaan data</span>
                <span className="data-card__title">{formatDate(row.runDate)}</span>
                <span className="data-card__subtitle">{formatDateTime(row.startedAt)}</span>
              </div>
              <StatusTag status={row.status} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Temuan</span>
                <span className="value">{formatQuantity(row.exceptionsCount)}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Terbuka</span>
                <span className="value">{formatQuantity(row.openCount)}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Oleh</span>
                <span className="value">
                  {row.starter?.fullName ?? row.starter?.username ?? '-'}
                </span>
              </div>
            </div>
            <div className="data-card__actions">
              <Button onClick={() => setSelectedId(row.id)}>Lihat temuan</Button>
            </div>
          </>
        )}
      />

      <Drawer
        title={
          detail.data ? `Pemeriksaan ${formatDate(detail.data.runDate)}` : 'Detail pemeriksaan'
        }
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size={mobile ? '100%' : 820}
        destroyOnHidden
        className="app-drawer"
      >
        {detail.isError && <p className="field__error">{(detail.error as Error).message}</p>}
        {detail.data && (
          <>
            <div className="drawer-summary">
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Status</span>
                <span className="drawer-summary__value">
                  <StatusTag status={detail.data.status} />
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Dipotong sampai</span>
                <span className="drawer-summary__value">
                  {formatDateTime(detail.data.cutoffAt)}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Detail dicek</span>
                <span className="drawer-summary__value">
                  {formatQuantity(Number(detail.data.summary?.detailsChecked ?? 0))}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Temuan</span>
                <span className="drawer-summary__value">
                  {formatQuantity(Number(detail.data.summary?.exceptionsFound ?? 0))}
                </span>
              </div>
            </div>

            <section className="drawer-section">
              <div className="drawer-section__heading">
                <h3>Daftar temuan</h3>
                <span className="muted tabular">{detail.data.exceptions.length}</span>
              </div>
              <div className="item-list">
                {detail.data.exceptions.map((exception) => (
                  <div className="item-row" key={exception.id}>
                    <div className="item-row__main">
                      <span className="item-row__title">
                        {exceptionLabels[exception.exceptionType] ?? exception.exceptionType}
                      </span>
                      <span className="item-row__meta">
                        {exception.purchaseDetail?.product?.name ?? 'Detail'} · dipesan{' '}
                        {formatQuantity(exception.orderedQty)} · diterima{' '}
                        {formatQuantity(exception.receivedQty)} · tersimpan{' '}
                        {formatQuantity(exception.storedQty)}
                      </span>
                      <span className="item-row__meta">
                        Selisih {formatQuantity(exception.varianceQty)}
                        {exception.resolutionNotes ? ` · ${exception.resolutionNotes}` : ''}
                      </span>
                      <div style={{ marginTop: 8 }}>
                        <StatusTag status={exception.status} />
                      </div>
                    </div>
                    {canHandle && ['open', 'acknowledged'].includes(exception.status) && (
                      <div className="item-row__actions">
                        {exception.status === 'open' && (
                          <Button
                            size="small"
                            loading={acknowledge.isPending}
                            onClick={() => acknowledge.mutate(exception.id)}
                          >
                            Konfirmasi
                          </Button>
                        )}
                        <Button size="small" type="primary" onClick={() => setResolving(exception)}>
                          Selesaikan
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {detail.data.exceptions.length === 0 && (
                  <p className="muted">Tidak ada temuan pada pemeriksaan ini.</p>
                )}
              </div>
            </section>
          </>
        )}
      </Drawer>

      <Modal
        title="Selesaikan temuan"
        open={Boolean(resolving)}
        onCancel={() => setResolving(null)}
        onOk={() => resolveForm.submit()}
        okText="Selesaikan"
        cancelText="Batal"
        confirmLoading={resolve.isPending}
        destroyOnHidden
        className="app-modal"
      >
        <p className="muted" style={{ marginBottom: 16 }}>
          Jelaskan tindakan yang sudah dilakukan agar temuan ini tidak muncul lagi.
        </p>
        <Form
          form={resolveForm}
          layout="vertical"
          onFinish={(values) => {
            if (!resolving) return
            resolve.mutate({ exceptionId: resolving.id, notes: values.notes })
          }}
        >
          <Form.Item
            name="notes"
            label="Catatan penyelesaian"
            rules={[{ required: true, message: 'Isi catatan penyelesaian.' }]}
          >
            <Input.TextArea rows={4} placeholder="Contoh: barang sudah disimpan di rak A-01" />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

ReconciliationPage.layout = [AppLayout]
