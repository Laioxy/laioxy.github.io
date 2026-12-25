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

// 呼び出し元の設定に合わせて一覧を作り、選択結果を入力欄へ返す
let modalElement;
let modalInstance;
let searchElement;
let listElement;
let idHeader;
let confirmButton;
let messages;
let activeInput;
let activeButton;
let activeOptions;
let entries = [];
let entriesById = new Map();
let pendingId = null;

/**
 * 共通モーダルの要素を取得し、呼び出しボタンと操作イベントを登録
 * @returns 初期化に成功した場合は true
 */
async function initializeMessageSelector() {
  modalElement = document.querySelector('#message-selector-modal');
  searchElement = modalElement?.querySelector('#message-selector-search');
  listElement = modalElement?.querySelector('#message-selector-list');
  idHeader = modalElement?.querySelector('#message-selector-id-header');
  confirmButton = modalElement?.querySelector('#message-selector-confirm');

  if (!modalElement || !searchElement || !listElement || !idHeader || !confirmButton) {
    console.error('Message selector elements are missing');
    return false;
  }
  const data = await jsonData.load(['message']);
  if (!Array.isArray(data.message)) {
    console.error('Message selector message data is invalid');
    return false;
  }
  messages = data.message;
  modalInstance = bindModalSelector({
    name: 'Message',
    modalElement,
    searchElement,
    listElement,
    confirmButton,
    openButtonSelector: '[data-message-selector-open]',
    onOpen: handleMessageSelectorOpen,
    onSearch: renderMessageSelectorList,
    onSelect: selectMessageRow,
    onConfirm: confirmMessageSelection,
  });
  if (!modalInstance) return false;

  for (const button of document.querySelectorAll('[data-message-selector-open]')) {
    const input = document.getElementById(button.dataset.messageInput);
    if (!(input instanceof HTMLInputElement)) {
      console.error(`Message selector input not found for ${button.dataset.messageInput}`);
      continue;
    }
    setMessageValue({ input, button, value: input.value });
  }
  return true;
}

/**
 * ボタンの任意設定:
 * - data-message-index: メッセージ一覧の開始ID
 * - data-message-count: 表示する候補数
 * - data-show-id: ID列を表示するか
 * - data-sort: id または name の並び順
 * - data-empty-id-label: ID 0 の表示名
 * ボタンのdata属性と呼び出し時の指定から一覧表示設定を作成
 * @param {HTMLButtonElement} button 呼び出し元のボタン
 * @param {object} overrides API呼び出し時に渡された設定
 * @returns 検証済みの一覧設定、無効な場合は null
 */
function getOptions(button, overrides = {}) {
  const messageIndex = Number(overrides.messageIndex ?? button.dataset.messageIndex);
  const count = Number(overrides.count ?? button.dataset.messageCount);
  const showId = overrides.showId ?? (button.dataset.showId === undefined || button.dataset.showId === 'true');
  const sort = overrides.sort ?? button.dataset.sort ?? 'id';
  const emptyIdLabel = overrides.emptyIdLabel ?? button.dataset.emptyIdLabel;
  if (
    !Number.isInteger(messageIndex) ||
    messageIndex < 0 ||
    !Number.isInteger(count) ||
    count < 1 ||
    typeof showId !== 'boolean' ||
    !['id', 'name'].includes(sort)
  ) {
    console.error('Message selector options are invalid');
    return null;
  }
  return { messageIndex, count, showId, sort, emptyIdLabel };
}

/**
 * 指定範囲のメッセージをIDと名称の候補にし、指定順で並べ替える
 * @param {{messageIndex: number, count: number, sort: string, emptyIdLabel?: string}} options 一覧設定
 * @returns 候補一覧、名称が不足している場合は null
 */
function createEntries(options) {
  const result = [];
  for (let id = 0; id < options.count; id++) {
    const message =
      id === 0 && options.emptyIdLabel !== undefined ? options.emptyIdLabel : messages[options.messageIndex + id];
    if (typeof message !== 'string' || message.trim().length === 0) {
      console.error(`Message selector entry not found at index ${options.messageIndex + id}`);
      return null;
    }
    result.push({ id, name: removeModalMessageTags(message) });
  }
  result.sort((a, b) =>
    options.sort === 'name' ? a.name.localeCompare(b.name, document.documentElement.lang) : a.id - b.id,
  );
  return result;
}

/**
 * クリックされた検索ボタンから対応する入力欄を取得
 * @param {HTMLButtonElement} button 検索モーダルの呼び出しボタン
 */
function handleMessageSelectorOpen(button) {
  const input = document.getElementById(button.dataset.messageInput);
  openMessageSelector({ input, button });
}

