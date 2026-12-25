import { jsonData } from 'js/json_store.js';
import { Move as MoveRecord } from 'js/structure/move.js';
import { TypeSprite } from 'js/typeSprite.js';
import {
  bindModalSelector,
  completeModalSelection,
  filterModalEntries,
  getModalRow,
  initializeModalWhenReady,
  removeModalMessageTags,
  updateModalSelection,
} from './common.js';

// 呼び出し元の入力、一覧表示、現在の選択状態を保持
let modalElement;
let modalInstance;
let searchElement;
let listElement;
let confirmButton;
let messageData;
let moveData;
let entries = [];
let entriesByKey = new Map();
let activeInput;
let activeButton;
let pendingMoveKey = null;
let allowedMoveIds = null;
let isDamageCalcEnabled = false;

/**
 * 技と道具のデータから候補を作り、モーダル操作のイベントを登録
 * @returns 初期化に成功した場合は true
 */
async function initializeMoveSelector() {
  modalElement = document.querySelector('#move-selector-modal');
  searchElement = modalElement?.querySelector('#move-selector-search');
  listElement = modalElement?.querySelector('#move-selector-list');
  confirmButton = modalElement?.querySelector('#move-selector-confirm');

  if (!modalElement || !searchElement || !listElement || !confirmButton) {
    console.error('Move selector elements are missing');
    return false;
  }
  const data = await jsonData.load(['move', 'item', 'message', 'typeSprite']);
  if (
    !Array.isArray(data.move) ||
    !Array.isArray(data.item) ||
    !Array.isArray(data.message) ||
    !Array.isArray(data.typeSprite)
  ) {
    console.error('Move selector data is invalid');
    return false;
  }
  moveData = data.move;
  messageData = data.message;

  const moveNameIndex = Number(modalElement.dataset.moveNameIndex);
  const itemNameIndex = Number(modalElement.dataset.itemNameIndex);
  const typeNameIndex = Number(modalElement.dataset.typeNameIndex);
  if (![moveNameIndex, itemNameIndex, typeNameIndex].every((index) => Number.isInteger(index) && index >= 0)) {
    console.error('Move selector message indexes are invalid');
    return false;
  }

  // ダメージ計算用の通常攻撃と投擲アイテム
  const regularAttack = createEntry(
    'move-355',
    355,
    modalElement.dataset.regularAttack,
    moveData[355]?.Power,
    null,
    true,
  );
  const itemAttacks = [
    [1, 1],
    [2, 4],
    [3, 6],
    [4, 7],
    [5, 10],
    [6, 15],
    [9, 20],
  ].map(([itemId, power]) =>
    createEntry(`throw-${itemId}`, 405, getItemName(data.item, itemNameIndex, itemId), power, 90, true),
  );
  // 道具名を使う特殊な技を道具IDから作成
  const itemMoves = [
    [392, 337],
    [73, 306],
    [397, 341],
    [364, 309],
    [366, 311],
  ].map(([moveId, itemId]) =>
    createEntry(`item-move-${moveId}`, moveId, getItemName(data.item, itemNameIndex, itemId), moveData[moveId]?.Power),
  );
  const regularMoves = moveData
    .map((move, id) => {
      // 未使用技を除外しつつ、指定されたID467だけは一覧に残す
      if (id === 355 || (id !== 467 && MoveRecord.isUnusedMoves(id))) return null;
      const name = messageData[moveNameIndex + id];
      if (typeof name !== 'string' || name.trim().length === 0) {
        console.error(`Move name not found for ID ${id}`);
        return null;
      }
      return createEntry(`move-${id}`, id, removeModalMessageTags(name), move.Power);
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, document.documentElement.lang));

  entries = [regularAttack, ...itemAttacks, ...itemMoves, ...regularMoves].filter(Boolean);
  entriesByKey = new Map(entries.map((entry) => [entry.key, entry]));
  modalInstance = bindModalSelector({
    name: 'Move',
    modalElement,
    searchElement,
    listElement,
    confirmButton,
    openButtonSelector: '[data-move-selector-open]',
    onOpen: handleMoveSelectorOpen,
    onSearch: renderMoveSelectorList,
    onSelect: selectMoveRow,
    onConfirm: confirmMoveSelection,
  });
  if (!modalInstance) return false;

  for (const button of document.querySelectorAll('[data-move-selector-open]')) {
    const input = document.getElementById(button.dataset.moveInput);
    if (!(input instanceof HTMLInputElement)) {
      console.error(`Move selector input not found for ${button.dataset.moveInput}`);
      continue;
    }
    if (!input.value && !button.hasAttribute('data-move-optional')) input.value = 'move-355';
    if (!input.value) continue;
    setMoveSelectionForButton(input, button);
  }
  return true;
}

