import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Master data catalogs', (group) => {
  let superadmin: User
  let suffix: string
  let supplierId: string
  let locationId: string
  let personId: string
  let contactId: string
  let templateId: string
  let itemId: string
  let operandId: string

  group.setup(async () => {
    suffix = crypto.randomUUID().slice(0, 8)
    superadmin = await User.create({
      username: `catalog-${suffix}`,
      password: 'local-test-password',
      fullName: 'Catalog Admin',
      role: UserRole.superadmin,
    })

    const supplier = await db
      .table('suppliers')
      .insert({ name: `Supplier ${suffix}`, code: `SUP-${suffix}` })
      .returning('id')
    supplierId = supplier[0].id

    const location = await db
      .table('locations')
      .insert({
        name: `Lokasi ${suffix}`,
        type: 'local_movement',
        address: 'Lantai uji',
        sort_order: 4,
      })
      .returning('id')
    locationId = location[0].id

    const person = await db
      .table('persons')
      .insert({
        name: `Person ${suffix}`,
        category: 'forwarder',
        description: 'Forwarder uji',
      })
      .returning('id')
    personId = person[0].id

    const contact = await db
      .table('supplier_contacts')
      .insert({
        supplier_id: supplierId,
        name: `Kontak ${suffix}`,
        phone: '08123456789',
        description: 'PIC uji',
      })
      .returning('id')
    contactId = contact[0].id

    const template = await db
      .table('calculation_templates')
      .insert({
        name: `Template ${suffix}`,
        type: 'hpp',
        version: 2,
        is_active: true,
        description: 'Template uji',
      })
      .returning('id')
    templateId = template[0].id

    const item = await db
      .table('calculation_items')
      .insert({
        template_id: templateId,
        code: `ITEM-${suffix}`,
        name: `Item ${suffix}`,
        order_index: 1,
        calc_type: 'fixed_value',
        fixed_value: 1500,
        is_result: false,
      })
      .returning('id')
    itemId = item[0].id

    const operand = await db
      .table('calculation_operands')
      .insert({
        item_id: itemId,
        operand_type: 'item',
        operand_ref: itemId,
        position: 1,
      })
      .returning('id')
    operandId = operand[0].id
  })

  group.teardown(async () => {
    if (operandId) await db.from('calculation_operands').where('id', operandId).delete()
    if (itemId) await db.from('calculation_items').where('id', itemId).delete()
    if (templateId) await db.from('calculation_templates').where('id', templateId).delete()
    if (contactId) await db.from('supplier_contacts').where('id', contactId).delete()
    if (personId) await db.from('persons').where('id', personId).delete()
    if (locationId) await db.from('locations').where('id', locationId).delete()
    if (supplierId) await db.from('suppliers').where('id', supplierId).delete()
    if (superadmin) await db.from('users').where('id', superadmin.id).delete()
  })

  test('locations, persons, and supplier contacts are readable', async ({ client, assert }) => {
    const locations = await client.get('/api/master/locations').loginAs(superadmin)
    locations.assertStatus(200)
    const location = locations.body().find((row: { id: string }) => row.id === locationId)
    assert.exists(location)
    assert.equal(location.type, 'local_movement')
    assert.equal(location.address, 'Lantai uji')
    assert.equal(location.sort_order, 4)

    const persons = await client.get('/api/master/persons').loginAs(superadmin)
    persons.assertStatus(200)
    const person = persons.body().find((row: { id: string }) => row.id === personId)
    assert.exists(person)
    assert.equal(person.category, 'forwarder')
    assert.equal(person.description, 'Forwarder uji')

    const contacts = await client.get('/api/master/supplier-contacts').loginAs(superadmin)
    contacts.assertStatus(200)
    const contact = contacts.body().find((row: { id: string }) => row.id === contactId)
    assert.exists(contact)
    assert.equal(contact.supplier_name, `Supplier ${suffix}`)
    assert.equal(contact.phone, '08123456789')
  })

  test('calculation templates, items, and operands include their relations', async ({
    client,
    assert,
  }) => {
    const templates = await client.get('/api/master/calculation-templates').loginAs(superadmin)
    templates.assertStatus(200)
    const template = templates.body().find((row: { id: string }) => row.id === templateId)
    assert.exists(template)
    assert.equal(template.version, 2)
    assert.isTrue(template.is_active)

    const items = await client.get('/api/master/calculation-items').loginAs(superadmin)
    items.assertStatus(200)
    const item = items.body().find((row: { id: string }) => row.id === itemId)
    assert.exists(item)
    assert.equal(item.template_name, `Template ${suffix}`)
    assert.equal(item.calc_type, 'fixed_value')
    assert.equal(Number(item.fixed_value), 1500)

    const operands = await client.get('/api/master/calculation-operands').loginAs(superadmin)
    operands.assertStatus(200)
    const operand = operands.body().find((row: { id: string }) => row.id === operandId)
    assert.exists(operand)
    assert.equal(operand.item_name, `Item ${suffix}`)
    assert.equal(operand.template_name, `Template ${suffix}`)
    assert.equal(operand.operand_ref_name, `Item ${suffix}`)
  })

  test('catalog endpoints require authentication', async ({ client }) => {
    for (const path of [
      '/api/master/locations',
      '/api/master/persons',
      '/api/master/supplier-contacts',
      '/api/master/calculation-templates',
      '/api/master/calculation-items',
      '/api/master/calculation-operands',
    ]) {
      const response = await client.get(path)
      response.assertStatus(401)
    }
  })
})
