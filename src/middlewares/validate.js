import { AppError } from '../utils/AppError.js';

function formatJoiPath(pathSegments) {
  return pathSegments.reduce((acc, segment) => {
    if (typeof segment === 'number') {
      return `${acc}[${segment}]`;
    }
    return acc ? `${acc}.${segment}` : String(segment);
  }, '');
}

export function validate(schema, target = 'body') {
  return (req, _res, next) => {
    const { value, error } = schema.validate(req[target], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: formatJoiPath(detail.path),
        message: detail.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', { errors }));
    }

    req[target] = value;
    return next();
  };
}