/**
 * 呼び出し元ごとの設定で候補を作り、検索モーダルを開く
 * @param {HTMLInputElement} input 選択IDを受け取る入力欄
 * @param {HTMLButtonElement} button 選択名を表示するボタン
 * @param {number} messageIndex メッセージ一覧の基準index
 * @param {number} count 基準indexから使用するメッセージ数
 * @param {boolean} showId ID列を表示するか
 * @param {'id'|'name'} sort 候補の並び順
 */
function openMessageSelector({ input, button, ...options } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Message selector requires an input and an opener button');
    return;
  }
  if (!modalInstance || !messages) {
    console.error('Message selector is not initialized');
    return;
  }
  const configuration = getOptions(button, options);
  if (!configuration) return;
  const configuredEntries = createEntries(configuration);
  if (!configuredEntries) return;

  activeInput = input;
  activeButton = button;
  activeOptions = configuration;
  entries = configuredEntries;
  entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  const selectedId = Number(input.value);
  pendingId = entriesById.has(selectedId) ? selectedId : null;
  idHeader.hidden = !configuration.showId;
  modalElement
    .querySelector('.message-selector-table')
    .classList.toggle('message-selector-has-id', configuration.showId);
  searchElement.value = '';
  renderMessageSelectorList();
  modalInstance.show();
}

/**
 * 指定IDを呼び出し元の入力欄とボタンへ反映
 * @param {HTMLInputElement} input 選択IDを受け取る入力欄
 * @param {HTMLButtonElement} button 選択名を表示するボタン
 * @param {number|string} value 反映する範囲内ID
 * @returns 反映に成功した場合は true
 */
function setMessageValue({ input, button, value } = {}) {
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) {
    console.error('Message selector requires an input and an opener button');
    return false;
  }
  const options = getOptions(button);
  if (!options) return false;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 0 || id >= options.count) {
    console.error(`Message selector ID is out of range: ${value}`);
    return false;
  }
  const name =
    id === 0 && options.emptyIdLabel !== undefined ? options.emptyIdLabel : messages?.[options.messageIndex + id];
  if (typeof name !== 'string' || name.trim().length === 0) {
    console.error(`Message selector entry not found at index ${options.messageIndex + id}`);
    return false;
  }
  input.value = String(id);
  button.textContent = removeModalMessageTags(name);
  return true;
}

/**
 * 検索語に一致する候補を一覧へ描画
 */
function renderMessageSelectorList() {
  const matchingEntries = filterModalEntries(entries, searchElement.value);
  const rows = document.createDocumentFragment();

  if (!matchingEntries.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = activeOptions.showId ? 2 : 1;
    cell.className = 'text-center text-body-secondary py-4';
    cell.textContent = modalElement.dataset.noResults;
    row.appendChild(cell);
    rows.appendChild(row);
  } else {
    for (const entry of matchingEntries) {
      const row = document.createElement('tr');
      row.dataset.messageId = String(entry.id);
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-pressed', String(entry.id === pendingId));
      if (activeOptions.showId) {
        const idCell = document.createElement('td');
        idCell.textContent = String(entry.id);
        row.appendChild(idCell);
      }
      const nameCell = document.createElement('td');
      nameCell.textContent = entry.name;
      row.appendChild(nameCell);
      rows.appendChild(row);
    }
  }

  listElement.replaceChildren(rows);
  updateMessageSelectorSelection();
}

/**
 * クリックまたはキーボード操作で選択中の行を更新
 * @param {MouseEvent|KeyboardEvent} event 一覧の操作イベント
 */
function selectMessageRow(event) {
  const row = getModalRow(event, 'tr[data-message-id]');
  if (!row) return;
  pendingId = Number(row.dataset.messageId);
  updateMessageSelectorSelection();
}

/**
 * 選択中の行を強調し、確定ボタンの状態を更新
 */
function updateMessageSelectorSelection() {
  updateModalSelection({
    listElement,
    rowSelector: 'tr[data-message-id]',
    getValue: (row) => row.dataset.messageId,
    selectedValue: pendingId,
    confirmButton,
    hasSelection: entriesById.has(pendingId),
  });
}

/**
 * 選択したIDと名称を呼び出し元へ反映してモーダルを閉じる
 */
function confirmMessageSelection() {
  if (!activeInput || !activeButton || !entriesById.has(pendingId)) return;
  completeModalSelection(activeInput, modalInstance, () =>
    setMessageValue({ input: activeInput, button: activeButton, value: pendingId }),
  );
}

// 他の画面から初期化完了を待ち、設定付きで検索モーダルを呼び出せるよう公開
const messageSelectorReady = initializeModalWhenReady(initializeMessageSelector);

window.messageSelectorReady = messageSelectorReady;
window.messageSelector = {
  ready: messageSelectorReady,
  open: openMessageSelector,
  setValue: setMessageValue,
};
