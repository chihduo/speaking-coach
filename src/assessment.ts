import { differs, type Clip, type Take, type WordSpan } from './session'
import type { SoundProfile } from './useSoundProfile'

export type Advice = {
  title: string
  detail: string
  word?: number
  listen?: 'reference' | 'both' | 'endings'
}

function median(values: number[]) {
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return (values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2
}

// Both the pitch contour and the word boundaries are relative to the original
// audio. Playback clips include margins that must not count towards word time.
function measure(clip: Clip, span: WordSpan) {
  if (!span.bounds) return
  const [start, end] = span.bounds
  const { buffer, profile } = clip
  if (!(start >= 0 && end - start >= 0.01 && end <= buffer.duration + 0.005)) return
  const from = Math.round(start * buffer.sampleRate)
  const to = Math.min(buffer.length, Math.round(end * buffer.sampleRate))
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  let power = 0
  for (let i = from; i < to; i++) {
    let value = 0
    for (const channel of channels) value += channel[i]
    power += (value / channels.length) ** 2
  }
  const voiced = profile.points.filter(([t]) => start <= t && t < end).map(([, y]) => y)
  return {
    start,
    end,
    ms: Math.round(1000 * (end - start)),
    pitch: voiced.length >= 3 ? median(voiced) : null,
    level: power > 0 && end - start >= 0.065 ? 10 * Math.log10(power / (to - from)) : null,
  }
}

type Measurement = NonNullable<ReturnType<typeof measure>>
export type RhythmRow = {
  word: number
  text: string
  reference: Measurement
  take: Measurement
  cue: string
  emphasis?: string
}
type Cue = Advice & { priority: number; label: string }

function contrast(row: RhythmRow, previous?: RhythmRow): Cue | undefined {
  const { word, text, reference: ref, take } = row
  const candidates: Cue[] = []
  const ms = take.ms - ref.ms
  const ratio = ms / ref.ms
  if (previous && previous.word + 1 === word) {
    const gap = take.start - previous.take.end
    const target = ref.start - previous.reference.end
    if (Math.abs(gap - target) >= 0.24 && Math.max(gap, target) >= 0.3) {
      const join = gap > target
      candidates.push({
        label: join ? 'Shorter pause before' : 'Pause before',
        title: (join ? 'Shorten the pause before “' : 'Leave a little space before “') + text + '”',
        detail:
          'Between “' +
          previous.text +
          '” and “' +
          text +
          '” you left ' +
          gap.toFixed(2) +
          ' s. The reference leaves ' +
          target.toFixed(2) +
          ' s. ' +
          (join
            ? 'Say those two words together, then repeat the line.'
            : 'Try a short breath there on your next take.'),
        priority: 4 + Math.abs(gap - target),
        listen: 'both',
      })
    }
  }
  if (Math.abs(ms) >= 85 && Math.abs(ratio) >= 0.28) {
    candidates.push({
      label: ms > 0 ? 'Shorten' : 'Lengthen',
      title:
        (ms > 0 ? 'Spend less time on “' : 'Give “') + text + (ms > 0 ? '”' : '” a little longer'),
      detail:
        'You took ' +
        take.ms +
        ' ms on this word. The reference takes ' +
        ref.ms +
        ' ms. ' +
        (ms > 0
          ? 'Move through the vowel a bit faster and keep the consonants clear.'
          : 'Hold the stressed vowel a little longer, then repeat the whole phrase.'),
      priority: Math.min(3, Math.abs(ms) / 100),
      word,
    })
  }
  if (ref.level != null && take.level != null && Math.abs(take.level - ref.level) >= 4) {
    const db = take.level - ref.level
    candidates.push({
      label: db > 0 ? 'Soften' : 'Emphasize',
      title: (db > 0 ? 'Soften “' : 'Bring out “') + text + '”',
      detail:
        'Compared with the surrounding words, this one was ' +
        Math.abs(db).toFixed(1) +
        ' dB ' +
        (db > 0 ? 'louder' : 'quieter') +
        ' than in the reference. ' +
        (db > 0
          ? 'Say it more lightly and keep your pace.'
          : 'Give its vowel a little more energy without raising your whole voice.'),
      priority: Math.min(3, Math.abs(db) / 4),
      word,
    })
  }
  if (ref.pitch != null && take.pitch != null && Math.abs(take.pitch - ref.pitch) >= 2.5) {
    const delta = take.pitch - ref.pitch
    candidates.push({
      label: delta > 0 ? 'Lower pitch' : 'Lift pitch',
      title: (delta > 0 ? 'Lower' : 'Lift') + ' your pitch on “' + text + '”',
      detail:
        'Your pitch on this word was ' +
        Math.abs(delta).toFixed(1) +
        ' semitones ' +
        (delta > 0 ? 'higher' : 'lower') +
        ' than the reference, relative to each voice’s usual pitch. Hum the melody once, then say the phrase.',
      priority: Math.min(3, Math.abs(delta) / 2.5),
      word,
    })
  }
  return candidates.sort((a, b) => b.priority - a.priority)[0]
}

export function rhythm(take: Take) {
  const rows: RhythmRow[] = []
  take.pairs?.forEach((pair, word) => {
    if (!pair) return
    const example = measure(take.reference, pair.reference)
    const mine = measure(take, pair.take)
    if (!example || !mine) return
    const stress = pair.take.stress
    rows.push({
      word,
      text: pair.take.text,
      reference: example,
      take: mine,
      cue: '',
      emphasis: stress
        ? 'Stress ' +
          stress.syllable +
          '/' +
          stress.total +
          (stress.match === true
            ? ' · close'
            : stress.match === false
              ? ' · try again'
              : ' · unsure')
        : undefined,
    })
  })
  // Use the same set of measured words for both medians, so a change of
  // microphone gain alone cannot produce a louder/softer recommendation.
  const shared = rows.filter((row) => row.reference.level != null && row.take.level != null)
  for (const side of ['reference', 'take'] as const) {
    const baseline = shared.length >= 3 ? median(shared.map((row) => row[side].level!)) : null
    for (const row of rows) {
      const level = row[side].level
      row[side].level = baseline == null || level == null ? null : level - baseline
    }
  }
  let focus: Cue | undefined
  rows.forEach((row, index) => {
    const cue = contrast(row, rows[index - 1])
    row.cue = cue?.label ?? ''
    if (cue && (!focus || cue.priority > focus.priority)) focus = cue
  })
  return { rows, focus }
}

const recordingTips: Record<string, string> = {
  clipped:
    'The recording distorted at its loudest points. Move back from the microphone and repeat the sentence.',
  too_quiet: 'Your recording was very quiet. Move closer and repeat the whole sentence.',
  too_noisy: 'Background noise made the words hard to hear. Move to a quieter spot and try again.',
  too_short: 'Listen once, then say the entire sentence before pressing Stop.',
  mostly_silence: 'Check your microphone input and speak as soon as recording begins.',
}

function pronunciationTip(take: Take, profile: Pick<SoundProfile, 'patterns'>): Advice | undefined {
  const review = take.pronunciation
  if (review?.status !== 'ready') return
  const omitted = review.omitted?.[0]
  if (omitted)
    return {
      title: 'Listen for “' + omitted + '”',
      detail:
        'The model may have missed this word. Listen to the phrase, then say it again with “' +
        omitted +
        '” clearly connected to its neighbors.',
      listen: 'reference',
    }
  const words = review.words ?? []
  const contrasts = words.flatMap(
    (w, word) =>
      w?.sounds?.filter(differs).map((s) => ({
        word,
        text: w.text,
        sound: s,
        recurring: profile.patterns.find(
          (p) => p.expected === s.expected && p.detected === s.detected,
        ),
      })) ?? [],
  )
  const target =
    contrasts.find((c) => c.recurring) ??
    contrasts.find((c) => c.word === review.focus) ??
    contrasts[0]
  if (target) {
    const { word, text, sound, recurring } = target
    return {
      title: 'Try /' + sound.expected + '/ in “' + text + '”',
      detail:
        'This sounded closer to /' +
        sound.detected +
        '/. ' +
        (recurring ? 'This pattern came up in ' + recurring.takes + ' takes. ' : '') +
        'Practice /' +
        sound.expected +
        '/ ' +
        sound.tip,
      word,
    }
  }
  const index = words.findIndex((w) => w?.stress?.match === false)
  if (index >= 0) {
    const w = words[index]!
    const stress = w.stress!
    return {
      title: 'Shift the stress in “' + w.text + '”',
      detail:
        'Try emphasizing syllable ' +
        stress.syllable +
        (stress.ipa ? ' /' + stress.ipa + '/' : '') +
        '. Tap the beat there and say the other syllables more lightly.',
      word: index,
    }
  }
  const focus = review.focus
  const word = focus != null ? words[focus] : null
  if (focus != null && word)
    return {
      title: 'Rehearse “' + word.text + '”',
      detail:
        'This word scored ' +
        word.grade.toFixed(1) +
        '/10. Listen to both versions, say it slowly twice, then put it back into the sentence.',
      word: focus,
    }
}

export function recordingTip(feedback: Take['pronunciation']) {
  const issue = feedback?.issues?.find((key) => recordingTips[key])
  return issue ? recordingTips[issue] : undefined
}

export function guidance(take: Take, profile: Pick<SoundProfile, 'patterns'>, cue?: Cue): Advice[] {
  const feedback = take.pronunciation
  if (feedback?.status === 'uncertain') {
    return [
      {
        title: 'Try a clearer take',
        detail:
          recordingTip(feedback) ??
          'The recording was hard to match to this script. Listen once and repeat the full line, including the first and last words.',
        listen: 'reference',
      },
    ]
  }
  const sound = pronunciationTip(take, profile)
  if (sound?.listen === 'reference') return [sound]
  const tips = sound ? [sound] : []
  if (cue) tips.push(cue)
  else if (!sound || take.cue.focus !== 'match') {
    if (take.cue.focus === 'match') {
      tips.push({
        title: 'Keep this rhythm',
        detail:
          'Your take lasted ' +
          take.profile.summary.duration.toFixed(2) +
          ' s and the example lasted ' +
          take.reference.profile.summary.duration.toFixed(2) +
          ' s. Play both versions, then repeat the sentence without reading, keeping the same phrase breaks.',
        listen: 'both',
      })
    } else {
      tips.push({
        title: take.cue.title,
        detail: take.cue.text,
        listen: take.cue.focus === 'ending' ? 'endings' : 'both',
      })
    }
  }
  return tips
}
