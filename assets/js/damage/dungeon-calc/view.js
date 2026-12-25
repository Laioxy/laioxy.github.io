import { jsonData } from 'js/json_store.js';
import { MessageUtils } from 'js/utils/messageUtils.js';
import { RunCalcDamage } from '../calc.js';
import { isRegularAttackOrProjectile } from '../mechanics.js';
import { DungeonState, Monster, Move } from '../structure.js';
import { calculateKnockoutEstimateFromOutcomes } from './knockout.js';
import { advanceDamageSequence } from './sequence.js';
import { Pokemon } from 'js/structure/pokemon.js';
import { PokemonSprite } from 'js/pokemonSprite.js';
import { TypeSprite } from 'js/typeSprite.js';

let container;
let pokemonMoveElements;
let PokemonData;
let TypeData;
let MessageData;
let IQGroupData;
let IQSkillData;
let DungeonData;
let FixedData;
let TilesetData;
let naturePowerTable = [];
let naturePowerMoveId = null;
let messageUtils;
let FloorDataByVersion = {};
let FloorTableByVersion = {};
const weatherCount = 8;
const abilityIds = {
  guts: 0x11,
  hugePower: 0x22,
  purePower: 0x4b,
};

/**
 * 計算データを読み込み、選択UIと再計算イベントを初期化
 */
async function initializeDungeonCalc() {
  // ダメージ計算と敵表示に必要なデータをまとめて読み込む
  const data = await jsonData.load([
    'pokemon',
    'pokemonSprite',
    'typeSprite',
    'dungeon',
    'floor_info_s',
    'floor_info_t',
    'floor_info_y',
    'floor_table_s',
    'floor_table_t',
    'floor_table_y',
    'type',
    'iqgroup',
    'iqskill',
    'fixed',
    'tileset',
    'move',
    'message',
    'pokemon-stats.sky',
  ]);
  // 画面内で参照するデータをバージョン別に保持する
  PokemonData = data.pokemon;
  TypeData = data.type;
  IQGroupData = data.iqgroup;
  IQSkillData = data.iqskill;
  FixedData = data.fixed;
  TilesetData = data.tileset;
  MessageData = data.message;
  DungeonData = data.dungeon;
  FloorDataByVersion = {
    s: data.floor_info_s,
    t: data.floor_info_t,
    y: data.floor_info_y,
  };
  FloorTableByVersion = {
    s: data.floor_table_s,
    t: data.floor_table_t,
    y: data.floor_table_y,
  };
  messageUtils = MessageUtils.create();
  container = document.querySelector('#dungeon-calc');
  naturePowerTable = JSON.parse(container.dataset.naturePowerTable || '[]');
  pokemonMoveElements = container.querySelectorAll('.pokemon-move');

  // 各セレクターの準備が終わるまで待ってから画面を初期化する
  if (!window.moveSelectorReady) {
    console.error('Move selector is not available');
    return;
  }
  if (!(await window.moveSelectorReady)) {
    console.error('Move selector failed to initialize');
    return;
  }
  if (!window.itemSelectorReady || !window.messageSelectorReady || !window.dungeonSelectorReady) {
    console.error('Item, message, or dungeon selector is not available');
    return;
  }
  const [itemSelectorReady, messageSelectorReady, dungeonSelectorReady] = await Promise.all([
    window.itemSelectorReady,
    window.messageSelectorReady,
    window.dungeonSelectorReady,
  ]);
  if (!itemSelectorReady || !messageSelectorReady || !dungeonSelectorReady) {
    console.error('Item, message, or dungeon selector failed to initialize');
    return;
  }
  setWeatherChoices(MessageData);
  setPlayerTypeChoices();

  applyPlayerPokemonDetails();
  setDungeonChoices(104);
  addPokemonMove();

  // 入力変更を対応する選択肢の更新やダメージ再計算につなぐ
  container.querySelector('#dungeon-version').addEventListener('change', changeDungeonVersion);
  container.querySelector('#dungeon-dungeon').addEventListener('change', changeDungeon);
  container.querySelector('#dungeon-floor').addEventListener('change', changeDungeonFloor);
  container.querySelector('#dungeon-previous-floor').addEventListener('click', () => changeDungeonFloorBy(-1));
  container.querySelector('#dungeon-next-floor').addEventListener('click', () => changeDungeonFloorBy(1));
  container.querySelector('#dungeon-weather').addEventListener('change', renderDungeonPokemon);
  container.querySelectorAll('.card-body select[id^="attacker-hidden-power-"], #attacker-moves-out-of-pp')
    .forEach((element) => element.addEventListener('change', renderDungeonPokemon));
  container.querySelector('#attacker-apply-status').addEventListener('click', applyPlayerStatus);
  container.querySelector('#add-pokemon-move').addEventListener('click', addPokemonMove);

  container
    .querySelectorAll(
      'input:not(.pokemon-ginseng):not(.pokemon-selection-value):not(.pokemon-move):not(.player-ability):not(#dungeon-dungeon)',
    )
    .forEach((element) => {
      element.addEventListener('change', renderDungeonPokemon);
    });
  container.querySelector('#attacker-pokemon').addEventListener('change', updatePlayerPokemon);
  container.querySelectorAll('.player-type').forEach((element) => {
    element.addEventListener('change', renderDungeonPokemon);
  });
  container.querySelectorAll('.player-ability').forEach((element) => {
    element.addEventListener('change', () => {
      updateMoveAbilityToggles();
      renderDungeonPokemon();
    });
  });
  container.querySelector('#pokemon-move-list').addEventListener('change', updateMoveList);
  container.querySelector('#pokemon-move-list').addEventListener('click', removePokemonMove);
  applyPlayerStatus();
}
document.addEventListener('DOMContentLoaded', initializeDungeonCalc);

/**
 * 天候選択肢を言語別メッセージデータから設定
 * @param {Array<string>} messageData 言語別メッセージ一覧
 */
function setWeatherChoices(messageData) {
  const weatherElement = container.querySelector('#dungeon-weather');
  const messageIndex = Number(window.PARAMS.MESSAGE_WEATHER_NAME_INDEX);
  if (!Array.isArray(messageData) || !Number.isInteger(messageIndex) || messageIndex < 0) {
    console.error('Weather message data or MESSAGE_WEATHER_NAME_INDEX is invalid');
    return;
  }

  weatherElement.replaceChildren();
  for (let weather = 0; weather < weatherCount; weather++) {
    const name = messageData[messageIndex + weather];
    if (!name) {
      console.error(`Weather name is missing for weather ${weather}`);
      continue;
    }

    const option = document.createElement('option');
    option.value = weather;
    option.textContent = name;
    option.selected = weather == 0;
    weatherElement.appendChild(option);
  }
}

/**
 * 言語別メッセージからプレイヤーのタイプ選択肢を作成
 */
function setPlayerTypeChoices() {
  const typeNameIndex = Number(window.PARAMS.MESSAGE_TYPE_NAME_INDEX);
  if (
    !Array.isArray(TypeData) ||
    !Array.isArray(MessageData) ||
    !Number.isInteger(typeNameIndex) ||
    typeNameIndex < 0
  ) {
    console.error('Type message data is invalid');
    return;
  }

  const typeOptions = TypeData.map((type) => ({
    id: Number(type.Id),
    name: Number(type.Id) === 0 ? '-' : getMessageName(typeNameIndex, Number(type.Id)),
  }));
  // 2つのタイプ欄に同じ選択肢を設定する
  for (const select of container.querySelectorAll('.player-type')) {
    setSelectOptions(select, typeOptions);
  }
  const hiddenPowerType = container.querySelector('#attacker-hidden-power-type');
  setSelectOptions(hiddenPowerType, typeOptions.filter((type) => type.id >= 1));
}

