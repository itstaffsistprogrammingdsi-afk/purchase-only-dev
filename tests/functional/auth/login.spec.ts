import { test } from '@japa/runner'
import hash from '@adonisjs/core/services/hash'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'

test.group('Authentication', (group) => {
  const username = `purchase-test-${crypto.randomUUID().slice(0, 8)}`
  const password = 'local-test-password'

  group.each.setup(async () => {
    await User.create({
      username,
      password,
      fullName: 'Purchase Test',
      role: 'procurement',
    })
  })

  group.each.teardown(async () => {
    await db.from('users').where('username', username).delete()
  })

  test('every existing user hash matches the scrypt configuration of this app', async ({
    assert,
  }) => {
    const users = await db.from('users').select('username', 'password')
    assert.isAbove(users.length, 0)

    for (const user of users) {
      assert.isFalse(
        hash.use('scrypt').needsReHash(user.password),
        `hash for ${user.username} needs a different scrypt configuration`
      )
    }
  })

  test('valid credentials create a purchase session', async ({ client }) => {
    const response = await client.post('/login').withCsrfToken().form({ username, password })

    response.assertRedirectsTo('/dashboard')

    const dashboard = await client.get('/dashboard')
    dashboard.assertStatus(200)
  })

  test('invalid password is rejected', async ({ client }) => {
    const response = await client
      .post('/login')
      .withCsrfToken()
      .form({ username, password: 'wrong-password' })

    response.assertRedirectsTo('/login')

    const dashboard = await client.get('/dashboard')
    dashboard.assertRedirectsTo('/login')
  })

  test('unknown username is rejected without user enumeration', async ({ client }) => {
    const response = await client
      .post('/login')
      .withCsrfToken()
      .form({ username: 'does-not-exist', password: 'whatever' })

    response.assertRedirectsTo('/login')

    const dashboard = await client.get('/dashboard')
    dashboard.assertRedirectsTo('/login')
  })

  test('private routes redirect unauthenticated users to login', async ({ client }) => {
    const response = await client.get('/dashboard')
    response.assertRedirectsTo('/login')
  })
})
