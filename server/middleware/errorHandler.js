export const notFoundHandler = (req, res) => {
  res.status(404).json({ success: false, error: 'NOT_FOUND', message: `No API route for ${req.method} ${req.originalUrl}.` });
};

export const errorHandler = (error, _req, res, _next) => {
  const status = Number(error?.statusCode) || 500;
  if (status >= 500) console.error('[Express API error]', {
    method: _req.method,
    path: _req.path,
    status,
    code: error?.code || 'INTERNAL_SERVER_ERROR',
    message: error?.message || 'Unexpected server error',
  });
  res.status(status).json({
    success: false,
    error: error?.code || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'API_ERROR'),
    message: error?.message || 'An unexpected server error occurred.',
    ...(error?.details && typeof error.details === 'object' ? error.details : {}),
  });
};
