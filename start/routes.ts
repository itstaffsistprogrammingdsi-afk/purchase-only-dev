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
const PurchaseBatches = () => import('#controllers/purchase_batches_controller')
const PurchaseRequests = () => import('#controllers/purchase_requests_controller')
const PurchasePages = () => import('#controllers/purchase_pages_controller')
const SupplierPurchases = () => import('#controllers/supplier_purchases_controller')
const MasterData = () => import('#controllers/master_data_controller')
const Suppliers = () => import('#controllers/suppliers_controller')
const Products = () => import('#controllers/products_controller')
const Divisions = () => import('#controllers/divisions_controller')
const ProductTypes = () => import('#controllers/product_types_controller')
const Units = () => import('#controllers/units_controller')
const Warehouses = () => import('#controllers/warehouses_controller')
const PurchaseDetails = () => import('#controllers/purchase_details_controller')
const MarkingCodes = () => import('#controllers/marking_codes_controller')
const PurchaseTracking = () => import('#controllers/purchase_tracking_controller')
const PurchasingCapture = () => import('#controllers/purchasing_capture_controller')
const Images = () => import('#controllers/images_controller')
const AuditEvents = () => import('#controllers/audit_events_controller')
const Reconciliation = () => import('#controllers/reconciliation_controller')
const MobileAuth = () => import('#controllers/mobile_auth_controller')
const ExchangeRates = () => import('#controllers/exchange_rates_controller')
const KeycloakAuth = () => import('#controllers/keycloak_auth_controller')

router.get('/api/exchange-rate', [ExchangeRates, 'show']).as('exchangeRate')

router.on('/').redirectToPath('/login')

router.get('/auth/keycloak/logout', [KeycloakAuth, 'logout']).as('keycloak.logout')
router.get('/auth/mobile/keycloak', [KeycloakAuth, 'mobileStart']).as('keycloak.mobileStart')

router
  .group(() => {
    router.get('login', [controllers.Session, 'create']).as('session.create')
    router.post('login', [controllers.Session, 'store']).as('session.store')
    router.get('/auth/keycloak', [KeycloakAuth, 'login']).as('keycloak.login')
    router.get('/auth/keycloak/callback', [KeycloakAuth, 'callback']).as('keycloak.callback')
  })
  .use(middleware.guest())

