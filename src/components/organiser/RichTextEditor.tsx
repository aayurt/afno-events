'use client'

import { useEffect, useRef } from 'react'
import { Bold, Italic, Underline, List, ListOrdered, Link as LinkIcon, Heading2, Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = {
  value: string
  onChange: (html: string) => void
  placeholder?: string
}

export function RichTextEditor({ value, onChange, placeholder }: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const lastValueRef = useRef<string>('')

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (value !== lastValueRef.current) {
      el.innerHTML = value || ''
      lastValueRef.current = value || ''
    }
  }, [value])

  const exec = (command: string, arg?: string) => {
    document.execCommand(command, false, arg)
    const el = editorRef.current
    if (el) {
      const html = el.innerHTML
      lastValueRef.current = html
      onChange(html)
    }
  }

  const handleInput = () => {
    const el = editorRef.current
    if (!el) return
    const html = el.innerHTML
    lastValueRef.current = html
    onChange(html)
  }

  const handleLink = () => {
    const url = window.prompt('Enter link URL')
    if (url) exec('createLink', url)
  }

  return (
    <div className="rounded-[4px] border border-alpine-500/30 overflow-hidden">
      <div className="flex flex-wrap gap-1 border-b border-alpine-500/20 bg-alpine-50/40 dark:bg-slate-900 p-1.5">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('bold')} aria-label="Bold">
          <Bold size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('italic')} aria-label="Italic">
          <Italic size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('underline')} aria-label="Underline">
          <Underline size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('formatBlock', 'h2')} aria-label="Heading 2">
          <Heading2 size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('insertUnorderedList')} aria-label="Bullet list">
          <List size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('insertOrderedList')} aria-label="Numbered list">
          <ListOrdered size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={handleLink} aria-label="Link">
          <LinkIcon size={14} />
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => exec('removeFormat')} aria-label="Clear formatting">
          <Eraser size={14} />
        </Button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        className="min-h-[260px] px-3 py-2 text-sm leading-relaxed focus:outline-none prose dark:prose-invert max-w-none"
        data-placeholder={placeholder}
      />
    </div>
  )
}