/**
 * メッセージ配列から名称を取得
 * @param {Number} messageIndex メッセージ開始位置
 * @param {Number} id タイプまたは特性ID
 * @returns ローカライズされた名称
 */
function getMessageName(messageIndex, id) {
  const name = MessageData[messageIndex + id];
  if (typeof name !== 'string' || name.trim().length === 0) {
    console.error(`Message name not found at index ${messageIndex + id}`);
    return '';
  }
  return name.trim();
}

/**
 * セレクト候補を作成
 * @param {HTMLSelectElement} select 対象セレクト
 * @param {Array<{id: Number, name: String}>} options 選択肢
 */
function setSelectOptions(select, options) {
  select.replaceChildren();
  // 選択肢を作り直し、ID 0を初期選択にする
  for (const optionData of options) {
    const option = document.createElement('option');
    option.value = optionData.id;
    option.textContent = optionData.name;
    option.selected = optionData.id === 0;
    select.appendChild(option);
  }
}

/**
 * 技入力要素に保存されたID、威力、分類、名前を読み取る
 * @param {HTMLInputElement} input 技の選択値を持つ入力要素
 * @returns {{moveId: Number, power: Number, categoryId: Number, name: String}|null} 技情報、入力が不正な場合はnull
 */
function getMoveSelection(input) {
  const moveId = Number(input.dataset.moveId);
  const power = Number(input.dataset.movePower);
  const categoryId = Number(input.dataset.moveCategory);
  const name = input.dataset.moveName;
  if (
    !Number.isInteger(moveId) ||
    !Number.isFinite(power) ||
    !Number.isInteger(categoryId) ||
    typeof name !== 'string' ||
    name.length === 0
  ) {
    console.error(`Move selection data is invalid for ${input.id}`);
    return null;
  }
  return { moveId, power, categoryId, name };
}

/**
 * 技欄を追加し、現在の入力内容から選択・威力・急所の各UIを作成
 */
function addPokemonMove() {
  if (container.querySelectorAll('.pokemon-move-block').length >= 8) return;
  // 既存IDの最大値を使い、削除済みIDとの重複を避ける
  const existingMoveIds = Array.from(container.querySelectorAll('.pokemon-move')).map((element) =>
    Number(element.id.split('-').pop()),
  );
  const moveId = Math.max(...existingMoveIds, 0) + 1;
  const lastMoveElement = pokemonMoveElements[pokemonMoveElements.length - 1];
  const block = document.createElement('div');
  block.className = 'pokemon-move-block card p-2 position-relative';

  const header = document.createElement('div');
  header.className = 'd-flex flex-wrap align-items-center gap-3 mb-2 pe-4';

  const number = document.createElement('span');
  number.className = 'pokemon-move-number small';
  const naturePowerLabel = document.createElement('span');
  naturePowerLabel.className = 'pokemon-move-nature-power small text-warning-emphasis';
  naturePowerLabel.hidden = true;

  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'btn-close position-absolute';
  removeButton.style = 'top: .6rem; right: .6rem; width: .5rem; height: .5rem;';
  removeButton.dataset.removeMove = '';
  removeButton.setAttribute('aria-label', window.translate.dungeonCalc.moveRemoved);
  // removeButton.innerHTML = '<i class="bi bi-x"></i>';
  header.append(number, naturePowerLabel);

  const row = document.createElement('div');
  row.className = 'd-flex flex-row gap-2';

  const selectorButton = document.createElement('button');
  selectorButton.type = 'button';
  selectorButton.className = 'form-select flex-grow-1 text-start text-truncate';
  selectorButton.dataset.moveSelectorOpen = '';
  selectorButton.dataset.isDamageCalc = container.dataset.isDamageCalc === 'true' ? 'true' : 'false';
  selectorButton.dataset.moveInput = `pokemon-move-${moveId}`;
  selectorButton.setAttribute('aria-haspopup', 'dialog');
  selectorButton.setAttribute('aria-controls', 'move-selector-modal');

  const input = document.createElement('input');
  input.type = 'hidden';
  input.className = 'pokemon-move';
  input.id = `pokemon-move-${moveId}`;
  // 新しい技欄には直前の技を引き継ぎ、最初の欄には通常攻撃を設定する
  input.value = lastMoveElement?.value || 'move-355';
  if (!window.moveSelector.setValue({ input, button: selectorButton, value: input.value })) return;

  const boostGroup = document.createElement('div');
  boostGroup.className = 'input-group w-auto flex-shrink-0';

  const boostLabel = document.createElement('span');
  boostLabel.className = 'input-group-text';
  boostLabel.textContent = '+';

  const boostInput = document.createElement('input');
  boostInput.type = 'number';
  boostInput.className = 'pokemon-ginseng form-control';
  boostInput.id = `pokemon-ginseng-${moveId}`;
  boostInput.value = lastMoveElement?.closest('.pokemon-move-block')?.querySelector('.pokemon-ginseng')?.value || '0';
  boostInput.min = '0';
  boostInput.max = '127';
  boostInput.style.width = '4rem';
  boostInput.style.flex = '0 0 4rem';

  const criticalSwitch = document.createElement('div');
  criticalSwitch.className = 'form-check form-switch m-0';

  const criticalInput = document.createElement('input');
  criticalInput.type = 'checkbox';
  criticalInput.className = 'form-check-input pokemon-move-critical';
  criticalInput.setAttribute('role', 'switch');
  criticalInput.id = `pokemon-move-critical-${moveId}`;

  const criticalLabel = document.createElement('label');
  criticalLabel.className = 'form-check-label';
  criticalLabel.htmlFor = criticalInput.id;
  criticalLabel.textContent = window.translate.dungeonCalc.criticalHit;
  criticalSwitch.append(criticalInput, criticalLabel);

  const abilityEffects = document.createElement('div');
  abilityEffects.className = 'pokemon-move-ability-effects d-flex flex-wrap gap-3';
  const moveEffects = document.createElement('div');
  moveEffects.className = 'd-flex flex-wrap gap-3 mt-2';
  const specialEffects = document.createElement('div');
  specialEffects.className = 'pokemon-move-special-effects d-flex flex-wrap gap-3';
  moveEffects.append(criticalSwitch, abilityEffects, specialEffects);

  boostGroup.append(boostLabel, boostInput);
  row.append(selectorButton, input, boostGroup);
  const ppWrapper = document.createElement('div');
  ppWrapper.className = 'pokemon-move-pp-wrapper mt-2';
  const ppGroup = document.createElement('div');
  ppGroup.className = 'input-group';
  const ppLabel = document.createElement('label');
  ppLabel.className = 'input-group-text';
  ppLabel.htmlFor = `pokemon-move-pp-${moveId}`;
  ppLabel.textContent = 'PP';
  const ppInput = document.createElement('input');
  ppInput.type = 'number';
  ppInput.className = 'form-control pokemon-move-pp';
  ppInput.id = ppLabel.htmlFor;
  ppInput.min = '0';
  const kirifudaMaxPp = Number(jsonData.get('move')?.[0x1c9]?.PP ?? 0);
  ppInput.max = String(kirifudaMaxPp);
  ppInput.value = String(kirifudaMaxPp);
  ppGroup.append(ppLabel, ppInput);
  ppWrapper.append(ppGroup);
  block.append(header, removeButton, row, ppWrapper, moveEffects);
  container.querySelector('#pokemon-move-list').appendChild(block);

  // 追加した入力欄を計算対象に含め、欄番号と結果を更新する
  pokemonMoveElements = container.querySelectorAll('.pokemon-move');
  updateMoveAbilityToggles();
  updateMoveSpecialToggles();
  updateMoveRemoveButtons();
  renderDungeonPokemon();
}

