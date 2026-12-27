import { differs, type ScoredWord, type Sound } from './session'

export function IPAText({ word, symbols }: { word: ScoredWord; symbols: string[] }) {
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
      {sound.detected === null && (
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
