/**
 * 現在HPに応じて変化する技を順番に計算し、合計ダメージの確率分布を更新する。
 * @param {Map<number, number>} totals 合計ダメージと確率
 * @param {number} maxHp 相手の最大HP
 * @param {(hp: number) => number[]} calculate 現在HPでのダメージ一覧
 */
export function advanceDamageSequence(totals, maxHp, calculate) {
  const next = new Map();
  let minDamage = Infinity;
  let maxDamage = 0;
  for (const [total, chance] of totals) {
    const damages = calculate(Math.max(0, maxHp - total));
    if (!damages.length) continue;
    const frequencies = new Map();
    for (const damage of damages) {
      minDamage = Math.min(minDamage, damage);
      maxDamage = Math.max(maxDamage, damage);
      frequencies.set(damage, (frequencies.get(damage) ?? 0) + 1);
    }
    for (const [damage, count] of frequencies) {
      const sum = total + damage;
      next.set(sum, (next.get(sum) ?? 0) + chance * count / damages.length);
    }
  }
  return { totals: next, minDamage: Number.isFinite(minDamage) ? minDamage : 0, maxDamage };
}
