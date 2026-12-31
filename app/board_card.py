"""The picture that a chat shows for the link of a shared game or position: 1200 x 630, with the board in the middle.

Only the standard library: the empty card and every piece were drawn beforehand (tools/draw_board_card.cjs), and here they are laid
on top of each other. There is no name and no other text about the game in the picture, because chats keep such pictures.
"""
from functools import lru_cache
from pathlib import Path
import struct
import zlib

from app.rules import index

PARTS = Path(__file__).with_name('board_card.png')
WIDTH, HEIGHT, CELL, LEFT, TOP = 1200, 630, 60, 330, 15   # as in tools/draw_board_card.cjs
ORDER = 'RHEAKCPrheakcp'
LAST_TO, LAST_FROM = len(ORDER), len(ORDER) + 1


@lru_cache(maxsize=1)
def _parts():
    """The empty card as rows of RGB, and each part as rows of (column, colours, coverage or None where it hides what is below)."""
    png, at, data = PARTS.read_bytes(), 8, []
    while at < len(png):
        size = int.from_bytes(png[at:at + 4], 'big')
        if png[at + 4:at + 8] == b'IDAT':
            data.append(png[at + 8:at + 8 + size])
        at += size + 12
    raw, row = zlib.decompress(b''.join(data)), WIDTH * 4 + 1
    card = bytearray(WIDTH * HEIGHT * 3)
    pixels = b''.join(raw[y * row + 1:(y + 1) * row] for y in range(HEIGHT))
    for channel in range(3):
        card[channel::3] = pixels[channel::4]
    parts = []
    for part in range(LAST_FROM + 1):
        runs = []
        for y in range(CELL):
            start = (HEIGHT + y) * row + 1 + part * CELL * 4
            line = [raw[start + x * 4:start + x * 4 + 4] for x in range(CELL)]
            x = 0
            while x < CELL:
                cover, first = line[x][3], x
                x += 1
                if cover == 255:
                    while x < CELL and line[x][3] == 255:
                        x += 1
                    runs.append((y, first, b''.join(pixel[:3] for pixel in line[first:x]), None))
                elif cover:
                    runs.append((y, first, line[first][:3], cover))
        parts.append(runs)
    return bytes(card), parts


def _lay(card, runs, column, line):
    for y, x, colours, cover in runs:
        at = ((TOP + line * CELL + y) * WIDTH + LEFT + column * CELL + x) * 3
        if cover is None:
            card[at:at + len(colours)] = colours
        else:
            for channel in range(3):
                card[at + channel] = (colours[channel] * cover + card[at + channel] * (255 - cover) + 127) // 255


def _chunk(name, body):
    return struct.pack('>I', len(body)) + name + body + struct.pack('>I', zlib.crc32(name + body))


@lru_cache(maxsize=32)
def draw(board, last=None, black_below=False):
    """A PNG of these 90 points (app/rules.py), with the last move marked as on the page and the side that shares it at the bottom."""
    empty, parts = _parts()
    card = bytearray(empty)

    def lay(part, point):
        line, column = divmod(89 - point if black_below else point, 9)
        _lay(card, parts[part], column, line)

    if last:
        lay(LAST_FROM, index(last[:2]))
    for point, piece in enumerate(board):
        if piece != '.':
            lay(ORDER.index(piece), point)
    if last:
        lay(LAST_TO, index(last[2:]))
    rows = b''.join(b'\0' + card[y * WIDTH * 3:(y + 1) * WIDTH * 3] for y in range(HEIGHT))
    return (b'\x89PNG\r\n\x1a\n' + _chunk(b'IHDR', struct.pack('>IIBBBBB', WIDTH, HEIGHT, 8, 2, 0, 0, 0))
            + _chunk(b'IDAT', zlib.compress(rows, 6)) + _chunk(b'IEND', b''))
