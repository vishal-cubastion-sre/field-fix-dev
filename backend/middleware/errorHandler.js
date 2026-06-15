import { createLogger, azureErrorMeta } from '../utils/logger.js';

const log = createLogger('errorHandler');

export const errorHandler = (err, req, res, next) => {
  log.error('Unhandled request error', azureErrorMeta(err, {
    method: req.method,
    path: req.originalUrl || req.url,
    statusCode: err.statusCode || 500,
    userId: req.user?.id || req.user?.user_id || undefined,
  }));

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';

  res.status(statusCode).json({
    error: message,
    ...(err.code && { code: err.code }),
    ...(Array.isArray(err.falconErrors) &&
      err.falconErrors.length > 0 && { falcon_errors: err.falconErrors }),
    ...(err.falconResponse && { falcon_response: err.falconResponse }),
    ...(process.env.NODE_ENV === 'development' && {
      details: err.details,
      stack: err.stack,
    }),
    ...(err.errors && { errors: err.errors }),
  });
};
