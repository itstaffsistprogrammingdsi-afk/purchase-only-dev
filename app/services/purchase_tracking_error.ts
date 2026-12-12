export default class PurchaseTrackingError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}