/**
 * 技欄が複数ある場合にのみ削除ボタンを表示
 */
function updateMoveRemoveButtons() {
  const moveBlocks = container.querySelectorAll('#pokemon-move-list > .pokemon-move-block');
  container.querySelector('#add-pokemon-move').hidden = moveBlocks.length >= 8;
  for (const [index, block] of moveBlocks.entries()) {
    const number = block.querySelector('.pokemon-move-number');
    const removeButton = block.querySelector('[data-remove-move]');
    if (number) number.textContent = `${window.translate.dungeonCalc.moveNumber} ${index + 1}`;
    if (removeButton) removeButton.hidden = moveBlocks.length < 2;
  }
}

/**
 * 技欄を削除し、選択肢と結果を更新
 * @param {MouseEvent} event 技欄クリックイベント
 */
function removePokemonMove(event) {
  const removeButton = event.target instanceof Element ? event.target.closest('[data-remove-move]') : null;
  if (!removeButton) return;

  const block = removeButton.closest('.pokemon-move-block');
  const input = block?.querySelector('.pokemon-move');
  if (!block || !input || container.querySelectorAll('.pokemon-move').length <= 1) return;

  block.remove();
  pokemonMoveElements = container.querySelectorAll('.pokemon-move');
  updateMoveRemoveButtons();
  renderDungeonPokemon();
}

/**
 * 技またはカテキン補正の変更を計算に反映
 */
function updateMoveList() {
  updateMoveSpecialToggles();
  renderDungeonPokemon();
}

/**
 * 技ごとの状態切替を表示
 */
function updateMoveSpecialToggles() {
  const moveToggleDefinitions = {
    0x195: [
      ['pokemon-move-power-pitcher', formatRemoveTagString(getMessageName(
        Number(window.PARAMS.MESSAGE_IQ_SKILL_NAME_INDEX),
        0x2f,
      ))],
    ],
    0x1db: [['pokemon-move-slow', window.translate.dungeonCalc.slow]],
    0x20: [['pokemon-move-diving', window.translate.dungeonCalc.diving]],
    0xdb: [['pokemon-move-diving', window.translate.dungeonCalc.diving]],
    0x39: [['pokemon-move-flying', window.translate.dungeonCalc.flying]],
    0xa2: [['pokemon-move-flying', window.translate.dungeonCalc.flying]],
    0x128: [['pokemon-move-digging', window.translate.dungeonCalc.digging]],
    0x76: [['pokemon-move-digging', window.translate.dungeonCalc.digging]],
    0x4e: [['pokemon-move-paralysis', window.translate.dungeonCalc.paralysis]],
    0x213: [['pokemon-move-sleep', window.translate.dungeonCalc.sleep]],
  };

  for (const block of container.querySelectorAll('.pokemon-move-block')) {
    const effects = block.querySelector('.pokemon-move-special-effects');
    const input = block.querySelector('.pokemon-move');
    if (!effects || !input) continue;
    const selectedMove = getMoveSelection(input);
    block.querySelector('.pokemon-move-pp-wrapper').hidden = selectedMove?.moveId !== 0x1c9;
    const definitions = selectedMove ? moveToggleDefinitions[selectedMove.moveId] : null;
    const checkedStates = new Map(
      Array.from(effects.querySelectorAll('.form-check-input'), (toggle) => [toggle.className, toggle.checked]),
    );
    effects.replaceChildren();
    effects.hidden = !definitions;
    if (!definitions) continue;

    for (const [className, labelText] of definitions) {
      const id = `${className}-${input.id.split('-').pop()}`;
      const toggle = createAbilityToggle(id, labelText);
      toggle.input.classList.add(className);
      toggle.input.checked = checkedStates.get(`form-check-input ${className}`) ?? false;
      effects.append(toggle.wrapper);
    }
  }
}

/**
 * 有効な力持ち系特性を各技ブロックにトグルとして表示
 */
function updateMoveAbilityToggles() {
  const abilities = [1, 2].map((slot) => Number(container.querySelector(`#attacker-ability-${slot}`).value));
  const abilityId = abilities.find((id) => id === abilityIds.hugePower || id === abilityIds.purePower);

  for (const block of container.querySelectorAll('.pokemon-move-block')) {
    const effects = block.querySelector('.pokemon-move-ability-effects');
    if (!effects) continue;
    effects.replaceChildren();
    if (abilityId === undefined) continue;

    const checked =
      Number(effects.dataset.abilityId) === abilityId
        ? Boolean(effects.querySelector('.pokemon-move-huge-pure-power')?.checked)
        : false;
    const toggle = createAbilityToggle(
      `pokemon-move-huge-pure-power-${block.querySelector('.pokemon-move').id.split('-').pop()}`,
      formatRemoveTagString(getMessageName(Number(window.PARAMS.MESSAGE_ABILITY_NAME_INDEX), abilityId)),
    );
    toggle.input.classList.add('pokemon-move-huge-pure-power');
    toggle.input.checked = checked;
    effects.dataset.abilityId = String(abilityId);
    effects.append(toggle.wrapper);
  }
}

/**
 * ID付きの特性効果スイッチを作成
 * @param {string} id 入力ID
 * @param {string} labelText 表示名
 * @returns {{wrapper: HTMLDivElement, input: HTMLInputElement}} トグル要素
 */
function createAbilityToggle(id, labelText) {
  const wrapper = document.createElement('div');
  wrapper.className = 'form-check form-switch';

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'form-check-input';
  input.id = id;
  input.setAttribute('role', 'switch');

  const label = document.createElement('label');
  label.className = 'form-check-label';
  label.htmlFor = id;
  label.textContent = labelText;

  wrapper.append(input, label);
  return { wrapper, input };
}

/**
 * バージョンに存在するダンジョン選択をセット
 * @param {Number} preferredId 優先して選択するダンジョンID
 * @returns 選択肢をセットしたか
 */
function setDungeonChoices(preferredId = 1) {
  if (!DungeonData) {
    console.error('DungeonData not found');
    return false;
  }

  const versionElement = container.querySelector('#dungeon-version');
  const dungeonElement = container.querySelector('#dungeon-dungeon');
  const version = versionElement.value;

  // 現在のバージョンにフロアデータがあるダンジョンだけを候補にする
  const dungeons = DungeonData.slice(0, 192).filter(
    (dungeon) => Number(dungeon.Id) !== 0xbe && dungeonHasFloorData(dungeon, version),
  );
  const dungeonButton = container.querySelector('#dungeon-selector-button');
  const selectedDungeon =
    dungeons.find((dungeon) => Number(dungeon.Id) === Number(preferredId)) ||
    dungeons.find((dungeon) => Number(dungeon.Id) === 1) ||
    dungeons[0];
  dungeonButton.dataset.allowedIds = JSON.stringify(dungeons.map((dungeon) => Number(dungeon.Id)));
  if (!selectedDungeon) {
    dungeonElement.value = '';
    dungeonButton.textContent = '';
    setFloorChoices();
    return false;
  }
  // セレクターに許可IDと選択中のダンジョンを反映する
  if (
    !window.dungeonSelector.setValue({
      input: dungeonElement,
      button: dungeonButton,
      value: Number(selectedDungeon.Id),
    })
  ) {
    return false;
  }
  setFloorChoices();
  return true;
}

/**
 * バージョン変更時のダンジョンとフロアを更新
 */
function changeDungeonVersion() {
  const dungeonElement = container.querySelector('#dungeon-dungeon');
  const selectedId = Number(dungeonElement.value);
  const version = container.querySelector('#dungeon-version').value;

  // 選択中のダンジョンが新バージョンに存在しなければID 1へ戻す
  const dungeon = DungeonData.find((item) => Number(item.Id) == selectedId);
  const preferredId = dungeon && dungeonHasFloorData(dungeon, version) ? selectedId : 1;

  setDungeonChoices(preferredId);
}