/**
 * 技IDと表示情報を一つの候補データにまとめる
 * @param {string} key 呼び出し元の入力欄に保存する識別子
 * @param {number} moveId ダメージ計算に使う技ID
 * @param {string} name 一覧に表示する名称
 * @param {number} power 表示と計算に使う威力
 * @param {number|null} accuracy 投擲物などで上書きする命中率
 * @param {boolean} isDamageCalcOnly ダメージ計算専用の候補か
 * @returns 候補データ、元データが不正な場合は null
 */
function createEntry(key, moveId, name, power, accuracy = null, isDamageCalcOnly = false) {
  const move = moveData[moveId];
  if (!move || typeof name !== 'string' || name.trim().length === 0 || !Number.isFinite(Number(power))) {
    console.error(`Move selector data is invalid for ID ${moveId}`);
    return null;
  }
  return {
    key,
    moveId,
    name: name.trim(),
    power: Number(power),
    accuracy,
    isDamageCalcOnly,
    typeId: Number(move.Type),
    categoryId: Number(move.Category),
  };
}

/**
 * 道具IDからローカライズされた名称を取得
 * @param {object[]} itemData 道具データ一覧
 * @param {number} messageIndex 道具名メッセージの基準index
 * @param {number} id 表示する道具ID
 * @returns タグを除いた道具名
 */
function getItemName(itemData, messageIndex, id) {
  if (!itemData[id]) {
    console.error(`Item data not found for move selector ID ${id}`);
    return '';
  }
  const name = messageData[messageIndex + id];
  if (typeof name !== 'string' || name.trim().length === 0) {
    console.error(`Item name not found for ID ${id}`);
    return '';
  }
  return removeModalMessageTags(name);
}

/**
 * 呼び出しボタンの任意設定:
 * - data-allowed-ids: 選択可能な技IDのJSON配列
 * - data-is-damage-calc: true の場合は通常攻撃と投擲物も表示
 * - data-move-optional: true の場合、未選択欄に通常攻撃を初期設定しない
 * 検索ボタンから対応する入力欄と設定を取得
 * @param {HTMLButtonElement} button 検索モーダルの呼び出しボタン
 */
function handleMoveSelectorOpen(button) {
  const input = document.getElementById(button.dataset.moveInput);
  const allowedIds = readAllowedMoveIds(button.dataset.allowedIds);
  if (button.dataset.allowedIds && allowedIds === null) return;
  if (button.dataset.isDamageCalc && !['true', 'false'].includes(button.dataset.isDamageCalc)) {
    console.error('Move selector isDamageCalc must be true or false');
    return;
  }
  openMoveSelector({
    input,
    button,
    allowedIds,
    isDamageCalc: button.dataset.isDamageCalc === 'true',
  });
}

/**
 * ボタンのdata属性から許可ID一覧を読み取る
 * @param {string} value JSON形式のID一覧
 * @returns ID一覧、未指定時は null
 */
function readAllowedMoveIds(value) {
  if (!value) return null;
  try {
    const ids = JSON.parse(value);
    if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(Number(id)))) {
      console.error('Move selector allowedIds must be an array of IDs');
      return null;
    }
    return ids.map(Number);
  } catch (error) {
    console.error('Move selector allowedIds must be valid JSON', error);
    return null;
  }
}

/**
 * 呼び出し元の入力値と許可IDを反映してモーダルを開く
 * @param {HTMLInputElement} input 選択キーを受け取る入力欄
 * @param {HTMLButtonElement} button 選択名を表示するボタン
 * @param {number[]|Set<number>|null} allowedIds 表示を許可する技ID一覧
 * @param {boolean} isDamageCalc true の場合は通常攻撃と投擲物も表示
 */