router
  .group(() => {
    router.on('/dashboard').renderInertia('dashboard', {}).as('dashboard')
    router.post('logout', [controllers.Session, 'destroy']).as('session.destroy')

    router
      .get('/purchase-requests', [PurchasePages, 'purchaseRequests'])
      .as('purchaseRequests.page')
    router.on('/master-data-requests').redirectToPath('/master-data')
    router.get('/master-data', [PurchasePages, 'masterData']).as('masterData.page')
    router.get('/purchase-batches', [PurchasePages, 'purchaseBatches']).as('purchaseBatches.page')
    router
      .get('/purchase-batches/:id', [PurchasePages, 'purchaseDetail'])
      .as('purchaseBatches.showPage')
    router
      .get('/supplier-purchases', [PurchasePages, 'supplierPurchases'])
      .as('supplierPurchases.page')
    router.get('/marking-codes', [PurchasePages, 'markingCodes']).as('markingCodes.page')
    router
      .get('/purchase-tracking', [PurchasePages, 'purchaseTracking'])
      .as('purchaseTracking.page')
    router.get('/purchasing/offline', [PurchasePages, 'offline']).as('purchasingOffline.page')
    router.get('/audit-events', [PurchasePages, 'auditEvents']).as('auditEvents.page')
    router.get('/reconciliation', [PurchasePages, 'reconciliation']).as('reconciliation.page')

    router
      .group(() => {
        router.get('/', [MasterDataRequests, 'index']).as('index')
        router.post('/', [MasterDataRequests, 'store']).as('store')
        router.get('/:id', [MasterDataRequests, 'show']).as('show')
        router.post('/:id/approve', [MasterDataRequests, 'approve']).as('approve')
        router
          .post('/:id/approve-measurement', [MasterDataRequests, 'approveMeasurement'])
          .as('approveMeasurement')
        router.post('/:id/reject', [MasterDataRequests, 'reject']).as('reject')
        router.post('/:id/fulfill', [MasterDataRequests, 'fulfill']).as('fulfill')
        router
          .post('/:id/create-product', [MasterDataRequests, 'createProduct'])
          .as('createProduct')
      })
      .prefix('/api/master-data-requests')
      .as('masterDataRequests')

    router
      .group(() => {
        router.get('/:id', [PurchaseDetails, 'show']).as('show')
        router.get('/:id/field-photos/:photoId', [PurchaseDetails, 'fieldPhoto']).as('fieldPhoto')
        router.put('/:id/measurement', [PurchaseDetails, 'measure']).as('measurement')
      })
      .prefix('/api/purchases')
      .as('purchases')

    router
      .group(() => {
        router.get('/', [MarkingCodes, 'index']).as('index')
        router.get('/purchase-options', [MarkingCodes, 'purchaseOptions']).as('purchaseOptions')
        router
          .get('/purchase-options/:id/details', [MarkingCodes, 'purchaseDetails'])
          .as('purchaseDetails')
        router.get('/:id/download', [MarkingCodes, 'download']).as('download')
        router.post('/', [MarkingCodes, 'store']).as('store')
        router.delete('/:id', [MarkingCodes, 'destroy']).as('destroy')
      })
      .prefix('/api/marking-codes')
      .as('markingCodes')

    router
      .group(() => {
        router.get('/', [PurchaseTracking, 'index']).as('index')
        router.post('/movements', [PurchaseTracking, 'store']).as('movements.store')
        router.put('/movements/:id', [PurchaseTracking, 'update']).as('movements.update')
        router.delete('/movements/:id', [PurchaseTracking, 'destroy']).as('movements.destroy')
      })
      .prefix('/api/purchase-tracking')
      .as('purchaseTracking')

    router
      .group(() => {
        router.get('/bootstrap', [PurchasingCapture, 'bootstrap']).as('bootstrap')
        router.put('/visits/:id', [PurchasingCapture, 'visit']).as('visit')
        router.put('/items/:id', [PurchasingCapture, 'item']).as('item')
        router.put('/measurements/:id', [PurchasingCapture, 'measurement']).as('measurement')
        router.put('/items/:id/photos/:side', [PurchasingCapture, 'photo']).as('photo')
        router.post('/visits/:id/submit', [PurchasingCapture, 'submit']).as('submit')
        router.get('/photos/:id', [PurchasingCapture, 'showPhoto']).as('showPhoto')
      })
      .prefix('/api/purchasing/capture')
      .as('purchasingCapture')

    router
      .group(() => {
        router.get('/', [Images, 'index']).as('index')
        router.post('/', [Images, 'store']).as('store')
        router.get('/:id/file', [Images, 'file']).as('file')
        router.delete('/:id', [Images, 'destroy']).as('destroy')
      })
      .prefix('/api/images')
      .as('images')

    router
      .group(() => {
        router.get('/', [AuditEvents, 'index']).as('index')
        router.get('/facets', [AuditEvents, 'facets']).as('facets')
      })
      .prefix('/api/audit-events')
      .as('auditEvents')

    router
      .group(() => {
        router.get('/runs', [Reconciliation, 'index']).as('runs')
        router.post('/runs', [Reconciliation, 'run']).as('run')
        router.get('/runs/:id', [Reconciliation, 'show']).as('run.show')
        router
          .post('/exceptions/:exceptionId/acknowledge', [Reconciliation, 'acknowledge'])
          .as('exception.acknowledge')
        router
          .post('/exceptions/:exceptionId/resolve', [Reconciliation, 'resolve'])
          .as('exception.resolve')
      })
      .prefix('/api/reconciliation')
      .as('reconciliation')

    router
      .group(() => {
        router.get('/', [PurchaseBatches, 'index']).as('index')
        router.post('/', [PurchaseBatches, 'store']).as('store')
        router.get('/:id', [PurchaseBatches, 'show']).as('show')
        router.put('/:id', [PurchaseBatches, 'update']).as('update')
        router.delete('/:id', [PurchaseBatches, 'destroy']).as('destroy')
      })
      .prefix('/api/purchase-batches')
      .as('purchaseBatches')

    router
      .group(() => {
        router.get('/', [PurchaseRequests, 'index']).as('index')
        router.post('/', [PurchaseRequests, 'store']).as('store')
        router.get('/items/fulfillable', [PurchaseRequests, 'fulfillable']).as('fulfillable')
        router.get('/:id', [PurchaseRequests, 'show']).as('show')
        router.put('/:id', [PurchaseRequests, 'update']).as('update')
        router.post('/:id/submit', [PurchaseRequests, 'submit']).as('submit')
        router.post('/:id/approve', [PurchaseRequests, 'approve']).as('approve')
        router.post('/:id/reject', [PurchaseRequests, 'reject']).as('reject')
        router.post('/:id/cancel', [PurchaseRequests, 'cancel']).as('cancel')
        router.delete('/:id', [PurchaseRequests, 'destroy']).as('destroy')
      })
      .prefix('/api/purchase-requests')
      .as('purchaseRequests')

    router
      .group(() => {
        router.get('/', [SupplierPurchases, 'index']).as('index')
        router.post('/', [SupplierPurchases, 'store']).as('store')
        router.get('/:id', [SupplierPurchases, 'show']).as('show')
        router.put('/:id', [SupplierPurchases, 'update']).as('update')
        router.put('/:id/info', [SupplierPurchases, 'updateInfo']).as('updateInfo')
        router.post('/:id/items', [SupplierPurchases, 'addItem']).as('addItem')
        router.put('/:id/items/:itemId', [SupplierPurchases, 'updateItem']).as('updateItem')
        router.delete('/:id/items/:itemId', [SupplierPurchases, 'deleteItem']).as('deleteItem')
        router.post('/:id/finalize', [SupplierPurchases, 'finalize']).as('finalize')
        router.post('/:id/cancel', [SupplierPurchases, 'cancel']).as('cancel')
      })
      .prefix('/api/supplier-purchases')
      .as('supplierPurchases')

    router
      .group(() => {
        router.post('/products', [Products, 'store']).as('products.store')
        router.post('/products/:id/variants', [Products, 'variant']).as('products.variants.store')
        router
          .post('/products/image-search', [MasterData, 'imageSearch'])
          .as('products.imageSearch')
        router.get('/products/photos/:id', [MasterData, 'productPhoto']).as('products.photo')
        router.get('/products', [MasterData, 'products']).as('products')
        router.get('/suppliers', [MasterData, 'suppliers']).as('suppliers')
        router.post('/suppliers', [Suppliers, 'store']).as('suppliers.store')
        router.get('/warehouses', [Warehouses, 'index']).as('warehouses')
        router.post('/warehouses', [Warehouses, 'store']).as('warehouses.store')
        router.put('/warehouses/:id', [Warehouses, 'update']).as('warehouses.update')
        router.delete('/warehouses/:id', [Warehouses, 'destroy']).as('warehouses.destroy')
        router.get('/divisions', [Divisions, 'index']).as('divisions')
        router.post('/divisions', [Divisions, 'store']).as('divisions.store')
        router.put('/divisions/:id', [Divisions, 'update']).as('divisions.update')
        router.delete('/divisions/:id', [Divisions, 'destroy']).as('divisions.destroy')
        router.get('/categories', [MasterData, 'categories']).as('categories')
        router.get('/locations', [MasterData, 'locations']).as('locations')
        router.get('/persons', [MasterData, 'persons']).as('persons')
        router.get('/supplier-contacts', [MasterData, 'supplierContacts']).as('supplierContacts')
        router
          .get('/calculation-templates', [MasterData, 'calculationTemplates'])
          .as('calculationTemplates')
        router.get('/calculation-items', [MasterData, 'calculationItems']).as('calculationItems')
        router
          .get('/calculation-operands', [MasterData, 'calculationOperands'])
          .as('calculationOperands')
        router.get('/types', [ProductTypes, 'index']).as('types')
        router.post('/types', [ProductTypes, 'store']).as('types.store')
        router.put('/types/:id', [ProductTypes, 'update']).as('types.update')
        router.delete('/types/:id', [ProductTypes, 'destroy']).as('types.destroy')
        router.get('/units', [Units, 'index']).as('units')
        router.post('/units', [Units, 'store']).as('units.store')
        router.put('/units/:id', [Units, 'update']).as('units.update')
        router.delete('/units/:id', [Units, 'destroy']).as('units.destroy')
      })
      .prefix('/api/master')
      .as('master')
  })
  .use(middleware.auth())

