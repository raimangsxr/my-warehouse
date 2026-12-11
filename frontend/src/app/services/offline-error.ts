import { HttpErrorResponse } from '@angular/common/http';

export function isConnectivityFailure(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 0;
}
