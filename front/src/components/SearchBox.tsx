import { useEffect, useId, useRef, useState } from 'react'
import { api, type SearchResult } from '../api'
import { useT } from '../i18n/context'

type Props = {
  placeholder?: string
  label?: string
  onSelect: (result: SearchResult) => void
  /** Focus the field when it appears (e.g. right after clicking "add"). */
  autoFocus?: boolean
  /** Focus the field with the "/" key from anywhere on the page (the header search). */
  shortcut?: boolean
}

const DEBOUNCE_MS = 300

export function SearchBox({
  placeholder: placeholderProp,
  label,
  onSelect,
  autoFocus = false,
  shortcut = false,
}: Props) {
  const t = useT()
  const placeholder = placeholderProp ?? t.search.placeholder
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const [active, setActive] = useState(0)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ query: string; items: SearchResult[]; failed?: boolean } | null>(null)
  const [open, setOpen] = useState(false)
  const trimmed = query.trim()

  useEffect(() => {
    if (!trimmed) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api
        .search(trimmed, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setResults({ query: trimmed, items })
        })
        .catch(() => {
          if (!controller.signal.aborted) setResults({ query: trimmed, items: [], failed: true })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed])

  useEffect(() => {
    if (!shortcut) return
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing = target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shortcut])

  // During the debounce, Enter must never open the previous query's first result.
  const items = trimmed && results?.query === trimmed ? results.items : []
  const searching = trimmed !== '' && results?.query !== trimmed
  const expanded = open && trimmed !== ''

  function move(next: number) {
    setOpen(true)
    setActive(next)
    listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  function choose(result: SearchResult) {
    onSelect(result)
    setQuery('')
    setOpen(false)
    setActive(0)
    inputRef.current?.blur()
  }

  return (
    <div className="search">
      <svg className="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="7" />
        <path d="m16 16 5 5" strokeLinecap="round" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label={label ?? placeholder}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && items[active] ? `${listId}-${active}` : undefined}
        aria-keyshortcuts={shortcut ? '/' : undefined}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- only when the user just asked to add one
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && items.length) {
            e.preventDefault()
            move(open ? (active + 1) % items.length : 0)
          }
          if (e.key === 'ArrowUp' && items.length) {
            e.preventDefault()
            move(open ? (active - 1 + items.length) % items.length : items.length - 1)
          }
          if (e.key === 'Enter' && expanded && items[active] && !e.nativeEvent.isComposing) {
            e.preventDefault()
            choose(items[active])
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            setOpen(false)
            if (!expanded) inputRef.current?.blur()
          }
        }}
      />
      {expanded && (
        <ul className="search-results" id={listId} ref={listRef} role="listbox" aria-label={label ?? placeholder} aria-busy={searching}>
          {items.length === 0 && (
            <li className="muted" role="presentation">
              <span role="status">{searching ? t.search.searching : results?.failed ? t.search.failed : t.search.noResult}</span>
            </li>
          )}
          {items.map((r, i) => (
            <li key={r.symbol} role="presentation">
              <button
                type="button"
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                className={i === active ? 'active' : undefined}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r)}>
                <span className="symbol">{r.symbol}</span>
                <span className="name">{r.name ?? ''}</span>
                <span className="muted">{r.exchange ?? ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {shortcut && !query && (
        <kbd className="search-kbd" aria-hidden="true">
          /
        </kbd>
      )}
    </div>
  )
}
