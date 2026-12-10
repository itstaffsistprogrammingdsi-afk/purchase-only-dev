export type AppRole =
  | 'superadmin'
  | 'procurement'
  | 'branch_warehouse_staff'
  | 'main_warehouse_supervisor'
  | 'main_warehouse_staff'
  | 'cogs_staff'

export type NavItem = {
  href: string
  label: string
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
  { href: '/dashboard', label: 'Dashboard', roles: allRoles },
  {
    href: '/purchase-requests',
    label: 'Purchase Request',
    roles: [
      'superadmin',
      'branch_warehouse_staff',
      'main_warehouse_supervisor',
      'main_warehouse_staff',
    ],
  },
  {
    href: '/master-data-requests',
    label: 'Master Data Request',
    roles: [
      'superadmin',
      'procurement',
      'branch_warehouse_staff',
      'main_warehouse_supervisor',
      'main_warehouse_staff',
    ],
  },
  {
    href: '/master-data',
    label: 'Master Data',
    roles: [
      'superadmin',
      'procurement',
      'branch_warehouse_staff',
      'main_warehouse_supervisor',
      'main_warehouse_staff',
      'cogs_staff',
    ],
  },
  {
    href: '/purchase-batches',
    label: 'Purchase Batch',
    roles: ['superadmin', 'procurement'],
  },
  {
    href: '/supplier-purchases',
    label: 'Pembelian',
    roles: ['superadmin', 'procurement'],
  },
]

export function visibleNavigation(role: string | undefined): NavItem[] {
  if (!role) return navigation.filter((item) => item.href === '/dashboard')
  return navigation.filter((item) => item.roles.includes(role as AppRole))
}