/**
 * ダンジョン変更時にフロア選択肢を更新
 */
function changeDungeon() {
  setFloorChoices();
}

/**
 * フロア変更時に出現ポケモンを更新
 */
function changeDungeonFloor() {
  updateFloorNavigation();
  renderDungeonPokemon();
}

/**
 * フロアを指定方向へ切り替え
 * @param {Number} direction 切り替える方向
 */
function changeDungeonFloorBy(direction) {
  const floorElement = container.querySelector('#dungeon-floor');
  const nextIndex = floorElement.selectedIndex + direction;
  if (nextIndex < 0 || nextIndex >= floorElement.options.length) return;

  floorElement.selectedIndex = nextIndex;
  changeDungeonFloor();
}

/**
 * 選択中のダンジョンにフロア選択肢をセット
 * @returns フロアをセットしたか
 */
function setFloorChoices() {
  const dungeonElement = container.querySelector('#dungeon-dungeon');
  const floorElement = container.querySelector('#dungeon-floor');
  const dungeon = DungeonData.find((item) => Number(item.Id) == Number(dungeonElement.value));
  if (!dungeon) {
    floorElement.innerHTML = '';
    updateFloorNavigation();
    renderDungeonPokemon();
    return false;
  }

  const stairs = dungeon.FlagStairs ? '' : 'B';
  let options = '';
  // 画面のフロア番号をフロアデータの配列インデックスへ変換する
  for (let i = 0; i < dungeon.FloorCount; i++) {
    const floorNumber = i + 1;
    const dataIndex = dungeon.FloorPrev + floorNumber;
    options += `<option value="${dataIndex}" ${floorNumber == 1 ? 'selected' : ''}>${stairs}${floorNumber}F</option>`;
  }
  floorElement.innerHTML = options;
  updateFloorNavigation();

  renderDungeonPokemon();
  return true;
}

/**
 * 選択中のフロアに応じて前後ボタンの有効状態を更新
 */
function updateFloorNavigation() {
  const floorElement = container.querySelector('#dungeon-floor');
  const previousButton = container.querySelector('#dungeon-previous-floor');
  const nextButton = container.querySelector('#dungeon-next-floor');
  previousButton.disabled = !floorElement.value || floorElement.selectedIndex <= 0;
  nextButton.disabled = !floorElement.value || floorElement.selectedIndex >= floorElement.options.length - 1;
}

/**
 * ダンジョンに選択バージョンのフロアデータが存在するか判定
 * @param {Object} dungeon ダンジョンデータ
 * @param {String} version バージョンキー
 * @returns フロアデータが存在するか
 */
function dungeonHasFloorData(dungeon, version) {
  const floorInfo = FloorDataByVersion[version];
  const floorTable = FloorTableByVersion[version];
  const mappaIndex = Number(dungeon.MappaIndex);
  if (!Array.isArray(floorInfo) || !floorInfo[mappaIndex] || !floorTable) return false;

  const floorStart = Number(dungeon.FloorPrev) + 1;
  const floorEnd = floorStart + Number(dungeon.FloorCount);
  if (floorStart < 1 || floorEnd > floorInfo[mappaIndex].length) return false;

  // いずれかのフロアに敵データがあればダンジョンを選択可能にする
  for (let i = floorStart; i < floorEnd; i++) {
    const floor = floorInfo[mappaIndex][i];
    const fixedFloorId = Number(floor?.FixedFloorId);
    if (
      fixedFloorId > 0 &&
      !isEnemySpawnableFixedFloor(fixedFloorId) &&
      FixedData?.fixed_floors?.some((fixedFloor) => Number(fixedFloor.Id) === fixedFloorId)
    ) {
      return true;
    }

    const enemyIndex = Number(floor?.IndexGroup?.SpawnEnemy);
    if (floor && Number.isInteger(enemyIndex) && floorTable.Enemies?.[enemyIndex]?.Data) return true;
  }
  return false;
}

/**
 * 固定フロアで敵がスポーン可能か判定
 * @param {Number} fixedFloorId 固定フロアID
 * @returns 敵がスポーン可能か
 */
function isEnemySpawnableFixedFloor(fixedFloorId) {
  return (
    fixedFloorId == 0 ||
    (0xaa <= fixedFloorId && fixedFloorId <= 0xc5) ||
    (0xdc <= fixedFloorId && fixedFloorId <= 0xe5)
  );
}

/**
 * 選択中のフロアに出現するポケモンを描画
 * @returns 描画したか
 */
function renderDungeonPokemon() {
  const listElement = container.querySelector('#dungeon-pokemon-list');
  const dungeonElement = container.querySelector('#dungeon-dungeon');
  const floorElement = container.querySelector('#dungeon-floor');
  const dungeon = DungeonData.find((item) => Number(item.Id) == Number(dungeonElement.value));
  if (!dungeon || !floorElement.value) {
    updateNaturePower(null);
    listElement.innerHTML = '';
    return false;
  }

  const version = container.querySelector('#dungeon-version').value;
  const floorInfo = FloorDataByVersion[version];
  const floorTable = FloorTableByVersion[version];
  const floorIndex = Number(floorElement.value);
  const floor = floorInfo?.[Number(dungeon.MappaIndex)]?.[floorIndex];
  updateNaturePower(floor);
  const floorNumber = floorIndex - Number(dungeon.FloorPrev);

  if (!floor) {
    listElement.innerHTML = `<div class="text-body-secondary">${escapeHtml(window.translate.dungeonCalc.noFloorEnemyTable)}</div>`;
    return false;
  }

  const fixedFloorId = Number(floor.FixedFloorId);
  const hasCustomFixedFloor = fixedFloorId > 0 && !isEnemySpawnableFixedFloor(fixedFloorId);
  let dataset;
  if (hasCustomFixedFloor) {
    // 固定フロアでは配置アクションから敵を取り出す
    dataset = getFixedFloorEnemies(fixedFloorId);
  } else {
    // 通常フロアでは敵出現テーブルからIDとレベルを取り出す
    const enemyIndex = Number(floor.IndexGroup?.SpawnEnemy);
    const enemies = floorTable?.Enemies?.[enemyIndex]?.Data;
    if (!Array.isArray(enemies)) {
      listElement.innerHTML = `<div class="text-body-secondary">${escapeHtml(window.translate.dungeonCalc.noPokemon)}</div>`;
      return false;
    }

    dataset = enemies.map((enemy) => ({
      id: Number(enemy.PokemonId),
      level: Number(enemy.Level),
      status: null,
    }));
  }

  if (!dataset.length) {
    listElement.innerHTML = `<div class="text-body-secondary">${escapeHtml(window.translate.dungeonCalc.noPokemon)}</div>`;
    return false;
  }

  // 出現対象外を除き、ポケモンID順で並べてカードを描画する
  const noKecleonShop = Number(floor.ChanceKecleonShop) === 0;
  dataset = dataset
    .filter((enemy) => {
      const pokemonId = enemy.id;
      const baseId = pokemonId % 600;
      return pokemonId != 553 && pokemonId != 0 && (!noKecleonShop || baseId != 383);
    })
    .sort((a, b) => {
      if (a.id === 383) return 1;
      if (b.id === 383) return -1;
      return a.id - b.id;
    });

  const enemyIQ = Number(floor.EnemyIQ ?? 0);
  listElement.innerHTML = dataset
    .map((enemy) => createPokemonCard(enemy.id, enemy.level, version, enemyIQ, floorNumber, enemy.status))
    .join('');
  for (const placeholder of listElement.querySelectorAll('.pokemon-sprite-text-placeholder')) {
    try {
      const pokemonId = Number(placeholder.dataset.pokemonId);
      const spriteText = new PokemonSprite(pokemonId).createElement(placeholder.textContent);
      placeholder.replaceWith(spriteText);
      const typeSpriteList = spriteText.parentElement.querySelector('.dungeon-calc-type-list');
      if (!typeSpriteList) throw new Error(`Pokemon type sprite list not found for ID ${pokemonId}`);
      const pokemon = PokemonData[pokemonId % 600];
      if (!pokemon) throw new Error(`Pokemon data not found for ID ${pokemonId}`);
      for (const typeId of [pokemon.Type1, pokemon.Type2].map(Number).filter((id) => id > 0)) {
        const typeSprite = document.createElement('img');
        typeSprite.className = 'dungeon-calc-type-sprite';
        typeSprite.src = new TypeSprite(typeId).getUrl();
        typeSprite.alt = '';
        typeSprite.setAttribute('aria-hidden', 'true');
        typeSpriteList.append(typeSprite);
      }
    } catch (error) {
      console.error('Failed to create dungeon Pokemon type sprite', error);
    }
  }
  return true;
}

