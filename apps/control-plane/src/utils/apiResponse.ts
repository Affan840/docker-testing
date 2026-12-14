import type { ApiResponse, ErrorCode } from '@containerguard/shared';
import type { Response } from 'express';

export function sendOk<T>(res: Response, data: T, statusCode = 200): void {
  const body: ApiResponse<T> = { success: true, data };
  res.status(statusCode).json(body);
}

export function sendFail(
  res: Response,
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: unknown,
): void {
  const body: ApiResponse<never> = {
    success: false,
    error: { code, message, details },
  };
  res.status(statusCode).json(body);
}
