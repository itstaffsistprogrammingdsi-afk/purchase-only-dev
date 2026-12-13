import { test } from '@japa/runner'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseRequestPolicy from '#policies/purchase_request_policy'
import MasterDataRequestPolicy from '#policies/master_data_request_policy'
import MasterDataPolicy from '#policies/master_data_policy'
import SupplierPolicy from '#policies/supplier_policy'
import ReconciliationPolicy from '#policies/reconciliation_policy'
import type User from '#models/user'
import { UserRole } from '#types/enums'

function userWithRole(role: UserRole): User {
  return { id: crypto.randomUUID(), role } as unknown as User
}

test.group('Authorization matrix', () => {
  test('purchase mutation is limited to superadmin and procurement', ({ assert }) => {
    const policy = new PurchasePolicy()

    assert.isTrue(policy.create(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.create(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.create(userWithRole(UserRole.main_warehouse_staff)))
    assert.isFalse(policy.create(userWithRole(UserRole.branch_warehouse_staff)))
    assert.isFalse(policy.finalize(userWithRole(UserRole.cogs_staff)))
    assert.isTrue(policy.manageFieldPurchase(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.manageFieldPurchase(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.manageFieldPurchase(userWithRole(UserRole.main_warehouse_supervisor)))
  })

  test('purchase request follows the existing policy', ({ assert }) => {
    const policy = new PurchaseRequestPolicy()

    assert.isTrue(policy.create(userWithRole(UserRole.branch_warehouse_staff)))
    assert.isTrue(policy.approve(userWithRole(UserRole.main_warehouse_supervisor)))
    assert.isFalse(policy.create(userWithRole(UserRole.main_warehouse_staff)))
    assert.isTrue(policy.view(userWithRole(UserRole.main_warehouse_staff)))
    assert.isFalse(policy.view(userWithRole(UserRole.procurement)))
    assert.isTrue(policy.fulfillableItems(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.fulfillableItems(userWithRole(UserRole.branch_warehouse_staff)))
  })

  test('only superadmin and main warehouse supervisor review master data', ({ assert }) => {
    const policy = new MasterDataRequestPolicy()

    assert.isTrue(policy.review(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.review(userWithRole(UserRole.main_warehouse_supervisor)))
    assert.isFalse(policy.review(userWithRole(UserRole.procurement)))
  })

  test('only superadmin manages divisions directly', ({ assert }) => {
    const policy = new MasterDataPolicy()

    assert.isTrue(policy.view(userWithRole(UserRole.procurement)))
    assert.isTrue(policy.create(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.edit(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.delete(userWithRole(UserRole.superadmin)))
    assert.isFalse(policy.create(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.edit(userWithRole(UserRole.main_warehouse_supervisor)))
    assert.isFalse(policy.delete(userWithRole(UserRole.branch_warehouse_staff)))
  })

  test('supplier quick create is limited to purchasing roles', ({ assert }) => {
    const policy = new SupplierPolicy()

    assert.isTrue(policy.create(userWithRole(UserRole.superadmin)))
    assert.isTrue(policy.create(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.create(userWithRole(UserRole.main_warehouse_staff)))
    assert.isFalse(policy.create(userWithRole(UserRole.branch_warehouse_staff)))
  })

  test('reconciliation is run by procurement and acknowledged by warehouse supervisor', ({
    assert,
  }) => {
    const policy = new ReconciliationPolicy()

    assert.isTrue(policy.run(userWithRole(UserRole.procurement)))
    assert.isFalse(policy.run(userWithRole(UserRole.main_warehouse_supervisor)))
    assert.isTrue(policy.acknowledge(userWithRole(UserRole.main_warehouse_supervisor)))
    assert.isTrue(policy.view(userWithRole(UserRole.cogs_staff)))
    assert.isFalse(policy.run(userWithRole(UserRole.cogs_staff)))
  })
})
