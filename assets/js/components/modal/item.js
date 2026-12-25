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

let modalElement;
let modalInstance;
let searchElement;
let listElement;
let confirmButton;
let activeInput;
let activeButton;
let itemCategories;
let entries = [];
let entriesById = new Map();
let pendingItemId = null;
let allowedItemIds = null;
let isBandleAuraBowEnabled = false;

/**
 * 道具データを読み込み、検索モーダルのイベントを登録
 * @returns 初期化に成功した場合は true
 */
async function initializeItemSelector() {
  modalElement = document.querySelector('#item-selector-modal');
  searchElement = modalElement?.querySelector('#item-selector-search');
  listElement = modalElement?.querySelector('#item-selector-list');
  confirmButton = modalElement?.querySelector('#item-selector-confirm');

  if (!modalElement || !searchElement || !listElement || !confirmButton) {
    console.error('Item selector elements are missing');
    return false;
  }

  const data = await jsonData.load(['item', 'message']);
  const nameIndex = Number(modalElement.dataset.itemNameIndex);
  if (!Array.isArray(data.item) || !Array.isArray(data.message) || !Number.isInteger(nameIndex) || nameIndex < 0) {
    console.error('Item selector data or message index is invalid');
    return false;
  }

  try {
    itemCategories = JSON.parse(modalElement.dataset.itemCategories);
  } catch (error) {
    console.error('Item selector categories are invalid JSON', error);
    return false;
  }
  if (!Array.isArray(itemCategories) || itemCategories.some((category) => typeof category !== 'string')) {
    console.error('Item selector categories are invalid');
    return false;
  }

  entries = [];
  for (const item of data.item) {
    const id = Number(item?.Id);
    const categoryId = Number(item?.Category);
    const buyPrice = Number(item?.PriceBuy);
    const sellPrice = Number(item?.PriceSell);
    const name = data.message[nameIndex + id];
    if (
      !Number.isInteger(id) ||
      id < 0 ||
      !Number.isInteger(categoryId) ||
      !itemCategories[categoryId] ||
      !Number.isFinite(buyPrice) ||
      !Number.isFinite(sellPrice) ||
      typeof name !== 'string' ||
      name.trim().length === 0
    ) {
      console.error(`Item selector data is invalid for ID ${item?.Id}`);
      return false;
    }
    entries.push({
      id,
      name: id === 0 ? '-' : removeModalMessageTags(name),
      category: itemCategories[categoryId],
      buyPrice,
      sellPrice,
    });
  }
  entries.sort((a, b) => a.id - b.id);
  entriesById = new Map(entries.map((entry) => [entry.id, entry]));

  modalInstance = bindModalSelector({
    name: 'Item',
    modalElement,
    searchElement,
    listElement,
    confirmButton,
    openButtonSelector: '[data-item-selector-open]',
    onOpen: handleItemSelectorOpen,
    onSearch: renderItemSelectorList,
    onSelect: selectItemRow,
    onConfirm: confirmItemSelection,
  });
  if (!modalInstance) return false;

  for (const button of document.querySelectorAll('[data-item-selector-open]')) {
    const input = document.getElementById(button.dataset.itemInput);
    if (!(input instanceof HTMLInputElement)) {
      console.error(`Item selector input not found for ${button.dataset.itemInput}`);
      continue;
    }
    if (input.value) setItemValue({ input, button, value: input.value });
  }
  return true;
}

/**
 * 呼び出しボタンの任意設定:
 * - data-allowed-ids: 選択可能な道具IDのJSON配列
 * - data-is-bandle-aura-bow: true の場合、波動色リボンをまとめて表示
 * @param {HTMLButtonElement} button 道具検索を開くボタン
 */
function handleItemSelectorOpen(button) {
  const input = document.getElementById(button.dataset.itemInput);
  const allowedIds = readAllowedItemIds(button.dataset.allowedIds);
  if (button.dataset.allowedIds && allowedIds === null) return;
  openItemSelector({
    input,
    button,
    allowedIds,
    isBandleAuraBow: button.dataset.isBandleAuraBow === 'true',
  });
}

/**
 * ボタンのdata属性から許可ID一覧を読み取る
 * @param {string} value JSON形式のID一覧
 * @returns ID一覧、未指定時は null
 */
function readAllowedItemIds(value) {
  if (!value) return null;
  try {
    const ids = JSON.parse(value);
    if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(Number(id)))) {
      console.error('Item selector allowedIds must be an array of IDs');
      return null;
    }
    return ids.map(Number);
  } catch (error) {
    console.error('Item selector allowedIds must be valid JSON', error);
    return null;
  }
}

/**
 * 呼び出し元の入力値と許可IDを選択状態にしてモーダルを開く
 * @param {HTMLInputElement} input 道具IDを受け取る入力欄
 * @param {HTMLButtonElement} button 道具名を表示するボタン
 * @param {number[]|null} allowedIds 表示を許可する道具ID一覧
 * @param {boolean} isBandleAuraBow 波動色リボンを1項目にまとめるか
 */
