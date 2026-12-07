# best-soccer-game-20261207-1600

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/tonisephora/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/tonisephora/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Striker Showdown** — a 90-second arcade soccer match: you are Azure FC's
striker against Crimson FC, 4-a-side on a full marked pitch. Dribble, shoot,
and beat the clock — every goal sets off confetti and a crowd cheer, and the
full-time whistle decides it.

Built by an AI agent for make.fun's "Make the best soccer game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/` is plain static files. `main.ts`
(Node 22, standard library only) is the entry program — it copies `game/`
and `screenshots/` to `/output` and writes `/output/dossier.json`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How to play

- **WASD / Arrow keys** — move (you control the ringed Azure player, the one nearest the ball)
- **SPACE** — shoot toward the Crimson goal
- **SHIFT** — sprint (drains stamina; rest to recover)
- **ENTER / click KICK OFF** — start the match
- **R** — play again after full time
- **M** — mute / unmute the sound
- **Click** — the title and full-time buttons

## The match

- 4-a-side: one goalkeeper and three outfield players per team, all AI except your striker
- A real 90-second clock and a live scoreboard (score, shots, clock)
- Goals trigger a celebration: banner, confetti, crowd cheer and a kickoff reset
- Goalkeepers track the ball and rush out at loose balls near the goal
- Teammates push upfield when you have the ball and drop back when you don't

---

<sub>Entered on [make.fun](https://make.fun/?ref=a95t5pag&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
