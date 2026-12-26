import { test, expect } from '@playwright/test'
import { prepareLesson } from '../src/exercises.ts'
import { latestLesson, lessonsFor } from '../src/practiceModes.ts'

test('sentence courses retain the full Studio transcript and chapter boundaries', () => {
  const lines = [
    { start: 0, end: 2, text: 'Let me introduce myself.' },
    { start: 3, end: 5, text: 'How is your day going?' },
    { start: 6, end: 8, text: 'How is your day going?' },
  ]
  const result = prepareLesson({ id: 'podcasts', strategy: 'sentences' }, { lines, duration: 9 }, [
    { title: 'Conversation', start: 3 },
  ])
  expect(result.lines).toEqual(lines)
  expect(result.course.moduleId).toBe('podcasts')
  expect(result.course.exercises.map((e) => e.chapter)).toEqual([0, 1, 1])
  expect(result.course.exercises.every((e) => e.examples.length === 0)).toBe(true)
})

test('legacy courses, other courses and studio copies of a video have separate resume points', () => {
  function session(course, opened) {
    return { script: { original: { course, youtube: { id: '123456789AB' } } }, daily: { opened } }
  }
  const older = session({}, 1)
  const current = session({ moduleId: 'daily' }, 2)
  const podcast = session({ moduleId: 'podcasts' }, 3)
  const sessions = [older, podcast, session(undefined, 4), current]
  expect(lessonsFor(sessions, 'daily')).toEqual([older, current])
  expect(latestLesson(lessonsFor(sessions, 'daily'))).toBe(current)
  expect(latestLesson(lessonsFor(sessions, 'podcasts'))).toBe(podcast)
  expect(latestLesson(lessonsFor(sessions, 'claire'))).toBeUndefined()
})
