export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}
