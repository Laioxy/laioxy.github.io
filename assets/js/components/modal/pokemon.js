import { jsonData } from 'js/json_store.js';
import { PokemonSprite } from 'js/pokemonSprite.js';
import { TypeSprite } from 'js/typeSprite.js';
import {
  bindModalSelector,
  completeModalSelection,
  filterModalEntries,
  getModalRow,
  initializeModalWhenReady,
  updateModalSelection,
} from './common.js';

let modalElement;
let modalInstance;
let searchElement;
let listElement;
let sortElement;
let confirmButton;
let currentButton;
let currentInput;
let pokemonEntries = [];
let currentPokemonEntries = [];
let pendingPokemonId = null;

/**
 * ポケモン選択モーダルを初期化
 */
async function initializePokemonModal() {
  modalElement = document.querySelector('#pokemon-selector-modal');
  searchElement = modalElement?.querySelector('#pokemon-selector-search');
  listElement = modalElement?.querySelector('#pokemon-selector-list');
  sortElement = modalElement?.querySelector('#pokemon-selector-sort');
  confirmButton = modalElement?.querySelector('#pokemon-selector-confirm');

  if (!modalElement || !searchElement || !listElement || !sortElement || !confirmButton) {
    console.error('Pokemon selector elements are missing');
    return false;
  }
  const data = await jsonData.load(['pokemon', 'message', 'pokemonSprite', 'typeSprite']);
  const pokemonNameIndex = Number(modalElement.dataset.pokemonNameIndex);
  const typeNameIndex = Number(modalElement.dataset.typeNameIndex);
  const abilityNameIndex = Number(modalElement.dataset.abilityNameIndex);
  if (
    !Array.isArray(data.pokemon) ||
    data.pokemon.length < 600 ||
    !Array.isArray(data.message) ||
    !Array.isArray(data.pokemonSprite) ||
    !Array.isArray(data.typeSprite) ||
    ![pokemonNameIndex, typeNameIndex, abilityNameIndex].every((index) => Number.isInteger(index) && index >= 0)
  ) {
    console.error('Pokemon selector data or message indexes are invalid');
    return false;
  }

  let subnames;
  try {
    subnames = JSON.parse(modalElement.dataset.subnames);
  } catch (error) {
    console.error('Pokemon selector subnames are invalid JSON', error);
    return false;
  }
  if (!subnames || typeof subnames !== 'object' || Array.isArray(subnames)) {
    console.error('Pokemon selector subnames are invalid');
    return false;
  }

  for (let id = 0; id < 600; id++) {
    const pokemon = data.pokemon[id];
    if (!pokemon) {
      console.error(`Pokemon data not found for selector ID ${id}`);
      return false;
    }

    const baseName = data.message[pokemonNameIndex + id];
    if (typeof baseName !== 'string' || baseName.trim().length === 0) {
      console.error(`Pokemon name not found for selector ID ${id}`);
      return false;
    }
    const subname = subnames[id];
    const name = typeof subname === 'string' && subname.length > 0 ? `${baseName} (${subname})` : baseName;
    if (typeof name !== 'string' || name.trim().length === 0) {
      console.error(`Pokemon name not found for selector ID ${id}`);
      return false;
    }

    pokemonEntries.push({
      id,
      name,
      baseName,
      subname: typeof subname === 'string' ? subname : '',
      type1: getMessageName(data.message, typeNameIndex, Number(pokemon.Type1)),
      type2: getMessageName(data.message, typeNameIndex, Number(pokemon.Type2)),
      type1Id: Number(pokemon.Type1),
      type2Id: Number(pokemon.Type2),
      ability1: getMessageName(data.message, abilityNameIndex, Number(pokemon.Ability1)),
      ability2: getMessageName(data.message, abilityNameIndex, Number(pokemon.Ability2)),
    });
  }

  currentPokemonEntries = pokemonEntries;
  modalInstance = bindModalSelector({
    name: 'Pokemon',
    modalElement,
    searchElement,
    listElement,
    sortElement,
    confirmButton,
    openButtonSelector: '[data-pokemon-selector-open]',
    onOpen: handlePokemonSelectorOpen,
    onSearch: renderPokemonSelectorList,
    onSelect: selectPokemonRow,
    onConfirm: confirmPokemonSelection,
  });
  if (!modalInstance) return false;
  for (const button of document.querySelectorAll('[data-pokemon-selector-open]')) {
    const input = document.getElementById(button.dataset.pokemonInput);
    if (input instanceof HTMLInputElement) updatePokemonSelectorButton(input, button);
  }
  return true;
}

