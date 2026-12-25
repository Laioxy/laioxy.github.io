const modalScrollAnimations = new WeakMap();

/**
 * 共通モーダルの検索、選択、確定処理をまとめる
 */
export function bindModalSelector({
  name,
  modalElement,
  searchElement,
  listElement,
  confirmButton,
  sortElement,
  openButtonSelector,
  onOpen,
  onSearch,
  onSelect,
  onConfirm,
}) {
  if (!modalElement || !searchElement || !listElement || !confirmButton || !openButtonSelector) {
    console.error(`${name} selector elements are missing`);
    return null;
  }
  if (!window.bootstrap?.Modal) {
    console.error('Bootstrap Modal is not available');
    return null;
  }

  const modalInstance = window.bootstrap.Modal.getOrCreateInstance(modalElement);
  document.addEventListener('click', (event) => {
    if (!isPrimaryClick(event)) return;
    const button = findModalOpenButton(event, openButtonSelector);
    if (button) onOpen(button, event);
  });
  searchElement.addEventListener('input', onSearch);
  searchElement.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();

    const firstRow = listElement.querySelector('tr[role="button"]');
    if (firstRow instanceof HTMLTableRowElement) {
      firstRow.focus({ preventScroll: true });
      firstRow.click();
      scrollModalRowIntoView(listElement, firstRow);
    }
  });
  sortElement?.addEventListener('change', onSearch);
  listElement.addEventListener('focusin', (event) => {
    const row = getModalRow(event, 'tr[role="button"]');
    if (row) onSelect(event);
  });
  listElement.addEventListener('click', (event) => {
    if (!isPrimaryClick(event)) return;
    const row = getModalRow(event, 'tr[role="button"]');
    if (!row) return;
    onSelect(event);
    row.focus({ preventScroll: true });
  });
  listElement.addEventListener('dblclick', (event) => {
    if (!isPrimaryClick(event)) return;
    const row = getModalRow(event, 'tr[role="button"]');
    if (!row) return;
    event.preventDefault();
    onSelect(event);
    onConfirm();
  });
  listElement.addEventListener('keydown', (event) => {
    const rows = Array.from(listElement.querySelectorAll('tr[role="button"]'));
    if (!rows.length) return;

    const focusedRow = event.target instanceof Element ? event.target.closest('tr[role="button"]') : null;
    if (event.key === 'Enter') {
      const selectedRow = focusedRow ?? listElement.querySelector('tr[role="button"][aria-pressed="true"]');
      if (!selectedRow) return;
      event.preventDefault();
      selectedRow.focus({ preventScroll: true });
      selectedRow.click();
      onConfirm();
      return;
    }
    if (event.key === ' ') {
      if (!focusedRow) return;
      event.preventDefault();
      focusedRow.click();
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

    event.preventDefault();
    const selectedRow = listElement.querySelector('tr[role="button"][aria-pressed="true"]');
    const currentIndex = rows.indexOf(focusedRow ?? selectedRow);
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = currentIndex < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, currentIndex + direction));
    const nextRow = rows[nextIndex];
    if (nextRow === focusedRow) return;

    nextRow.focus({ preventScroll: true });
    nextRow.click();
    scrollModalRowIntoView(listElement, nextRow);
  });
  confirmButton.addEventListener('click', (event) => {
    if (isPrimaryClick(event)) onConfirm();
  });
  modalElement.addEventListener('shown.bs.modal', () => searchElement.focus());
  return modalInstance;
}

/**
 * 左クリック、キーボード操作、タップによるクリックか判定
 * @param {MouseEvent} event クリックイベント
 * @returns 主操作によるクリックなら true
 */
function isPrimaryClick(event) {
  return event.button === 0;
}

/**
 * スクロール領域から外れた選択行を滑らかに表示
 * @param {HTMLTableSectionElement} listElement 候補一覧
 * @param {HTMLTableRowElement} row 表示する行
 */
function scrollModalRowIntoView(listElement, row) {
  const scrollElement = listElement.closest('.modal-selector-list-scroll');
  if (!scrollElement) return;

  const scrollRect = scrollElement.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  const headerBottom = scrollElement.querySelector('thead')?.getBoundingClientRect().bottom ?? scrollRect.top;
  const visibleTop = Math.max(scrollRect.top, headerBottom);
  let targetScrollTop = scrollElement.scrollTop;
  if (rowRect.top < visibleTop) {
    targetScrollTop += rowRect.top - visibleTop;
  } else if (rowRect.bottom > scrollRect.bottom) {
    targetScrollTop += rowRect.bottom - scrollRect.bottom;
  }
  targetScrollTop = Math.max(0, Math.min(scrollElement.scrollHeight - scrollElement.clientHeight, targetScrollTop));

  const animation = modalScrollAnimations.get(scrollElement);
  if (animation) {
    animation.targetScrollTop = targetScrollTop;
    return;
  }
  if (Math.abs(targetScrollTop - scrollElement.scrollTop) < 1) return;

  const nextAnimation = { targetScrollTop };
  modalScrollAnimations.set(scrollElement, nextAnimation);
  const animateScroll = () => {
    if (!scrollElement.isConnected) {
      modalScrollAnimations.delete(scrollElement);
      return;
    }

    const distance = nextAnimation.targetScrollTop - scrollElement.scrollTop;
    if (Math.abs(distance) < 1) {
      scrollElement.scrollTop = nextAnimation.targetScrollTop;
      modalScrollAnimations.delete(scrollElement);
      return;
    }

    scrollElement.scrollTop += distance * 0.7;
    requestAnimationFrame(animateScroll);
  };
  requestAnimationFrame(animateScroll);
}

