import { jsonData } from 'js/json_store.js';
import {
  bindModalSelector,
  completeModalSelection,
  filterModalEntries,
  getModalRow,
  initializeModalWhenReady,
  removeModalMessageTags,
  updateModalSelection,
} from './common.js';

// 開いているモーダルと呼び出し元の選択状態を保持
let modalElement;
let modalInstance;
let searchElement;
let listElement;
let confirmButton;
let entries = [];
let entriesById = new Map();
let activeInput;
let activeButton;
let pendingDungeonId = null;
let allowedDungeonIds = null;

/**
 * ダンジョンデータを読み込み、モーダル操作のイベントを登録
 * @returns 初期化に成功した場合は true
 */
async function initializeDungeonSelector() {
  modalElement = document.querySelector('#dungeon-selector-modal');
  searchElement = modalElement?.querySelector('#dungeon-selector-search');
  listElement = modalElement?.querySelector('#dungeon-selector-list');
  confirmButton = modalElement?.querySelector('#dungeon-selector-confirm');

  if (!modalElement || !searchElement || !listElement || !confirmButton) {
    console.error('Dungeon selector elements are missing');
    return false;
  }
  const data = await jsonData.load(['dungeon', 'message']);
  const nameIndex = Number(modalElement.dataset.dungeonNameIndex);
  if (!Array.isArray(data.dungeon) || !Array.isArray(data.message) || !Number.isInteger(nameIndex) || nameIndex < 0) {
    console.error('Dungeon selector data or message index is invalid');
    return false;
  }

  entries = [];
  for (const dungeon of data.dungeon) {
    const id = Number(dungeon?.Id);
    const floorCount = Number(dungeon?.FloorCount);
    const name = data.message[nameIndex + id];
    if (
      !Number.isInteger(id) ||
      !Number.isInteger(floorCount) ||
      floorCount < 0 ||
      typeof name !== 'string' ||
      name.trim().length === 0
    ) {
      console.error(`Dungeon selector data is invalid for ID ${dungeon?.Id}`);
      return false;
    }
    const floorLabel = `${dungeon.FlagStairs ? '' : 'B'}${floorCount}F`;
    entries.push({ id, name: removeModalMessageTags(name), floorCount, floorLabel });
  }
  entries.sort((a, b) => a.id - b.id);
  entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  modalInstance = bindModalSelector({
    name: 'Dungeon',
    modalElement,
    searchElement,
    listElement,
    confirmButton,
    openButtonSelector: '[data-dungeon-selector-open]',
    onOpen: handleDungeonSelectorOpen,
    onSearch: renderDungeonSelectorList,
    onSelect: selectDungeonRow,
    onConfirm: confirmDungeonSelection,
  });
  if (!modalInstance) return false;

  for (const button of document.querySelectorAll('[data-dungeon-selector-open]')) {
    const input = document.getElementById(button.dataset.dungeonInput);
    if (input instanceof HTMLInputElement && input.value) setDungeonValue({ input, button, value: input.value });
  }
  return true;
}

/**
 * 呼び出しボタンの任意設定:
 * - data-allowed-ids: 選択可能なダンジョンIDのJSON配列
 * @param {HTMLButtonElement} button 検索モーダルの呼び出しボタン
 */
function handleDungeonSelectorOpen(button) {
  const input = document.getElementById(button.dataset.dungeonInput);
  const allowedIds = readAllowedDungeonIds(button.dataset.allowedIds);
  if (button.dataset.allowedIds && allowedIds === null) return;
  openDungeonSelector({ input, button, allowedIds });
}

/**
 * ボタンのdata属性から許可ID一覧を読み取る
 * @param {string} value JSON形式のID一覧
 * @returns ID一覧、未指定時は null
 */
function readAllowedDungeonIds(value) {
  if (!value) return null;
  try {
    const ids = JSON.parse(value);
    if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(Number(id)))) {
      console.error('Dungeon selector allowedIds must be an array of IDs');
      return null;
    }
    return ids.map(Number);
  } catch (error) {
    console.error('Dungeon selector allowedIds must be valid JSON', error);
    return null;
  }
}

/**
 * 呼び出し元の選択値と許可IDを反映してモーダルを開く
 * @param {HTMLInputElement} input 選択IDを受け取る入力欄
 * @param {HTMLButtonElement} button 選択名を表示するボタン
 * @param {number[]|Set<number>|null} allowedIds 表示を許可するID一覧
 */
