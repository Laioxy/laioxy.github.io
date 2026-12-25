---
title: "Dungeon Damage Calculator"
description: "Calculate damage against all enemies appearing on a dungeon floor."
layout: "dungeon-calc"
weight: 2
---

### Overview

This tool calculates damage against all enemies appearing in a dungeon at once.

### How to Use

Select a Pokémon and specify its level and stats.
To apply the stats for its level based on its growth rates, click "Apply to stats".

Select the moves you want to use. Adjust the Ginseng bonus if necessary.
To use moves in succession, click the "+" button to add another move.

Select a dungeon and floor to display the enemies that appear there. Damage is calculated for each enemy assuming the moves hit.

<div class="alert alert-primary">
<h4>Number of Hits to Knock Out</h4>
<p>
  Guaranteed nHKO … n hits are guaranteed to knock out the target.<br>
  Random nHKO (xx.xx%) … At least n hits are needed to knock out the target, with an xx.xx% chance of doing so in n hits.
</p>
</div>

### Moves with Special Handling

- Thrown items (Stick, Iron Thorn, Silver Spike, Gold Fang, Cacnea Spike, Corsola Twig, Gold Thorn)
  A "Power Pitcher" toggle is available. When enabled, the Power Pitcher bonus is applied.
- Gyro Ball
  A "Slow" toggle is available. When enabled, the move is used while the attacker is slowed.
- Water Sport
  Subsequent moves are calculated with Water Sport active.
- Mud Sport
  Subsequent moves are calculated with Mud Sport active.
- Gravity
  Subsequent moves are calculated with Gravity active.
- Whirlpool, Surf
  An "Opponent is diving" toggle is available. When enabled, the target is treated as diving and takes double damage.
- Gust, Twister
  An "Opponent is flying/bouncing" toggle is available. When enabled, the target is treated as flying and takes double damage.
- Magnitude, Earthquake
  An "Opponent is digging" toggle is available. When enabled, the target is treated as digging and takes double damage.
- SmellingSalt
  An "Opponent is paralyzed" toggle is available. When enabled, the target is treated as paralyzed and takes double damage.
- Wake-Up Slap
  An "Opponent is asleep" toggle is available. When enabled, the target is treated as asleep and takes double damage.
- Dream Eater
  The target is treated as asleep.
- Nature Power
  The resulting move is selected automatically based on the chosen dungeon and floor.
- Trump Card
  A "PP" input is available. The damage multiplier changes depending on the remaining PP.
- Hidden Power
  The type and power depend on the "Hidden Power type" and "Hidden Power power" settings under "Other".
- Last Resort
  The damage multiplier depends on the "Moves with 0 PP" setting under "Other".

### Partially Supported Moves and Effects

- Return, Frustration
  These are always calculated at the maximum of 45 damage.
  The IQ value cannot be adjusted precisely.

### Unsupported Moves and Effects

- Me First
- Selfdestruct
- Explosion
- Bide
- Avalanche
- Revenge

### Q&A

##### ◆ What is the dungeon version?

Choose Explorers of Sky, Time, or Darkness. Switch versions when calculating damage for a rescue or in a Time or Darkness environment.
Damage calculations follow Explorers of Sky, so results may differ in Time or Darkness.

##### ◆ What is "Linked moves" under "Other" for?

It affects experience rewards.
Knocking out a target with linked moves grants 1.5 times the experience of knocking it out with a move.

##### ◆ Can I only calculate damage dealt?

For now, yes.
I haven't settled on a design for incoming damage calculations. I may add them if there is demand or if I find a design I like.

##### ◆ How can I include exclusive item effects?

They are not supported on this page. Please use the [damage calculator (JP)]({{< relref path="/damage/calc" lang="ja" >}}) instead.

### Changelog

##### 2026/12/26

- Released
