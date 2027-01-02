<div align="center">

<img src="web/cover-co-chill.webp" alt="Cờ Chill" width="320">

# 帥 Cờ Chill

### Learn Xiangqi (Chinese chess) by thinking first, not by skipping to the answer.

*Chơi một ván, học từ nước đi của mình.*

[![Checks](https://github.com/thanhtq2701-alt/xiangqi07/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/thanhtq2701-alt/xiangqi07/actions/workflows/checks.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![No build step](https://img.shields.io/badge/JavaScript-no%20build%20step-F7DF1E?logo=javascript&logoColor=black)
![SQLite](https://img.shields.io/badge/SQLite-local%20data-003B57?logo=sqlite&logoColor=white)
![Tiếng Việt · English](https://img.shields.io/badge/UI-Ti%E1%BA%BFng%20Vi%E1%BB%87t%20%C2%B7%20English-c0392b)

### [🏮 Play now at cochill.vn](https://cochill.vn/?lang=en)

</div>

**Cờ Chill is a free web app for learning Xiangqi (Chinese chess).** After a game, it takes you back to the move most worth learning from. You answer three short questions about the position, then try a better move. The solution stays hidden until you solve it or ask for help. It is for people who are learning the game, starting with how the pieces move. The app is in Vietnamese first, with a full English mode.

I am Thanh Tran, a Grade 12 student in Hanoi and a competitive Xiangqi player, with 20 national medals in Vietnam and medals from international events. I also lead a Xiangqi club and help the young players of the Bình Phước youth team compete. Cờ Chill is my project, built with AI tools; [How it was built](#-how-it-was-built) says what they did, what I did, and what nobody has checked yet.

### 🀄 Try this first

No account needed.

1. Open [cochill.vn in English](https://cochill.vn/?lang=en) and choose **Start now →**.
2. Say how well you know Xiangqi. **I don't know how to play yet** opens seven short tasks with pictures, one for each piece. **I know the rules, but I often lose** starts a game against the computer on your device.
3. After a few moves you can resign. Choose **Find the move most worth learning →**, then **Find a better move yourself →**. The explanation plays out on the board, one move at a time. If the app finds nothing to show you, it plays an example instead; play a little longer to get one from your own game.

<br>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/exercise.webp">
    <img src="docs/images/loop.webp" alt="40 seconds of the app: a Chariot is lost in a game, the app finds that move, asks three questions, circles two pieces as a hint, lets the learner try a better move, and then plays the explanation on the board" width="860">
  </picture>
  <br>
  <sub><b>From a lost piece to a better move, in 40 seconds.</b> Recorded in the app with a sample game. The explanation stays closed until you have tried a move of your own or used both hints.</sub>
</p>

## 🧧 Why Cờ Chill

It is made for two kinds of beginners: people who cannot read the pieces yet, and people who know the rules but lose without knowing why.

Cờ Chill slows down at the moment that matters: you read the position, say what you plan, try your move, and then see an explanation grounded in checked lines. The position comes back for review a day or two later, then less and less often.

<p align="center"><b>
車&nbsp;Play&nbsp;or&nbsp;load&nbsp;a&nbsp;game → ⏸️&nbsp;Critical&nbsp;moment → 🤔&nbsp;Reflect → 💡&nbsp;Explanation → 🔁&nbsp;Retry → 🧩&nbsp;Related&nbsp;practice → 📅&nbsp;Spaced&nbsp;review → 📈&nbsp;Progress
</b></p>

## 🐉 Features

<table>
<tr>
<td width="50%" valign="top">

### 相 Start from zero
Seven short tasks show how each piece moves. The pieces carry the traditional Chinese characters, with a small name label for readers who want one, and tapping a piece shows every point it can reach.

</td>
<td width="50%" valign="top">

### 傌 Learn from your own games
After a game, the app picks the move most worth learning from and asks you to find a better one. For guests, the check runs on their own device, looks a few moves ahead, and reports only what it can show on the board: a lost piece, a missed piece or a checkmate. With an account, Pikafish checks up to 20 of your moves; in a longer game, your device first picks the ones most worth checking.

</td>
</tr>
<tr>
<td valign="top">

### 車 Play
Signed-in players face a **7-level bot** that runs on [Pikafish](https://github.com/official-pikafish/Pikafish), an existing engine made by other people. The level moves up or down based on their last 10 games at it. Guests play a light bot on their own device. Or play two players on one device, or in friendly online rooms where the server owns moves, clocks and results.

</td>
<td valign="top">

### 炮 Learn by chapter
Eight chapters: the opening, the middlegame (Chariot, Cannon, Horse, Soldier, General safety, coordination) and the endgame. Basic exercises ask for one move; multi-move exercises ask for three to seven.

</td>
</tr>
<tr>
<td valign="top">

### 兵 Reflection before answers
The solution stays hidden until you solve it or ask for help. Help comes in steps: first the board circles where to look, then the piece to move, and only then comes the explanation. Using it is recorded. No coaching appears during a live game.

</td>
<td valign="top">

### 馬 Spaced review
A position you solve alone at the first try comes back after 1 day, then 2, 7, 14 and 30. If you needed help or another try, it comes back within 2 days and the count starts again.

</td>
</tr>
<tr>
<td valign="top">

### 帥 Rules own the truth
The movement rules in Python and JavaScript are compared on every change, and every move in a solution is checked by them.

</td>
<td valign="top">

### 士 Your data, your call
Play as a guest with no account, or sign in to sync. Export, import with preview, and delete your own data at any time.

</td>
</tr>
</table>

## 📸 Screenshots

<table>
<tr>
<td width="50%"><img src="docs/images/pieces.webp" alt="The Cannon task: green dots show every point the Cannon can reach"></td>
<td width="50%"><img src="docs/images/review.webp" alt="The review of a finished game: one of the learner's moves, drawn on the board"></td>
</tr>
<tr>
<td align="center"><sub><b>Meet the pieces</b>: green dots show where a piece can go.</sub></td>
<td align="center"><sub><b>After a game</b>: the move most worth learning from (a sample game).</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/hint.webp" alt="An exercise with the first hint open: the four points that the enemy General can still reach are circled on the board"></td>
<td width="50%"><img src="docs/images/progress.webp" alt="The progress page: how many games had the same mistake, and what to practice first"></td>
</tr>
<tr>
<td align="center"><sub><b>Hints in steps</b>: first where to look, then which piece.</sub></td>
<td align="center"><sub><b>Progress</b>: the mistake that keeps coming back (sample data).</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/play.webp" alt="An online game between two guests, with clocks and the move list"></td>
<td width="50%"><img src="docs/images/tree.webp" alt="The opening tree: a small board for each reply of the opponent, one column for each color"></td>
</tr>
<tr>
<td align="center"><sub><b>Play</b>: an online room; lessons stay closed until the game ends.</sub></td>
<td align="center"><sub><b>Opening tree</b>: play each move yourself, then meet the opponent's replies.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/home.webp" alt="Home page: what is ready for review today, and the goal of the week"></td>
<td width="50%"><img src="docs/images/mobile.webp" alt="Three phone screens: the home page, an exercise with the board and a hint on one screen, and a game against the computer"></td>
</tr>
<tr>
<td align="center"><sub><b>Home</b>: what to do next, and the goal of the week (sample data).</sub></td>
<td align="center"><sub><b>Phone</b>: home, an exercise with a hint, and a game.</sub></td>
</tr>
</table>

## 📚 What's inside

<div align="center">

🧩&nbsp;**27**&nbsp;basic&nbsp;exercises · 🎯&nbsp;**273**&nbsp;multi-move&nbsp;exercises · 📖&nbsp;**11**&nbsp;lessons · 🤖&nbsp;**7**&nbsp;bot&nbsp;levels · 🌐&nbsp;**2**&nbsp;languages

</div>

Together that makes 300 exercises. Of the 273 multi-move ones, 202 were open on 1 January 2027. The other 71 open on set days, the last on 31 January 2027.

Where they come from:

- **70** come from my workbook. I worked out about 20 to 30 of them by hand. AI tools made the rest from those examples, including the analysis and hints, and I checked each one before adding it. Of the 70 positions, 35 come from games that Pikafish, a Xiangqi engine, played against itself; the other 35 were constructed.
- **201** were written by Claude (AI) from games that Pikafish played against itself. Some of those games started without a few pieces, as each exercise's source says. The rules prove the checkmates. Where the goal is to win material, the solution is the line Pikafish chose, not a proven best line.
- **2** are early test positions built for the app. Their checkmates are proven by checking every defense.

No coach or other strong player has reviewed any of them. The app checks the rules, checkmates and material of every exercise, not its quality.

## 🔎 Worth a look

- **The same movement rules in two languages.** They exist in Python for the server and in JavaScript for the browser. [`tools/check_browser_rules.py`](tools/check_browser_rules.py) compares them on every change, including what they decide when a position keeps coming back.
- **One account on two devices.** [`tools/test_two_devices.cjs`](tools/test_two_devices.cjs) runs 36 tests, including conflicts and merging when both devices have new progress.
- **A game review that runs in the browser.** [`web/local-review.js`](web/local-review.js) checks a guest's game on their own device. It looks a few moves ahead for both sides, and looks again, deeper, before it calls a move a mistake. On 840 positions from simulated beginner games, made after the search was final, Pikafish agreed with 79 of the 87 mistakes it reported. It found only 43 of the 76 larger ones, so the page never says that a game had no mistakes.
- **Hints that do not give the answer away.** [`web/hints.js`](web/hints.js) works out each hint from the rules and the position. The first one never circles only the piece to move or the point it goes to. [`tools/test_hints.cjs`](tools/test_hints.cjs) checks this at every decision of all 300 exercises.
- **Exercises that state their source.** In [`web/curriculum-pack.js`](web/curriculum-pack.js), every exercise says where its position comes from, how its solution was checked, and that no expert has reviewed it.

[docs/ENGINEERING.md](docs/ENGINEERING.md) explains the rules, the two-device sync, how slow room polling was fixed, and how the hints were designed, in about three pages.

## 🔧 How it was built

**What AI did**

- Claude, OpenAI Codex and GitHub Copilot wrote nearly all of the code and tests, and documentation too. I changed code myself only when something failed. Gemini was used very little, for general information.
- Codex wrote the first 12 basic exercises and Claude the other 15. Claude also wrote 201 of the multi-move exercises and translated the first 70 into English.
- The cover and logo started as images made with ChatGPT. Claude drew the small rule diagrams and wrote the pages for beginners.
- The commit history shows much less AI work than there was. Only 38 of the 150 commits up to pull request #75 (merges not counted) name Claude or Copilot as co-author, but AI wrote nearly all the code in the others too. The first commits have no such line, though a [note from the first day](https://github.com/thanhtq2701-alt/xiangqi07/blob/e66c6c060ef71e52db3b5f944a1cad4c5ecca9b3/AI_USAGE.md) says that Codex generated the app. Commits after 6 December 2026 have none either.

**What I did**

- Came up with the idea, the learning approach and the workflow before there was any code. The same note, which Codex wrote, records this.
- Decided how the app behaves. Two examples: a multi-move exercise first shows only its goal, not the idea behind the solution (20 November 2026), and a new account stays private until the player makes it public (18 December 2026). The dated decisions are in [docs/PROJECT.md](docs/PROJECT.md) (in Vietnamese).
- Worked out about 20 to 30 of the first 70 exercises by hand and checked the rest of those 70, which AI tools made, before adding them ([#33](https://github.com/thanhtq2701-alt/xiangqi07/pull/33)).
- Played the bot and asked for easier levels ([#44](https://github.com/thanhtq2701-alt/xiangqi07/pull/44)).
- Merged every pull request and put cochill.vn online ([deployment guide](deploy/DEPLOY_GCP_VI.md), in Vietnamese).

**What nobody has checked yet**

- No coach or other strong player has reviewed the lessons or the exercises. I looked through 252 of the 273 multi-move exercises myself and approved them; that is one player's check, not an independent review. The app says that the other 21, which open from 25 January 2027, are still waiting for that.
- No other programmer has reviewed the code: none of the pull requests up to #75 has a review.
- The bot levels have not been measured against rated players.
- A few people have tried the app and told me what confused them; one of them did not know how to play. The changes of 28 December 2026 answer those comments, but nobody has tried the new version yet. Nothing here claims that it helps people learn.
- Online rooms were tested under load only on a laptop, with simulated players.

## 🔍 Honest by design

- The bot levels are not calibrated against real players and carry no Elo. The server bot uses [Pikafish](https://github.com/official-pikafish/Pikafish), a separate GPL-3.0 engine that is not included in this repository.
- Explanations are templates, my own notes, or AI-written text prepared in advance. There is no trained AI coach.
- Perpetual chase is not decided, because its rule has many exceptions. The app says that it may be one: a game on one device stops for review instead of guessing a result, and a game in an online room goes on. No referee has checked how the app handles repetition.
- The review schedule and progress signals are simple, experimental rules. No measured learning impact is claimed.

## 💻 Run it yourself

You need Python 3.12 or newer. There is nothing to install.

```bash
git clone --depth 1 https://github.com/thanhtq2701-alt/xiangqi07.git
cd xiangqi07
python co_chill_server.py serve --port 8769
```

Then open <http://127.0.0.1:8769/?lang=en>. On macOS or Linux the command may be `python3`. Accounts and their games are stored in a local SQLite file under `var/`. The 7 bot levels need an account and a separately installed Pikafish; the light bot works without either.

To run every check, you also need Node.js (the version is in [`.nvmrc`](.nvmrc)):

```bash
python tools/run_checks.py
```

### Where things are

- [`web/`](web): everything the browser loads. Plain JavaScript and CSS, no framework.
- [`app/`](app) and [`co_chill_server.py`](co_chill_server.py): the server. Python and SQLite, no framework.
- [`tests/`](tests): tests of the server and of the Python tools.
- [`tools/`](tools): tests of the page (`test_*.cjs`), and the scripts that build the exercises and the public pages.
- [`docs/`](docs): [engineering notes](docs/ENGINEERING.md) in English. The other notes are in Vietnamese.
- [`deploy/`](deploy): how cochill.vn is set up, in Vietnamese.
- [`old/`](old): the first version and its plans. Kept for history, no longer used.

## 📜 License

- **Code:** MIT, see [LICENSE](LICENSE).
- **Exercises, lessons, artwork and logo:** all rights reserved. The MIT License does not cover them.
- **Fonts:** SIL Open Font License 1.1, see [docs/licenses](docs/licenses).

<div align="center">
<br>

**cochill.vn** in [English](https://cochill.vn/?lang=en) or [Vietnamese](https://cochill.vn/) · *Mỗi lần hiểu thêm một chút.*

Part of Thanh's City, a 3D city that links my projects: [Main square](https://thanhcity.onrender.com/?lang=en#quang-truong).

</div>
