// The codes of a path that is gone, is not what was asked for, or cannot be
// read: a scan finds nothing there.
const UNREADABLE = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'EACCES', 'EPERM']);

/** Whether a file system error says the path holds nothing a scan can read. */
export function isUnreadable(error: unknown): boolean {
  return (
    Error.isError(error) &&
    'code' in error &&
    typeof error.code === 'string' &&
    UNREADABLE.has(error.code)
  );
}