/**
 * 呼び出しボタンの任意設定:
 * - data-extra-pokemon: 追加するポケモンのJSON配列（id, baseId, suffix）
 * @param {HTMLButtonElement} button ポケモン検索を開くボタン
 */
function handlePokemonSelectorOpen(button) {
  const input = document.getElementById(button.dataset.pokemonInput);
  openPokemonSelector({ input, button });
}

/**
 * メッセージ配列からタイプ名または特性名を取得
 * @param {Array<String>} messages 言語別メッセージ一覧
 * @param {Number} messageIndex メッセージ開始位置
 * @param {Number} id タイプまたは特性ID
 * @returns ローカライズされた名称
 */
function getMessageName(messages, messageIndex, id) {
  if (id === 0) return '';

  const name = messages[messageIndex + id];
  if (typeof name !== 'string' || name.trim().length === 0) {
    console.error(`Pokemon selector message not found at index ${messageIndex + id}`);
    return '';
  }
  return name.trim();
}

function openPokemonSelector({ input, button } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Pokemon selector requires an input and an opener button');
    return;
  }
  const buttonEntries = getPokemonEntries(button);
  if (!buttonEntries) return;
  currentInput = input;
  currentButton = button;
  currentPokemonEntries = buttonEntries;
  const selectedPokemonId = Number(currentInput.value);
  pendingPokemonId = currentPokemonEntries.some((pokemon) => pokemon.id === selectedPokemonId)
    ? selectedPokemonId
    : null;
  searchElement.value = '';
  renderPokemonSelectorList();
  updatePokemonSelectorSelection();
  modalInstance.show();
}

/**
 * 検索文字列に一致するポケモン一覧を描画
 */
