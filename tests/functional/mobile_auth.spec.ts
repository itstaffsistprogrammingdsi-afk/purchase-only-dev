import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import User from '#models/user'
import { UserRole } from '#types/enums'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

test.group('Mobile bearer auth', (group) => {
  const password = 'mobile-test-password'
  let superadmin: User
  let staff: User

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)

    superadmin = await User.create({
      username: `mobile-admin-${suffix}`,
      password,
      fullName: 'Mobile Admin',
      role: UserRole.superadmin,
    })
    staff = await User.create({
      username: `mobile-staff-${suffix}`,
      password,
      fullName: 'Mobile Staff',
      role: UserRole.main_warehouse_staff,
    })
  })

  group.teardown(async () => {
    const ids = [superadmin?.id, staff?.id].filter(Boolean) as string[]
    if (ids.length === 0) return
    await db.from('auth_access_tokens').whereIn('tokenable_id', ids).delete()
    await db.from('users').whereIn('id', ids).delete()
  })

  test('rejects invalid credentials', async ({ client }) => {
    const response = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password: 'salah',
    })

    response.assertStatus(401)
  })

  test('rejects roles without field purchasing access', async ({ client }) => {
    const response = await client.post('/api/mobile/login').json({
      username: staff.username,
      password,
    })

    response.assertStatus(403)
  })

  test('returns a bearer token for an allowed role', async ({ client }) => {
    const response = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password,
      deviceName: 'CI device',
    })

    response.assertStatus(200)
    const body = response.body() as {
      token: string
      user: { id: string; username: string; role: string }
    }

    if (!body.token.startsWith('pot_')) {
      throw new Error(`Unexpected token prefix: ${body.token.slice(0, 8)}`)
    }
    if (body.user.id !== superadmin.id) {
      throw new Error('Token was issued for the wrong user')
    }
  })

  test('bootstrap works with a bearer token and fails without one', async ({ client }) => {
    const login = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password,
    })
    const token = (login.body() as { token: string }).token

    const ok = await client
      .get('/api/mobile/capture/bootstrap')
      .header('Authorization', `Bearer ${token}`)
    ok.assertStatus(200)
    ok.assertBodyContains({ captureTablesReady: true })

    const unauthorized = await client.get('/api/mobile/capture/bootstrap')
    unauthorized.assertStatus(401)
  })

  test('mobile image search accepts bearer token for product lookup', async ({
    client,
    assert,
  }) => {
    const login = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password,
    })
    const token = (login.body() as { token: string }).token
    const file = join(tmpdir(), `mobile-product-search-${crypto.randomUUID()}.png`)
    await writeFile(file, Buffer.from(PNG_BASE64, 'base64'))
    try {
      const unauthorized = await client
        .post('/api/mobile/products/image-search')
        .file('file', file, { filename: 'search.png', contentType: 'image/png' })
      unauthorized.assertStatus(401)

      const ok = await client
        .post('/api/mobile/products/image-search')
        .header('Authorization', `Bearer ${token}`)
        .file('file', file, { filename: 'search.png', contentType: 'image/png' })
      ok.assertStatus(200)
      assert.isArray(ok.body().matches)
    } finally {
      await unlink(file).catch(() => undefined)
    }
  })

  test('logout revokes the token', async ({ client }) => {
    const login = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password,
    })
    const token = (login.body() as { token: string }).token

    const logout = await client
      .post('/api/mobile/logout')
      .header('Authorization', `Bearer ${token}`)
    logout.assertStatus(200)

    const after = await client
      .get('/api/mobile/capture/bootstrap')
      .header('Authorization', `Bearer ${token}`)
    after.assertStatus(401)
  })
})
