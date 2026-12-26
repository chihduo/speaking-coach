import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { AudioLines, Square, Star, Volume2, X } from 'lucide-react'
import { matchesTarget, splitWords, type WordTarget } from './session'
import type { Practice } from './usePractice'

// Highlight only a verified occurrence. Spoken numbers and unusual
// tokenization can produce a different set of words than the written line.
export function MarkedSentence({ line, target }: { line: string; target: WordTarget }) {
  const parts = splitWords(line)
  const at = 2 * target.word + 1
  if (!parts[at] || !matchesTarget(target, { text: parts[at] })) return line
  return (
    <>
      {parts.slice(0, at).join('')}
      <mark>{parts[at]}</mark>
      {parts.slice(at + 1).join('')}
    </>
  )
}

export function SaveWord({ p, close }: { p: Practice; close?: () => void }) {
  const { word, wordIndex } = p
  if (!word || wordIndex == null) return null
  const saved = p.isWordFavorite(wordIndex)
  const label = saved ? 'Remove word from favorites' : close ? 'Add to favorites' : 'Save word'
  return (
    <button
      type="button"
      className="saveWord"
      title={label}
      aria-label={label}
      aria-pressed={saved}
      disabled={p.busy}
      onClick={() => {
        p.toggleWordFavorite({ word: wordIndex, text: word.text })
        close?.()
      }}
    >
      <Star size={16} fill={saved ? 'currentColor' : 'none'} />
      <span>{saved && !close ? 'Saved' : label}</span>
    </button>
  )
}

function WordMenu({
  p,
  anchor,
  close,
}: {
  p: Practice
  anchor: HTMLButtonElement
  close: () => void
}) {
  const box = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = box.current!
    function place() {
      const a = anchor.getBoundingClientRect()
      const x = a.left + (a.width - dialog.offsetWidth) / 2
      const y =
        a.bottom + dialog.offsetHeight + 20 > innerHeight
          ? a.top - dialog.offsetHeight - 8
          : a.bottom + 8
      dialog.style.left = Math.max(10, Math.min(innerWidth - dialog.offsetWidth - 10, x)) + 'px'
      dialog.style.top = Math.max(10, Math.min(innerHeight - dialog.offsetHeight - 10, y)) + 'px'
    }
    dialog.showModal()
    place()
    const observer = new ResizeObserver(place)
    observer.observe(dialog)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place)
      dialog.close()
    }
  }, [anchor])
  const { word, player } = p
  const ipa = word?.sounds?.map((s) => s.expected).join('')
  function option(mode: 'referenceWord' | 'word', label: string) {
    const playing = player.playing && player.mode === mode
    const Icon = playing ? Square : mode === 'word' ? AudioLines : Volume2
    return (
      <button disabled={!p.canCompareWord} onClick={() => player.play(mode)}>
        <Icon size={17} />
        {playing ? 'Stop' : label}
      </button>
    )
  }
  return createPortal(
    <dialog
      ref={box}
      className="wordMenu"
      aria-label={'Word actions for ' + word?.text}
      onCancel={close}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div>
        <header className="row">
          <strong>{word?.text}</strong>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={17} />
          </button>
        </header>
        <p>
          {ipa && <span>/{ipa}/</span>}
          <b>{word?.grade.toFixed(1)}/10</b>
        </p>
        {option('referenceWord', 'Listen')}
        {option('word', 'Compare word')}
        {!p.canCompareWord && <small>Word timings unavailable for this take.</small>}
        <SaveWord p={p} close={close} />
      </div>
    </dialog>,
    document.body,
  )
}

export function useWordMenu(p: Practice) {
  const [anchor, setAnchor] = useState<HTMLButtonElement>()
  const press = useRef<{ x: number; y: number; timer: number } | undefined>(undefined)
  const held = useRef<HTMLButtonElement | undefined>(undefined)
  function cancel() {
    clearTimeout(press.current?.timer)
    press.current = undefined
  }
  useLayoutEffect(() => cancel, [])
  function controls(index: number, visit: () => void): ButtonHTMLAttributes<HTMLButtonElement> {
    function open(button: HTMLButtonElement) {
      cancel()
      p.chooseWord(index)
      button.focus({ preventScroll: true })
      setAnchor(button)
    }
    return {
      'aria-haspopup': 'dialog',
      onContextMenu: (event) => {
        event.preventDefault()
        open(event.currentTarget)
      },
      onKeyDown: (event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          open(event.currentTarget)
        }
      },
      onPointerDown: (event) => {
        cancel()
        held.current = undefined
        if (event.pointerType === 'mouse' || !event.isPrimary || event.button !== 0) return
        const button = event.currentTarget
        press.current = {
          x: event.clientX,
          y: event.clientY,
          timer: window.setTimeout(() => {
            held.current = button
            open(button)
          }, 500),
        }
      },
      onPointerMove: (event) => {
        const start = press.current
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancel()
      },
      onPointerCancel: cancel,
      onPointerUp: cancel,
      onLostPointerCapture: cancel,
      onClick: (event) => {
        // Some touch browsers synthesize a click on release after a hold.
        if (!anchor && (event.detail === 0 || held.current !== event.currentTarget)) visit()
        held.current = undefined
      },
    }
  }
  return {
    controls,
    popup: anchor && p.word && (
      <WordMenu
        p={p}
        anchor={anchor}
        close={() => {
          if (p.player.playing) p.player.stop()
          setAnchor(undefined)
        }}
      />
    ),
  }
}