/**
 * フロアのタイルセットからしぜんのちからの発動技を取得して表示する。
 * @param {Object|null} floor 選択中のフロア
 */
function updateNaturePower(floor) {
  const tileId = floor?.TileSet;
  const variant = tileId == null ? null : TilesetData?.[Number(tileId)]?.naturePowerVariant;
  const moveId = variant == null ? null : naturePowerTable[Number(variant)];
  naturePowerMoveId = Number.isInteger(moveId) && jsonData.get('move')?.[moveId] ? moveId : null;

  for (const block of container.querySelectorAll('.pokemon-move-block')) {
    const label = block.querySelector('.pokemon-move-nature-power');
    const input = block.querySelector('.pokemon-move');
    const selected = input && getMoveSelection(input);
    const show = selected?.moveId === 0x77 && naturePowerMoveId !== null;
    label.hidden = !show;
    label.textContent = show
      ? '(' + formatRemoveTagString(getMessageName(Number(window.PARAMS.MESSAGE_MOVE_NAME_INDEX), naturePowerMoveId)) + ')'
      : '';
  }
}

/**
 * 固定フロアの敵エンティティからポケモンとステータスを取得
 * @param {Number} fixedFloorId 固定フロアID
 * @returns 敵ポケモンとステータスの一覧
 */
function getFixedFloorEnemies(fixedFloorId) {
  const fixedFloor = FixedData?.fixed_floors?.find((item) => Number(item.Id) === fixedFloorId);
  const entity = FixedData?.entity;
  if (!fixedFloor || !Array.isArray(fixedFloor.actions) || !entity) {
    console.error(`Fixed floor data not found for ID ${fixedFloorId}`);
    return [];
  }

  const entitySpawnTable = entity.entity_spawn_table;
  const monsterSpawnList = entity.monster_spawn_list;
  const monsterStatsTable = entity.monster_spawn_stats_table;
  if (!Array.isArray(entitySpawnTable) || !Array.isArray(monsterSpawnList) || !Array.isArray(monsterStatsTable)) {
    console.error(`Fixed floor entity data is invalid for ID ${fixedFloorId}`);
    return [];
  }

  const enemies = new Map();
  // 同じエンティティルールの敵は1体として扱う
  for (const action of fixedFloor.actions) {
    if (action.entity_rule_id === undefined || action.entity_rule_id === null) continue;
    const entityRuleId = Number(action.entity_rule_id);
    if (enemies.has(entityRuleId)) continue;

    const spawn = entitySpawnTable[entityRuleId];
    const monster = monsterSpawnList[Number(spawn?.monster_id)];
    const stats = monsterStatsTable[Number(monster?.stats_entry)];
    if (!spawn || !monster || !stats) {
      console.error(`Fixed floor entity rule not found: ${entityRuleId}`);
      continue;
    }

    const pokemonId = Number(monster.md_idx);
    if (!pokemonId) continue;
    enemies.set(entityRuleId, {
      id: pokemonId,
      level: Number(stats.level),
      status: {
        H: Number(stats.H),
        A: Number(stats.A),
        B: Number(stats.B),
        C: Number(stats.C),
        D: Number(stats.D),
      },
    });
  }

  return Array.from(enemies.values());
}

/**
 * 出現ポケモン1体分のカードHTMLを作成
 * @param {Number} pokemonId ポケモンID
 * @param {Number} level レベル
 * @param {String} version バージョンキー
 * @param {Number} enemyIQ フロアに設定された敵のかしこさ値
 * @param {Number} floorNumber ダンジョン内のフロア番号
 * @param {Object|null} fixedStatus 固定フロアの敵ステータス
 * @returns ポケモンカードHTML
 */
