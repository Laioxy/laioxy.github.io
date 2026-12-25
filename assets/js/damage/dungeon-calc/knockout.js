/**
 * ダメージ分布から撃破に必要な発数と乱数撃破確率を求める
 * @param {number[]} damages 1回の攻撃で発生するダメージ一覧
 * @param {number} hp 撃破対象の残りHP
 * @returns {{type: 'none'}|{type: 'unknown'}|{type: 'guaranteed', hits: number}|{type: 'random', hits: number, chance: number}} 撃破見込み
 */
export function calculateKnockoutEstimate(damages, hp) {
  if (!Array.isArray(damages) || damages.length === 0 || hp <= 0) {
    return { type: 'none' };
  }

  const frequencies = new Map();
  for (const damage of damages) {
    frequencies.set(damage, (frequencies.get(damage) ?? 0) + 1);
  }

  const outcomes = Array.from(frequencies, ([damage, frequency]) => [damage, frequency / damages.length]);
  return calculateKnockoutEstimateFromOutcomes(outcomes, hp);
}

/**
 * 各技を1回ずつ使う組み合わせを1セットとして撃破見込みを求める
 * @param {number[][]} moveDamages 技ごとのダメージ一覧
 * @param {number} hp 撃破対象の残りHP
 * @returns {{type: 'none'}|{type: 'unknown'}|{type: 'guaranteed', hits: number}|{type: 'random', hits: number, chance: number}} 撃破見込み
 */
export function calculateKnockoutEstimateForMoveSet(moveDamages, hp) {
  if (!Array.isArray(moveDamages) || moveDamages.length === 0 || hp <= 0) {
    return { type: 'none' };
  }

  let setOutcomes = new Map([[0, 1]]);
  for (const damages of moveDamages) {
    if (!Array.isArray(damages) || damages.length === 0) {
      return { type: 'none' };
    }

    const frequencies = new Map();
    for (const damage of damages) {
      frequencies.set(damage, (frequencies.get(damage) ?? 0) + 1);
    }

    const moveOutcomes = Array.from(frequencies, ([damage, frequency]) => [
      damage,
      frequency / damages.length,
    ]);
    const combinedOutcomes = new Map();
    for (const [setDamage, setChance] of setOutcomes) {
      for (const [moveDamage, moveChance] of moveOutcomes) {
        const damage = setDamage + moveDamage;
        combinedOutcomes.set(damage, (combinedOutcomes.get(damage) ?? 0) + setChance * moveChance);
      }
    }
    setOutcomes = combinedOutcomes;
  }

  return calculateKnockoutEstimateFromOutcomes(Array.from(setOutcomes), hp);
}

/**
 * 1回分のダメージ確率分布から撃破見込みを求める
 * @param {[number, number][]} outcomes ダメージと発生確率の組
 * @param {number} hp 撃破対象の残りHP
 * @returns {{type: 'none'}|{type: 'unknown'}|{type: 'guaranteed', hits: number}|{type: 'random', hits: number, chance: number}} 撃破見込み
 */
export function calculateKnockoutEstimateFromOutcomes(outcomes, hp) {
  let minDamage = Infinity;
  let maxDamage = -Infinity;
  for (const [damage] of outcomes) {
    minDamage = Math.min(minDamage, damage);
    maxDamage = Math.max(maxDamage, damage);
  }
  if (maxDamage === 0) {
    return { type: 'none' };
  }
  if (minDamage === 0) {
    return { type: 'unknown' };
  }

  const possibleHits = Math.ceil(hp / maxDamage);
  const guaranteedHits = Math.ceil(hp / minDamage);

  // 最小・最大のどちらでも攻撃回数が変わらない => 確定n発
  if (possibleHits === guaranteedHits) {
    return { type: 'guaranteed', hits: possibleHits };
  }

  // 攻撃回数が変わる => 乱数n発
  return {
    type: 'random',
    hits: possibleHits,
    chance: calculateKnockoutChance(outcomes, hp, possibleHits),
  };
}

/**
 * 各攻撃のダメージ分布を重ね、指定発数で撃破する確率を求める
 * @param {[number, number][]} outcomes ダメージと発生確率の組
 * @param {number} hp 撃破対象の残りHP
 * @param {number} hitCount 攻撃する回数
 * @returns {number} 累積ダメージがHP以上になる確率
 */
function calculateKnockoutChance(outcomes, hp, hitCount) {
  let current = new Float64Array(hp);
  let next = new Float64Array(hp);
  current[0] = 1;

  for (let hit = 0; hit < hitCount; hit++) {
    next.fill(0);
    for (let accumulatedDamage = 0; accumulatedDamage < hp; accumulatedDamage++) {
      const accumulatedChance = current[accumulatedDamage];
      if (accumulatedChance === 0) continue;

      for (const [damage, outcomeChance] of outcomes) {
        const totalDamage = accumulatedDamage + damage;
        if (totalDamage < hp) {
          next[totalDamage] += accumulatedChance * outcomeChance;
        }
      }
    }

    [current, next] = [next, current];
  }

  let notKnockedOutChance = 0;
  for (const chance of current) {
    notKnockedOutChance += chance;
  }
  return Math.min(1, Math.max(0, 1 - notKnockedOutChance));
}
