"""Reference solution used only by the controller's offline tests (never shown to an agent)."""
from collections import Counter

APOSTROPHES = ("'", "’")


def tokenize(text):
    words, cur = [], []
    for i, ch in enumerate(text):
        if ch.isalpha() or ch.isdigit():
            cur.append(ch.lower())
        elif ch in APOSTROPHES and i > 0 and text[i - 1].isalpha() and i + 1 < len(text) and text[i + 1].isalpha() and cur:
            cur.append("'")
        else:
            if cur:
                words.append("".join(cur))
            cur = []
    if cur:
        words.append("".join(cur))
    return words


def count(text, ignore=()):
    skip = {w.lower() for w in ignore}
    return dict(Counter(w for w in tokenize(text) if w not in skip))


def top(text, n, ignore=()):
    if n <= 0:
        return []
    return sorted(count(text, ignore=ignore).items(), key=lambda kv: (-kv[1], kv[0]))[:n]
