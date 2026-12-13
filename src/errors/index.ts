/**
 * Error exports for @uluops/registry-sdk/errors
 */

export {
  RegistryApiError,
  ValidationError,
  ClientRefusedError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  PayloadTooLargeError,
  UnprocessableError,
  RateLimitError,
  ServiceUnavailableError,
  NetworkError,
  RedirectError,
  TimeoutError,
  createErrorFromStatus,
  isRegistryApiError,
  isValidationError,
  isClientRefusedError,
  isUnauthorizedError,
  isForbiddenError,
  isNotFoundError,
  isConflictError,
  isPayloadTooLargeError,
  isUnprocessableError,
  isRateLimitError,
  isServiceUnavailableError,
  isNetworkError,
  isRedirectError,
  isTimeoutError,
  ResponseValidationError,
  UnsupportedQualityContractError,
  UnsupportedDiffContractError,
  UnsupportedDefinitionSearchContractError,
  isInvalidTransitionError,
  isDeleteBlockedError,
} from './errors.js';

export type { InvalidTransitionDetails, DeleteBlockedDetails } from './errors.js';
