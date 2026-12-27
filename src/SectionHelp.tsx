import { createContext, useContext, type ReactNode } from 'react'
import { CircleHelp, Lightbulb } from 'lucide-react'

const sections = {
  'Daily Practice': {
    description:
      'Choose a lesson from Interactive English. Start imports only that video. After the first recording, each exercise counts once toward progress. Resume returns to the exercise you last opened.',
    tip: 'Use Review to find lessons with an overall grade below 8 or a word below 7. Your studio script and playback settings stay where you left them.',
  },
  "Claire's Lessons": {
    description:
      'Choose a lesson to practice Claire’s examples. The app groups repeated phrases into exercises and keeps the full transcript available.',
    tip: 'Play the demonstration or loop it as you speak. Use Explanation to hear the surrounding lesson. Edit lets you choose a different repetition or adjust the cut.',
  },
  'English Podcast': {
    description:
      'Browse both BeeLikeNative playlists in one list. Each episode keeps the original audio and follows the transcript one sentence at a time.',
    tip: 'Search for a topic or open a saved episode. Use Find a sentence to jump to a phrase. Continue returns to your last episode from either playlist.',
  },
  "Instructor's comments": {
    description:
      'These clips come from the instructor’s original lesson. Pick a topic to hear it or play all the comments in order. A tip may apply to several exercises. Show transcript uses the saved captions, which can contain errors.',
    tip: 'Use the video controls to slow down or replay a comment. Press Esc or choose Exercise to return early. Your sentence position, practice speed and recording are saved.',
  },
  Sentences: {
    description:
      'Practice the original recording in order, one sentence at a time. Select a sentence to hear its reference and see your most recent take.',
    tip: 'Use Review mistakes to revisit difficult sentences. In a podcast, the trash button removes a sentence from practice. Open Full transcript → Removed to restore it.',
  },
  Exercises: {
    description:
      'Each exercise uses one demonstration. Repeated examples are grouped when possible. Explanation plays the surrounding part of the lesson. Loop repeats the selected reference.',
    tip: 'Use Edit to choose a demonstration or correct the text and times. Open Full transcript to add an exercise with +. The trash button removes an item from the current list. Use Removed to restore it.',
  },
  'My favorites': {
    description:
      'Phrases holds starred sentences. Words groups bookmarked examples by spelling. To save an example, tap an underlined word in your recorded sentence and select the star.',
    tip: 'Choose Suggested words to review possible difficulties. Filter by source or sound, then use Practice all or Shuffle to work through every matching example. Removing a star keeps your recording and history.',
  },
  'Word grade history': {
    description:
      'Each grade covers this occurrence of the word in its original sentence. The newest take appears first. A dash means the model could not grade the word for that take.',
    tip: 'Compare takes at the same voice and speed. A high word grade can still come with a sound difference. Listen to both versions, then try the whole sentence again.',
  },
  'Practice favorites': {
    description:
      'Use the arrows to move between examples. When practicing a word, say the full sentence and check the highlighted word in Pronunciation. Each retry updates the original sentence’s history.',
    tip: 'Choose My favorites to change the list, or Exit favorites to return to where you left off in the studio.',
  },
  'Shadowing studio': {
    description:
      'Shadowing means repeating what you hear, matching the speaker’s rhythm and pitch. Choose a practice script, paste your own text or use Original audio when available.',
    tip: 'Press Recorded to hear your recording, Reference to hear the speaker or Together to hear both at once. Drag the orange slider to find a tricky word in your recording. Press Retry to record a new take.',
  },
  'Practice scripts': {
    description:
      'Each script remembers your place. A check mark means you’ve practiced that sentence. Select it to review your latest take. In a built-in script, Sections jumps to a topic or speaking role.',
    tip: 'Choose Edit to copy a built-in script, change your own text or review the transcript of an imported lesson.',
  },
  'Pitch overview': {
    description:
      'Each small chart covers one sentence. Recordings appear newest first. The highlighted chart is your current sentence. If you haven’t recorded it yet, its green reference curve appears at the top. Recording adds your voice in orange.',
    tip: 'Follow the moving line as you listen. Tap a point on the curve to open Pitch comparison, then press Play to hear the reference from there.',
  },
  'Pitch comparison': {
    description:
      'Teal shows the reference. Orange shows your take after you record. Each line follows the rise and fall of that voice from start to finish, even when the two clips have different lengths. Gaps mean the pitch was unclear.',
    tip: 'When Show words is available, turn it on and tap a word to hear it. Listen for the stressed syllable, then try matching the direction of the curve.',
  },
  'Timing and pitch details': {
    description:
      'Speaking time runs from the first sound to the last, including pauses. Pitch range covers the middle 80% of voiced pitch values in semitones (st). A positive final change means a rise and a negative one means a fall.',
    tip: 'If the endings go in different directions, use Play endings. Say the last few words again, following the speaker’s rise or fall.',
  },
  Pronunciation: {
    description:
      'The grade estimates how clearly you said the whole word. A raised ? marks uncertain sounds and carries no extra penalty. A word can still have a high grade.',
    tip: 'Tap an underlined word for its IPA, stress and a practice tip. Tap Expected or Detected to hear one version, or Compare word to hear both. Select the star to save this example.',
  },
  'Passage IPA': {
    description:
      'The International Phonetic Alphabet (IPA) represents speech sounds. Recordings appear newest first, just like Pitch overview. Expected shows the US English target. Detected estimates what the model heard. The ˈ mark comes before the stressed syllable. An orange underline marks a possible difference. A dotted underline marks a probable match. A ? means the model was unsure.',
    tip: 'Tap either row of a word to hear the reference followed by your take. Listen for the underlined sound. A dash means sound feedback is unavailable.',
  },
  'Word stress': {
    description:
      'The larger dot and the IPA mark ˈ show which syllable to emphasize. In /əˈɡɛn/ (again), stress the second syllable. Detected shows ˈ only when the model is confident it heard stress there.',
    tip: 'Use Compare word and listen for the strongest beat. Hold that vowel a little longer, keep the other syllables light and repeat the whole sentence.',
  },
  'Practice report': {
    description:
      'This report covers your latest take of the selected sentence. It combines listening suggestions with any available scores. The take number tells you which attempt you’re reviewing.',
    tip: 'Choose one suggestion, listen to the example and try the full sentence again. Keep the same voice and speed to compare your progress.',
  },
  'Sentence assessment': {
    description:
      'Accuracy estimates pronunciation, fluency measures flow and prosody covers rhythm, stress and intonation. Overall is a separate estimate out of 10. Completeness is the percentage of the sentence the model heard.',
    tip: 'The changes compare your last two takes at the same voice and speed. If completeness drops, replay the line and listen for a skipped or quickly spoken word.',
  },
  'For your next take': {
    description:
      'These suggestions point to sounds, pauses or changes in emphasis worth checking in this recording. The model can miss a word you said quickly.',
    tip: 'Play the example beside a suggestion. Practice just that word or phrase twice, then press Retry and say the full line.',
  },
  'Rhythm & stress': {
    description:
      'Read each word from the reference on top to your take below. Time is word length in milliseconds (ms). Pitch in semitones (st) and volume in decibels (dB) are relative to each speaker.',
    tip: 'Tap a word with a cue to hear both versions. If your word is shorter, stretch its stressed vowel slightly and try the sentence again.',
  },
  'Score history': {
    description:
      'The newest attempt is first. Each row keeps the scores, voice, speed and duration for this sentence. A dash means a score was unavailable. Only the latest take keeps its audio and full report.',
    tip: 'Compare takes at the same speed and voice. Look for a trend in the skill you practiced over several attempts.',
  },
  'Pronunciation profile': {
    description:
      'A sound difference appears here when it recurs in at least two takes. Counts include retries across scripts and exclude uncertain sounds. Turn on Remember sound counts to keep them after reloading.',
    tip: 'Pick a recurring sound. If an example is available in this script, play it and practice the target sound in a few different words.',
  },
}

