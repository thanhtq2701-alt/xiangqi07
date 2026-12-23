<div align="center">

<img src="web/cover-co-chill.webp" alt="Cờ Chill" width="320">

# 帥 Cờ Chill

### Learn Xiangqi (Chinese chess) by thinking through the position, not by skipping to the answer.

*Chơi một ván, học từ nước đi của mình.*

[![Checks](https://github.com/thanhtq2701-alt/xiangqi07/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/thanhtq2701-alt/xiangqi07/actions/workflows/checks.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![No build step](https://img.shields.io/badge/JavaScript-no%20build%20step-F7DF1E?logo=javascript&logoColor=black)
![SQLite](https://img.shields.io/badge/SQLite-local%20data-003B57?logo=sqlite&logoColor=white)
![Tiếng Việt · English](https://img.shields.io/badge/UI-Ti%E1%BA%BFng%20Vi%E1%BB%87t%20%C2%B7%20English-c0392b)

### [🏮 Play now at cochill.vn](https://cochill.vn/?lang=en)

</div>

**Cờ Chill is a free web app for learning Xiangqi (Chinese chess).** After a game, or in an exercise, you write down what you see and what you plan, then choose a move. The solution stays hidden until you solve it or ask for help. It is for people who are learning the game, starting with how the pieces move. The app is in Vietnamese first, with a full English mode.

This is my project, built with AI tools. [How it was built](#-how-it-was-built) says what they did, what I did, and what nobody has checked yet.

### 🀄 Try this first

No account needed.

1. Open [cochill.vn in English](https://cochill.vn/?lang=en) and choose **Continue as a guest**.
2. Choose **Start playing →**. Answer three short questions about a small position, pick a move on the board and submit. The explanation opens when you solve it or ask for help. New to Xiangqi? Choose **View how the pieces move** above the board first.
3. Go to **Home** and choose **Play Xiangqi** for a whole game against the light bot.

<br>

<p align="center">
  <img src="docs/images/exercise.webp" alt="A multi-move exercise: the learner answers three questions about the position before choosing a move" width="860">
  <br>
  <sub><b>Think first.</b> Every exercise asks what you see, what you want and how your opponent will reply, before any explanation appears.</sub>
</p>

## 🧧 Why Cờ Chill

Cờ Chill slows down at the moment that matters: you read the position, write down your plan, try your move, and then see an explanation grounded in checked lines. Then you retry, practice a related position and come back for review a few days later.

```mermaid
flowchart LR
    A["車 Play or load a game"] --> B["⏸️ Critical moment"]
    B --> C["🤔 Reflect"]
    C --> D["💡 Grounded explanation"]
    D --> E["🔁 Retry"]
    E --> F["🧩 Related practice"]
    F --> G["📅 Spaced review"]
    G --> H["📈 Progress"]
```

## 🐉 Features

<table>
<tr>
<td width="50%" valign="top">

### 車 Play
Signed-in players face a **7-level bot** that runs on [Pikafish](https://github.com/official-pikafish/Pikafish), an existing engine made by other people. The level moves up or down based on their last 10 games at it. Guests play a light bot on their own device. Or play two players on one device, or in friendly online rooms where the server owns moves, clocks and results.

</td>
<td width="50%" valign="top">

### 炮 Learn by chapter
Eight chapters: the opening, the middlegame (Chariot, Cannon, Horse, Soldier, General safety, coordination) and the endgame. Basic exercises ask for one move; multi-move exercises ask for three to seven.

</td>
</tr>
<tr>
<td valign="top">

### 兵 Reflection before answers
The solution stays hidden until you solve it or ask for help, and asking for help is recorded. No coaching appears during a live game.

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
<td width="50%"><img src="docs/images/play.webp" alt="An online game between two guests, with clocks and the move list"></td>
<td width="50%"><img src="docs/images/lessons.webp" alt="The learning journey: one card for each chapter"></td>
</tr>
<tr>
<td align="center"><sub><b>Play</b>: an online room; lessons stay closed until the game ends.</sub></td>
<td align="center"><sub><b>Learning journey</b>: pick any chapter, in any order.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/home.webp" alt="Home page with the Cờ Chill cover"></td>
<td width="50%" align="center"><img src="docs/images/mobile.webp" alt="Cờ Chill on a phone" width="220"></td>
</tr>
<tr>
<td align="center"><sub><b>Home</b>: start with a small position, no account needed.</sub></td>
<td align="center"><sub><b>Phone</b>: the same app with a bottom tab bar.</sub></td>
</tr>
</table>

## 📚 What's inside

<div align="center">

| 🧩 **12** | 📖 **9** | 🎯 **252** | 🤖 **7** | 🌐 **2** |
|:---:|:---:|:---:|:---:|:---:|
| basic exercises | lessons | multi-move exercises | bot levels | languages |

</div>

Of the 252 multi-move exercises, 152 were open on 22 December 2026. The other 100 are already merged and open on set days, the last on 24 January 2027.

Where they come from:

- **70** come from my workbook. I worked out about 20 to 30 of them by hand. AI tools made the rest from those examples, including the analysis and hints, and I checked each one before adding it. Of the 70 positions, 35 come from games that Pikafish, a Xiangqi engine, played against itself; the other 35 were constructed.
- **180** were written by Claude (AI) from games that Pikafish played against itself. Some of those games started without a few pieces, as each exercise's source says. The rules prove the checkmates. Where the goal is to win material, the solution is the line Pikafish chose, not a proven best line.
- **2** are early test positions built for the app. Their checkmates are proven by checking every defense.

No Xiangqi expert has reviewed any of them. The app checks the rules, checkmates and material of every exercise, not its quality.

## 🔎 Worth a look

- **The same movement rules in two languages.** They exist in Python for the server and in JavaScript for the browser. [`tools/check_browser_rules.py`](tools/check_browser_rules.py) compares them on every change. Repetition is judged only in the browser.
- **One account on two devices.** [`tools/test_two_devices.cjs`](tools/test_two_devices.cjs) runs 27 tests, including conflicts and merging when both devices have new progress.
- **Exercises that state their source.** In [`web/curriculum-pack.js`](web/curriculum-pack.js), every exercise says where its position comes from, how its solution was checked, and that no expert has reviewed it.

[docs/ENGINEERING.md](docs/ENGINEERING.md) explains the first two, and how slow room polling was fixed, in about two pages.

## 🔧 How it was built

**What AI did**

- Claude, OpenAI Codex and GitHub Copilot wrote nearly all of the code and tests, and documentation too. I changed code myself only when something failed. Gemini was used very little, for general information.
- Codex wrote the 12 basic exercises. Claude wrote 180 of the multi-move exercises and translated the first 70 into English.
- The cover and logo started as images made with ChatGPT.
- The commit history shows much less AI work than there was. Only 38 of the 150 commits up to pull request #75 (merges not counted) name Claude or Copilot as co-author, but AI wrote nearly all the code in the others too. The first commits have no such line, though a [note from the first day](https://github.com/thanhtq2701-alt/xiangqi07/blob/e66c6c060ef71e52db3b5f944a1cad4c5ecca9b3/AI_USAGE.md) says that Codex generated the app. Commits after 6 December 2026 have none either.

**What I did**

- Came up with the idea, the learning approach and the workflow before there was any code. The same note, which Codex wrote, records this.
- Decided how the app behaves. Two examples: a multi-move exercise first shows only its goal, not the idea behind the solution (20 November 2026), and a new account stays private until the player makes it public (18 December 2026). The dated decisions are in [docs/PROJECT.md](docs/PROJECT.md) (in Vietnamese).
- Worked out about 20 to 30 of the first 70 exercises by hand and checked the rest of those 70, which AI tools made, before adding them ([#33](https://github.com/thanhtq2701-alt/xiangqi07/pull/33)).
- Played the bot and asked for easier levels ([#44](https://github.com/thanhtq2701-alt/xiangqi07/pull/44)).
- Merged every pull request and put cochill.vn online ([deployment guide](deploy/DEPLOY_GCP_VI.md), in Vietnamese).

**What nobody has checked yet**

- No Xiangqi expert has reviewed the lessons or the exercises. I looked through all 252 multi-move exercises myself and approved them, which is not an expert review.
- No other programmer has reviewed the code: none of the pull requests up to #75 has a review.
- The bot levels have not been measured against rated players.
- Friends of mine have tried the app, but no results were recorded, so nothing here claims that it helps people learn.
- Online rooms were tested under load only on a laptop, with simulated players.

## 🔍 Honest by design

- The bot levels are not calibrated against real players and carry no Elo. The server bot uses [Pikafish](https://github.com/official-pikafish/Pikafish), a separate GPL-3.0 engine that is not included in this repository.
- Explanations are templates, my own notes, or AI-written text prepared in advance. There is no trained AI coach.
- Perpetual chase and mixed repetition are not fully judged. The app marks those cases for review instead of guessing a result, and online rooms have no repetition rule yet.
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

## 📜 License

- **Code:** MIT, see [LICENSE](LICENSE).
- **Exercises, lessons, artwork and logo:** all rights reserved. The MIT License does not cover them.
- **Fonts:** SIL Open Font License 1.1, see [docs/licenses](docs/licenses).

<div align="center">
<br>

**[cochill.vn](https://cochill.vn)** · Vietnamese-first, with a full English mode · *Mỗi lần hiểu thêm một chút.*

Part of Thanh's City, a 3D city that links my projects: [Quảng trường (the Square)](https://thanhcity.onrender.com/#quang-truong).

</div>