/**
 * DOMの準備状態に応じてモーダル初期化を開始
 * @param {() => Promise<boolean>} initialize 初期化処理
 * @returns 初期化完了を知らせるPromise
 */
export function initializeModalWhenReady(initialize) {
  return document.readyState === 'loading'
    ? new Promise((resolve) =>
        document.addEventListener('DOMContentLoaded', () => resolve(initialize()), { once: true }),
      )
    : initialize();
}

/**
 * 全角半角とひらがなカタカナの違いを吸収して検索語を正規化
 * @param {string} value 検索欄の入力
 * @returns 正規化した検索語
 */
export function normalizeModalSearch(value) {
  return String(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (character) => String.fromCharCode(character.charCodeAt(0) + 0x60))
    .trim();
}

/**
 * メッセージ名に含まれる角括弧タグを取り除く
 * @param {string} value メッセージデータの名称
 * @returns 表示用に整えた名称
 */
export function removeModalMessageTags(value) {
  return String(value)
    .replace(/\[[^\]]*\]/g, '')
    .trim();
}

/**
 * IDまたは名称に検索語が含まれる候補を返す
 * @param {object[]} entries 検索対象の候補
 * @param {string} query 検索語
 * @param {(entry: object) => string|number} getId 候補IDの取得関数
 * @param {(entry: object) => string} getName 候補名の取得関数
 * @returns 条件に一致した候補
 */
export function filterModalEntries(entries, query, getId = (entry) => entry.id, getName = (entry) => entry.name) {
  const searchText = normalizeModalSearch(query);
  return entries.filter(
    (entry) =>
      !searchText ||
      normalizeModalSearch(getName(entry)).includes(searchText) ||
      String(getId(entry)).includes(searchText),
  );
}

/**
 * イベントからモーダルを開いたボタンを取得
 * @param {Event} event 操作イベント
 * @param {string} selector 呼び出しボタンのセレクター
 * @returns 呼び出しボタン、対象外の場合は null
 */
export function findModalOpenButton(event, selector) {
  return event.target instanceof Element ? event.target.closest(selector) : null;
}

/**
 * クリックまたはキーボード操作から選択対象の行を取得
 * @param {MouseEvent|KeyboardEvent} event 一覧の操作イベント
 * @param {string} selector 選択行のセレクター
 * @returns 選択行、対象外の場合は null
 */
export function getModalRow(event, selector) {
  if (event.type === 'keydown') {
    if (event.key !== 'Enter' && event.key !== ' ') return null;
    event.preventDefault();
  }
  return event.target instanceof Element ? event.target.closest(selector) : null;
}

/**
 * 選択中の行を強調し、確定ボタンの状態を更新
 * @param {HTMLTableSectionElement} listElement 候補一覧
 * @param {string} rowSelector 選択行のセレクター
 * @param {(row: HTMLTableRowElement) => string|number} getValue 行の識別値を取得する関数
 * @param {string|number|null} selectedValue 選択中の識別値
 * @param {HTMLButtonElement} confirmButton 確定ボタン
 * @param {boolean} hasSelection 選択値が有効か
 */
export function updateModalSelection({
  listElement,
  rowSelector,
  getValue,
  selectedValue,
  confirmButton,
  hasSelection,
}) {
  for (const row of listElement.querySelectorAll(rowSelector)) {
    const selected = String(getValue(row)) === String(selectedValue);
    row.setAttribute('aria-pressed', String(selected));
    for (const cell of row.cells) {
      cell.classList.toggle('bg-primary-subtle', selected);
      cell.classList.toggle('bg-opacity-50', selected);
    }
  }
  confirmButton.disabled = !hasSelection;
}

/**
 * 選択値を反映し、変更イベントを発火してモーダルを閉じる
 * @param {HTMLInputElement} input 選択値を保持する入力欄
 * @param {bootstrap.Modal} modalInstance 表示中のモーダル
 * @param {() => boolean} applySelection 選択内容を反映する処理
 * @returns 確定に成功した場合は true
 */
export function completeModalSelection(input, modalInstance, applySelection) {
  if (!(input instanceof HTMLInputElement) || !modalInstance || !applySelection()) return false;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  modalInstance.hide();
  return true;
}