/*
|--------------------------------------------------------------------------
| Native field app (APK) API
|--------------------------------------------------------------------------
| Bearer token routes for the bundled Android app. CSRF is disabled for this
| prefix in config/shield.ts because these clients do not run on the server
| origin and have no session cookie.
*/

router.get('/api/mobile/auth-config', [MobileAuth, 'authConfig']).as('mobile.authConfig')
router.post('/api/mobile/login', [MobileAuth, 'login']).as('mobile.login')
router
  .post('/api/mobile/keycloak/exchange', [MobileAuth, 'keycloakExchange'])
  .as('mobile.keycloakExchange')

router
  .group(() => {
    router.get('/me', [MobileAuth, 'me']).as('me')
    router.post('/logout', [MobileAuth, 'logout']).as('logout')

    router.get('/capture/bootstrap', [PurchasingCapture, 'bootstrap']).as('capture.bootstrap')
    router.post('/products/image-search', [MasterData, 'imageSearch']).as('products.imageSearch')
    router.put('/capture/visits/:id', [PurchasingCapture, 'visit']).as('capture.visit')
    router.put('/capture/items/:id', [PurchasingCapture, 'item']).as('capture.item')
    router
      .put('/capture/measurements/:id', [PurchasingCapture, 'measurement'])
      .as('capture.measurement')
    router.put('/capture/items/:id/photos/:side', [PurchasingCapture, 'photo']).as('capture.photo')
    router.post('/capture/visits/:id/submit', [PurchasingCapture, 'submit']).as('capture.submit')
    router.get('/capture/photos/:id', [PurchasingCapture, 'showPhoto']).as('capture.showPhoto')
  })
  .prefix('/api/mobile')
  .as('mobile')
  .use(middleware.auth({ guards: ['api'] }))