function openDungeonSelector({ input, button, allowedIds: filterIds = null } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Dungeon selector requires an input and an opener button');
    return;
  }
  if (!modalInstance || !entriesById.size) {
    console.error('Dungeon selector is not initialized');
    return;
  }

  if (filterIds instanceof Set) {
    allowedDungeonIds = filterIds;
  } else if (Array.isArray(filterIds) && filterIds.every((id) => Number.isInteger(Number(id)))) {
    allowedDungeonIds = new Set(filterIds.map(Number));
  } else if (filterIds === null) {
    allowedDungeonIds = null;
  } else {
    console.error('Dungeon selector allowedIds must be an array of IDs');
    return;
  }

  activeInput = input;
  activeButton = button;
  const selectedDungeonId = Number(input.value);
  pendingDungeonId =
    entriesById.has(selectedDungeonId) && (!allowedDungeonIds || allowedDungeonIds.has(selectedDungeonId))
      ? selectedDungeonId
      : null;
  searchElement.value = '';
  renderDungeonSelectorList();
  modalInstance.show();
}

/**
 * 検索語と許可IDに一致する候補をID順で表示
 */
function renderDungeonSelectorList() {
  const allowedEntries = allowedDungeonIds ? entries.filter((entry) => allowedDungeonIds.has(entry.id)) : entries;
  const matchingEntries = filterModalEntries(allowedEntries, searchElement.value);
  const rows = document.createDocumentFragment();

  if (!matchingEntries.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 3;
    cell.className = 'text-center text-body-secondary py-4';
    cell.textContent = modalElement.dataset.noResults;
    row.appendChild(cell);
    rows.appendChild(row);
  } else {
    for (const dungeon of matchingEntries) {
      const row = document.createElement('tr');
      row.dataset.dungeonId = String(dungeon.id);
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-pressed', String(dungeon.id === pendingDungeonId));

      for (const value of [dungeon.id, dungeon.name, dungeon.floorLabel]) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
  }

  listElement.replaceChildren(rows);
  updateDungeonSelectorSelection();
}

/**
 * クリックまたはキーボード操作で選択中の行を更新
 * @param {MouseEvent|KeyboardEvent} event 一覧の操作イベント
 */
function selectDungeonRow(event) {
  const row = getModalRow(event, 'tr[data-dungeon-id]');
  if (!row) return;
  pendingDungeonId = Number(row.dataset.dungeonId);
  updateDungeonSelectorSelection();
}

/**
 * 選択中の行を強調し、確定ボタンの状態を更新
 */
function updateDungeonSelectorSelection() {
  updateModalSelection({
    listElement,
    rowSelector: 'tr[data-dungeon-id]',
    getValue: (row) => row.dataset.dungeonId,
    selectedValue: pendingDungeonId,
    confirmButton,
    hasSelection: entriesById.has(pendingDungeonId),
  });
}

/**
 * 選択したIDと名称を呼び出し元へ反映してモーダルを閉じる
 */
function confirmDungeonSelection() {
  const dungeon = entriesById.get(pendingDungeonId);
  if (!dungeon || !activeInput || !activeButton) return;
  completeModalSelection(activeInput, modalInstance, () =>
    setDungeonValue({ input: activeInput, button: activeButton, value: dungeon.id }),
  );
}

/**
 * 指定IDを呼び出し元の入力欄とボタンへ反映
 * @param {HTMLInputElement} input 選択IDを受け取る入力欄
 * @param {HTMLButtonElement} button 選択名を表示するボタン
 * @param {number|string} value 反映するダンジョンID
 * @returns 反映に成功した場合は true
 */
function setDungeonValue({ input, button, value } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Dungeon selector requires an input and an opener button');
    return false;
  }
  const id = Number(value);
  const dungeon = entriesById.get(id);
  if (!dungeon) {
    console.error(`Dungeon selector entry not found for ID ${value}`);
    return false;
  }
  input.value = String(id);
  button.textContent = dungeon.name;
  return true;
}

// ページ側から初期化完了を待ち、必要に応じてモーダルを直接操作できるよう公開
const dungeonSelectorReady = initializeModalWhenReady(initializeDungeonSelector);

window.dungeonSelectorReady = dungeonSelectorReady;
window.dungeonSelector = {
  ready: dungeonSelectorReady,
  open: openDungeonSelector,
  setValue: setDungeonValue,
};