function createPokemonCard(pokemonId, level, version, enemyIQ, floorNumber, fixedStatus = null) {
  // 敵とプレイヤーの計算用データを用意する
  const defender = createMonster(pokemonId, level, floorNumber, fixedStatus);
  applyEnemyIqSkills(defender, pokemonId, enemyIQ);
  const attacker = createPlayer();
  const gender = getGenderDisplay(pokemonId, floorNumber);
  const statusValueSpace = document.documentElement.lang === 'ja' ? '' : ' ';
  const hpText = defender.iq_skill[56]
    ? `<span class="text-primary-emphasis">HP${statusValueSpace}${defender.hp_max}</span>`
    : `HP${statusValueSpace}${defender.hp_max}`;
  const statusText = [
    `${escapeHtml(window.translate.dungeonCalc.statusAttack)}${statusValueSpace}${defender.atk}`,
    `${escapeHtml(window.translate.dungeonCalc.statusDefense)}${statusValueSpace}${defender.def}`,
    `${escapeHtml(window.translate.dungeonCalc.statusSpecialAttack)}${statusValueSpace}${defender.sp_atk}`,
    `${escapeHtml(window.translate.dungeonCalc.statusSpecialDefense)}${statusValueSpace}${defender.sp_def}`,
  ]
    .map((value, index, values) => `<span class="text-nowrap">${value}${index < values.length - 1 ? ' -' : ''}</span>`)
    .join(' ');
  const iqText = `${escapeHtml(window.translate.dungeonCalc.iq)} ${enemyIQ}`;
  const attackDetails = [];
  const knockoutDetails = [];
  let damageTotals = new Map([[0, 1]]);
  let calculatedMoves = 0;
  let usedSkill = false;
  let totalMinDamage = 0;
  let totalMaxDamage = 0;
  let priorSuccessiveHits = 0;
  let previousSuccessiveMove = false;
  let chargeNext = false;
  let waterSport = false;
  let mudSport = false;
  let gravity = false;
  for (const element of pokemonMoveElements) {
    if (!element.value) continue;
    const selectedMove = getMoveSelection(element);
    if (!selectedMove) {
      continue;
    }
    const move = new Move();
    move.id = selectedMove.moveId === 0x77 ? naturePowerMoveId : selectedMove.moveId;
    if (move.id === null) continue;
    move.ginseng = Number(container.querySelector(`#pokemon-ginseng-${element.id.split('-').pop()}`)?.value || 0);
    const ppInput = element.closest('.pokemon-move-block')?.querySelector('.pokemon-move-pp');
    move.pp = Math.max(0, Math.min(Number(ppInput?.max ?? 0), Math.trunc(Number(ppInput?.value) || 0)));
    move.timeDarkness = version !== 's';
    const isSuccessiveMove = move.id === 0x2 || move.id === 0x69;
    if (isSuccessiveMove) {
      priorSuccessiveHits = previousSuccessiveMove ? priorSuccessiveHits + 1 : 1;
      previousSuccessiveMove = true;
    } else {
      priorSuccessiveHits = 0;
      previousSuccessiveMove = false;
    }
    move.priorSuccessiveHits = priorSuccessiveHits;

    const dungeon = new DungeonState();
    dungeon.region_jp = container.querySelector('#dungeon-region-jp').checked;
    dungeon.weather = Number(container.querySelector('#dungeon-weather').value);
    dungeon.rng.criticalHit = Boolean(
      element.closest('.pokemon-move-block')?.querySelector('.pokemon-move-critical')?.checked,
    );
    dungeon.rng.hugePurePower = Boolean(
      element.closest('.pokemon-move-block')?.querySelector('.pokemon-move-huge-pure-power')?.checked,
    );
    const block = element.closest('.pokemon-move-block');
    if (move.id === 0x133) waterSport = true;
    if (move.id === 0xd4) mudSport = true;
    if (move.id === 0x1de) gravity = true;
    dungeon.water_sport = waterSport;
    dungeon.mud_sport = mudSport;
    dungeon.gravity = gravity;
    const calledMove = selectedMove.moveId === 0x77 ? jsonData.get('move')?.[move.id] : null;
    const power = calledMove?.Power ?? selectedMove.power;
    const categoryId = calledMove?.Category ?? selectedMove.categoryId;
    const moveAttacker = attacker.clone();
    if (block?.querySelector('.pokemon-move-power-pitcher')?.checked) {
      moveAttacker.iq_skill = [...attacker.iq_skill];
      moveAttacker.iq_skill[0x2f] = true;
    }
    moveAttacker.statuses.speed = block?.querySelector('.pokemon-move-slow')?.checked ? 0 : 1;
    moveAttacker.statuses.charge = chargeNext;
    if (selectedMove.moveId === 0x30) moveAttacker.iq = 999;
    if (selectedMove.moveId === 0x148) moveAttacker.iq = 1;
    const moveDefender = defender.clone();
    if (block?.querySelector('.pokemon-move-diving')?.checked) moveDefender.statuses.diving = true;
    if (block?.querySelector('.pokemon-move-flying')?.checked) moveDefender.statuses.flying = true;
    if (block?.querySelector('.pokemon-move-digging')?.checked) moveDefender.statuses.digging = true;
    if (block?.querySelector('.pokemon-move-paralysis')?.checked) moveDefender.statuses.paralysis = true;
    if (block?.querySelector('.pokemon-move-sleep')?.checked || move.id === 0x14b) {
      moveDefender.statuses.sleep = true;
    }
    const hpDependent = [0x1d5, 0x1e8, 0x1da, 0x1f9].includes(move.id);
    const resultsByHp = new Map();
    let result = null;
    const sequence = advanceDamageSequence(damageTotals, defender.hp_max, (hp) => {
      const key = hpDependent ? hp : -1;
      if (!resultsByHp.has(key)) {
        moveDefender.hp = hp;
        const calculated = RunCalcDamage(dungeon, moveAttacker, moveDefender, move, power);
        if (!calculated) return [];
        if (!result) result = calculated;
        resultsByHp.set(key, [...calculated.damages].map((damage) => Math.max(0, Number(damage))));
      }
      return resultsByHp.get(key);
    });
    chargeNext = move.id === 0x80;
    if (!result) continue;
    damageTotals = sequence.totals;
    calculatedMoves++;
    if (!isRegularAttackOrProjectile(move.id)) usedSkill = true;

    // 選択技ごとのダメージ範囲を合計し、HPバー用の値を作る
    const minDamage = sequence.minDamage;
    const maxDamage = sequence.maxDamage;
    const minPercent = defender.hp_max ? (minDamage / defender.hp_max) * 100 : 0;
    const maxPercent = defender.hp_max ? (maxDamage / defender.hp_max) * 100 : 0;
    totalMinDamage = Math.min(...damageTotals.keys());
    totalMaxDamage = Math.max(...damageTotals.keys());
    const moveName = selectedMove.name;
    const categoryName =
      categoryId === 0 ? window.translate.dungeonCalc.attack : window.translate.dungeonCalc.specialAttack;
    const defenseName =
      categoryId === 0
        ? window.translate.dungeonCalc.defense
        : window.translate.dungeonCalc.specialDefense;
    const calc = result.details.calc;
    const borderClass = attackDetails.length > 0 ? 'border-top pt-2' : '';
    const criticalText = result.details.criticalHit
      ? window.translate.dungeonCalc.criticalHit
      : `${window.translate.dungeonCalc.critical} ${result.critChance}%`;
    attackDetails.push(`
      <div class="${borderClass}">
        <div class="d-flex align-items-baseline flex-wrap gap-1">
          <span class="fw-bold">${escapeHtml(moveName)}${move.ginseng > 0 ? `+${move.ginseng}` : ''}</span>
          <span>${minDamage} ～ ${maxDamage}</span>
          <span>(${minPercent.toFixed(1)}% ～ ${maxPercent.toFixed(1)}%)</span>
        </div>
        <div class="small text-body-secondary">
          ${categoryName}${calc.offenseCalc} / ${defenseName}${calc.defenseCalc}
          ・${escapeHtml(getTypeMatchupName(result.details.typeMatchup?.id))}
          ・${escapeHtml(window.translate.dungeonCalc.accuracy)} ${result.hitChance}%
          ・${escapeHtml(criticalText)}
        </div>
      </div>`);
  }

  if (calculatedMoves) {
    const knockout = calculateKnockoutEstimateFromOutcomes(Array.from(damageTotals), defender.hp_max);
    const knockoutTranslations = window.translate.dungeonCalc;
    let knockoutText;
    if (knockout.type === 'none') {
      knockoutText = knockoutTranslations.noDamage;
    } else if (knockout.type === 'unknown') {
      knockoutText = knockoutTranslations.uncountableHits;
    } else if (knockout.type === 'guaranteed') {
      knockoutText = knockoutTranslations.guaranteedHits.replace('{count}', knockout.hits);
    } else {
      knockoutText = knockoutTranslations.randomHits
        .replace('{count}', knockout.hits)
        .replace('{chance}', (knockout.chance * 100).toFixed(2));
    }
    const knockoutClass = knockout.type === 'none' || knockout.type === 'unknown' ? 'text-secondary' : '';
    const linkedMoves = container.querySelector('#attacker-linked-moves').checked;
    const moveBonus = usedSkill ? (linkedMoves ? 1.5 : 1) : 0.5;
    const experience = Pokemon.create(pokemonId).getMonsterExp(
      level, moveBonus, false, attacker.heldItem === 67, attacker.heldItem === 66,
    );
    const experienceText = knockoutTranslations.experience.replace('{exp}', experience);
    knockoutDetails.push(`
      <span class="small ${knockoutClass}">${escapeHtml(knockoutText)}</span>
      <span class="small">${escapeHtml(experienceText)}</span>`);
  }

  const maxRemaining = Math.max(0, defender.hp_max - totalMaxDamage);
  const minRemaining = Math.max(0, defender.hp_max - totalMinDamage);
  const maxRemainingPercent = defender.hp_max ? (maxRemaining / defender.hp_max) * 100 : 0;
  const minRemainingPercent = defender.hp_max ? (minRemaining / defender.hp_max) * 100 : 0;
  // 最大・最小ダメージ後の残りHPを重ねて表示する
  const hpColor = getHpColor(maxRemaining, defender.hp_max);
  const progress = createProgressBar(maxRemainingPercent, minRemainingPercent, hpColor);
  const totalMinPercent = defender.hp_max ? (totalMinDamage / defender.hp_max) * 100 : 0;
  const totalMaxPercent = defender.hp_max ? (totalMaxDamage / defender.hp_max) * 100 : 0;

  return `
    <details class="card">
      <summary class="card-body py-2" style="cursor: pointer">
        <div class="d-flex align-items-center gap-2">
          <div class="flex-grow-1">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="pokemon-sprite-text-placeholder" data-pokemon-id="${pokemonId}">${escapeHtml(messageUtils.getPokemonName(pokemonId, true))}</span>
              <span class="d-flex align-items-center gap-1 dungeon-calc-type-list"></span>
              <span class="small text-body-secondary">${escapeHtml(window.translate.dungeonCalc.level)}${level}</span>
              <span class="small ${gender.className}" aria-label="${escapeHtml(gender.name)}">${escapeHtml(gender.label)}</span>
            </div>
            <div class="small mb-1">${hpText} - ${statusText}</div>
            <div class="d-flex flex-wrap align-items-center gap-2 small mb-1">
              <span>${iqText}</span>
              ${getEnemyIqSkillBadges(defender)}
            </div>
            <div class="mb-2">
              <span>${totalMinDamage} ～ ${totalMaxDamage}</span>
              <span>(${totalMinPercent.toFixed(1)}% ～ ${totalMaxPercent.toFixed(1)}%)</span>
            </div>
            ${progress}
            ${knockoutDetails.length ? `<div class="d-flex flex-wrap gap-2 mt-1">${knockoutDetails.join('')}</div>` : ''}
          </div>
          <i class="bi bi-chevron-down dungeon-calc-toggle ms-auto flex-shrink-0" aria-hidden="true"></i>
        </div>
      </summary>
      <div class="card-body border-top py-2 d-flex flex-column gap-2" style="background-color: var(--bs-tertiary-bg)">
        ${attackDetails.length ? attackDetails.join('') : `<div class="text-body-secondary">${escapeHtml(window.translate.dungeonCalc.selectMove)}</div>`}
      </div>
    </details>`;
}

