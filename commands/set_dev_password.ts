import { BaseCommand, args } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import env from '#start/env'
import User from '#models/user'

/**
 * Development helper. It refuses to run in production and against any database
 * whose name does not look like a development or test database, so an existing
 * user password can never be reset by accident on the shared production schema.
 */
export default class SetDevPassword extends BaseCommand {
  static commandName = 'purchase:set-dev-password'
  static description = 'Set a known password for an existing user on a dev/test database'
  static options: CommandOptions = {
    startApp: true,
  }

  @args.string({ description: 'Existing username' })
  declare username: string

  @args.string({ description: 'New password' })
  declare password: string

  async run() {
    const database = env.get('DB_DATABASE')
    const nodeEnv = env.get('NODE_ENV')

    if (nodeEnv === 'production' || !/(dev|test)/i.test(database)) {
      this.logger.error(
        `Refusing to change a password on NODE_ENV="${nodeEnv}" database "${database}". ` +
          'Use a development or test clone.'
      )
      return
    }

    const user = await User.findBy('username', this.username)
    if (!user) {
      this.logger.error(`User "${this.username}" does not exist`)
      return
    }

    user.password = this.password
    await user.save()

    this.logger.success(`Password updated for "${this.username}" on database "${database}"`)
  }
}
