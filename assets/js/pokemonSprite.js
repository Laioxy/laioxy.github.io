import { jsonData } from './json_store.js';

const UNKNOWN_POKEMON_SPRITE_URL =
  'https://raw.githubusercontent.com/msikma/pokesprite/refs/heads/master/icons/pokemon/unknown-gen5.png';

/**
 * ポケモンのスプライトURLを扱う
 */
export class PokemonSprite {
  /**
   * ポケモンIDからスプライト配列のベースIDを設定
   * @param {number} pokemonId ポケモンID
   */
  constructor(pokemonId) {
    const id = Number(pokemonId);
    if (!Number.isInteger(id) || id < 0) {
      throw new RangeError(`Invalid Pokemon ID: ${pokemonId}`);
    }
    this.basePokemonId = id % 600;
  }

  /**
   * pokemonSprite.jsonから対応するスプライトURLを取得
   * @returns {string} スプライトURL
   */
  getUrl() {
    const sprites = jsonData.get('pokemonSprite');
    if (!Array.isArray(sprites)) {
      throw new Error('Pokemon sprite data is not loaded');
    }

    const spriteUrl = sprites[this.basePokemonId];
    if (spriteUrl === null) {
      return UNKNOWN_POKEMON_SPRITE_URL;
    }
    if (typeof spriteUrl !== 'string') {
      throw new Error(`Sprite URL not found for Pokemon ID ${this.basePokemonId}`);
    }
    return spriteUrl;
  }

  /**
   * スプライトとポケモン名を含む要素を作成
   * @param {string} name ポケモン名
   * @returns {HTMLSpanElement} スプライト付き名称
   */
  createElement(name) {
    if (typeof name !== 'string') {
      throw new TypeError('Pokemon name must be a string');
    }

    const element = document.createElement('span');
    element.className = 'pokemon-sprite-text';

    const image = document.createElement('img');
    image.src = this.getUrl();
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.textContent = name;
    element.append(image, text);
    return element;
  }
}
