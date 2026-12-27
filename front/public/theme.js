// Before the first paint: a visitor who chose another theme must not see the default one flash.
try {
  const theme = localStorage.getItem('theme')
  if (theme) document.documentElement.dataset.theme = theme
} catch {
  // Private browsing: the default theme.
}