function openItemSelector({
  input,
  button,
  allowedIds: filterIds = null,
  isBandleAuraBow = false,
} = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Item selector requires an input and an opener button');
    return;
  }
  if (!modalInstance || !entriesById.size) {
    console.error('Item selector is not initialized');
    return;
  }

  if (Array.isArray(filterIds) && filterIds.every((id) => Number.isInteger(Number(id)))) {
    allowedItemIds = new Set(filterIds.map(Number));
  } else if (filterIds === null) {
    allowedItemIds = null;
  } else {
    console.error('Item selector allowedIds must be an array of IDs');
    return;
  }
  if (typeof isBandleAuraBow !== 'boolean') {
    console.error('Item selector isBandleAuraBow must be a boolean');
    return;
  }

  isBandleAuraBowEnabled = isBandleAuraBow;
  activeInput = input;
  activeButton = button;
  const selectedItemId = Number(input.value);
  pendingItemId =
    entriesById.has(selectedItemId) && (!allowedItemIds || allowedItemIds.has(selectedItemId))
      ? selectedItemId
      : null;
  searchElement.value = '';
  renderItemSelectorList();
  modalInstance.show();
}

/**
 * IDまたは名称で検索した道具を一覧へ描画
 */
function renderItemSelectorList() {
  let availableEntries = entries;
  if (isBandleAuraBowEnabled) {
    const auraBow = entriesById.get(428);
    const auraBowName = modalElement.dataset.auraBowName;
    if (!auraBow || !auraBowName) {
      console.error('Item selector Aura Bow data is missing');
      return;
    }
    availableEntries = entries
      .filter((item) => item.id < 428 || item.id > 443)
      .concat({ ...auraBow, name: auraBowName })
      .sort((a, b) => a.id - b.id);
  }
  if (allowedItemIds) {
    availableEntries = availableEntries.filter((item) => allowedItemIds.has(item.id));
  }
  const matchingEntries = filterModalEntries(availableEntries, searchElement.value);
  const rows = document.createDocumentFragment();

  if (!matchingEntries.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.className = 'text-center text-body-secondary py-4';
    cell.textContent = modalElement.dataset.noResults;
    row.appendChild(cell);
    rows.appendChild(row);
  } else {
    for (const item of matchingEntries) {
      const row = document.createElement('tr');
      row.dataset.itemId = String(item.id);
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-pressed', String(item.id === pendingItemId));

      const values =
        item.id === 0
          ? [item.id, item.name, '', '', '']
          : [item.id, item.name, item.category, item.buyPrice, item.sellPrice];
      for (const value of values) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
  }

  listElement.replaceChildren(rows);
  updateItemSelectorSelection();
}

/**
 * クリックまたはキーボード操作で選択中の道具を更新
 * @param {MouseEvent|KeyboardEvent} event 一覧の操作イベント
 */
function selectItemRow(event) {
  const row = getModalRow(event, 'tr[data-item-id]');
  if (!row) return;
  pendingItemId = Number(row.dataset.itemId);
  updateItemSelectorSelection();
}

/**
 * 選択中の行を強調し、確定ボタンの状態を更新
 */
function updateItemSelectorSelection() {
  updateModalSelection({
    listElement,
    rowSelector: 'tr[data-item-id]',
    getValue: (row) => row.dataset.itemId,
    selectedValue: pendingItemId,
    confirmButton,
    hasSelection: entriesById.has(pendingItemId) && (!allowedItemIds || allowedItemIds.has(pendingItemId)),
  });
}

/**
 * 選択した道具を呼び出し元へ反映してモーダルを閉じる
 */
function confirmItemSelection() {
  const item = entriesById.get(pendingItemId);
  if (!item || !activeInput || !activeButton) return;
  completeModalSelection(activeInput, modalInstance, () =>
    setItemValue({ input: activeInput, button: activeButton, value: item.id }),
  );
}

/**
 * 指定IDを呼び出し元の入力欄とボタンへ反映
 * @param {HTMLInputElement} input 道具IDを受け取る入力欄
 * @param {HTMLButtonElement} button 道具名を表示するボタン
 * @param {number|string} value 反映する道具ID
 * @returns 反映に成功した場合は true
 */
function setItemValue({ input, button, value } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Item selector requires an input and an opener button');
    return false;
  }
  let id = Number(value);
  const isBandleAuraBow = button.dataset.isBandleAuraBow === 'true';
  if (isBandleAuraBow && id >= 428 && id <= 443) id = 428;
  const item = entriesById.get(id);
  if (!item) {
    console.error(`Item selector entry not found for ID ${value}`);
    return false;
  }
  input.value = String(id);
  button.textContent =
    id === 0
      ? '-'
      : isBandleAuraBow && id === 428
        ? modalElement.dataset.auraBowName
        : item.name;
  return true;
}

const itemSelectorReady = initializeModalWhenReady(initializeItemSelector);

window.itemSelectorReady = itemSelectorReady;
window.itemSelector = {
  ready: itemSelectorReady,
  open: openItemSelector,
  setValue: setItemValue,
};
