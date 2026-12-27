export type AppRole =
  | 'superadmin'
  | 'procurement'
  | 'branch_warehouse_staff'
  | 'main_warehouse_supervisor'
  | 'main_warehouse_staff'
  | 'cogs_staff'

export type NavGroup = 'Operasional' | 'Data' | 'Kontrol'

export type NavItem = {
  href: string
  label: string
  group: NavGroup
  roles: AppRole[]
}

const allRoles: AppRole[] = [
  'superadmin',
  'procurement',
  'branch_warehouse_staff',
  'main_warehouse_supervisor',
  'main_warehouse_staff',
  'cogs_staff',
]

export const navigation: NavItem[] = [
  { href: '/dashboard', label: 'Beranda', group: 'Operasional', roles: allRoles },
  {
    href: '/purchase-requests',
    label: 'Permintaan Pembelian',
    group: 'Operasional',
    roles: [
      'superadmin',
      'branch_warehouse_staff',
      'main_warehouse_supervisor',
      'main_warehouse_staff',
    ],
  },
  {
    href: '/purchase-batches',
    label: 'Batch Pengiriman',
    group: 'Operasional',
    roles: [
      'superadmin',
      'procurement',
      'main_warehouse_staff',
      'main_warehouse_supervisor',
      'branch_warehouse_staff',
    ],
  },
  {
    href: '/supplier-purchases',
    label: 'Pembelian',
    group: 'Operasional',
    roles: ['superadmin', 'procurement'],
  },
  {
    href: '/purchase-tracking',
    label: 'Pelacakan Barang',
    group: 'Operasional',
    roles: ['superadmin', 'procurement'],
  },
  {
    href: '/marking-codes',
    label: 'Kode Label Karton',
    group: 'Data',
    roles: ['superadmin', 'procurement'],
  },
  {
    href: '/master-data',
    label: 'Data Master',
    group: 'Data',
    roles: allRoles,
  },
  {
    href: '/reconciliation',
    label: 'Rekonsiliasi',
    group: 'Kontrol',
    roles: ['superadmin', 'procurement', 'main_warehouse_supervisor', 'cogs_staff'],
  },
  {
    href: '/audit-events',
    label: 'Riwayat Aktivitas',
    group: 'Kontrol',
    roles: ['superadmin', 'procurement'],
  },
]

export const roleLabels: Record<AppRole, string> = {
  superadmin: 'Superadmin',
  procurement: 'Procurement',
  branch_warehouse_staff: 'Staf gudang cabang',
  main_warehouse_supervisor: 'Supervisor gudang utama',
  main_warehouse_staff: 'Staf gudang utama',
  cogs_staff: 'Staf COGS',
}

export function visibleNavigation(role: string | undefined): NavItem[] {
  if (!role) return navigation.filter((item) => item.href === '/dashboard')
  return navigation.filter((item) => item.roles.includes(role as AppRole))
}

export function canAccess(role: string | undefined, href: string) {
  return visibleNavigation(role).some((item) => item.href === href)
}
