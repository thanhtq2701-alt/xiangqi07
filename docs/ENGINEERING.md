# Engineering notes

Four problems from building Cờ Chill: what went wrong or could go wrong, what the code does about it, how that is checked, and what is still not covered.

AI tools wrote nearly all of the code described here; the [README](../README.md#-how-it-was-built) says who did what. The fuller project notes, in Vietnamese, are in [PROJECT.md](PROJECT.md). The app is a Python server with SQLite and plain JavaScript in the browser, with no framework on either side.

## 1. One set of movement rules in two languages

**The problem.** The browser has to know the legal moves at once, to show them when a player picks up a piece. The server cannot trust the browser, so in an online room it checks every move itself. The movement rules therefore exist twice: in Python ([`app/rules.py`](../app/rules.py)) and in JavaScript ([`web/xiangqi.js`](../web/xiangqi.js)). If the two ever disagree, a move that looks legal on the board could be refused by the server, or an exercise could accept a wrong move.

**What was done.** [`tools/check_browser_rules.py`](../tools/check_browser_rules.py) gives both versions the same positions and compares the answers: the legal moves, whether the side to move is in check, whether the game is over, and the position after every legal move. The positions are:

- the starting position and the 27 basic exercises;
- cases chosen because they are easy to get wrong, such as a blocked horse or elephant, a cannon with no piece to jump over, a soldier before and after the river, and two generals facing each other. Each one is also tested with the colors swapped;
- positions from four short games of random moves, the same games on every run.

Both versions also have to say the same thing when a position keeps coming back. The script makes 300 short games in which that happens, the same games on every run, and compares every answer: a warning, a draw, a loss for the side that gives check with every move, or a possible perpetual chase. The server uses [`app/repetition.py`](../app/repetition.py) in online rooms, and the page uses [`web/game-tools.js`](../web/game-tools.js) for games on one device.

**How it is checked.** The comparison is part of `python tools/run_checks.py`, which GitHub runs on every pull request. On 31 December 2026 it compared 220 positions, the 5,849 positions one move after them and the 300 games with a repetition, and found no difference.

**What it does not cover.**

- Agreement is not proof. If both versions had the same mistake, this comparison would not see it. Separate tests, in [`tests/test_rules.py`](../tests/test_rules.py), check the Python version against expected results.
- Perpetual chase is not decided, because its rule has many exceptions. The app says that it may be one: a game on one device stops for review, and a game in an online room goes on. No referee has checked how repetition is handled.

## 2. One account on two devices

**The problem.** A player solves an exercise on a laptop, then opens the same account on a phone that still holds older progress. If each device simply saved what it had, the last one to save would erase the other's work without anyone noticing.

**What was done.** The server keeps a revision number with each account's progress. A device sends the revision it started from, and the server saves only if that is still the current one ([`save_state` in `app/cloud_store.py`](../app/cloud_store.py)). The check and the save are a single SQL statement, so two devices cannot both pass it:

```sql
UPDATE states SET data=?, revision=revision+1, updated_at=?
WHERE user_id=? AND revision=?
```

If another device saved first, the server refuses with status 409. The unsent work stays on the device, and nothing is overwritten. A device with nothing new just loads the newer copy. The player is asked only when both sides have new progress, and can then merge the two, use the server's copy, keep the local draft for later, or export it.

Merging ([`mergeCopies` in `web/progress-import.js`](../web/progress-import.js)) keeps every game and every attempt from both sides and recalculates the review schedule from them. The merged copy is saved under the same revision rule, so if a third device saves in the meantime, nothing is overwritten and the merge has to be done again with the newer copy.

One case is easy to miss. The server may save the progress, but its reply gets lost on a bad network. The device would then see its own save as someone else's. It now compares the server's copy with what it sent before calling it a conflict.

**How it is checked.** [`tools/test_two_devices.cjs`](../tools/test_two_devices.cjs) starts the real server with a temporary database and runs the page's own scripts as separate devices and tabs. Its 36 tests include a lost reply, two tabs, a page closed before saving, and a page left open while a new version of the app is deployed. The work is in pull requests [#60](https://github.com/thanhtq2701-alt/xiangqi07/pull/60), [#61](https://github.com/thanhtq2701-alt/xiangqi07/pull/61) and [#62](https://github.com/thanhtq2701-alt/xiangqi07/pull/62).

**What it does not cover.**

- A merge cannot tell "deleted here" from "never seen here", so something deleted on one device can come back.
- Only one unfinished exercise of each kind is kept.
- The tests use a small stand-in for the page, so they do not check layout or real phones.

## 3. Room polling that blocked itself

**The problem.** Players in an online room ask the server for its current state every 2 seconds. On 20 November 2026 a test with simulated players showed what happens when many do this at once. With 100 players, the slowest 5% of these requests took about 8.6 seconds or more, and 20 failed because the database was locked. With 200 players, 22 of 100 games were wrongly lost, because the server believed that players had disconnected.

**The cause.** Every request wrote to the database, even when nothing in the game had changed: once to count it against the rate limit, and once to save the whole room just to record that the player was still there. SQLite allows one writer at a time, so all rooms waited in the same line.

**What was done.** In pull request [#39](https://github.com/thanhtq2701-alt/xiangqi07/pull/39):

- A request for the room's state now normally only reads ([`snapshot` in `app/online_rooms.py`](../app/online_rooms.py)). The room is written only when the game itself changes, for example when a clock runs out.
- Who is online, and the rate limit for these requests, are kept in the server's memory.
- Spectators, waiting rooms and finished games ask about every 4 seconds instead of 2.
- The server lets 128 new connections wait instead of 5.

**The result.** Time to get the room's state, measured with [`tools/load_rooms.py`](../tools/load_rooms.py):

| Simulated players | 95% finished within, before | 95% finished within, after | Failed requests, before | Failed requests, after |
|---:|---:|---:|---:|---:|
| 100 | about 8.6 s | about 0.2 s | 20 | 0 |
| 200 | about 13.9 s | about 0.36 s | 177 | 0 |

After the change, no game was wrongly lost or paused in the test with 200 players. The "before" numbers are from pull request [#36](https://github.com/thanhtq2701-alt/xiangqi07/pull/36), which added the measuring tool.

**What it does not cover.**

- These numbers come from a Windows laptop running both the server and the simulated players. They were not measured in production, and the production server is a different machine, with 2 virtual CPUs.
- Moves are still written one at a time. With 200 players, 95% of moves finished within about 3.2 seconds.
- A test with 400 players gave no reliable result, because the laptop itself was overloaded.
- Keeping presence in memory means that the server must run as a single process. A restart pauses the games in progress, as it did before this change.

To repeat the measurement with 100 players (it uses a temporary database and refuses any address outside your own computer):

```bash
python tools/load_rooms.py --rooms 50 --seconds 60
```

## 4. Hints that do not give the answer away

**The problem.** A learner who is stuck needs a push, but a careless hint is the answer. The 273 multi-move exercises have 1,026 positions in which the learner has to choose a move. In 731 of them the goal is checkmate, and in 721 of those the right move gives check. Suppose a hint circled the piece to move. In 402 of the 721, that piece can give check in only one way, so a learner who looks for a check would have nothing left to work out.

**What was done.** Help comes in steps ([`web/hints.js`](../web/hints.js)):

1. **Where to look.** For a checkmate, the board circles the points that the enemy General can still reach. For winning material, it circles a piece that falls later, or every piece that can be taken now. In check, it circles the pieces that give it.
2. **Which piece.** The board circles the piece to move. In an exercise of several moves, this step opens only after the learner has answered the three questions.
3. **The explanation**, which was there before.

The rules work out every sentence from the position and from the moves that the exercise already carries. No engine is asked, and nothing looks for a move of its own. The first step never circles only the piece to move, or only the point it goes to. Using any step counts as help, so the exercise comes back after two days.

**How it is checked.** [`tools/test_hints.cjs`](../tools/test_hints.cjs) goes through all 1,053 decisions: the 1,026 above and the 27 basic exercises. It counts the escape points again, follows a piece that is said to fall later to the move that takes it, and fails if the first step points at the answer alone. Other tests check that a hint is saved, counts as help, and reaches a second device.

**What it does not cover.**

- A hint does not know what the learner is thinking. Everyone gets the same one.
- The answers are still in the page's source, like those of every exercise. The steps are there to help learning, not to stop cheating.
- No learner has tried the hints yet, so nothing is known about whether they help.
