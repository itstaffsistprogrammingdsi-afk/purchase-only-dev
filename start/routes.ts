/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| Here is where you register routes for the Purchase application. Browser
| routes render Inertia pages; `/api/*` routes serve the React Query client.
|
*/

import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

const MasterDataRequests = () => import('#controllers/master_data_requests_controller')

router.on('/').redirectToPath('/login')

router
  .group(() => {
    router.get('login', [controllers.Session, 'create']).as('session.create')
    router.post('login', [controllers.Session, 'store']).as('session.store')
  })
  .use(middleware.guest())

router
  .group(() => {
    router.on('/dashboard').renderInertia('dashboard', {}).as('dashboard')
    router.post('logout', [controllers.Session, 'destroy']).as('session.destroy')

    router
      .group(() => {
        router.get('/', [MasterDataRequests, 'index']).as('.index')
        router.post('/', [MasterDataRequests, 'store']).as('.store')
        router.get('/:id', [MasterDataRequests, 'show']).as('.show')
        router.post('/:id/approve', [MasterDataRequests, 'approve']).as('.approve')
        router.post('/:id/reject', [MasterDataRequests, 'reject']).as('.reject')
        router.post('/:id/fulfill', [MasterDataRequests, 'fulfill']).as('.fulfill')
      })
      .prefix('/api/master-data-requests')
      .as('masterDataRequests')
  })
  .use(middleware.auth())
