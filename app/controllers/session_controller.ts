import User from '#models/user'
import { loginValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import KeycloakService from '#services/keycloak_service'

export default class SessionController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/login', {})
  }

  async store({ request, auth, response, session }: HttpContext) {
    if (KeycloakService.isEnabled()) {
      return response.redirect('/auth/keycloak')
    }
    const { username, password } = await request.validateUsing(loginValidator)

    try {
      const user = await User.verifyCredentials(username, password)
      await auth.use('web').login(user)
      return response.redirect().toRoute('dashboard')
    } catch (error) {
      /**
       * Both an unknown username and a wrong password land here with the same
       * message, so the response cannot be used to enumerate accounts.
       */
      if ((error as { code?: string }).code !== 'E_INVALID_CREDENTIALS') {
        throw error
      }

      session.flash('error', 'Username atau password salah.')
      return response.redirect().toRoute('session.create')
    }
  }

  async destroy({ auth, response }: HttpContext) {
    await auth.use('web').logout()
    return response.redirect().toRoute('session.create')
  }
}