export type HelpTopic = keyof typeof sections
export const SectionHelpContext = createContext<((topic: HelpTopic) => void) | null>(null)

export function CourseHeading({ title }: { title: string }) {
  return Object.hasOwn(sections, title) ? (
    <SectionHeading as="h1" title={title as HelpTopic} />
  ) : (
    <h1>{title}</h1>
  )
}

export function SectionHeading({
  title,
  as: Title = 'span',
  children,
}: {
  title: HelpTopic
  as?: 'h1' | 'h2' | 'strong' | 'b' | 'span'
  children?: ReactNode
}) {
  const open = useContext(SectionHelpContext)
  const Group = Title === 'h1' || Title === 'h2' ? 'div' : 'span'
  const label = 'Help for ' + title
  return (
    <Group className="sectionHeading">
      <Title>
        {children}
        {title}
      </Title>
      <button
        type="button"
        className="icon explain"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        disabled={!open}
        onClick={(event) => {
          // The help button inside a summary must leave its disclosure alone.
          event.preventDefault()
          open?.(title)
        }}
      >
        <CircleHelp size={17} />
      </button>
    </Group>
  )
}

export function SectionHelp({ topic }: { topic: HelpTopic }) {
  const { description, tip } = sections[topic]
  return (
    <>
      <p>{description}</p>
      <p className="helpTip">
        <Lightbulb size={18} />
        {tip}
      </p>
    </>
  )
}
