import { test, expect } from '@playwright/test'
import { catalog } from '../src/dailyCatalog.ts'
import { commentText, commentsFor } from '../src/instructorComments.ts'
import cues from '../src/instructorCues.json' with { type: 'json' }

const workout = 'YLQs4n1grAQ'
function at(id, time, examples = [], duration = 4000) {
  return commentsFor(
    {
      youtube: { id },
      duration,
      ranges: [[time, time + 1]],
      course: { exercises: [{ examples }] },
    },
    0,
  )
}

test('Every catalog video has valid instructor clips and exercise intervals', () => {
  expect(Object.keys(cues).sort()).toEqual(catalog.map((l) => l.id).sort())
  for (const { id, duration } of catalog) {
    expect(cues[id].length).toBeGreaterThan(0)
    for (const [targets, clips] of cues[id]) {
      expect(targets.length).toBeGreaterThan(0)
      expect(clips.length).toBeGreaterThan(0)
      for (const [start, end] of [...targets, ...clips]) {
        expect(
          Number.isFinite(start) && start >= 0 && start < end && end <= duration,
          id + ' ' + start + '–' + end,
        ).toBe(true)
      }
      for (const [start, end, title] of clips) {
        expect(title.trim().length).toBeGreaterThan(0)
        expect(end - start).toBeGreaterThan(2)
      }
      for (const [a, b] of targets) {
        const found = at(id, (a + b) / 2 - 0.5, [], duration)
        for (const [start, end, title] of clips) expect(found).toContainEqual({ start, end, title })
      }
    }
  }
})

test('A specific comment comes before shared tips, even when demonstrations are reordered', () => {
  const basic = at(workout, 338)
  const extended = at(workout, 910)
  expect(basic[0].title).toContain('gonna')
  expect(extended[0].title).toContain('groceries')
  expect(extended).toEqual(expect.arrayContaining(basic))
  expect(at(workout, 935)).toEqual(extended)
  const dialogue = 'rjCwER1Cy7Y'
  const examples = [
    [57, 59],
    [514, 517],
    [541, 543],
  ]
  expect(at(dialogue, 57, examples)).toEqual(at(dialogue, 541, examples.reverse()))
  expect(at(dialogue, 380, examples)).toEqual(at(dialogue, 380))
  expect(at(workout, 1)).toEqual([])
  expect(at('not-in-list', 335)).toEqual([])
  expect(at(workout, 335, [], 5)).toEqual([])
})

test('Comment transcript respects word boundaries and recovers after a line with missing timing', () => {
  const media = {
    transcript: [
      { start: 1, end: 5, text: 'Skip this part.' },
      { start: 5, end: 8, text: 'Listen to this.' },
      { start: 8, end: 12, text: 'And now repeat.' },
    ],
    wordTimes: [
      [1, 3],
      [3, 4],
      [5, 5.1],
      [5.1, 5.4],
      [6, 8],
      [8, 9],
      [9, 10],
      [10, 12],
    ],
  }
  expect(commentText(media, { start: 5.1, end: 10 })).toBe('to this. And now')
  expect(commentText(media, { start: 2.7, end: 5.1 })).toBe('this part. Listen')
  expect(commentText({ wordTimes: [] }, { start: 0, end: 2 })).toBe('')
})
