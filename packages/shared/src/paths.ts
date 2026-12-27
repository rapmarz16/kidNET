function isPlainRelativePath(path: string): boolean {
  // Colons cover Windows drive letters, NTFS streams and URL schemes; control chars block header/path smuggling.
  // eslint-disable-next-line no-control-regex
  if (path === '' || /[\\:\x00-\x1f\x7f]/.test(path)) return false;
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