function openMoveSelector({ input, button, allowedIds: filterIds = null, isDamageCalc = false } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Move selector requires an input and an opener button');
    return;
  }
  if (!modalInstance || !entriesByKey.size) {
    console.error('Move selector is not initialized');
    return;
  }
  if (typeof isDamageCalc !== 'boolean') {
    console.error('Move selector isDamageCalc must be a boolean');
    return;
  }

  if (filterIds instanceof Set) {
    allowedMoveIds = filterIds;
  } else if (Array.isArray(filterIds) && filterIds.every((id) => Number.isInteger(Number(id)))) {
    allowedMoveIds = new Set(filterIds.map(Number));
  } else if (filterIds === null) {
    allowedMoveIds = null;
  } else {
    console.error('Move selector allowedIds must be an array of IDs');
    return;
  }

  activeInput = input;
  activeButton = button;
  isDamageCalcEnabled = isDamageCalc;
  const selectedMove = entriesByKey.get(input.value);
  pendingMoveKey =
    selectedMove &&
    (isDamageCalcEnabled || !selectedMove.isDamageCalcOnly) &&
    (!allowedMoveIds || allowedMoveIds.has(selectedMove.moveId))
      ? input.value
      : null;
  searchElement.value = '';
  renderMoveSelectorList();
  modalInstance.show();
}

/**
 * 検索語と許可IDに一致する技を一覧へ描画
 */
