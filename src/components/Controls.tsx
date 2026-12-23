import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'

export function Menu({ label, children, className = '', stayOpen = false }: {
  label: ReactNode
  children: ReactNode
  className?: string
  stayOpen?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button className={'btn ' + className} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}<ChevronDown size={14} />
      </button>
      {open && <div className="menu-pop" onClick={() => !stayOpen && setOpen(false)}>{children}</div>}
    </div>
  )
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={e => e.target === ref.current && onClose()}>
      <div className="card-head">
        <h2>{title}</h2>
        <button className="btn ghost icon" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <div className="modal-content">{children}</div>
    </dialog>
  )
}