function renderPokemonSelectorList() {
  const matchingPokemon = filterModalEntries(currentPokemonEntries, searchElement.value);
  matchingPokemon.sort((a, b) =>
    sortElement.value === 'name' ? a.name.localeCompare(b.name, document.documentElement.lang) : a.id - b.id,
  );
  const rows = document.createDocumentFragment();

  if (!matchingPokemon.length) {
    const row = document.createElement('tr');
    const message = document.createElement('td');
    message.colSpan = 5;
    message.className = 'text-start text-body-secondary py-4';
    message.textContent = modalElement.dataset.noResults;
    row.appendChild(message);
    rows.appendChild(row);
  } else {
    for (const pokemon of matchingPokemon) {
      const row = document.createElement('tr');
      row.dataset.pokemonId = pokemon.id;
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-pressed', String(pokemon.id === pendingPokemonId));

      const idCell = document.createElement('td');
      idCell.textContent = String(pokemon.id);
      row.appendChild(idCell);

      const nameCell = document.createElement('td');
      const nameDisplay = new PokemonSprite(pokemon.id).createElement(pokemon.baseName);
      nameDisplay.lastElementChild.classList.add('text-nowrap');
      if (pokemon.subname) {
        const subname = document.createElement('span');
        subname.className = 'text-nowrap small ms-1';
        subname.textContent = `(${pokemon.subname})`;
        nameDisplay.append(subname);
      }
      nameCell.append(nameDisplay);
      row.appendChild(nameCell);

      const typeCell = document.createElement('td');
      typeCell.className = 'pokemon-selector-type';
      const typeDisplay = document.createElement('div');
      typeDisplay.className = 'd-flex align-items-center gap-1';
      for (const [value, typeId] of [
        [pokemon.type1, pokemon.type1Id],
        [pokemon.type2, pokemon.type2Id],
      ]) {
        if (typeId <= 0) continue;
        const sprite = document.createElement('img');
        sprite.className = 'type-sprite';
        sprite.src = new TypeSprite(typeId).getUrl();
        sprite.alt = value;
        sprite.style.width = '1.5rem';
        sprite.style.height = '1.5rem';
        typeDisplay.append(sprite);
      }
      typeCell.append(typeDisplay);
      row.appendChild(typeCell);

      for (const [className, value] of [
        ['pokemon-selector-ability', pokemon.ability1],
        ['pokemon-selector-ability', pokemon.ability2],
      ]) {
        const cell = document.createElement('td');
        cell.className = className;
        cell.textContent = value;
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
  }

  listElement.replaceChildren(rows);
  updatePokemonSelectorSelection();
}

/**
 * 一覧で選択中のポケモンを更新
 * @param {Event} event 一覧操作イベント
 */
function selectPokemonRow(event) {
  const row = getModalRow(event, 'tr[data-pokemon-id]');
  if (!row) return;

  pendingPokemonId = Number(row.dataset.pokemonId);
  updatePokemonSelectorSelection();
}

/**
 * 選択中のポケモンに背景色を適用
 */
function updatePokemonSelectorSelection() {
  const hasSelection = currentPokemonEntries.some((pokemon) => pokemon.id === pendingPokemonId);
  updateModalSelection({
    listElement,
    rowSelector: 'tr[data-pokemon-id]',
    getValue: (row) => row.dataset.pokemonId,
    selectedValue: pendingPokemonId,
    confirmButton,
    hasSelection,
  });
}

/**
 * 選択したポケモンを呼び出し元に反映してモーダルを閉じる
 */
function confirmPokemonSelection() {
  const pokemon = currentPokemonEntries.find((entry) => entry.id === pendingPokemonId);
  if (!pokemon || !currentInput || !currentButton) return;

  completeModalSelection(currentInput, modalInstance, () => {
    currentInput.value = String(pokemon.id);
    currentButton.textContent = pokemon.name;
    return true;
  });
}

/**
 * 現在選択中のポケモン名を選択ボタンに反映
 */
function updatePokemonSelectorButton(input, button) {
  const buttonEntries = getPokemonEntries(button);
  if (!buttonEntries) return false;
  const pokemonId = Number(input.value);
  const pokemon = buttonEntries.find((entry) => entry.id === pokemonId);
  if (!pokemon) {
    console.error(`Pokemon selector entry not found for ID ${pokemonId}`);
    return false;
  }

  button.textContent = pokemon.name;
  return true;
}

/**
 * 呼び出しボタンに設定された追加候補を基本一覧へ加える
 * @param {HTMLButtonElement} button 検索モーダルの呼び出しボタン
 * @returns 基本候補と追加候補の一覧、設定が不正な場合は null
 */
function getPokemonEntries(button) {
  if (!button.dataset.extraPokemon) return pokemonEntries;

  let extraPokemon;
  try {
    extraPokemon = JSON.parse(button.dataset.extraPokemon);
  } catch (error) {
    console.error('Pokemon selector extraPokemon is invalid JSON', error);
    return null;
  }
  if (!Array.isArray(extraPokemon)) {
    console.error('Pokemon selector extraPokemon must be an array');
    return null;
  }

  const result = [...pokemonEntries];
  for (const extra of extraPokemon) {
    const id = Number(extra?.id);
    const baseId = Number(extra?.baseId);
    const suffix = extra?.suffix;
    const basePokemon = pokemonEntries.find((pokemon) => pokemon.id === baseId);
    if (
      !Number.isInteger(id) ||
      id < 0 ||
      result.some((pokemon) => pokemon.id === id) ||
      !basePokemon ||
      typeof suffix !== 'string' ||
      suffix.trim().length === 0
    ) {
      console.error('Pokemon selector extraPokemon entry is invalid');
      return null;
    }

    const name = `${basePokemon.name} (${suffix.trim()})`;
    result.push({
      ...basePokemon,
      id,
      name,
    });
  }
  return result;
}

const pokemonSelectorReady = initializeModalWhenReady(initializePokemonModal);

window.pokemonSelectorReady = pokemonSelectorReady;
window.pokemonSelector = {
  ready: pokemonSelectorReady,
  open: openPokemonSelector,
};
