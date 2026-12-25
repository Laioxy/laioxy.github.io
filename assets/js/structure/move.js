import { jsonData } from '../json_store.js';

const unusedMoves = [
  0, 355, 356, 357, 358, 361, 362, 363, 364, 365, 365, 366, 367, 368, 369, 370, 371, 372, 373, 374, 375, 376, 377, 378,
  379, 380, 381, 382, 383, 384, 385, 386, 387, 388, 389, 390, 391, 392, 393, 395, 396, 397, 398, 399, 400, 401, 402,
  403, 404, 405, 406, 407, 408, 409, 410, 411, 412, 413, 414, 415, 416, 417, 418, 419, 420, 421, 422, 423, 424, 425,
  426, 427, 428, 429, 467, 543, 544, 545, 546, 547, 548, 549, 550, 551, 552, 553, 554, 555, 556, 557, 558,
];

/**
 * 技データ
 */
export class Move {
  /** @type {Number} 技の威力 */
  Power = 0;

  /** @type {Number} タイプ */
  Type = 0;

  /** @type {Number} 分類 */
  Category = 0;

  /** @type {Number} 攻撃対象 */
  AttackTarget = 0;

  /** @type {Number} 攻撃範囲 */
  AttackRange = 0;

  /** @type {Number} 攻撃条件 */
  AttackTerms = 0;

  /** @type {Number} AI攻撃対象 */
  AI_AttackTarget = 0;

  /** @type {Number} AI攻撃範囲 */
  AI_AttackRange = 0;

  /** @type {Number} AI攻撃条件 */
  AI_AttackTerms = 0;

  /** @type {Number} PP */
  PP = 0;

  /** @type {Number} AIウェイト */
  AIWeight = 0;

  /** @type {Number} 命中値1 */
  Accuracy1 = 0;

  /** @type {Number} 命中値2 */
  Accuracy2 = 0;

  /** @type {Number} AI条件発生率 */
  AITermsChance = 0;

  /** @type {Number} 最大ヒット数 */
  MaxHit = 0;

  /** @type {Number} 最大強化値 */
  MaxBoost = 0;

  /** @type {Number} 急所率 */
  Critical = 0;

  /** @type {Boolean} マジックコート対象 */
  FlagMagicCoat = false;

  /** @type {Boolean} よこどり対象 */
  FlagSnatch = false;

  /** @type {Boolean} くちなし状態に使用不可 */
  FlagMuzzled = false;

  /** @type {Boolean} こおり状態の相手に使用 */
  FlagFrozenCheck = false;

  /** @type {Boolean} ちょうはつ中に使用 */
  FlagTaunted = false;

  /** @type {Number} 技範囲メッセージID */
  MoveRangeMsgId = 0;

  /** @type {Number} 技ID */
  MoveId = 0;

  /** @type {Number} メッセージID */
  MessageId = 0;

  /** @type {Number} データ配列上のID */
  Id = 0;

  /** @type {String} 技名 */
  Name = '';

  /**
   * コンストラクタ
   * @param {Number} id
   * @param {Object} params
   */
  constructor(id, params = {}) {
    this.Id = Number(id);
    Object.assign(this, params);
  }

  /**
   * 威力の星の数を取得
   * @returns 星の数
   */
  getPowerStar() {
    const power = this.Power;
    if (power >= 23) return 8;
    if (power >= 18) return 7;
    if (power >= 14) return 6;
    if (power >= 10) return 5;
    if (power >= 5) return 4;
    if (power >= 1) return 3;
    return 0;
  }

  /**
   * 基礎命中値を取得
   * @returns 基礎命中値
   */
  getBaseAccuracy() {
    if (this.MaxBoost == 0) return this.Accuracy1;
    else if (this.MaxBoost == 99) {
      if (this.Accuracy1 == 125) return this.Accuracy2;
      else return (this.Accuracy1 * this.Accuracy2) / 100;
    }
    return 0;
  }

  /**
   * 命中率の星の数を取得
   * @returns 星の数 (99=必中)
   */
  getAccuracyStar() {
    const accuracy = this.getBaseAccuracy();
    const thresholds = [30, 50, 70, 80, 85, 90, 95, 101];
    let stars = 1;
    for (const threshold of thresholds) {
      if (accuracy < threshold) break;
      stars++;
    }
    return stars > 8 ? 99 : stars;
  }

  /**
   * 基礎命中率を取得
   * @returns 基礎命中率
   */
  getBaseAccuracyPercent() {
    return this.getBaseAccuracy() / 100;
  }

  /**
   * 対象IDの技を作成
   * @param {Number} id
   * @returns {Move}
   */
  static create(id) {
    const moveDatas = jsonData.get('move');
    return new Move(id, moveDatas[Number(id)]);
  }

  /**
   * 未使用技であるか判定
   * @param {Number} id
   * @returns {Boolean}
   */
  static isUnusedMoves(id) {
    return unusedMoves.indexOf(id) > -1;
  }
}
