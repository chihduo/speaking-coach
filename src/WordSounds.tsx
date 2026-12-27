import { differs, type ScoredWord, type Sound } from './session'

export function IPAText({
  word,
  symbols,
  detected = false,
}: {
  word: ScoredWord
  symbols: string[]
  detected?: boolean
}) {
  if (!symbols.length) return <>—</>
  return (
    <>
      /
      {word.sounds?.map((sound, i) => {
        const symbol = symbols[i]
        if (symbol.endsWith('?'))
          return (
            <span className="passageUnknown" key={i} title="Model unsure">
              {symbol}
            </span>
          )
        if (detected && sound.probable)
          return (
            <span className="probableSound" key={i} title="Probable match">
              {symbol}
            </span>
          )
        return differs(sound) ? <em key={i}>{symbol}</em> : symbol
      })}
      /
    </>
  )
}

export function StressAdvice({ match }: { match: boolean | null }) {
  if (match === true) return 'Your emphasis sounds close.'
  if (match === false) return 'Try making this syllable stand out a little more.'
  return 'Stress was unclear in this take.'
}

export function SoundTip({ word, sound }: { word: ScoredWord; sound?: Sound }) {
  if (!sound)
    return (
      <p>
        {word.sound && <b>Try /{word.sound}/ </b>}
        {word.tip}
      </p>
    )
  return (
    <>
      {differs(sound) && (
        <div className="contrastHint">
          Your /{sound.expected}/ may sound like /{sound.detected}/
        </div>
      )}
      {sound.probable && (
        <div className="unclearHint">
          Probable match for /{sound.expected}/.{' '}
          {sound.probable === 'spark'
            ? 'Spark heard the target sound. Replay the word to check.'
            : 'The sound scored well, but the comparison was less certain. Replay the word to check.'}
        </div>
      )}
      {sound.detected === null && !sound.probable && (
        <div className="unclearHint">
          The model is unsure which sound it heard here. The grade covers the whole word.
        </div>
      )}
      <p>
        <b>
          {sound.detected === null ? 'Practice' : 'Try'} /{sound.expected}/{' '}
        </b>
        {sound.tip}
      </p>
    </>
  )
}