/**
 * 相性IDを現在の言語で表示する名前に変換
 * @param {Number} matchupId ダメージ計算結果の相性ID
 * @returns {String} 相性名、対応するIDがない場合は空文字
 */
function getTypeMatchupName(matchupId) {
  const keys = ['immune', 'notVeryEffective', 'neutral', 'superEffective'];
  const key = keys[Number(matchupId)];
  return key ? window.translate.dungeonCalc.matchup[key] : '';
}

/**
 * 習得済みの敵かしこさを指定された色の順に表示する。
 * iq_skill はポケモンのかしこさグループとフロアIQから設定される。
 * @param {Monster} monster 敵モンスター
 * @returns {string} バッジのHTML
 */
function getEnemyIqSkillBadges(monster) {
  const groups = [
    ['danger', [1, 34, 36, 40, 43, 29, 49]],
    ['primary', [5, 35, 32, 39, 56]],
    ['secondary', [17, 18, 59]],
  ];
  const nameIndex = Number(window.PARAMS.MESSAGE_IQ_SKILL_NAME_INDEX);
  return groups.flatMap(([color, ids]) => ids
    .filter((id) => monster.iq_skill[id])
    .map((id) => {
      const name = formatRemoveTagString(getMessageName(nameIndex, id));
      return `<span class="badge text-bg-${color}">${escapeHtml(name)}</span>`;
    })).join('');
}

/**
 * 敵にフロアIQで習得可能なかしこさを設定
 * @param {Monster} monster 対象の敵
 * @param {Number} pokemonId ポケモンID
 * @param {Number} enemyIQ フロアに設定された敵のかしこさ値
 */
function applyEnemyIqSkills(monster, pokemonId, enemyIQ) {
  monster.iq = enemyIQ;
  const pokemon = PokemonData[pokemonId % 600];
  const group = IQGroupData?.[Number(pokemon?.IQGroup)];
  if (!Array.isArray(group)) {
    console.error(`IQ group data not found for Pokemon ID ${pokemonId}`);
    return;
  }

  // フロアの敵IQ以下で習得できる賢さスキルを有効にする
  for (const skillId of group) {
    const skill = IQSkillData?.[skillId];
    if (!skill) {
      console.error(`IQ skill data not found for ID ${skillId}`);
      continue;
    }
    if (Number(skill.IQValue) <= enemyIQ) {
      monster.iq_skill[skillId] = true;
    }
  }

  if (monster.iq_skill[56]) {
    // スキル56のHP補正を現在HPと最大HPに反映する
    monster.hp += 10;
    monster.hp_max += 10;
  }
}

/**
 * HTMLテキスト用に特殊文字をエスケープ
 * @param {String} value 表示文字列
 * @returns エスケープ済み文字列
 */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return entities[character];
  });
}

/**
 * プレイヤー側のモンスター構造体を作成
 * @returns モンスター構造体
 */
function createPlayer() {
  const pokemonId = Number(container.querySelector('#attacker-pokemon').value);
  const monster = createMonster(pokemonId, Number(container.querySelector('#attacker-level').value));
  monster.types = [1, 2].map((slot) => Number(container.querySelector(`#attacker-type-${slot}`).value));
  monster.abilities = [1, 2].map((slot) => Number(container.querySelector(`#attacker-ability-${slot}`).value));
  monster.heldItem = Number(container.querySelector('#attacker-item').value);
  monster.hidden_power_type = Number(container.querySelector('#attacker-hidden-power-type').value);
  monster.hidden_power_base_power = Number(container.querySelector('#attacker-hidden-power-power').value);
  monster.n_moves_out_of_pp = Number(container.querySelector('#attacker-moves-out-of-pp').value);
  monster.iq = 1;

  // 画面の能力値、ランク、半減ランクを計算用モンスターへ反映する
  const statusNames = ['atk', 'def', 'sp_atk', 'sp_def'];
  const statusKeys = ['atk', 'def', 'sp_atk', 'sp_def'];
  for (let i = 0; i < statusNames.length; i++) {
    monster[statusKeys[i]] = Number(
      container.querySelector(
        `.status-value-${statusNames[i] === 'sp_atk' ? 'spa' : statusNames[i] === 'sp_def' ? 'spd' : statusNames[i]}`,
      ).value,
    );
    const stage = container.querySelector(
      `.status-stage-${statusNames[i] === 'sp_atk' ? 'spa' : statusNames[i] === 'sp_def' ? 'spd' : statusNames[i]}`,
    );
    const half = container.querySelector(
      `.status-half-${statusNames[i] === 'sp_atk' ? 'spa' : statusNames[i] === 'sp_def' ? 'spd' : statusNames[i]}`,
    );
    monster[`stage_${statusKeys[i]}`] = Number(stage.value);
    monster[`half_${statusKeys[i]}`] = Number(half.value);
  }
  monster.is_leader = true;
  monster.is_member = true;
  // 根性の特性効果はプレイヤーをどく状態として扱う
  monster.statuses.poison =
    monster.abilities.includes(abilityIds.guts) && container.querySelector('#attacker-negative-status').checked;
  monster.statuses.burn = container.querySelector('#attacker-burn').checked;
  // 満腹状態を初期値として空腹時の固定1ダメージを避ける
  monster.belly = 100;
  monster.hp = container.querySelector('#attacker-low-hp').checked ? 0 : monster.hp_max;
  return monster;
}

/**
 * 選択中のポケモンのタイプと特性をセレクトへ反映
 */
