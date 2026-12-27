"""English cardinal numbers in Smart auto-stop, retaining source text offsets."""

import re
from dataclasses import dataclass

_SMALL = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
_TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
_VALUES = {name: str(i) for i, name in enumerate(_SMALL)}
_VALUES.update({name: str(10 * i) for i, name in enumerate(_TENS, 2)})
_SCALES = (
    ("hundred", 100),
    ("thousand", 1_000),
    ("million", 1_000_000),
    ("billion", 1_000_000_000),
)
# Keep identifiers such as B2 intact. A decimal point belongs to its quantity.
_TOKEN = re.compile(
    r"(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?(?![a-z0-9'’])"
    r"|[a-z0-9]+(?:['’]+[a-z0-9]+)*",
    re.ASCII | re.IGNORECASE,
)


@dataclass(frozen=True)
class Word:
    key: str
    start: int
    end: int


def _value(word: Word) -> int:
    # Avoid treating codes with leading zeroes as quantities.
    s = word.key
    return int(s) if len(s) <= 12 and s.isdecimal() and not s.startswith("0") else 0


def _fold(words: list[Word], scale_word: str, scale: int) -> list[Word]:
    """Build larger quantities from smaller ones, including optional British 'and'."""
    result = []
    i = 0
    while i < len(words):
        w = words[i]
        i += 1
        multiplier = 1 if w.key == "a" else _value(w)
        if (
            i == len(words)
            or words[i].key != scale_word
            or not 0 < multiplier < (10 if scale == 100 else 1000)
        ):
            result.append(w)
            continue
        value = multiplier * scale
        i += 1
        j = i + 1 if i < len(words) and words[i].key == "and" else i
        if j < len(words) and 0 < _value(words[j]) < scale:
            value += _value(words[j])
            i = j + 1
        result.append(Word(str(value), w.start, words[i - 1].end))
    return result


def _decimals(words: list[Word]) -> list[Word]:
    # Retain each digit, including the zero in "one point zero five".
    result = []
    i = 0
    while i < len(words):
        w = words[i]
        i += 1
        if w.key.isdecimal() and i < len(words) and words[i].key == "point":
            j = i + 1
            while (
                j < len(words) and len(words[j].key) == 1 and words[j].key.isdecimal()
            ):
                j += 1
            if j > i + 1:
                fraction = "".join(d.key for d in words[i + 1 : j])
                w = Word(f"{w.key}.{fraction}", w.start, words[j - 1].end)
                i = j
        result.append(w)
    return result


def _phrase(words: list[Word]) -> list[Word]:
    # A count like "one two three" stays three separate words.
    result = []
    for w in words:
        if result and w.key in _SMALL[1:10] and result[-1].key in _TENS:
            tens = result.pop()
            value = int(_VALUES[tens.key]) + int(_VALUES[w.key])
            result.append(Word(str(value), tens.start, w.end))
        else:
            result.append(w)
    result = [Word(_VALUES.get(w.key, w.key), w.start, w.end) for w in result]
    for name, scale in _SCALES:
        if any(w.key == name for w in result):
            result = _fold(result, name, scale)
    return _decimals(result)


def comparison_words(text: str) -> list[Word]:
    """Keep equivalent quantities atomic for coverage and the last-two-word test."""
    result = []
    phrase = []
    for match in _TOKEN.finditer(text):
        if phrase:
            separator = text[phrase[-1].end : match.start()]
            if not separator.isspace() and separator not in ("-", "‐", "‑"):
                result.extend(_phrase(phrase))
                phrase = []
        word = match.group().lower().replace("’", "").replace("'", "").replace(",", "")
        phrase.append(Word(word, match.start(), match.end()))
    return result + _phrase(phrase)
