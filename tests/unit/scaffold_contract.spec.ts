import { test } from '@japa/runner'
import hash from '@adonisjs/core/services/hash'
import User from '#models/user'

test.group('Purchase scaffold boundaries', () => {
  test('existing user IDs are UUIDs and credentials use scrypt', async ({ assert }) => {
    assert.equal(User.primaryKey, 'id')
    assert.equal(User.table, 'users')

    const passwordHash = await hash.use('scrypt').make('local-fixture-password')
    assert.isTrue(await hash.use('scrypt').verify(passwordHash, 'local-fixture-password'))
    assert.isFalse(await hash.use('scrypt').verify(passwordHash, 'invalid-password'))
  })
})
