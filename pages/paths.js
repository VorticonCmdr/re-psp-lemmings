export function basename(path, suffix) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name
}
export function extname(path) {
  const name = basename(path)
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i) : ''
}
