import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ArrowDown, AudioLines, Square, Star, Volume2, X } from 'lucide-react'
import { hasUnsureSound, matchesTarget, splitWords, type WordTarget } from './session'
import type { Practice } from './usePractice'
import { ipaRows, probableNote } from './ipa'
import { IPAText, SoundTip, StressAdvice } from './WordSounds'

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
        a.bottom + dialog.offsetHeight + 18 > innerHeight && a.top > innerHeight - a.bottom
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
  if (!word) return null
  const { stress, sounds, practice } = word
  const ipa = ipaRows(word)
  const comparing = player.playing && player.mode === 'word'
  function visitPassage() {
    // Dismiss the modal before focusing the occurrence behind it.
    flushSync(close)
    const current = document.querySelector<HTMLButtonElement>('.passageWord[aria-current]')
    current?.focus({ preventScroll: true })
    current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }
  return createPortal(
    <dialog
      ref={box}
      className="wordMenu"
      aria-label={'Word actions for ' + word.text}
      onCancel={close}
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return
        // A hold can synthesize a click here on release. Dismiss on a fresh
        // press and keep its default focus action from blurring the word.
        event.preventDefault()
        close()
      }}
    >
      <div>
        <header>
          <strong>{word.text}</strong>
          <b title="Word grade">{word.grade.toFixed(1)}/10</b>
          <SaveWord p={p} close={close} />
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </header>
        <div className="wordSamples">
          {(['expected', 'detected'] as const).map((row) => {
            const reference = row === 'expected'
            const mode = reference ? 'referenceWord' : 'takeWord'
            const playing = player.playing && player.mode === mode
            const Icon = playing ? Square : Volume2
            const audible =
              playing || (comparing && player.positions[reference ? 'reference' : 'take'] != null)
            const label = reference ? 'Expected' : 'Detected'
            return (
              <button
                key={row}
                className={row}
                disabled={!p.canCompareWord}
                aria-label={playing ? 'Stop' : reference ? 'Listen' : 'Play my word'}
                aria-description={
                  label + ' ' + ipa[row].join('') + (reference ? '' : probableNote(word))
                }
                data-audible={audible || undefined}
                title={reference ? 'Play the reference word' : 'Play your recording'}
                onClick={() => player.play(mode)}
              >
                <span>{label}</span>
                <span className="passageSounds">
                  <IPAText word={word} symbols={ipa[row]} detected={!reference} />
                </span>
                <Icon size={17} />
              </button>
            )
          })}
        </div>
        {word.sounds?.some((s) => s.probable) && <small>Dotted underline = probable match</small>}
        {hasUnsureSound(word) && <small>? = model unsure</small>}
        {!p.canCompareWord && <small>Word timings unavailable for this take.</small>}
        {stress && (
          <p className="wordStress">
            <b>
              Stress syllable {stress.syllable} of {stress.total}
              {stress.ipa && ' /' + stress.ipa + '/'}
            </b>{' '}
            <StressAdvice match={stress.match} />
          </p>
        )}
        <div className="wordHint">
          <SoundTip word={word} sound={sounds?.[practice ?? 0]} />
        </div>
        <div className="wordMenuActions">
          <button
            className="solid"
            disabled={!p.canCompareWord}
            onClick={() => player.play('word')}
          >
            {comparing ? <Square size={16} /> : <AudioLines size={17} />}
            {comparing ? 'Stop' : 'Compare word'}
          </button>
          {!!sounds?.length && (
            <button onClick={visitPassage}>
              Passage IPA <ArrowDown size={15} />
            </button>
          )}
        </div>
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
  function controls(index: number): ButtonHTMLAttributes<HTMLButtonElement> {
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
        if (!anchor && (event.detail === 0 || held.current !== event.currentTarget))
          open(event.currentTarget)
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
