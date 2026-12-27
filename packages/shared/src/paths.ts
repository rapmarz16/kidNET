function isPlainRelativePath(path: string): boolean {
  // Colons cover Windows drive letters, NTFS streams and URL schemes.
  if (path === '' || /[\\:\0]/.test(path)) return false;
  // An empty segment means a leading, trailing or doubled slash.
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/**
 * True when `path` is a forward-slash relative path that cannot leave its base
 * directory, either as written or after one round of percent-decoding.
 */
export function isSafeRelativePath(path: string): boolean {
  if (!isPlainRelativePath(path)) return false;
  try {
    return isPlainRelativePath(decodeURIComponent(path));
  } catch {
    return true; // A literal "%" that is not an escape sequence, e.g. "100%.html".
  }
}
