// The absolute path this app is served under, with a leading and trailing
// slash. Defaults to "/" (dev server, and the repo root's `npm run start`,
// which serves radar/ at the domain root); the Pages deploy workflow
// (.github/workflows/techradar.yml) sets RADAR_BASE_PATH to
// "/<repository>/", since a GitHub Pages project site lives under that
// subpath. Must be absolute, not "./": client-side routes like
// <base>details/<id> are hard-loadable, and relative asset URLs would then
// resolve against the wrong directory.
export function basePath(): string {
  const raw = process.env.RADAR_BASE_PATH
  if (!raw) {
    return '/'
  }
  return '/' + raw.split('/').filter(Boolean).map((segment) => segment + '/').join('')
}