function applyPlayerPokemonDetails() {
  const pokemonId = Number(container.querySelector('#attacker-pokemon').value) % 600;
  const pokemon = PokemonData[pokemonId];
  if (!pokemon) {
    console.error(`Pokemon data not found for ID ${pokemonId}`);
    return;
  }

  // 選択ポケモンのタイプと特性を各セレクターへ反映する
  updatePlayerPokemonSelector(pokemonId);
  for (const [slot, value] of [pokemon.Type1, pokemon.Type2].entries()) {
    container.querySelector(`#attacker-type-${slot + 1}`).value = String(value);
  }
  for (const [slot, value] of [pokemon.Ability1, pokemon.Ability2].entries()) {
    const input = container.querySelector(`#attacker-ability-${slot + 1}`);
    const button = container.querySelector(`#attacker-ability-selector-${slot + 1}`);
    window.messageSelector.setValue({ input, button, value: String(value) });
  }
  updateMoveAbilityToggles();
}

/**
 * 選択中のポケモン名の左にスプライトを表示
 * @param {Number} pokemonId ポケモンID
 */
function updatePlayerPokemonSelector(pokemonId) {
  const button = container.querySelector('#attacker-pokemon-selector');
  button.replaceChildren(new PokemonSprite(pokemonId).createElement(messageUtils.getPokemonName(pokemonId, true)));
}

/**
 * ポケモン変更時に選択表示とタイプ・特性を更新して再計算
 */
function updatePlayerPokemon() {
  applyPlayerPokemonDetails();
  renderDungeonPokemon();
}

/**
 * ポケモンのモンスター構造体を作成
 * @param {Number} pokemonId ポケモンID
 * @param {Number} level レベル
 * @param {Number} floorNumber ダンジョン内のフロア番号
 * @param {Object|null} fixedStatus 固定フロアの敵ステータス
 * @returns モンスター構造体
 */
function createMonster(pokemonId, level, floorNumber = 1, fixedStatus = null) {
  const baseId = pokemonId % 600;
  // 固定フロアの個体値があれば優先し、なければレベルから能力値を計算する
  const status = fixedStatus || getLevelStats(pokemonId, level);

  const monster = new Monster();
  monster.id = pokemonId;
  monster.level = level;
  monster.hp = status.H;
  monster.hp_max = status.H;
  monster.atk = status.A;
  monster.def = status.B;
  monster.sp_atk = status.C;
  monster.sp_def = status.D;
  monster.types = [Number(PokemonData[baseId]?.Type1 || 0), Number(PokemonData[baseId]?.Type2 || 0)];
  monster.abilities = [Number(PokemonData[baseId]?.Ability1 || 0), Number(PokemonData[baseId]?.Ability2 || 0)];
  monster.gender = getGenderId(pokemonId, floorNumber);
  monster.is_member = false;
  monster.belly = 100;
  return monster;
}

/**
 * 指定レベルのステータスを取得
 * @param {Number} pokemonId ポケモンID
 * @param {Number} level レベル
 * @returns レベルに応じたステータス
 */
function getLevelStats(pokemonId, level) {
  // 既存のダメージ計算ページと同じ成長率データを使う
  const pokemon = Pokemon.create(pokemonId);
  const stats = pokemon.getStats('sky');
  const result = { H: 0, A: 0, B: 0, C: 0, D: 0 };

  // 1レベル目は基礎値を使い、以降は各レベルの成長分を加算する
  for (let i = 0; i < level && i < Math.max(1, stats.length) && i < 100; i++) {
    if (i == 0) {
      result.H += Number(pokemon.BaseH);
      result.A += Number(pokemon.BaseA);
      result.B += Number(pokemon.BaseB);
      result.C += Number(pokemon.BaseC);
      result.D += Number(pokemon.BaseD);
    } else {
      result.H += Number(stats[i]?.H || 0);
      result.A += Number(stats[i]?.A || 0);
      result.B += Number(stats[i]?.B || 0);
      result.C += Number(stats[i]?.C || 0);
      result.D += Number(stats[i]?.D || 0);
    }
  }

  // ゲーム内の上限を超えないよう攻撃系能力値を制限する
  result.A = Math.min(result.A, 255);
  result.B = Math.min(result.B, 255);
  result.C = Math.min(result.C, 255);
  result.D = Math.min(result.D, 255);
  return result;
}

/**
 * ステータス適用ボタンで選択中のポケモンのステータスを更新
 */
function applyPlayerStatus() {
  // 入力されたレベルに合わせて4種類のステータスを設定
  const pokemonId = Number(container.querySelector('#attacker-pokemon').value);
  const levelElement = container.querySelector('#attacker-level');
  const level = Math.max(Number(levelElement.min), Math.min(Number(levelElement.max), Number(levelElement.value)));
  levelElement.value = level;

  const stats = getLevelStats(pokemonId, level);
  const fields = [
    ['atk', stats.A],
    ['def', stats.B],
    ['spa', stats.C],
    ['spd', stats.D],
  ];
  for (const [name, value] of fields) {
    const input = container.querySelector(`.status-value-${name}`);
    input.value = Math.min(value, Number(input.max));
  }
  renderDungeonPokemon();
}

/**
 * フロア番号に応じた性別IDを取得
 * @param {Number} pokemonId ポケモンID
 * @param {Number} floorNumber ダンジョン内のフロア番号
 * @returns 性別ID
 */
function getGenderId(pokemonId, floorNumber = 1) {
  const baseId = pokemonId % 600;
  const genders = PokemonData[baseId]?.Genders || [];
  const firstGender = genders[0];
  const secondGender = genders[1];
  // 2種類の性別がある場合は偶数フロアで2つ目を選ぶ
  const selectedGender = floorNumber % 2 === 0 && Number(secondGender?.Gender) > 0 ? secondGender : firstGender;
  return selectedGender ? Number(selectedGender.Gender) : 3;
}

/**
 * 性別の表示文字列と色を取得
 * @param {Number} pokemonId ポケモンID
 * @param {Number} floorNumber ダンジョン内のフロア番号
 * @returns 性別のラベル・名前・Bootstrap色クラス
 */
function getGenderDisplay(pokemonId, floorNumber) {
  const genderId = getGenderId(pokemonId, floorNumber);
  const name =
    window.translate.pokemon.gender[['invalid', 'male', 'female', 'genderless'][genderId] || 'invalid'] || '';
  if (genderId == 1) return { label: '♂', name, className: 'text-primary' };
  if (genderId == 2) return { label: '♀', name, className: 'text-danger' };
  return { label: name, name, className: '' };
}

/**
 * 残りHPに応じたBootstrap色を取得
 * @param {Number} hp 残りHP
 * @param {Number} maxHp 最大HP
 * @returns Bootstrap色名
 */
function getHpColor(hp, maxHp) {
  if (hp <= maxHp / 4) return 'danger';
  if (hp <= maxHp / 2) return 'warning';
  return 'success';
}

/**
 * オーバーレイ方式のHPプログレスバーを作成
 * @param {Number} maxRemainingPercent 最大ダメージ後の残りHP率
 * @param {Number} minRemainingPercent 最小ダメージ後の残りHP率
 * @param {String} hpColor Bootstrap色名
 * @returns プログレスバーHTML
 */
function createProgressBar(maxRemainingPercent, minRemainingPercent, hpColor) {
  return `
    <div
      class="progress position-relative overflow-hidden"
      style="height: 8px"
      role="progressbar"
      aria-valuenow="${maxRemainingPercent}"
      aria-valuemin="0"
      aria-valuemax="100">
      <div
        class="progress-bar position-absolute start-0 top-0"
        style="height: 100%; width: ${maxRemainingPercent}%; z-index: 1; background-color: rgba(var(--bs-${hpColor}-rgb), 1)"></div>
      <div
        class="progress-bar position-absolute start-0 top-0"
        style="height: 100%; width: ${minRemainingPercent}%; z-index: 2; background-color: rgba(var(--bs-${hpColor}-rgb), 0.3)"></div>
    </div>`;
}
