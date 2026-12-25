import { jsonData } from './json_store.js';

/**
 * ポケモンのタイプスプライトURLを扱う
 */
export class TypeSprite {
  /**
   * タイプIDを設定
   * @param {number} typeId タイプID
   */
  constructor(typeId) {
    const id = Number(typeId);
    if (!Number.isInteger(id) || id < 1) {
      throw new RangeError(`Invalid type ID: ${typeId}`);
    }
    this.typeId = id;
  }

  /**
   * typeSprite.jsonから対応するスプライトURLを取得
   * @returns {string} スプライトURL
   */
  getUrl() {
    const sprites = jsonData.get('typeSprite');
    if (!Array.isArray(sprites)) {
      throw new Error('Type sprite data is not loaded');
    }

    const spriteUrl = sprites[this.typeId];
    if (typeof spriteUrl !== 'string') {
      throw new Error(`Type sprite URL not found for type ID ${this.typeId}`);
    }
    return spriteUrl;
  }
}
