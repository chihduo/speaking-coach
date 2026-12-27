import { test, expect } from '@playwright/test'
import { ipaRows } from '../src/ipa.ts'

function rows(phones, syllable, total, ipa, match) {
  return ipaRows({
    sounds: phones.map((expected) => ({ expected, detected: expected })),
    stress: { syllable, total, ipa, match },
  })
}

test('IPA marks the full stressed syllable and keeps each phone aligned', () => {
  const phones = ['b', 'ə', 'n', 'æ', 'n', 'ə']
  const target = ['b', 'ə', 'ˈn', 'æ', 'n', 'ə']
  for (const match of [true, false, null]) {
    expect(rows(phones, 2, 3, 'næ', match)).toEqual({
      expected: target,
      detected: match ? target : phones,
    })
  }
  // The last syllable is known even when its phones occur earlier.
  expect(rows(['l', 'ɑ', 'l', 'ɑ'], 2, 2, 'lɑ', true).expected).toEqual(['l', 'ɑ', 'ˈl', 'ɑ'])
})

test('IPA avoids guessing stress from incomplete or ambiguous syllable timing', () => {
  const phones = ['ə', 'n', 'ə', 'n', 'ə']
  for (const fragment of ['', 'n']) {
    expect(rows(phones, 2, 3, fragment, true)).toEqual({ expected: phones, detected: phones })
  }
  const diphthong = ['ə', 'oʊ', 'i']
  expect(rows(diphthong, 2, 3, 'o', true).expected).toEqual(diphthong)
  expect(rows(['θ', 'ɪ', 'ŋ', 'k'], 1, 1, 'θɪŋk', true).expected.join('')).toBe('θɪŋk')
  expect(ipaRows({ sounds: [{ expected: 't', detected: null }] })).toEqual({
    expected: ['t'],
    detected: ['?'],
  })
})
