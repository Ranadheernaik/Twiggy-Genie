/** Every way that a request can be refused, with the HTTP status that the REST API sends. */
const STATUS_BY_CODE = {
  INVALID_INPUT: 400,
  NOT_SIGNED_IN: 401,
  WRONG_LOGIN: 401,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  DISH_NOT_ALLOWED: 409,
  DIFFERENT_RESTAURANT: 409,
  EMPTY_CART: 409,
  OVER_MAX_TOTAL: 409,
  INVALID_CONFIRMATION: 409,
  TOO_LATE_TO_CANCEL: 409,
  GENIE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof STATUS_BY_CODE;

/** An expected refusal. The message is written for the person or the assistant to read. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.status = STATUS_BY_CODE[code];
  }
}
