#!/usr/bin/env python3
"""Validate the repository's Conventional Commit message format."""

import re
import sys
from pathlib import Path


TYPES = "build chore ci docs feat fix perf refactor revert style test"
HEADER = re.compile(
    rf"(?i:(?:{TYPES.replace(' ', '|')}))"
    r"(?:\([\w :,\-/.#]+\))?!?: .+"
)


def clean(message: str) -> str:
    marker = re.search(r"^# -{24} >8 -{24}\r?\n", message, re.MULTILINE)
    if marker:
        message = message[: marker.start()]
    return "\n".join(line for line in message.splitlines() if not line.startswith("#"))


def valid(message: str) -> bool:
    message = clean(message).strip("\n")
    if not message:
        return False
    if re.match(r"(?i)^merge\b", message) or re.match(
        r"^(?:amend|fixup|squash)! ", message
    ):
        return True

    header, separator, body = message.partition("\n")
    if not HEADER.fullmatch(header):
        return False
    if not separator:
        return True
    return body.startswith("\n") and bool(body[1:].strip())


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check-commit-message.py <message-file>", file=sys.stderr)
        return 2
    try:
        message = Path(sys.argv[1]).read_text(encoding="utf-8")
    except UnicodeDecodeError:
        print("Commit message file is not valid UTF-8.", file=sys.stderr)
        return 1
    if valid(message):
        return 0
    print(
        "Commit message must use 'type(scope)!: subject' with an optional "
        "blank-line-separated body.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
