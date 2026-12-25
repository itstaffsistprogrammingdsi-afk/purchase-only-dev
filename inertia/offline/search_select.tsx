import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export type SearchSelectOption = {
  value: string
  label: string
  description?: string
  keywords?: string
}

export function SearchSelect({
  id,
  value = '',
  options,
  onChange,
  placeholder = 'Pilih…',
  searchPlaceholder,
  disabled = false,
  clearable = false,
  ariaLabel,
  emptyText = 'Tidak ada hasil yang cocok',
  createLabel,
  onCreate,
}: {
  id?: string
  value?: string
  options: SearchSelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  disabled?: boolean
  clearable?: boolean
  ariaLabel?: string
  emptyText?: string
  createLabel?: (query: string) => string
  onCreate?: (query: string) => void
}) {
  const generatedId = useId()
  const inputId = id ?? `field-select-${generatedId}`
  const listId = `${inputId}-listbox`
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selected = options.find((option) => option.value === value)
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('id')
    if (!needle) return options
    return options.filter((option) =>
      [option.label, option.description, option.keywords]
        .filter(Boolean)
        .some((field) => String(field).toLocaleLowerCase('id').includes(needle))
    )
  }, [options, query])
  const trimmedQuery = query.trim()
  const createVisible = Boolean(
    createLabel &&
    onCreate &&
    trimmedQuery &&
    !filtered.some(
      (option) => option.label.toLocaleLowerCase('id') === trimmedQuery.toLocaleLowerCase('id')
    )
  )
  const optionCount = filtered.length + (createVisible ? 1 : 0)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
        setQuery('')
        setActiveIndex(0)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  function close() {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }

  function openMenu() {
    if (disabled) return
    setOpen(true)
    setQuery('')
    setActiveIndex(0)
  }

  function choose(nextValue: string) {
    onChange(nextValue)
    close()
    inputRef.current?.blur()
  }

  function chooseCreate() {
    if (!onCreate || !trimmedQuery) return
    onCreate(trimmedQuery)
    close()
    inputRef.current?.blur()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openMenu()
      else
        setActiveIndex((current) =>
          Math.min(Math.max(0, optionCount - 1), Math.max(0, current + 1))
        )
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) => Math.max(0, current - 1))
      return
    }
    if (event.key === 'Enter' && open) {
      event.preventDefault()
      if (activeIndex < filtered.length) choose(filtered[Math.max(0, activeIndex)].value)
      else if (createVisible) chooseCreate()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      inputRef.current?.blur()
    }
  }

  const inputValue = open ? query : (selected?.label ?? '')
  const placeholderText = open
    ? (searchPlaceholder ?? placeholder)
    : (selected?.label ?? searchPlaceholder ?? placeholder)

  return (
    <div
      className={`field-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}
      ref={rootRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close()
      }}
    >
      <div className="field-select__control">
        <input
          ref={inputRef}
          id={inputId}
          className="field-input field-select__input"
          value={inputValue}
          placeholder={placeholderText}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          onFocus={openMenu}
          onClick={() => {
            if (!open) openMenu()
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
        />
        {clearable && selected && !disabled && !open ? (
          <button
            type="button"
            className="field-select__clear"
            aria-label="Kosongkan pilihan"
            onClick={() => {
              onChange('')
              inputRef.current?.focus()
            }}
          >
            <X size={15} />
          </button>
        ) : (
          <span className="field-select__chevron" aria-hidden="true">
            <ChevronDown size={16} />
          </span>
        )}
      </div>
      {open && (
        <ul className="field-select__menu" id={listId} role="listbox">
          {filtered.length === 0 && !createVisible && (
            <li className="field-select__empty">{emptyText}</li>
          )}
          {filtered.map((option, index) => (
            <li key={option.value} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={`field-select__option${option.value === value ? ' is-selected' : ''}${
                  index === activeIndex ? ' is-active' : ''
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option.value)}
              >
                <span className="field-select__option-copy">
                  <strong>{option.label}</strong>
                  {option.description && <small>{option.description}</small>}
                </span>
                {option.value === value && <Check size={16} aria-hidden="true" />}
              </button>
            </li>
          ))}
          {createVisible && (
            <li role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={false}
                className={`field-select__option field-select__option--create${
                  activeIndex === filtered.length ? ' is-active' : ''
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(filtered.length)}
                onClick={chooseCreate}
              >
                {createLabel!(trimmedQuery)}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