function renderMoveSelectorList() {
  const availableEntries = entries.filter(
    (move) =>
      (isDamageCalcEnabled || !move.isDamageCalcOnly) && (!allowedMoveIds || allowedMoveIds.has(move.moveId)),
  );
  const matchingMoves = filterModalEntries(availableEntries, searchElement.value, (move) => move.moveId);
  const rows = document.createDocumentFragment();

  if (!matchingMoves.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.className = 'text-center text-body-secondary py-4';
    cell.textContent = modalElement.dataset.noResults;
    row.appendChild(cell);
    rows.appendChild(row);
  } else {
    for (const move of matchingMoves) {
      const row = document.createElement('tr');
      row.dataset.moveKey = move.key;
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-pressed', String(move.key === pendingMoveKey));
      // 道具攻撃の上書き値も含めて技データを作り、評価値を計算
      const record = new MoveRecord(move.moveId, {
        ...moveData[move.moveId],
        Power: move.power,
        ...(move.accuracy === null ? {} : { Accuracy1: move.accuracy, MaxBoost: 0 }),
      });
      const accuracy = record.getBaseAccuracy();
      // 威力と命中率は星で示し、0と必中は専用の表示にする
      const powerText = move.power === 0 ? '-' : `★${record.getPowerStar()}(${move.power})`;
      const accuracyStar = record.getAccuracyStar();
      const accuracyText =
        accuracy === 0
          ? '-'
          : accuracyStar === 99
            ? modalElement.dataset.sureHit
            : `★${accuracyStar}(${accuracy.toFixed(2)}%)`;
      const nameCell = document.createElement('td');
      nameCell.textContent = move.name;
      row.appendChild(nameCell);

      const typeCell = document.createElement('td');
      if (move.typeId > 0) {
        const typeName = getMessageName(Number(modalElement.dataset.typeNameIndex), move.typeId);
        const typeDisplay = document.createElement('div');
        typeDisplay.className = 'd-flex align-items-center gap-1';
        const sprite = document.createElement('img');
        sprite.className = 'type-sprite';
        sprite.src = new TypeSprite(move.typeId).getUrl();
        sprite.alt = typeName;
        sprite.style.width = '1.5rem';
        sprite.style.height = '1.5rem';
        typeDisplay.append(sprite);
        typeCell.append(typeDisplay);
      } else {
        typeCell.textContent = '-';
      }
      row.appendChild(typeCell);

      for (const value of [getMoveCategoryName(move.categoryId), powerText, accuracyText]) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
  }

  listElement.replaceChildren(rows);
  updateMoveSelectorSelection();
}

/**
 * タイプIDに対応するローカライズ名を取得
 * @param {number} messageIndex タイプ名メッセージの基準index
 * @param {number} id 表示するタイプID
 * @returns タイプ名
 */
function getMessageName(messageIndex, id) {
  const name = messageData[messageIndex + id];
  if (typeof name !== 'string' || name.trim().length === 0) {
    console.error(`Move selector message not found at index ${messageIndex + id}`);
    return '';
  }
  return name.trim();
}

/**
 * 分類IDをモーダルの翻訳ラベルへ変換
 * @param {number} categoryId 技データ上の分類ID
 * @returns ローカライズされた分類名
 */
function getMoveCategoryName(categoryId) {
  const categories = [
    modalElement.dataset.categoryPhysical,
    modalElement.dataset.categorySpecial,
    modalElement.dataset.categoryStatus,
  ];
  return categories[categoryId] ?? '';
}

/**
 * クリックまたはキーボード操作で選択中の技を更新
 * @param {MouseEvent|KeyboardEvent} event 一覧の操作イベント
 */
function selectMoveRow(event) {
  const row = getModalRow(event, 'tr[data-move-key]');
  if (!row) return;
  pendingMoveKey = row.dataset.moveKey;
  updateMoveSelectorSelection();
}

/**
 * 選択行を強調し、確定ボタンの状態を更新
 */
function updateMoveSelectorSelection() {
  const selectedMove = entriesByKey.get(pendingMoveKey);
  updateModalSelection({
    listElement,
    rowSelector: 'tr[data-move-key]',
    getValue: (row) => row.dataset.moveKey,
    selectedValue: pendingMoveKey,
    confirmButton,
    hasSelection: Boolean(
      selectedMove &&
        (isDamageCalcEnabled || !selectedMove.isDamageCalcOnly) &&
        (!allowedMoveIds || allowedMoveIds.has(selectedMove.moveId)),
    ),
  });
}

/**
 * 選択した技情報を呼び出し元へ反映してモーダルを閉じる
 */
function confirmMoveSelection() {
  const move = entriesByKey.get(pendingMoveKey);
  if (!move || (move.isDamageCalcOnly && !isDamageCalcEnabled) || !activeInput || !activeButton) return;
  completeModalSelection(activeInput, modalInstance, () => {
    setMoveSelection(activeInput, activeButton, move);
    return true;
  });
}

/**
 * 既存の入力値から呼び出しボタンの表示を初期化
 * @param {HTMLInputElement} input 技キーを保持する入力欄
 * @param {HTMLButtonElement} button 技名を表示するボタン
 * @returns 初期化に成功した場合は true
 */
function setMoveSelectionForButton(input, button) {
  const move = entriesByKey.get(input.value);
  if (!move) {
    console.error(`Move selector entry not found for ${input.value}`);
    return false;
  }
  setMoveSelection(input, button, move);
  return true;
}

/**
 * 指定された技キーを呼び出し元の入力欄とボタンへ反映
 * @param {HTMLInputElement} input 技データを保持する入力欄
 * @param {HTMLButtonElement} button 技名を表示するボタン
 * @param {string} value 反映する技キー
 * @returns 反映に成功した場合は true
 */
function setMoveValue({ input, button, value } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Move selector requires an input and an opener button');
    return false;
  }
  const move = entriesByKey.get(String(value));
  if (!move) {
    console.error(`Move selector entry not found for ${value}`);
    return false;
  }
  setMoveSelection(input, button, move);
  return true;
}

/**
 * 技のID、威力、名称、分類を呼び出し元へ保存
 * @param {HTMLInputElement} input 技データを保持する入力欄
 * @param {HTMLButtonElement} button 技名を表示するボタン
 * @param {object} move 選択された技データ
 */
function setMoveSelection(input, button, move) {
  input.value = move.key;
  input.dataset.moveId = String(move.moveId);
  input.dataset.movePower = String(move.power);
  input.dataset.moveName = move.name;
  input.dataset.moveCategory = String(move.categoryId);
  button.textContent = move.name;
}

// 呼び出し元から初期化完了を待ち、設定付きでモーダルを開けるよう公開
const moveSelectorReady = initializeModalWhenReady(initializeMoveSelector);
window.moveSelectorReady = moveSelectorReady;
window.moveSelector = {
  ready: moveSelectorReady,
  open: openMoveSelector,
  setValue: setMoveValue,
};
