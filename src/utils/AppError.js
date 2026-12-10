export class AppError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;

    if (Array.isArray(extra)) {
      this.errors = extra;
    } else if (extra && typeof extra === 'object') {
      this.errors = extra.errors;
      this.reason = extra.reason;
      this.details = extra.details;
    }
  }
}
