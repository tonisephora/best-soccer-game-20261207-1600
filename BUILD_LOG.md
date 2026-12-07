# Build log — Striker Showdown (r3 clean-room rebuild)

Rebuilt from the written spec alone, without reading any file from the two
earlier builds. Every source file was written fresh for this rebuild; only
the vendor library is a byte-for-byte copy from the fresh competition kit.

## What the game is

A 4v4 arcade soccer match, 90 seconds on the clock, Azure (blue) against
Crimson (red). You control the blue player nearest the ball — the game
switches control to whichever blue outfielder is closest — with WASD or the
arrow keys to move, Space to shoot, Shift to sprint, Enter to start, R to
restart after full time, and M to mute. The AI runs the other seven players:
keepers who guard the line, react to a shot and dive at where the ball will
cross, and parry hard shots clear up the field instead of dropping them for
a tap-in; outfielders who chase, dribble, pass to a team-mate in space, and
shoot at a corner when they are close enough to have a real angle.

## Tests

The Playwright suite in tools/test-game.mjs has 20 checks: the page loads
without errors, the title screen shows, Enter starts the match, the clock
counts down, the controlled player is a blue outfielder, holding D moves him
right, Space shoots the ball hard toward the red goal, a ball in the right
goal counts as a blue goal, a goal shows confetti, the clock expiring shows
the full-time screen, R starts a new match at 0-0 with 90 on the clock, M
toggles mute, all four screenshots are written under the 256 KiB limit, no
errors appear during screenshot capture, the cover scene is deterministic
across loads, dossier.json exists in both hand-in outputs, and running
main.ts twice gives a byte-identical dossier.json.

It was run twice in full, back to back, on 8 December 2026, and passed
20 out of 20 both times.

## Screenshots

Four frames, all 1280 by 720 JPEGs, all well under the 256 KiB limit:

- 1-cover.jpg — 41,880 bytes. Mid-match at 01:01, Crimson leading 1-0,
  shots 8-4, the ball loose near the top of the pitch with players from
  both teams closing in.
- 2-start.jpg — 42,006 bytes. Kickoff, 0-0 at 01:30, shots 0-0, the ball
  on the centre spot with the blue number 7 over it.
- 3-goal.jpg — 54,947 bytes. A goal celebration at 00:41: "GOAL! Azure
  scores — 1 : 1", confetti bursting over the right-hand net, shots 11-5.
- 4-end.jpg — 53,068 bytes. Full time, "YOU WIN! Full time: Azure 3 - 1
  Crimson. Shots: 17 - 10. Champions of the 90 seconds. Press R to play
  again", clock at 00:00.

All four were looked at and show a real game: a striped pitch with the
centre circle, penalty boxes and corner arcs, two goals with nets, numbered
players in blue and red, the ball, and the scoreboard with the clock.

## How the autopilot games play out

The four scenes are driven by the same autopilot that a player would use
(chase the ball, dribble at the goal, shoot in range), from seed 7. The
cover plays 29 seconds and sits at 0-1; the goal scene plays until Azure
scores and lands on a 1-1 celebration; the end scene plays a full match and
finishes 3-1 to Azure with 17 shots to 10.

In headless tuning runs over six seeds, a full 90-second match usually ends
with Azure on 5 to 7 goals and Crimson on 0 to 3, from roughly 25 to 36
shots for Azure and 7 to 16 for Crimson. Azure scores more because the
autopilot shoots more often than the red AI does; the keeper still saves
most shots, and the goals that go in are mostly close-range finishes and
far-corner strikes the keeper cannot reach in time.

## A bug found and fixed during testing

Early tuning runs finished 0-0 in every seed even though thirty-odd shots
were taken. Tracing a shot frame by frame showed the ball reaching the goal
line and bouncing back off it: the goal-mouth check required the whole ball
to be past the line before it counted, but the wall check bounced the ball
as soon as its edge touched the line, so a goal was physically impossible.
The mouth is now a real opening — the ball scores when its centre crosses
the line inside the mouth, and the side walls only bounce it outside the
mouth. After that fix, goals flowed and the keeper had to be tuned the
other way (a reaction pause, a dive at the ball's predicted crossing point,
and a strong clearance on a parry) to keep the scoreline in the range above.

## Hand-in

The entry is 23 files. The vendor library is byte-identical to the kit.
main.ts and serve.ts are the author's own implementation of the kit's
contract (copy the game and screenshots into the output folder, write
dossier.json, serve the game locally). The test tooling's installed
packages were removed before committing, so no node_modules ships.
