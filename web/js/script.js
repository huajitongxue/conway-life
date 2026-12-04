(() => {
  'use strict';

  // ===== 常量与基础状态 =====
  const COLS = 120;
  const ROWS = 80;
  const EDITOR_COLS = 80;
  const EDITOR_ROWS = 50;
  // 用屏幕像素区分单击与整体拖动，避免鼠标轻微抖动误触发移动。
  const EDITOR_DRAG_THRESHOLD = 4;
  const STORAGE_KEY = 'conway-life-custom-presets-v1';
  const MUTATION_STORAGE_KEY = 'conway-life-mutation-settings-v1';
  const RANDOM_DENSITY = 0.22;
  // 预设交换文件的标识、版本与导入上限。
  const PRESET_FILE_TYPE = 'conway-life-presets';
  const PRESET_FILE_VERSION = 2;
  const MAX_IMPORT_PRESETS = 500;
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const MAX_PRESET_LABEL = 16;
  const DEFAULT_LIBRARY_HELP = '左键拖拽到场地放置，右键卡片打开菜单。';
  const DEFAULT_STAGE_HINT = '左键绘制 · 右键擦除 · 仅拖拽预设到这里';
  const history = globalThis.CONWAY_HISTORY.create(2000);

  const gameCanvas = document.getElementById('gameCanvas');
  const gameStage = gameCanvas.parentElement;
  const stageColumn = gameStage.parentElement;
  const editorCanvas = document.getElementById('editorCanvas');
  const gameCtx = gameCanvas.getContext('2d');
  const editorCtx = editorCanvas.getContext('2d');

  const state = {
    grid: new Uint32Array(COLS * ROWS),
    nextGrid: new Uint32Array(COLS * ROWS),
    modeId: null,
    brushState: 1,
    lineDrawing: false,
    initialized: false,
    previewTimerId: null,
    modeSwitchPending: false,
    generation: 0,
    population: 0,
    running: false,
    playDirection: 'forward',
    reverseReadonly: false,
    historyEnabled: false,
    historyDisablePending: false,
    historyDisableResume: null,
    replayIoBusy: false,
    replayIoKind: null,
    replayIoId: 0,
    replayReading: false,
    replayResume: null,
    pendingReplay: null,
    speed: 10,
    boundary: 'wrap',
    showGrid: true,
    timerId: null,
    mutationTimerId: null,
    mutationEnabled: false,
    mutationPreferStable: false,
    mutationCount: 10,
    mutationProbability: 0.1,
    mutationDeathRatio: 0.5,
    mutationMoveRatio: 0.5,
    mutationResumeRunning: false,
    mutationResumeDirection: 'forward',
    gameView: { width: 0, height: 0, dpr: 1 },
    editorView: { width: 0, height: 0, dpr: 1 },
    drawing: null,
    regionSelection: null,
    editorDrawing: null,
    editorCols: EDITOR_COLS,
    editorRows: EDITOR_ROWS,
    editorGrid: new Uint8Array(EDITOR_COLS * EDITOR_ROWS),
    editorPresetId: null,
    customPresets: [],
    presetTransforms: Object.create(null),
    presetExportBusy: false,
    presetRename: null,
    presetMenu: null,
    presetMenuButton: null,
    presetDrag: null,
    historyNavigationId: 0,
    preview: null,
    toastTimer: null
  };
  Object.defineProperty(state, 'cellAges', { get: () => state.grid });

  const els = {
    modeSelector: document.getElementById('modeSelector'),
    gamePage: document.getElementById('gamePage'),
    modeCards: [...document.querySelectorAll('.mode-card')],
    modePreviews: [...document.querySelectorAll('[data-preview]')],
    activeModeName: document.getElementById('activeModeName'),
    activeModeEnglish: document.getElementById('activeModeEnglish'),
    modeSwitchButton: document.getElementById('modeSwitchButton'),
    brushPalette: document.getElementById('brushPalette'),
    editorBrushPalette: document.getElementById('editorBrushPalette'),
    controlPanel: document.getElementById('controlPanel'),
    lineDrawButton: document.getElementById('lineDrawButton'),
    editorLineDrawButton: document.getElementById('editorLineDrawButton'),
    regionDeleteButton: document.getElementById('regionDeleteButton'),
    regionDeleteActions: document.getElementById('regionDeleteActions'),
    regionDeleteSummary: document.getElementById('regionDeleteSummary'),
    confirmRegionDeleteButton: document.getElementById('confirmRegionDeleteButton'),
    cancelRegionDeleteButton: document.getElementById('cancelRegionDeleteButton'),
    regionSelectionButton: document.getElementById('regionSelectionButton'),
    regionSelectionBox: document.getElementById('regionSelectionBox'),
    regionSelectionHint: document.getElementById('regionSelectionHint'),
    generationValue: document.getElementById('generationValue'),
    populationValue: document.getElementById('populationValue'),
    populationStat: document.getElementById('populationStat'),
    populationLabel: document.getElementById('populationLabel'),
    statsRow: document.getElementById('statsRow'),
    boundaryValue: document.getElementById('boundaryValue'),
    speedRange: document.getElementById('speedRange'),
    speedValue: document.getElementById('speedValue'),
    playButton: document.getElementById('playButton'),
    stepButton: document.getElementById('stepButton'),
    backButton: document.getElementById('backButton'),
    historyRecordingButton: document.getElementById('historyRecordingButton'),
    historyRecordingHelp: document.getElementById('historyRecordingHelp'),
    historyDisableModal: document.getElementById('historyDisableModal'),
    historyDisableTitle: document.getElementById('historyDisableTitle'),
    historyDisableMessage: document.getElementById('historyDisableMessage'),
    confirmHistoryDisableButton: document.getElementById('confirmHistoryDisableButton'),
    cancelHistoryDisableButton: document.getElementById('cancelHistoryDisableButton'),
    reverseButton: document.getElementById('reverseButton'),
    exitReverseButton: document.getElementById('exitReverseButton'),
    exportReplayButton: document.getElementById('exportReplayButton'),
    importReplayButton: document.getElementById('importReplayButton'),
    importReplayInput: document.getElementById('importReplayInput'),
    replayConfirmModal: document.getElementById('replayConfirmModal'),
    replayConfirmMessage: document.getElementById('replayConfirmMessage'),
    confirmReplayButton: document.getElementById('confirmReplayButton'),
    cancelReplayButton: document.getElementById('cancelReplayButton'),
    historyPosition: document.getElementById('historyPosition'),
    historyCounts: document.getElementById('historyCounts'),
    historyMode: document.getElementById('historyMode'),
    clearButton: document.getElementById('clearButton'),
    randomButton: document.getElementById('randomButton'),
    boundaryButton: document.getElementById('boundaryButton'),
    gridButton: document.getElementById('gridButton'),
    mutationButton: document.getElementById('mutationButton'),
    openShapeManagerButton: document.getElementById('openShapeManagerButton'),
    shapeManagerModal: document.getElementById('shapeManagerModal'),
    closeShapeManagerButton: document.getElementById('closeShapeManagerButton'),
    shapeManagerList: document.getElementById('shapeManagerList'),
    shapeManagerHelp: document.getElementById('shapeManagerHelp'),
    editorModal: document.getElementById('editorModal'),
    editorTitle: document.getElementById('editorTitle'),
    editorSubtitle: document.getElementById('editorSubtitle'),
    closeEditorButton: document.getElementById('closeEditorButton'),
    cancelEditorButton: document.getElementById('cancelEditorButton'),
    clearEditorButton: document.getElementById('clearEditorButton'),
    saveEditorButton: document.getElementById('saveEditorButton'),
    mutationModal: document.getElementById('mutationModal'),
    mutationFields: document.getElementById('mutationFields'),
    mutationLockHelp: document.getElementById('mutationLockHelp'),
    showKeysSetting: document.getElementById('showKeysSetting'),
    showStageHintSetting: document.getElementById('showStageHintSetting'),
    coordinatesSetting: document.getElementById('coordinatesSetting'),
    magnifierShortcutSetting: document.getElementById('magnifierShortcutSetting'),
    themePresetColors: document.getElementById('themePresetColors'),
    themeCustomButton: document.getElementById('themeCustomButton'),
    themeCustomSwatch: document.getElementById('themeCustomSwatch'),
    themeCustomPanel: document.getElementById('themeCustomPanel'),
    themeSpectrum: document.getElementById('themeSpectrum'),
    themeColorMarker: document.getElementById('themeColorMarker'),
    themeHue: document.getElementById('themeHue'),
    themeRed: document.getElementById('themeRed'),
    themeGreen: document.getElementById('themeGreen'),
    themeBlue: document.getElementById('themeBlue'),
    themeHoverValue: document.getElementById('themeHoverValue'),
    themeSelectionSwatch: document.getElementById('themeSelectionSwatch'),
    themeSelectionValue: document.getElementById('themeSelectionValue'),
    themeColorError: document.getElementById('themeColorError'),
    keyHelp: document.getElementById('keyHelp'),
    stageHint: document.getElementById('stageHint'),
    coordinateValue: document.getElementById('coordinateValue'),
    magnifierPanel: document.getElementById('magnifierPanel'),
    magnifierCanvas: document.getElementById('magnifierCanvas'),
    magnifierEmpty: document.getElementById('magnifierEmpty'),
    magnifierShortcutHint: document.getElementById('magnifierShortcutHint'),
    closeMagnifierButton: document.getElementById('closeMagnifierButton'),
    magnificationRange: document.getElementById('magnificationRange'),
    magnificationValue: document.getElementById('magnificationValue'),
    zoomInButton: document.getElementById('zoomInButton'),
    zoomOutButton: document.getElementById('zoomOutButton'),
    closeMutationButton: document.getElementById('closeMutationButton'),
    cancelMutationButton: document.getElementById('cancelMutationButton'),
    saveMutationButton: document.getElementById('saveMutationButton'),
    mutationEnabled: document.getElementById('mutationEnabled'),
    mutationPreferStable: document.getElementById('mutationPreferStable'),
    mutationCount: document.getElementById('mutationCount'),
    mutationProbability: document.getElementById('mutationProbability'),
    mutationRatioRange: document.getElementById('mutationRatioRange'),
    mutationDeathValue: document.getElementById('mutationDeathValue'),
    mutationMoveValue: document.getElementById('mutationMoveValue'),
    mutationRatioLeftButton: document.getElementById('mutationRatioLeftButton'),
    mutationRatioRightButton: document.getElementById('mutationRatioRightButton'),
    presetLibrary: document.getElementById('presetLibrary'),
    libraryHelp: document.getElementById('libraryHelp'),
    exportPresetsButton: document.getElementById('exportPresetsButton'),
    importPresetsButton: document.getElementById('importPresetsButton'),
    importPresetsInput: document.getElementById('importPresetsInput'),
    toast: document.getElementById('toast')
  };

  const viewTools = globalThis.CONWAY_VIEW.create({ canvas: gameCanvas, cols: COLS, rows: ROWS,
    els, blocked: modalOpen, showToast, getMode: () => state.modeId, getGeneration: () => state.generation });
  const themeTools = globalThis.CONWAY_THEME.create({ els });

  function modalOpen() {
    return state.replayIoBusy || state.historyDisablePending || state.modeSwitchPending || [els.mutationModal, els.shapeManagerModal, els.editorModal,
      els.replayConfirmModal].some((modal) => modal.classList.contains('is-open'));
  }

  function boardLocked() {
    return !state.modeId || state.reverseReadonly || state.replayIoBusy || state.historyDisablePending || state.modeSwitchPending || Boolean(state.regionSelection);
  }

  // ===== 回放文件 =====
  function beginReplayIo(kind) {
    cancelRegionSelection();
    finishGameDrawing(false);
    ensureHistory();
    state.replayResume = { running: state.running, direction: state.playDirection };
    stopRunning();
    state.replayIoBusy = true;
    state.replayIoKind = kind;
    state.replayIoId += 1;
    state.replayReading = false;
    state.historyNavigationId += 1;
    state.preview = null;
    viewTools.clearKeys();
    updatePlayButtons();
    draw();
  }

  function finishReplayIo(resume) {
    const previous = state.replayResume;
    state.replayIoBusy = false;
    state.replayIoKind = null;
    state.replayIoId += 1;
    state.replayReading = false;
    state.replayResume = null;
    state.pendingReplay = null;
    els.replayConfirmModal.classList.remove('is-open');
    updatePlayButtons();
    viewTools.scheduleDraw();
    if (resume && previous?.running) startRunning(previous.direction);
  }

  async function exportReplay() {
    if (state.replayIoBusy || state.historyDisablePending || !state.historyEnabled || !history.status().length) return;
    beginReplayIo('export');
    try {
      const bytes = globalThis.CONWAY_REPLAY.encode(history.exportTimeline(), COLS, ROWS);
      const name = 'conway-life-replay-' + dateStamp(new Date()) + '-' + Date.now() + '.conway-replay';
      if (canSaveWithDialog()) {
        const path = await globalThis.__TAURI__.core.invoke('export_replay_file', bytes, {
          headers: { 'x-conway-filename': name }
        });
        showToast(path ? '已保存到 ' + path : '已取消导出');
      } else {
        const blob = new Blob([bytes], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast('已导出回放文件');
      }
    } catch (error) {
      showToast('回放导出失败：' + (error?.message || String(error)));
    } finally {
      finishReplayIo(true);
    }
  }

  function chooseReplayFile() {
    if (boardLocked()) return;
    beginReplayIo('import');
    try { els.importReplayInput.click(); }
    catch (error) { showToast('无法选择回放文件'); finishReplayIo(true); }
  }

  async function importReplayFile(file) {
    if (state.historyDisablePending) return;
    if (state.reverseReadonly || (state.replayIoBusy && state.replayIoKind !== 'import')) return;
    if (state.replayReading || state.pendingReplay) return;
    if (!file) { if (state.replayIoKind === 'import') finishReplayIo(true); return; }
    if (!state.replayIoBusy) beginReplayIo('import');
    const operationId = state.replayIoId;
    state.replayReading = true;
    try {
      if (file.size > globalThis.CONWAY_REPLAY.MAX_BYTES) throw new Error('回放文件超过 80 MiB');
      const bytes = await file.arrayBuffer();
      if (operationId !== state.replayIoId || state.replayIoKind !== 'import') return;
      state.pendingReplay = globalThis.CONWAY_REPLAY.decode(bytes, COLS, ROWS, history.status().capacity, state.modeId);
      state.replayReading = false;
      els.replayConfirmMessage.textContent = '将用 ' + state.pendingReplay.entries.length
        + ' 条记录替换当前场地和历史，导入后开启历史记录并暂停在最早记录。预设库和永久设置保持不变。';
      els.replayConfirmModal.classList.add('is-open');
      els.cancelReplayButton.focus();
    } catch (error) {
      if (operationId !== state.replayIoId) return;
      showToast('回放导入失败：' + (error?.message || String(error)));
      finishReplayIo(true);
    }
  }

  function cancelReplayImport() {
    if (state.replayIoKind !== 'import') return;
    finishReplayIo(true);
  }

  function confirmReplayImport() {
    if (state.replayIoKind !== 'import' || !state.pendingReplay) return;
    try {
      const first = history.replaceTimeline(state.pendingReplay);
      state.historyEnabled = true;
      restoreHistory(first);
      finishReplayIo(false);
      showToast('已导入回放，暂停在最早记录');
    } catch (error) {
      showToast('回放导入失败：' + (error?.message || String(error)));
      finishReplayIo(true);
    }
  }

  // ===== 系统预设 =====
  const SYSTEM_PRESETS = {
    conway: {
      glider: makePattern('滑翔机', ['010', '001', '111']),
      pulsar: makePattern('脉冲星', [
        '.............',
        '...###...###.',
        '.............',
        '.#...#.#...#.',
        '.#...#.#...#.',
        '.#...#.#...#.',
        '...###...###.',
        '.............',
        '...###...###.',
        '.#...#.#...#.',
        '.#...#.#...#.',
        '.#...#.#...#.',
        '...###...###.'
      ]),
      gosper: makePattern('高斯帕滑翔机枪', [
        [24, 0], [22, 1], [24, 1],
        [12, 2], [13, 2], [20, 2], [21, 2], [34, 2], [35, 2],
        [11, 3], [15, 3], [20, 3], [21, 3], [34, 3], [35, 3],
        [0, 4], [1, 4], [10, 4], [16, 4], [20, 4], [21, 4],
        [0, 5], [1, 5], [10, 5], [14, 5], [16, 5], [17, 5], [22, 5], [24, 5],
        [10, 6], [16, 6], [24, 6],
        [11, 7], [15, 7], [24, 7],
        [12, 8], [13, 8]
      ])
    },
    wireworld: {
      straight: makePattern('直线导线', Array.from({ length: 8 }, (_, x) => [x, 0, 1]), 'wireworld'),
      corner: makePattern('拐角', [[0, 0, 1], [1, 0, 1], [2, 0, 1], [2, 1, 1], [2, 2, 1]], 'wireworld'),
      tee: makePattern('三通', [[0, 0, 1], [1, 0, 1], [2, 0, 1], [1, 1, 1], [1, 2, 1]], 'wireworld'),
      clock: makeWireworldClock()
    },
    brain: {
      spark: makePattern('双格点火', [[0, 0, 1], [1, 0, 1]], 'brain')
    },
    rule110: {
      single: makePattern('单点种子', [[0, 0, 1]], 'rule110')
    }
  };

  function makeWireworldClock() {
    const cells = [];
    for (let x = 0; x < 20; x += 1) { cells.push([x, 0, 1], [x, 19, 1]); }
    for (let y = 1; y < 19; y += 1) { cells.push([0, y, 1], [19, y, 1]); }
    const head = cells.findIndex(([x, y]) => x === 10 && y === 0);
    const tail = cells.findIndex(([x, y]) => x === 9 && y === 0);
    cells[head][2] = 2;
    cells[tail][2] = 3;
    return makePattern('时钟环', cells, 'wireworld');
  }

  function makePattern(label, source, mode = 'conway') {
    if (Array.isArray(source[0])) {
      const maxX = Math.max(...source.map(([x]) => x));
      const maxY = Math.max(...source.map(([, y]) => y));
      return { id: label, label, mode, width: maxX + 1, height: maxY + 1,
        cells: source.map(([x, y, value = 1]) => mode === 'conway' ? [x, y] : [x, y, value]) };
    }

    const cells = [];
    source.forEach((row, y) => {
      [...row].forEach((value, x) => {
        if (value === '1' || value === '#') cells.push(mode === 'conway' ? [x, y] : [x, y, 1]);
        else if (mode === 'wireworld' && ['2', '3'].includes(value)) cells.push([x, y, Number(value)]);
      });
    });
    return { id: label, label, mode, width: source[0].length, height: source.length, cells };
  }

  // ===== 初始化与事件绑定 =====
  function init() {
    if (state.initialized) return;
    state.initialized = true;
    loadCustomPresets();
    loadMutationSettings();
    viewTools.loadPreferences();
    bindEvents();
    resizeCanvases();
    showModeSelection();
    renderModeSelector();
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvases);
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resizeCanvases);
      observer.observe(stageColumn);
      observer.observe(editorCanvas.parentElement);
    }
    document.addEventListener('keydown', handleKeydown);
    document.addEventListener('pointerdown', (event) => {
      if (state.presetRename && !state.presetRename.card.contains(event.target)) closePresetRename(false);
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelRegionSelection(); closePresetActionMenu(); }
      if (!state.modeId && !document.hidden) startPreviewAnimation();
      else if (document.hidden) stopPreviewAnimation();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!state.presetMenu) return;
      if (state.presetMenu.contains?.(event.target)) return;
      closePresetActionMenu();
    });
    document.addEventListener('scroll', (event) => {
      if (state.presetMenu && !state.presetMenu.contains?.(event.target)) closePresetActionMenu();
    }, true);
    window.addEventListener('resize', () => {
      closePresetActionMenu();
      positionHistoryConfirmation();
    });
    document.addEventListener('scroll', positionHistoryConfirmation, true);
    viewTools.bind();
    themeTools.bind();
    window.addEventListener('blur', () => { finishGameDrawing(false); cancelRegionSelection(); closePresetActionMenu(); });
    bindBrushWheel(gameCanvas);
    bindBrushWheel(editorCanvas);

    els.modeCards.forEach((card) => card.addEventListener('click', () => selectMode(card.dataset.mode)));
    els.modeSwitchButton.addEventListener('click', requestModeSelection);

    els.playButton.addEventListener('click', toggleRunning);
    els.stepButton.addEventListener('click', forwardOne);
    els.backButton.addEventListener('click', backwardOne);
    els.historyRecordingButton.addEventListener('click', (event) => {
      if (event.detail > 0) els.historyRecordingButton.blur();
      toggleHistoryRecording();
    });
    els.confirmHistoryDisableButton.addEventListener('click', confirmHistoryDisable);
    els.cancelHistoryDisableButton.addEventListener('click', cancelHistoryDisable);
    els.historyDisableModal.addEventListener('click', (event) => {
      if (event.target === els.historyDisableModal) cancelHistoryDisable();
    });
    els.historyDisableModal.addEventListener('cancel', (event) => {
      event.preventDefault();
      cancelHistoryDisable();
    });
    els.reverseButton.addEventListener('click', toggleReverse);
    els.exitReverseButton.addEventListener('click', exitReverse);
    els.exportReplayButton.addEventListener('click', exportReplay);
    els.importReplayButton.addEventListener('click', chooseReplayFile);
    els.importReplayInput.addEventListener('change', () => {
      const file = els.importReplayInput.files?.[0] || null;
      els.importReplayInput.value = '';
      importReplayFile(file);
    });
    els.importReplayInput.addEventListener('cancel', cancelReplayImport);
    els.cancelReplayButton.addEventListener('click', cancelReplayImport);
    els.confirmReplayButton.addEventListener('click', confirmReplayImport);
    els.replayConfirmModal.addEventListener('click', (event) => {
      if (event.target === els.replayConfirmModal) cancelReplayImport();
    });
    els.clearButton.addEventListener('click', () => clearBoard(true));
    els.randomButton.addEventListener('click', randomize);
    els.boundaryButton.addEventListener('click', toggleBoundary);
    els.gridButton.addEventListener('click', toggleGrid);
    els.mutationButton.addEventListener('click', openMutationSettings);
    els.speedRange.addEventListener('input', () => setSpeed(Number(els.speedRange.value)));
    document.querySelectorAll('[data-speed-delta]').forEach((button) => {
      button.addEventListener('click', () => setSpeed(state.speed + Number(button.dataset.speedDelta)));
    });

    els.openShapeManagerButton.addEventListener('click', openShapeManager);
    els.regionSelectionButton.addEventListener('click', () => toggleRegionSelection());
    els.regionDeleteButton.addEventListener('click', () => toggleRegionSelection('delete'));
    els.confirmRegionDeleteButton.addEventListener('click', confirmRegionDelete);
    els.cancelRegionDeleteButton.addEventListener('click', cancelRegionSelection);
    [els.lineDrawButton, els.editorLineDrawButton].forEach((button) => button.addEventListener('click', toggleLineDrawing));
    [els.regionSelectionButton, els.regionDeleteButton, els.confirmRegionDeleteButton, els.cancelRegionDeleteButton,
      els.lineDrawButton, els.editorLineDrawButton].forEach((button) => button.addEventListener('keydown', (event) => {
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
      }));
    els.closeShapeManagerButton.addEventListener('click', closeShapeManager);
    els.shapeManagerModal.addEventListener('click', (event) => {
      if (event.target === els.shapeManagerModal) closeShapeManager();
    });

    els.closeEditorButton.addEventListener('click', closeEditor);
    els.cancelEditorButton.addEventListener('click', closeEditor);
    els.editorModal.addEventListener('click', (event) => {
      if (event.target === els.editorModal) closeEditor();
    });
    els.clearEditorButton.addEventListener('click', clearEditor);
    els.saveEditorButton.addEventListener('click', saveEditorPreset);

    els.exportPresetsButton.addEventListener('click', exportAllPresets);
    els.importPresetsButton.addEventListener('click', () => { cancelRegionSelection(); els.importPresetsInput.click(); });
    els.importPresetsInput.addEventListener('change', () => {
      const file = els.importPresetsInput.files?.[0] || null;
      // 先清空，保证连续选择同一个文件时也会再次触发 change。
      els.importPresetsInput.value = '';
      importPresetsFromFile(file);
    });

    els.closeMutationButton.addEventListener('click', cancelMutationSettings);
    els.cancelMutationButton.addEventListener('click', cancelMutationSettings);
    els.saveMutationButton.addEventListener('click', saveMutationSettings);
    els.mutationModal.addEventListener('click', (event) => {
      if (event.target === els.mutationModal) cancelMutationSettings();
    });
    els.mutationRatioRange.addEventListener('input', () => {
      setMutationRatio(els.mutationRatioRange.value);
    });
    els.mutationRatioLeftButton.addEventListener('click', () => {
      setMutationRatio(Number(els.mutationRatioRange.value) - 1);
    });
    els.mutationRatioRightButton.addEventListener('click', () => {
      setMutationRatio(Number(els.mutationRatioRange.value) + 1);
    });

    bindGameCanvasEvents();
    bindEditorCanvasEvents();
  }

  function showModeSelection() {
    state.modeId = null;
    els.modeSelector.hidden = false;
    els.gamePage.hidden = true;
    stopPreviewAnimation();
  }

  function renderModeSelector() {
    els.modeCards.forEach((card) => {
      const mode = globalThis.CONWAY_AUTOMATA.modes[card.dataset.mode];
      card.querySelector('.mode-card-rule').textContent = mode.rule;
      card.querySelector('.mode-card-name').textContent = mode.label;
      card.querySelector('.mode-card-english').textContent = mode.english;
    });
    startPreviewAnimation();
  }

  function startPreviewAnimation() {
    stopPreviewAnimation();
    if (state.modeId || document.hidden) return;
    const previews = els.modePreviews.map((canvas) => ({
      canvas,
      modeId: canvas.dataset.preview,
      states: globalThis.CONWAY_AUTOMATA.createPreview(canvas.dataset.preview),
      tick: 0
    }));
    if (!previews.length) return;
    const drawPreviews = () => previews.forEach(({ canvas, modeId, states }) => drawModePreview(canvas, states, modeId));
    drawPreviews();
    state.previewTimerId = window.setInterval(() => {
      previews.forEach((preview) => {
        const { states, modeId } = preview;
        if (modeId === 'rule110' && ++preview.tick >= 21) {
          states.set(globalThis.CONWAY_AUTOMATA.createPreview(modeId));
          preview.tick = 0;
          return;
        }
        const target = new Uint32Array(states.length);
        globalThis.CONWAY_AUTOMATA.step(states, target, 7, 7, modeId === 'rule110' ? 'finite' : 'wrap', modeId);
        states.set(target);
      });
      drawPreviews();
    }, 100);
  }

  function stopPreviewAnimation() {
    if (state.previewTimerId !== null) window.clearInterval(state.previewTimerId);
    state.previewTimerId = null;
  }

  function drawModePreview(canvas, states, modeId) {
    const context = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, modeId);
    const cols = 7, rows = 7;
    const cell = Math.min((width - 24) / cols, (height - 24) / rows);
    const startX = (width - cell * cols) / 2;
    const startY = (height - cell * rows) / 2;
    context.fillStyle = '#07151c';
    context.fillRect(0, 0, width, height);
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const value = states[y * cols + x];
        if (!value) continue;
        context.fillStyle = colors[modeId === 'conway' ? 1 : value];
        context.fillRect(startX + x * cell + 1, startY + y * cell + 1, Math.max(1, cell - 2), Math.max(1, cell - 2));
      }
    }
    context.strokeStyle = 'rgba(130, 211, 215, 0.13)';
    context.lineWidth = 1;
    for (let x = 0; x <= cols; x += 1) {
      const px = Math.round(startX + x * cell) + 0.5;
      context.beginPath(); context.moveTo(px, startY); context.lineTo(px, startY + rows * cell); context.stroke();
    }
    for (let y = 0; y <= rows; y += 1) {
      const py = Math.round(startY + y * cell) + 0.5;
      context.beginPath(); context.moveTo(startX, py); context.lineTo(startX + cols * cell, py); context.stroke();
    }
  }

  function selectMode(modeId) {
    const mode = globalThis.CONWAY_AUTOMATA.modes[modeId];
    if (!mode || state.modeSwitchPending) return;
    cancelRegionSelection();
    stopPreviewAnimation();
    if (state.running) stopRunning();
    state.modeId = modeId;
    state.grid.fill(0);
    state.nextGrid.fill(0);
    state.generation = 0;
    state.population = 0;
    state.boundary = modeId === 'rule110' ? 'finite' : 'wrap';
    state.speed = mode.defaultSpeed;
    state.running = false;
    state.reverseReadonly = false;
    state.historyEnabled = false;
    state.playDirection = 'forward';
    state.mutationEnabled = false;
    state.brushState = 1;
    state.lineDrawing = false;
    state.editorPresetId = null;
    state.historyNavigationId += 1;
    state.preview = null;
    state.presetDrag = null;
    state.editorGrid.fill(0);
    history.clear();
    els.modeSelector.hidden = true;
    els.gamePage.hidden = false;
    updateModeToolbar();
    renderBrushPalette();
    setSpeed(mode.defaultSpeed);
    setDefaultScene(modeId);
    renderPresetLibrary();
    resizeCanvases();
    updateStats();
    updateMutationButton();
    draw();
    drawEditor();
  }

  function setDefaultScene(modeId) {
    state.grid.fill(0);
    if (modeId === 'rule110') {
      state.grid[(ROWS - 1) * COLS + Math.floor(COLS / 2)] = 1;
    } else if (modeId === 'brain') {
      for (let index = 0; index < state.grid.length; index += 1) {
        state.grid[index] = Math.random() < 0.08 ? 1 : 0;
      }
    } else {
      const pattern = modeId === 'conway'
        ? SYSTEM_PRESETS.conway.glider
        : SYSTEM_PRESETS.wireworld.clock;
      const cells = getPlacementCells(pattern, Math.floor(COLS / 2), Math.floor(ROWS / 2));
      cells.forEach(({ x, y, state: cellState }) => { state.grid[y * COLS + x] = cellState; });
    }
    state.population = globalThis.CONWAY_AUTOMATA.countPopulation(state.grid);
    state.nextGrid.fill(0);
  }

  function updateModeToolbar() {
    const mode = globalThis.CONWAY_AUTOMATA.modes[state.modeId];
    if (!mode) return;
    els.activeModeName.textContent = mode.label;
    els.activeModeEnglish.textContent = mode.english;
    els.populationLabel.textContent = mode.populationLabel;
    gameCanvas.setAttribute('aria-label', mode.label + '画布');
    els.mutationFields.hidden = state.modeId !== 'conway';
    els.populationStat.hidden = state.modeId === 'rule110';
    els.statsRow.classList.toggle('rule110-stats', state.modeId === 'rule110');
    els.stageHint.textContent = state.modeId === 'rule110'
      ? '最底行可绘制；每代新增一行并向上滚动，上方为历史'
      : DEFAULT_STAGE_HINT;
    els.boundaryButton.title = state.modeId === 'rule110' ? 'Rule 110 固定使用空白边界' : '切换有限边界与环绕边界';
  }

  function getBrushes() {
    if (state.modeId === 'wireworld') return [{ value: 1, label: '导线' }, { value: 2, label: '电子头' }, { value: 3, label: '电子尾' }];
    if (state.modeId === 'brain') return [{ value: 1, label: '亮' }, { value: 2, label: '暗色（将熄）' }];
    if (state.modeId === 'rule110') return [{ value: 1, label: '活格' }];
    return [{ value: 1, label: '活细胞' }];
  }

  function toggleLineDrawing() {
    if (state.drawing || state.editorDrawing || state.presetDrag || boardLocked()) return;
    state.lineDrawing = !state.lineDrawing;
    updatePlayButtons();
  }

  // 每笔首次跨格确定横纵方向，后续坐标只投影到起点所在行或列。
  function constrainLineCell(drawing, cell) {
    if (!drawing.line || !cell) return cell;
    const dx = cell.x - drawing.startCell.x, dy = cell.y - drawing.startCell.y;
    if (!drawing.axis && (dx || dy)) drawing.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    return drawing.axis === 'y' ? { x: drawing.startCell.x, y: cell.y }
      : { x: cell.x, y: drawing.startCell.y };
  }

  function linePointerCell(canvas, event, drawing) {
    if (state.modeId === 'rule110' && canvas === gameCanvas) {
      const cell = canvasToCell(canvas, event.clientX, event.clientY);
      if (cell) return { x: cell.x, y: ROWS - 1 };
      if (!drawing.line) return null;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !Number.isFinite(event.clientX)) return null;
      return { x: Math.max(0, Math.min(COLS - 1, Math.floor((event.clientX - rect.left) / rect.width * COLS))), y: ROWS - 1 };
    }
    if (!drawing.line) return canvasToCell(canvas, event.clientX, event.clientY);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
    const cols = canvas === gameCanvas ? COLS : state.editorCols;
    const rows = canvas === gameCanvas ? ROWS : state.editorRows;
    return constrainLineCell(drawing, {
      x: Math.max(0, Math.min(cols - 1, Math.floor((event.clientX - rect.left) / rect.width * cols))),
      y: Math.max(0, Math.min(rows - 1, Math.floor((event.clientY - rect.top) / rect.height * rows)))
    });
  }

  function setBrush(value) {
    if (!getBrushes().some((brush) => brush.value === value)) return;
    state.brushState = value;
    renderBrushPalette();
  }

  function bindBrushWheel(canvas) {
    canvas.addEventListener('wheel', (event) => {
      if (!state.modeId || !Number.isFinite(event.deltaY) || event.deltaY === 0
        || event.ctrlKey || event.metaKey || event.altKey || event.buttons
        || state.drawing || state.editorDrawing || state.presetDrag || state.regionSelection) return;
      const editorOpen = els.editorModal.classList.contains('is-open');
      if (canvas === editorCanvas ? !editorOpen : modalOpen()) return;
      if (state.replayIoBusy || state.historyDisablePending || state.modeSwitchPending) return;
      const rect = canvas.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) return;
      const brushes = getBrushes();
      if (brushes.length < 2) return;
      event.preventDefault();
      const index = brushes.findIndex((brush) => brush.value === state.brushState);
      const next = (Math.max(0, index) + (event.deltaY > 0 ? 1 : -1) + brushes.length) % brushes.length;
      setBrush(brushes[next].value);
    }, { passive: false });
  }

  function renderBrushPalette() {
    const mode = globalThis.CONWAY_AUTOMATA.modes[state.modeId];
    if (!mode) return;
    const showPalette = state.modeId === 'wireworld' || state.modeId === 'brain';
    [els.brushPalette, els.editorBrushPalette].forEach((container) => { container.hidden = !showPalette; });
    if (!showPalette) {
      els.brushPalette.replaceChildren();
      els.editorBrushPalette.replaceChildren();
      state.brushState = 1;
      return;
    }
    const brushes = getBrushes();
    [els.brushPalette, els.editorBrushPalette].forEach((container) => {
      container.replaceChildren();
      const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, state.modeId);
      brushes.forEach(({ value, label }, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'brush-button';
        button.classList.toggle('is-selected', value === state.brushState);
        button.setAttribute('aria-pressed', String(value === state.brushState));
        button.setAttribute('aria-keyshortcuts', String(index + 1));
        button.dataset.brushState = String(value);
        button.title = `${label}笔刷（画布内可用滚轮切换）`;
        const swatch = document.createElement('span');
        swatch.className = 'brush-swatch';
        swatch.style.setProperty('--swatch-color', colors[value] || 'transparent');
        const text = document.createElement('span');
        text.textContent = label;
        button.append(swatch, text);
        button.addEventListener('click', () => setBrush(value));
        container.appendChild(button);
      });
    });
  }

  function requestModeSelection() {
    if (!state.modeId || state.replayIoBusy || state.historyDisablePending) return;
    cancelRegionSelection();
    finishGameDrawing(false);
    closePresetActionMenu();
    if (!state.historyEnabled) {
      returnToModeSelection();
      return;
    }
    state.historyDisableResume = { running: state.running, direction: state.playDirection };
    stopRunning();
    state.historyDisablePending = true;
    state.modeSwitchPending = true;
    els.historyDisableTitle.textContent = '切换模式并清空场地？';
    els.historyDisableMessage.textContent = '切换模式会清空当前历史并丢弃场地；取消可保留当前模式与全部记录。';
    els.confirmHistoryDisableButton.textContent = '清空历史并切换';
    updatePlayButtons();
    openHistoryConfirmation();
  }

  function returnToModeSelection() {
    cancelRegionSelection();
    stopRunning();
    finishGameDrawing(false);
    state.grid.fill(0);
    state.nextGrid.fill(0);
    state.generation = 0;
    state.population = 0;
    state.historyEnabled = false;
    state.reverseReadonly = false;
    state.modeSwitchPending = false;
    state.historyDisablePending = false;
    history.clear();
    state.preview = null;
    state.presetDrag = null;
    state.historyNavigationId += 1;
    els.libraryHelp.textContent = DEFAULT_LIBRARY_HELP;
    showModeSelection();
    renderModeSelector();
  }

  // ===== 历史记录与导航 =====
  function positionHistoryConfirmation() {
    const dialog = els.historyDisableModal;
    if (!dialog.open) return;
    const anchor = state.modeSwitchPending ? els.modeSwitchButton : els.historyRecordingButton;
    const bounds = anchor.getBoundingClientRect();
    const { width, height } = dialog.getBoundingClientRect();
    const gap = 8;
    const bottom = bounds.bottom + gap;
    const top = bottom + height <= window.innerHeight - gap ? bottom : bounds.top - height - gap;
    dialog.style.left = `${Math.max(gap, Math.min(bounds.right - width, window.innerWidth - width - gap))}px`;
    dialog.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - height - gap))}px`;
  }

  function openHistoryConfirmation() {
    els.historyDisableModal.showModal();
    positionHistoryConfirmation();
    els.cancelHistoryDisableButton.focus({ preventScroll: true });
  }

  function closeHistoryConfirmation(switchingMode) {
    els.historyDisableModal.close();
    if (!switchingMode) return;
    els.historyDisableTitle.textContent = '关闭历史记录？';
    els.historyDisableMessage.textContent = '关闭后将清空当前历史并释放内存。当前场地保留。';
    els.confirmHistoryDisableButton.textContent = '清空历史并关闭';
  }

  function toggleHistoryRecording() {
    if (modalOpen() || !state.modeId || state.regionSelection) return;
    finishGameDrawing(false);
    state.historyNavigationId += 1;
    state.preview = null;
    state.presetDrag = null;
    if (!state.historyEnabled) {
      history.reset(snapshotState());
      state.historyEnabled = true;
      updatePlayButtons();
      draw();
      showToast('历史记录已开启，从当前场地开始记录');
      return;
    }
    state.historyDisableResume = { running: state.running, direction: state.playDirection };
    stopRunning();
    state.historyDisablePending = true;
    viewTools.clearKeys();
    closePresetActionMenu();
    updatePlayButtons();
    draw();
    openHistoryConfirmation();
  }

  function cancelHistoryDisable() {
    if (!state.historyDisablePending) return;
    const previous = state.historyDisableResume;
    const switchingMode = state.modeSwitchPending;
    state.historyDisablePending = false;
    state.historyDisableResume = null;
    state.modeSwitchPending = false;
    closeHistoryConfirmation(switchingMode);
    updatePlayButtons();
    const anchor = switchingMode ? els.modeSwitchButton : els.historyRecordingButton;
    anchor.focus({ preventScroll: true });
    if (previous?.running) startRunning(previous.direction);
  }

  function confirmHistoryDisable() {
    if (!state.historyDisablePending) return;
    const previous = state.historyDisableResume;
    const wasReadonly = state.reverseReadonly;
    const switchingMode = state.modeSwitchPending;
    state.historyEnabled = false;
    history.clear();
    state.historyDisablePending = false;
    state.historyDisableResume = null;
    state.modeSwitchPending = false;
    state.reverseReadonly = false;
    state.playDirection = 'forward';
    state.historyNavigationId += 1;
    state.preview = null;
    state.presetDrag = null;
    closeHistoryConfirmation(switchingMode);
    if (switchingMode) {
      returnToModeSelection();
      showToast('历史已清空，已返回模式选择');
      return;
    }
    updatePlayButtons();
    draw();
    els.historyRecordingButton.focus();
    // 从倒放退出后保持暂停；正常正向游玩则恢复此前播放。
    if (previous?.running && !wasReadonly) startRunning();
    showToast('历史记录已关闭，已有历史已清空');
  }

  function snapshotState() {
    const snapshot = { mode: state.modeId, states: state.grid };
    globalThis.CONWAY_HISTORY.fields.forEach((field) => { snapshot[field] = state[field]; });
    return snapshot;
  }

  function ensureHistory() {
    if (state.modeId && state.historyEnabled && !history.status().length) history.reset(snapshotState());
  }

  function recordHistory(operation) {
    if (!state.historyEnabled || boardLocked()) return false;
    const hadFuture = history.status().forward > 0;
    const changed = history.append(snapshotState(), operation);
    // 从历史中编辑出新分支后，正放立即转为实时演化。
    if (changed && hadFuture) {
      state.historyNavigationId += 1;
      state.preview = null;
      restartMutationTimer();
    }
    updatePlayButtons();
    return changed;
  }

  function restoreHistory(snapshot) {
    if (!snapshot) return false;
    if (snapshot.mode !== state.modeId) return false;
    state.grid.set(snapshot.states || snapshot.cellAges);
    globalThis.CONWAY_HISTORY.commonFields.forEach((field) => { state[field] = snapshot[field]; });
    if (state.modeId === 'conway') globalThis.CONWAY_HISTORY.conwayFields.forEach((field) => { state[field] = snapshot[field]; });
    state.nextGrid.fill(0);
    state.historyNavigationId += 1;
    state.preview = null;
    state.presetDrag = null;
    updateStats();
    updateMutationButton();
    draw();
    return true;
  }

  function backwardOne() {
    if (state.replayIoBusy || state.historyDisablePending || !state.historyEnabled || state.regionSelection) return;
    finishGameDrawing(false);
    stopRunning();
    ensureHistory();
    restoreHistory(history.backward());
  }

  function forwardOne() {
    if (state.replayIoBusy || state.historyDisablePending || state.regionSelection) return;
    finishGameDrawing(false);
    stopRunning();
    step();
  }

  function toggleReverse() {
    if (state.replayIoBusy || state.historyDisablePending || !state.historyEnabled || state.regionSelection) return;
    finishGameDrawing(false);
    if (state.running && state.playDirection === 'reverse') stopRunning();
    else startRunning('reverse');
  }

  function exitReverse() {
    if (state.replayIoBusy || state.regionSelection) return;
    stopRunning();
    state.reverseReadonly = false;
    state.historyNavigationId += 1;
    state.preview = null;
    state.presetDrag = null;
    updatePlayButtons();
    draw();
  }

  function playbackTick() {
    if (!state.running || state.drawing || state.regionSelection) return;
    if (state.playDirection === 'reverse') {
      restoreHistory(history.backward());
      if (!history.status().backward) stopRunning();
    } else {
      step();
    }
  }

  function prepareBoardEdit() {
    if (boardLocked()) return false;
    finishGameDrawing(false);
    ensureHistory();
    return true;
  }

  // ===== 游戏逻辑 =====
  function step() {
    if (!state.modeId || state.replayIoBusy || state.historyDisablePending || state.regionSelection) return;
    finishGameDrawing(false);
    ensureHistory();
    if (history.status().forward) {
      restoreHistory(history.forward());
      if (state.running && !history.status().forward) restartMutationTimer();
      return;
    }
    if (state.reverseReadonly) return;
    const source = state.grid;
    const target = state.nextGrid;
    const population = globalThis.CONWAY_AUTOMATA.step(source, target, COLS, ROWS, state.boundary, state.modeId);

    state.grid = target;
    state.nextGrid = source;
    state.population = population;
    state.generation += 1;
    recordHistory('evolution');
    updateStats();
    draw();
  }

  function toggleRunning() {
    if (!state.modeId || state.replayIoBusy || state.regionSelection) return;
    finishGameDrawing(false);
    if (state.running) stopRunning();
    else startRunning(state.reverseReadonly ? 'reverse' : 'forward');
  }

  function startRunning(direction = 'forward') {
    if (!state.modeId || state.replayIoBusy || state.historyDisablePending || state.regionSelection
      || (direction === 'reverse' && !state.historyEnabled)) return;
    finishGameDrawing(false);
    ensureHistory();
    if (direction === 'reverse') {
      state.reverseReadonly = true;
      state.historyNavigationId += 1;
      state.preview = null;
      state.presetDrag = null;
      draw();
    }
    if (state.reverseReadonly) direction = 'reverse';
    if (direction === 'reverse' && !history.status().backward) { stopRunning(); return; }
    state.playDirection = direction;
    state.running = true;
    restartTimer();
    restartMutationTimer();
    updatePlayButtons();
  }

  function stopRunning() {
    state.running = false;
    if (state.timerId !== null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.mutationTimerId !== null) {
      window.clearInterval(state.mutationTimerId);
      state.mutationTimerId = null;
    }
    updatePlayButtons();
  }

  function restartTimer() {
    if (state.timerId !== null) window.clearInterval(state.timerId);
    state.timerId = null;
    if (!state.running) return;
    const timerId = window.setInterval(() => {
      if (state.timerId === timerId) playbackTick();
    }, 1000 / state.speed);
    state.timerId = timerId;
  }

  function restartMutationTimer() {
    if (state.mutationTimerId !== null) window.clearInterval(state.mutationTimerId);
    state.mutationTimerId = null;
    if (state.modeId === 'conway' && !boardLocked() && state.running && state.playDirection === 'forward'
      && !history.status().forward && state.mutationEnabled) {
      const timerId = window.setInterval(() => {
        if (state.mutationTimerId === timerId) applyMutations();
      }, 1000);
      state.mutationTimerId = timerId;
    }
  }

  function updatePlayButtons() {
    const isRunning = state.running;
    const busy = state.replayIoBusy || state.historyDisablePending || Boolean(state.regionSelection);
    els.regionSelectionButton.disabled = !state.modeId || state.replayIoBusy || state.historyDisablePending || state.modeSwitchPending;
    const selecting = state.regionSelection?.action === 'save';
    const deleting = state.regionSelection?.action === 'delete';
    els.regionSelectionButton.textContent = selecting ? '取消框选' : '框选';
    els.regionSelectionButton.classList.toggle('is-active', selecting);
    els.regionSelectionButton.setAttribute('aria-pressed', String(selecting));
    els.regionDeleteButton.disabled = els.regionSelectionButton.disabled || state.reverseReadonly;
    els.regionDeleteButton.textContent = deleting ? '取消删除' : '框选删除';
    els.regionDeleteButton.classList.toggle('is-active', deleting);
    els.regionDeleteButton.setAttribute('aria-pressed', String(deleting));
    els.regionDeleteActions.hidden = !(deleting && state.regionSelection.ready);
    [els.lineDrawButton, els.editorLineDrawButton].forEach((button) => {
      button.classList.toggle('is-active', state.lineDrawing);
      button.setAttribute('aria-pressed', String(state.lineDrawing));
      button.disabled = boardLocked() || Boolean(state.drawing || state.editorDrawing || state.presetDrag);
    });
    els.historyRecordingButton.textContent = state.historyEnabled ? '历史回放：开' : '历史回放：关';
    els.historyRecordingButton.setAttribute('aria-checked', String(state.historyEnabled));
    els.historyRecordingButton.classList.toggle('is-active', state.historyEnabled);
    els.historyRecordingButton.disabled = busy;
    els.historyRecordingHelp.textContent = state.historyEnabled
      ? '正在保留历史；点击关闭前会确认并清空记录。'
      : '未开启记录；点击后从当前场地开始记录。';
    els.historyRecordingButton.title = els.historyRecordingHelp.textContent;
    els.playButton.textContent = isRunning ? 'Ⅱ 暂停' : state.reverseReadonly ? '◀ 继续倒放' : '▶ 播放';
    els.playButton.classList.toggle('is-running', isRunning);
    els.playButton.classList.toggle('is-paused', !isRunning);
    const position = history.status();
    const reversing = isRunning && state.playDirection === 'reverse';
    els.reverseButton.textContent = reversing ? 'Ⅱ 停止倒放' : '◀ 倒放';
    els.reverseButton.classList.toggle('is-active', reversing);
    els.reverseButton.setAttribute('aria-pressed', String(reversing));
    els.exitReverseButton.hidden = !state.reverseReadonly;
    els.clearButton.disabled = boardLocked();
    els.randomButton.disabled = boardLocked();
    els.boundaryButton.disabled = boardLocked() || state.modeId === 'rule110';
    els.stepButton.disabled = busy || (state.reverseReadonly && !position.forward);
    els.importReplayButton.disabled = boardLocked();
    els.exportReplayButton.disabled = busy || !state.historyEnabled || !position.length;
    els.playButton.disabled = busy || (state.reverseReadonly && !isRunning && !position.backward);
    els.backButton.disabled = busy || !state.historyEnabled || !position.backward;
    els.reverseButton.disabled = busy || !state.historyEnabled || (!position.backward && !reversing);
    els.exitReverseButton.disabled = busy;
    els.historyPosition.textContent = state.historyEnabled
      ? `历史位置 ${Math.max(0, position.cursor)} / ${Math.max(0, position.length - 1)}` : '历史记录已关闭';
    els.historyCounts.textContent = `可倒退 ${position.backward} · 可前进 ${position.forward}`;
    const mode = state.regionSelection ? '框选中' : state.drawing ? '绘制中' : !isRunning ? '暂停'
      : reversing ? '倒放中' : position.forward ? '历史重播' : '演化中';
    const operations = { initial: '起点', evolution: '演化', mutation: '突变', draw: '绘制',
      erase: '擦除', preset: '预设放置', clear: '清空', random: '随机', boundary: '边界切换', settings: '突变设置' };
    els.historyMode.textContent = (state.reverseReadonly ? '倒放只读 · ' : '') + (state.replayIoBusy ? '文件处理中 · ' : '') + mode
      + ' · ' + (!state.historyEnabled ? '不记录历史' : operations[position.operation] || '历史状态')
      + (position.dropped ? ' · 早期记录已淘汰' : '');
  }

  function setSpeed(value) {
    state.speed = Math.max(1, Math.min(60, Math.round(value)));
    els.speedRange.value = String(state.speed);
    els.speedValue.textContent = `${state.speed} 步/秒`;
    if (state.running) restartTimer();
  }

  function clearBoard(resetGeneration) {
    if (!prepareBoardEdit()) return;
    state.grid.fill(0);
    state.nextGrid.fill(0);
    state.population = 0;
    if (resetGeneration) state.generation = 0;
    state.preview = null;
    recordHistory('clear');
    updateStats();
    draw();
  }

  function randomize() {
    if (!prepareBoardEdit()) return;
    if (state.running) stopRunning();
    if (state.modeId === 'rule110') {
      state.grid.fill(0);
      const rowStart = (ROWS - 1) * COLS;
      for (let x = 0; x < COLS; x += 1) state.grid[rowStart + x] = Math.random() < 0.5 ? 1 : 0;
    } else {
      for (let i = 0; i < state.grid.length; i += 1) {
        const random = Math.random();
        if (state.modeId === 'conway') state.grid[i] = random < RANDOM_DENSITY ? 1 : 0;
        else if (state.modeId === 'wireworld') state.grid[i] = random < 0.2 ? 1 : random < 0.21 ? 2 : random < 0.22 ? 3 : 0;
        else state.grid[i] = random < 0.08 ? 1 : 0;
      }
    }
    state.nextGrid.fill(0);
    state.generation = 0;
    state.population = countPopulation(state.grid);
    recordHistory('random');
    updateStats();
    draw();
  }

  function toggleBoundary() {
    if (state.modeId === 'rule110') return;
    if (!prepareBoardEdit()) return;
    state.boundary = state.boundary === 'wrap' ? 'finite' : 'wrap';
    recordHistory('boundary');
    updateStats();
    draw();
  }

  function toggleGrid() {
    state.showGrid = !state.showGrid;
    els.gridButton.textContent = `网格线：${state.showGrid ? '开' : '关'}`;
    els.gridButton.classList.toggle('is-active', state.showGrid);
    draw();
  }

  function countPopulation(grid) {
    return globalThis.CONWAY_AUTOMATA.countPopulation(grid);
  }

  function updateStats() {
    els.generationValue.textContent = String(state.generation);
    els.populationValue.textContent = String(state.population);
    const fixedBoundary = state.modeId === 'rule110';
    els.boundaryValue.textContent = fixedBoundary ? '空白' : state.boundary === 'wrap' ? '环绕' : '有限';
    els.boundaryButton.textContent = `边界：${fixedBoundary ? '空白' : state.boundary === 'wrap' ? '环绕' : '有限'}`;
    els.boundaryButton.classList.toggle('is-active', !fixedBoundary && state.boundary === 'wrap');
    els.speedValue.textContent = `${state.speed} 步/秒`;
    if (state.modeId) els.populationLabel.textContent = globalThis.CONWAY_AUTOMATA.modes[state.modeId].populationLabel;
    updatePlayButtons();
  }

  // ===== 细胞突变 =====
  function loadMutationSettings() {
    state.mutationEnabled = false;
    state.mutationPreferStable = false;
    try {
      const raw = window.localStorage.getItem(MUTATION_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      state.mutationCount = clampInt(saved.count, 1, 1000, 10);
      state.mutationProbability = clamp(Number(saved.probability), 0, 1, 0.1);
      const ratios = normalizeRatios(Number(saved.deathRatio), Number(saved.moveRatio));
      state.mutationDeathRatio = ratios.death;
      state.mutationMoveRatio = ratios.move;
      // 旧设置缺少此字段时保持随机抽取，只有布尔值 true 才启用。
      state.mutationPreferStable = saved.preferStable === true;
    } catch (error) {
      // 存储损坏时回退到默认值。
    }
  }

  function persistMutationSettings() {
    try {
      window.localStorage.setItem(MUTATION_STORAGE_KEY, JSON.stringify({
        count: state.mutationCount,
        probability: state.mutationProbability,
        deathRatio: state.mutationDeathRatio,
        moveRatio: state.mutationMoveRatio,
        preferStable: state.mutationPreferStable
      }));
    } catch (error) {
      showToast('浏览器无法保存突变设置，请检查存储权限');
    }
  }

  function updateMutationButton() {
    els.mutationButton.textContent = '设置';
    els.mutationButton.title = state.modeId === 'conway'
      ? '细胞突变：' + (state.mutationEnabled ? '开' : '关')
      : '显示与主题设置';
    els.mutationButton.classList.toggle('is-active', state.modeId === 'conway' && state.mutationEnabled);
  }

  function openMutationSettings() {
    if (state.replayIoBusy) return;
    if (els.mutationModal.classList.contains('is-open')) return;
    cancelRegionSelection();
    finishGameDrawing(false);
    ensureHistory();
    state.mutationResumeRunning = state.running;
    state.mutationResumeDirection = state.playDirection;
    if (state.running) stopRunning();
    viewTools.clearKeys();
    const preferences = viewTools.preferences;
    themeTools.open(preferences);
    els.showKeysSetting.checked = preferences.showKeys;
    els.showStageHintSetting.checked = preferences.showStageHint;
    els.coordinatesSetting.checked = preferences.coordinates;
    els.magnifierShortcutSetting.checked = preferences.magnifierShortcut;
    els.mutationFields.hidden = state.modeId !== 'conway';
    els.mutationFields.disabled = state.reverseReadonly || state.modeId !== 'conway';
    els.mutationLockHelp.hidden = !state.reverseReadonly;
    els.mutationEnabled.checked = state.mutationEnabled;
    els.mutationPreferStable.checked = state.mutationPreferStable;
    els.mutationCount.value = String(state.mutationCount);
    els.mutationProbability.value = String(Math.round(state.mutationProbability * 100));
    setMutationRatio(Math.round(state.mutationMoveRatio * 100));
    els.mutationModal.classList.add('is-open');
    (state.modeId === 'conway' ? els.mutationEnabled : els.showKeysSetting).focus();
  }

  function closeMutationSettings(restoreRunning) {
    if (!els.mutationModal.classList.contains('is-open')) return;
    els.mutationModal.classList.remove('is-open');
    const shouldResume = restoreRunning && state.mutationResumeRunning;
    const direction = state.mutationResumeDirection;
    state.mutationResumeRunning = false;
    els.mutationButton.focus();
    if (shouldResume) startRunning(direction);
  }

  function cancelMutationSettings() {
    closeMutationSettings(true);
  }

  function saveMutationSettings() {
    if (state.replayIoBusy) return;
    const theme = themeTools.readDraft();
    if (!theme) return;
    const previousColor = viewTools.colors.cell;
    viewTools.savePreferences({ ...viewTools.preferences, showKeys: els.showKeysSetting.checked,
      showStageHint: els.showStageHintSetting.checked, coordinates: els.coordinatesSetting.checked,
      magnifierShortcut: els.magnifierShortcutSetting.checked, ...theme });
    if (viewTools.colors.cell !== previousColor) {
      draw();
      drawEditor();
      renderPresetLibrary();
      renderBrushPalette();
    }
    ensureHistory();
    const before = globalThis.CONWAY_HISTORY.fields
      .filter((field) => field.startsWith('mutation'))
      .map((field) => state[field]);
    if (!state.reverseReadonly && state.modeId === 'conway') {
      state.mutationCount = clampInt(els.mutationCount.value, 1, 1000, 10);
      state.mutationProbability = clamp(Number(els.mutationProbability.value) / 100, 0, 1, 0.1);
      const movePercent = clampInt(els.mutationRatioRange.value, 0, 100, 50);
      state.mutationDeathRatio = (100 - movePercent) / 100;
      state.mutationMoveRatio = movePercent / 100;
      state.mutationPreferStable = els.mutationPreferStable.checked;
      state.mutationEnabled = els.mutationEnabled.checked;
      const changed = globalThis.CONWAY_HISTORY.fields
        .filter((field) => field.startsWith('mutation'))
        .some((field, index) => state[field] !== before[index]);
      if (changed) {
        recordHistory('settings');
        persistMutationSettings();
      }
    }
    updateMutationButton();
    restartMutationTimer();
    closeMutationSettings(true);
    showToast('设置已保存');
  }

  function applyMutations() {
    if (state.modeId !== 'conway' || boardLocked()) return;
    if (!state.running || state.playDirection !== 'forward' || history.status().forward
      || state.drawing || !state.mutationEnabled || state.population === 0) return;
    ensureHistory();
    let changed = false;

    const candidates = selectMutationCells();
    for (const sourceIndex of candidates) {
      if (!state.grid[sourceIndex] || Math.random() >= state.mutationProbability) continue;
      if (Math.random() < state.mutationDeathRatio) {
        state.grid[sourceIndex] = 0;
        changed = true;
        continue;
      }

      const sourceX = sourceIndex % COLS;
      const sourceY = Math.floor(sourceIndex / COLS);
      const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const [dx, dy] = directions[Math.floor(Math.random() * directions.length)];
      let targetX = sourceX + dx;
      let targetY = sourceY + dy;

      if (state.boundary === 'wrap') {
        targetX = (targetX + COLS) % COLS;
        targetY = (targetY + ROWS) % ROWS;
      } else if (targetX < 0 || targetX >= COLS || targetY < 0 || targetY >= ROWS) {
        continue;
      }

      const targetIndex = targetY * COLS + targetX;
      if (state.grid[targetIndex]) continue;
      state.grid[sourceIndex] = 0;
      state.grid[targetIndex] = 1;
      changed = true;
    }

    if (!changed) return;
    state.nextGrid.fill(0);
    state.population = countPopulation(state.grid);
    recordHistory('mutation');
    updateStats();
    draw();
  }

  function selectMutationCells() {
    const alive = [];
    for (let index = 0; index < state.grid.length; index += 1) {
      if (state.grid[index]) alive.push(index);
    }
    for (let i = alive.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [alive[i], alive[j]] = [alive[j], alive[i]];
    }

    if (state.mutationPreferStable) {
      // 先洗牌再稳定排序，让相同连续存活代数的格子随机排列。
      alive.sort((a, b) => state.grid[b] - state.grid[a]);
    }
    return alive.slice(0, Math.min(state.mutationCount, alive.length));
  }

  function setMutationRatio(value) {
    // 仅修改弹窗草稿，保存后才应用到游戏。
    const movePercent = clampInt(value, 0, 100, 50);
    const deathPercent = 100 - movePercent;
    els.mutationRatioRange.value = String(movePercent);
    els.mutationDeathValue.textContent = `${deathPercent}%`;
    els.mutationMoveValue.textContent = `${movePercent}%`;
    els.mutationRatioRange.setAttribute('aria-valuetext', `死亡 ${deathPercent}%，移动 ${movePercent}%`);
  }

  function normalizeRatios(death, move) {
    const safeDeath = clamp(Number.isFinite(death) ? death : 50, 0, 100, 50);
    const safeMove = clamp(Number.isFinite(move) ? move : 50, 0, 100, 50);
    const total = safeDeath + safeMove;
    if (total <= 0) return { death: 0.5, move: 0.5 };
    return { death: safeDeath / total, move: safeMove / total };
  }

  function clamp(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  }

  function clampInt(value, min, max, fallback) {
    return Math.round(clamp(value, min, max, fallback));
  }

  // ===== 主画布绘制与鼠标操作 =====
  function toggleRegionSelection(action = 'save') {
    if (state.regionSelection?.action === action) { cancelRegionSelection(); return; }
    if (!state.modeId || modalOpen()) return;
    if (action === 'delete' && state.reverseReadonly) return;
    cancelRegionSelection();
    finishGameDrawing(false);
    stopRunning();
    closePresetActionMenu();
    // 让此前开始的预设拖拽失效，迟到的松开事件不能修改场地。
    state.historyNavigationId += 1;
    state.presetDrag = null;
    state.preview = null;
    state.regionSelection = { action, ready: false, pointerId: null, start: null, end: null };
    els.regionSelectionBox.classList.toggle('is-deleting', action === 'delete');
    els.regionSelectionHint.textContent = action === 'delete'
      ? '左键框选后确认删除 · 右键或 Esc 取消' : '左键拖出选框，松开即保存 · 右键或 Esc 取消';
    if (state.modeId === 'rule110') els.regionSelectionHint.textContent = action === 'delete'
      ? '从最底行拖选种子后确认删除 · 右键或 Esc 取消'
      : '框选任意单行保存种子 · 右键或 Esc 取消';
    els.regionSelectionHint.hidden = false;
    els.regionSelectionBox.hidden = true;
    updatePlayButtons();
    draw();
  }

  function releaseRegionPointer(selection) {
    const pointerId = selection.pointerId;
    selection.pointerId = null;
    if (pointerId !== null && gameCanvas.hasPointerCapture?.(pointerId)) gameCanvas.releasePointerCapture(pointerId);
  }

  function cancelRegionSelection() {
    const selection = state.regionSelection;
    if (!selection) return;
    state.regionSelection = null;
    releaseRegionPointer(selection);
    els.regionSelectionBox.hidden = true;
    els.regionSelectionHint.hidden = true;
    els.regionDeleteActions.hidden = true;
    updatePlayButtons();
  }

  function regionEndpoint(event) {
    const rect = gameCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
    return {
      x: Math.max(0, Math.min(COLS - 1, Math.floor((event.clientX - rect.left) / rect.width * COLS))),
      y: state.modeId === 'rule110' && state.regionSelection?.action === 'delete' ? ROWS - 1
        : Math.max(0, Math.min(ROWS - 1, Math.floor((event.clientY - rect.top) / rect.height * ROWS)))
    };
  }

  function updateRegionSelection(event) {
    const selection = state.regionSelection;
    if (!selection || selection.pointerId !== event.pointerId) return;
    const cell = regionEndpoint(event);
    if (!cell) return;
    selection.end = cell;
    const x = Math.min(selection.start.x, cell.x), y = Math.min(selection.start.y, cell.y);
    const width = Math.abs(selection.start.x - cell.x) + 1;
    const height = Math.abs(selection.start.y - cell.y) + 1;
    const style = els.regionSelectionBox.style;
    style.left = `${x / COLS * 100}%`;
    style.top = `${y / ROWS * 100}%`;
    style.width = `${width / COLS * 100}%`;
    style.height = `${height / ROWS * 100}%`;
    els.regionSelectionBox.hidden = false;
  }

  function extractRegionPattern(start, end) {
    const cells = [];
    const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x);
    const minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const value = state.grid[y * COLS + x];
        if (value) cells.push([x, y, value]);
      }
    }
    if (!cells.length) return null;
    const left = Math.min(...cells.map(([x]) => x)), top = Math.min(...cells.map(([, y]) => y));
    const right = Math.max(...cells.map(([x]) => x)), bottom = Math.max(...cells.map(([, y]) => y));
    return {
      mode: state.modeId, width: right - left + 1, height: bottom - top + 1,
      cells: cells.map(([x, y, value]) => state.modeId === 'conway' ? [x - left, y - top] : [x - left, y - top, value])
    };
  }

  function finishRegionSelection(event) {
    const selection = state.regionSelection;
    if (!selection || selection.pointerId !== event.pointerId) return;
    if (event.button === 2) { cancelRegionSelection(); return; }
    updateRegionSelection(event);
    releaseRegionPointer(selection);
    const shape = extractRegionPattern(selection.start, selection.end);
    if (!shape) {
      selection.ready = false;
      updatePlayButtons();
      els.regionSelectionBox.hidden = true;
      showToast('区域内没有方块，请重新框选');
      return;
    }
    if (selection.action === 'delete') {
      selection.ready = true;
      els.regionDeleteSummary.textContent = `已选 ${shape.cells.length} 个方块，确认后删除。可重新拖选。`;
      updatePlayButtons();
      return;
    }
    if (state.modeId === 'rule110' && shape.height !== 1) {
      selection.ready = false;
      updatePlayButtons();
      els.regionSelectionBox.hidden = true;
      showToast('Rule 110 种子必须是单行，请重新框选');
      return;
    }
    const id = getNextPresetId();
    const pattern = { id, label: `预设${id}`, ...shape };
    const presets = [...state.customPresets, pattern].sort((a, b) => a.id - b.id);
    // 先尝试写入完整候选数据，失败时不产生仅在本次页面存在的“已保存”预设。
    if (!persistCustomPresets(presets)) return;
    state.customPresets = presets;
    cancelRegionSelection();
    renderPresetLibrary();
    els.presetLibrary.scrollTop = els.presetLibrary.scrollHeight;
    showToast(`已保存为${pattern.label}`);
  }

  function confirmRegionDelete() {
    const selection = state.regionSelection;
    if (!selection || selection.action !== 'delete' || !selection.ready || selection.pointerId !== null
      || state.reverseReadonly || modalOpen()) return;
    ensureHistory();
    const minX = Math.min(selection.start.x, selection.end.x), maxX = Math.max(selection.start.x, selection.end.x);
    const minY = Math.min(selection.start.y, selection.end.y), maxY = Math.max(selection.start.y, selection.end.y);
    if (state.modeId === 'rule110' && (minY !== ROWS - 1 || maxY !== ROWS - 1)) return;
    let deleted = 0;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const index = y * COLS + x;
        if (state.grid[index]) deleted += 1;
        state.grid[index] = 0;
        state.nextGrid[index] = 0;
      }
    }
    state.population = countPopulation(state.grid);
    cancelRegionSelection();
    if (deleted) recordHistory('erase');
    updateStats();
    draw();
    showToast(`已删除 ${deleted} 个方块`);
  }

  function finishGameDrawing(resumeRunning) {
    const drawing = state.drawing;
    if (!drawing) return;
    state.drawing = null;
    if (gameCanvas.hasPointerCapture?.(drawing.pointerId)) gameCanvas.releasePointerCapture(drawing.pointerId);
    recordHistory(drawing.value > 0 ? 'draw' : 'erase');
    if (resumeRunning && drawing.resumeForward) startRunning();
  }

  function bindGameCanvasEvents() {
    gameCanvas.addEventListener('contextmenu', (event) => event.preventDefault());
    gameCanvas.addEventListener('pointerdown', (event) => {
      if (state.regionSelection) {
        event.preventDefault();
        if (event.button === 2) { cancelRegionSelection(); return; }
        const cell = canvasToCell(gameCanvas, event.clientX, event.clientY);
        if (event.button !== 0 || state.regionSelection.pointerId !== null || !cell) return;
        if (state.modeId === 'rule110' && state.regionSelection.action === 'delete' && cell.y !== ROWS - 1) return;
        Object.assign(state.regionSelection, { ready: false, pointerId: event.pointerId, start: cell, end: cell });
        updatePlayButtons();
        gameCanvas.setPointerCapture?.(event.pointerId);
        updateRegionSelection(event);
        return;
      }
      if (boardLocked()) return;
      if (state.drawing || (event.button !== 0 && event.button !== 2)) return;
      event.preventDefault();
      const cell = canvasToCell(gameCanvas, event.clientX, event.clientY);
      if (!cell) return;
      if (state.modeId === 'rule110' && cell.y !== ROWS - 1) return;
      ensureHistory();
      const resumeForward = state.running && state.playDirection === 'forward';
      stopRunning();
      const value = event.button === 2 ? 0 : state.brushState;
      const line = event.button === 0 && state.lineDrawing;
      const dragAllowed = line || event.button === 2 || state.modeId !== 'wireworld' || value === 1;
      state.drawing = { pointerId: event.pointerId, value, resumeForward, dragAllowed, lastCell: cell, line, axis: null, startCell: cell };
      gameCanvas.setPointerCapture?.(event.pointerId);
      updatePlayButtons();
      setCell(cell.x, cell.y, state.drawing.value);
    });
    gameCanvas.addEventListener('pointermove', (event) => {
      if (state.regionSelection) {
        if (event.buttons & 2) cancelRegionSelection();
        else updateRegionSelection(event);
        return;
      }
      if (boardLocked()) return;
      if (!state.drawing || !state.drawing.dragAllowed || event.pointerId !== state.drawing.pointerId) return;
      const cell = linePointerCell(gameCanvas, event, state.drawing);
      if (cell) {
        paintGameLine(state.drawing.lastCell, cell, state.drawing.value);
        state.drawing.lastCell = cell;
      }
    });
    const finishDrawing = (event) => {
      if (state.regionSelection) { finishRegionSelection(event); return; }
      if (!state.drawing || event.pointerId !== state.drawing.pointerId) return;
      const cell = linePointerCell(gameCanvas, event, state.drawing);
      if (cell && state.drawing.dragAllowed) {
        paintGameLine(state.drawing.lastCell, cell, state.drawing.value);
        state.drawing.lastCell = cell;
      }
      finishGameDrawing(true);
    };
    gameCanvas.addEventListener('pointerup', finishDrawing);
    const cancelDrawing = (event) => {
      if (state.regionSelection?.pointerId === event.pointerId) cancelRegionSelection();
      if (state.drawing && event.pointerId === state.drawing.pointerId) finishGameDrawing(false);
    };
    gameCanvas.addEventListener('pointercancel', cancelDrawing);
    gameCanvas.addEventListener('lostpointercapture', cancelDrawing);
    gameCanvas.addEventListener('pointerleave', (event) => {
      if (state.drawing && event.pointerId === state.drawing.pointerId && !gameCanvas.hasPointerCapture?.(event.pointerId)) finishGameDrawing(false);
    });
  }

  function setCell(x, y, value) {
    if (boardLocked()) return;
    if (state.modeId === 'rule110' && y !== ROWS - 1) return;
    const index = y * COLS + x;
    const previous = state.grid[index];
    if (state.modeId === 'conway' && value > 0 && previous > 0) return;
    if (previous === value) return;
    if (!state.drawing) prepareBoardEdit();
    state.grid[index] = state.modeId === 'conway' && value > 0 ? 1 : value;
    if ((previous > 0) !== (value > 0)) state.population += value > 0 ? 1 : -1;
    state.nextGrid[index] = 0;
    if (!state.drawing) recordHistory(value ? 'draw' : 'erase');
    updateStats();
    draw();
  }

  function paintGameLine(from, to, value) {
    let changed = false;
    drawCellLine(from, to, (x, y) => {
      if (state.modeId === 'rule110' && y !== ROWS - 1) return;
      const index = y * COLS + x;
      const previous = state.grid[index];
      if (state.modeId === 'conway' && value > 0 && previous > 0) return;
      if (previous === value) return;
      state.grid[index] = state.modeId === 'conway' && value > 0 ? 1 : value;
      if ((previous > 0) !== (value > 0)) state.population += value > 0 ? 1 : -1;
      state.nextGrid[index] = 0;
      changed = true;
    });
    if (changed) { updateStats(); draw(); }
  }

  function canvasToCell(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) return null;
    const cols = canvas === gameCanvas ? COLS : state.editorCols;
    const rows = canvas === gameCanvas ? ROWS : state.editorRows;
    return {
      x: Math.floor(((clientX - rect.left) / rect.width) * cols),
      y: Math.floor(((clientY - rect.top) / rect.height) * rows)
    };
  }

  function drawCellLine(from, to, visit) {
    if (!from || !to) return;
    let x = from.x, y = from.y;
    const dx = Math.abs(to.x - from.x), sx = from.x < to.x ? 1 : -1;
    const dy = -Math.abs(to.y - from.y), sy = from.y < to.y ? 1 : -1;
    let error = dx + dy;
    while (true) {
      visit(x, y);
      if (x === to.x && y === to.y) break;
      const doubled = error * 2;
      if (doubled >= dy) { error += dy; x += sx; }
      if (doubled <= dx) { error += dx; y += sy; }
    }
  }

  function draw() {
    viewTools.scheduleDraw();
    const { width, height } = state.gameView;
    if (!width || !height) return;
    gameCtx.clearRect(0, 0, width, height);
    const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, state.modeId || 'conway');
    gameCtx.fillStyle = colors[0];
    gameCtx.fillRect(0, 0, width, height);

    const cellWidth = width / COLS;
    const cellHeight = height / ROWS;
    const showGrid = state.showGrid && Math.min(cellWidth, cellHeight) >= 6;
    const gap = showGrid ? Math.min(0.9, Math.max(0.35, cellWidth * 0.06)) : 0;

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const value = state.grid[y * COLS + x];
        if (!value) continue;
        gameCtx.fillStyle = colors[state.modeId === 'conway' ? 1 : value] || colors[1];
        gameCtx.fillRect(x * cellWidth + gap, y * cellHeight + gap, Math.max(1, cellWidth - gap * 2), Math.max(1, cellHeight - gap * 2));
      }
    }

    if (state.preview) drawPreview(state.preview, cellWidth, cellHeight);

    if (showGrid) {
      gameCtx.beginPath();
      gameCtx.strokeStyle = 'rgba(130, 211, 215, 0.105)';
      gameCtx.lineWidth = 1;
      for (let x = 1; x < COLS; x += 1) {
        const px = Math.round(x * cellWidth) + 0.5;
        gameCtx.moveTo(px, 0);
        gameCtx.lineTo(px, height);
      }
      for (let y = 1; y < ROWS; y += 1) {
        const py = Math.round(y * cellHeight) + 0.5;
        gameCtx.moveTo(0, py);
        gameCtx.lineTo(width, py);
      }
      gameCtx.stroke();
    }
  }

  function drawPreview(preview, cellWidth, cellHeight) {
    const placement = getPlacementCells(preview.pattern, preview.anchor.x, preview.anchor.y);
    const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, state.modeId);
    const gap = state.showGrid && Math.min(cellWidth, cellHeight) >= 6 ? 0.7 : 0;
    placement.forEach(({ x, y, state: cellState }) => {
      gameCtx.fillStyle = state.modeId === 'conway'
        ? viewTools.colors.preview : colors[cellState] || viewTools.colors.preview;
      gameCtx.globalAlpha = state.modeId === 'conway' ? 1 : 0.48;
      gameCtx.fillRect(x * cellWidth + gap, y * cellHeight + gap, Math.max(1, cellWidth - gap * 2), Math.max(1, cellHeight - gap * 2));
    });
    gameCtx.globalAlpha = 1;
  }

  // ===== 预设放置、翻转与渲染 =====
  function getPresetEntries(modeId = state.modeId) {
    const systemEntries = Object.entries(SYSTEM_PRESETS[modeId] || {}).map(([id, pattern]) => ({
      ...pattern,
      key: `system:${id}`,
      type: 'system'
    }));
    const customEntries = state.customPresets.filter((pattern) => (pattern.mode || 'conway') === modeId).map((pattern) => ({
      ...pattern,
      key: `custom:${pattern.id}`,
      type: 'custom'
    }));
    return [...systemEntries, ...customEntries];
  }

  function getAllPresetEntries() {
    return Object.keys(globalThis.CONWAY_AUTOMATA.modes).flatMap((modeId) => getPresetEntries(modeId));
  }

  function getTransformedPattern(entry) {
    const transform = state.presetTransforms[entry.key];
    if (transform) {
      return {
        ...entry,
        width: transform.width,
        height: transform.height,
        cells: transform.cells.map(([x, y, value = 1]) => (entry.mode || 'conway') === 'conway' ? [x, y] : [x, y, value])
      };
    }
    return {
      ...entry,
      cells: entry.cells.map(([x, y, value = 1]) => (entry.mode || 'conway') === 'conway' ? [x, y] : [x, y, value])
    };
  }

  function transformPattern(pattern, operation) {
    if (operation === 'flipX') {
      return {
        ...pattern,
        cells: pattern.cells.map(([x, y, value = 1]) => (pattern.mode || 'conway') === 'conway'
          ? [pattern.width - 1 - x, y] : [pattern.width - 1 - x, y, value])
      };
    }
    if (operation === 'rotateCW' || operation === 'rotateCCW') {
      const clockwise = operation === 'rotateCW';
      return {
        ...pattern,
        width: pattern.height,
        height: pattern.width,
        cells: pattern.cells.map(([x, y, value = 1]) => {
          const rotated = clockwise ? [pattern.height - 1 - y, x] : [y, pattern.width - 1 - x];
          if ((pattern.mode || 'conway') !== 'conway') rotated.push(value);
          return rotated;
        })
      };
    }
    return pattern;
  }

  function applyPresetTransform(entry, operation) {
    if (entry.mode === 'rule110' && (operation === 'rotateCW' || operation === 'rotateCCW')) return;
    const transformed = transformPattern(getTransformedPattern(entry), operation);
    state.presetTransforms[entry.key] = {
      width: transformed.width,
      height: transformed.height,
      cells: transformed.cells.map(([x, y, value = 1]) => (entry.mode || 'conway') === 'conway' ? [x, y] : [x, y, value])
    };
    renderPresetLibrary();
  }

  function getPlacementCells(pattern, anchorX, anchorY) {
    const originX = anchorX - Math.floor(pattern.width / 2);
    const originY = anchorY - Math.floor(pattern.height / 2);
    const cells = [];
    const seen = new Set();

    pattern.cells.forEach(([x, y, value = 1]) => {
      let targetX = originX + x;
      let targetY = originY + y;

      if (state.modeId === 'rule110') targetY = ROWS - 1;
      if (state.boundary === 'wrap') {
        targetX = (targetX + COLS) % COLS;
        targetY = (targetY + ROWS) % ROWS;
      } else if (targetX < 0 || targetX >= COLS || targetY < 0 || targetY >= ROWS) {
        return;
      }

      const key = targetY * COLS + targetX;
      if (!seen.has(key)) {
        seen.add(key);
        cells.push({ x: targetX, y: targetY, state: value });
      }
    });
    return cells;
  }

  function bindPresetPointer(card, entry) {
    card.addEventListener('pointerdown', (event) => {
      if (state.presetRename?.card === card) return;
      if (event.button === 0) closePresetActionMenu();
      if (boardLocked()) return;
      if (event.target.closest('button')) return;
      if (event.button !== 0) return;
      event.preventDefault();

      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      const pattern = getTransformedPattern(entry);
      const navigationId = state.historyNavigationId;
      let dragging = false;
      card.setPointerCapture?.(pointerId);

      const move = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        if (navigationId !== state.historyNavigationId) return;
        const distance = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
        if (!dragging && distance > 5) dragging = true;
        if (!dragging) return;
        state.presetDrag = { pattern };
        const cell = canvasToCell(gameCanvas, moveEvent.clientX, moveEvent.clientY);
        state.preview = cell ? { pattern, anchor: cell } : null;
        draw();
      };

      const finish = (finishEvent) => {
        if (finishEvent.pointerId !== pointerId) return;
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', finish);
        document.removeEventListener('pointercancel', finish);
        if (card.hasPointerCapture?.(pointerId)) card.releasePointerCapture(pointerId);

        const cell = canvasToCell(gameCanvas, finishEvent.clientX, finishEvent.clientY);
        // 回看已经换了场地，旧拖拽不能再往恢复后的状态放置。
        const sameScene = navigationId === state.historyNavigationId;
        if (!boardLocked() && sameScene && finishEvent.type === 'pointerup' && dragging && cell) {
          placePattern(pattern, cell.x, cell.y, false);
          showToast(`已放置${pattern.label}`);
        } else if (sameScene && finishEvent.type === 'pointerup' && !dragging) {
          showToast('预设只能拖拽到场地');
        }

        state.presetDrag = null;
        state.preview = null;
        draw();
      };

      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', finish);
      document.addEventListener('pointercancel', finish);
    });
  }

  function placePattern(pattern, anchorX, anchorY, clearFirst) {
    if (!prepareBoardEdit()) return;
    if (clearFirst) {
      // 清空并放置属于同一次操作，不能产生中间的空白历史。
      state.grid.fill(0);
      state.generation = 0;
    }
    const cells = getPlacementCells(pattern, anchorX, anchorY);
    cells.forEach(({ x, y, state: cellState }) => {
      const index = y * COLS + x;
      if (state.modeId === 'conway') {
        if (!state.grid[index]) state.grid[index] = 1;
      } else {
        state.grid[index] = cellState;
      }
    });
    state.nextGrid.fill(0);
    state.population = countPopulation(state.grid);
    recordHistory('preset');
    updateStats();
    draw();
  }

  function renderPresetLibrary() {
    closePresetActionMenu();
    closePresetRename(false);
    els.libraryHelp.textContent = DEFAULT_LIBRARY_HELP;
    els.presetLibrary.replaceChildren();
    const entries = getPresetEntries();

    entries.forEach((entry) => {
      const card = document.createElement('article');
      card.className = 'preset-card';
      card.setAttribute('aria-label', `${entry.label}，左键拖拽放置，右键打开菜单`);
      card.setAttribute('role', 'group');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-haspopup', 'menu');
      card.setAttribute('aria-expanded', 'false');
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openPresetActionMenu(entry, card, { x: event.clientX, y: event.clientY });
      });
      card.addEventListener('keydown', (event) => {
        if (state.presetRename?.card === card) return;
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          event.stopPropagation();
          openPresetActionMenu(entry, card);
        } else if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
        }
      });

      const thumb = document.createElement('canvas');
      thumb.className = 'preset-thumb';
      thumb.width = 240;
      thumb.height = 120;
      thumb.setAttribute('aria-hidden', 'true');
      renderPatternThumb(thumb, getTransformedPattern(entry));

      const cardTop = document.createElement('div');
      cardTop.className = 'preset-card-top';
      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = entry.label;
      name.title = entry.label;
      const kind = document.createElement('span');
      kind.className = 'preset-kind';
      kind.textContent = entry.type === 'system' ? '系统' : '自定义';

      const footer = document.createElement('div');
      footer.className = 'preset-card-footer';
      footer.append(name);
      if (entry.type === 'system') {
        const systemLabel = document.createElement('span');
        systemLabel.className = 'preset-system-label';
        systemLabel.textContent = '系统预设';
        cardTop.append(systemLabel);
      } else {
        cardTop.append(kind);
      }

      card.append(cardTop, thumb, footer);
      bindPresetPointer(card, entry);
      els.presetLibrary.appendChild(card);
    });
  }

  function closePresetActionMenu(restoreFocus = false) {
    if (!state.presetMenu) return;
    const menu = state.presetMenu;
    const anchor = state.presetMenuButton;
    state.presetMenu = null;
    state.presetMenuButton = null;
    anchor?.setAttribute('aria-expanded', 'false');
    menu.remove?.();
    if (restoreFocus && anchor?.isConnected !== false) anchor?.focus();
  }

  function openPresetActionMenu(entry, anchor, position = null) {
    if (modalOpen() || state.presetRename || state.drawing || state.editorDrawing || state.presetDrag) return;
    closePresetActionMenu();

    const menu = document.createElement('div');
    menu.className = 'preset-action-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', `${entry.label}操作`);
    menu.addEventListener('pointerdown', (event) => event.stopPropagation());
    menu.addEventListener('contextmenu', (event) => { event.preventDefault(); event.stopPropagation(); });
    menu.addEventListener('keydown', (event) => {
      // 菜单内的空格、方向键等不应同时操作游戏。
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Tab') {
        if (event.key === 'Escape') event.preventDefault();
        closePresetActionMenu(true);
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = Array.from(menu.children);
        const current = items.indexOf(document.activeElement);
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[index]?.focus();
      }
    });

    const actions = [];
    if (entry.type === 'system') {
      actions.push({ label: '复制一份', action: () => duplicatePreset(entry) });
    } else {
      actions.push({ label: '改名', action: () => openPresetRename(entry, anchor) });
      actions.push({ label: '删除', action: () => deletePreset(entry.id), danger: true });
    }
    actions.push({ label: '左右翻转', action: () => applyPresetTransform(entry, 'flipX') });
    if (entry.mode !== 'rule110') {
      actions.push({ label: '顺时针旋转 90°', action: () => applyPresetTransform(entry, 'rotateCW') });
      actions.push({ label: '逆时针旋转 90°', action: () => applyPresetTransform(entry, 'rotateCCW') });
    }

    actions.forEach(({ label, action, danger }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = danger ? 'preset-action-menu-item is-danger' : 'preset-action-menu-item';
      button.textContent = label;
      button.setAttribute('role', 'menuitem');
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        closePresetActionMenu(true);
        action();
      });
      menu.appendChild(button);
    });

    document.body.appendChild(menu);
    const viewportWidth = Number(window.innerWidth) || 1200;
    const viewportHeight = Number(window.innerHeight) || 800;
    menu.style.maxWidth = `${Math.max(0, viewportWidth - 16)}px`;
    menu.style.maxHeight = `${Math.max(0, viewportHeight - 16)}px`;
    const anchorRect = anchor.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const menuWidth = menuRect.width || 170;
    const menuHeight = menuRect.height || actions.length * 34 + 12;
    const desiredX = Number.isFinite(position?.x) ? position.x : anchorRect.left;
    const desiredY = Number.isFinite(position?.y) ? position.y : anchorRect.bottom + 4;
    const left = Math.min(Math.max(8, desiredX), Math.max(8, viewportWidth - menuWidth - 8));
    const top = Math.min(Math.max(8, desiredY), Math.max(8, viewportHeight - menuHeight - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    state.presetMenu = menu;
    state.presetMenuButton = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    menu.children[0]?.focus();
  }

  function renderPatternThumb(canvas, pattern) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const mode = pattern.mode || state.modeId || 'conway';
    const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, mode);
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, width, height);
    const cell = Math.min((width - 28) / pattern.width, (height - 24) / pattern.height);
    const startX = (width - cell * pattern.width) / 2;
    const startY = (height - cell * pattern.height) / 2;
    pattern.cells.forEach(([x, y, value = 1]) => {
      ctx.fillStyle = colors[mode === 'conway' ? 1 : value] || colors[1];
      ctx.fillRect(startX + x * cell + 0.8, startY + y * cell + 0.8, Math.max(1, cell - 1.6), Math.max(1, cell - 1.6));
    });
  }

  // ===== 自定义预设持久化 =====
  function loadCustomPresets() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      state.customPresets = parsed.filter(isValidPreset).map((preset) => ({
        id: Number(preset.id),
        label: String(preset.label),
        mode: preset.mode || 'conway',
        width: Number(preset.width),
        height: Number(preset.height),
        cells: preset.cells.map(([x, y, value = 1]) => preset.mode === 'wireworld' || preset.mode === 'brain'
          ? [Number(x), Number(y), Number(value)] : [Number(x), Number(y)])
      })).sort((a, b) => a.id - b.id);
    } catch (error) {
      state.customPresets = [];
    }
  }

  function isValidPreset(preset) {
    const mode = preset?.mode || 'conway';
    const validState = (value) => mode === 'conway' ? value === 1
      : mode === 'wireworld' ? Number.isInteger(value) && value >= 1 && value <= 3
        : mode === 'brain' ? value === 1 || value === 2
          : mode === 'rule110' ? value === 1 : false;
    return preset && globalThis.CONWAY_AUTOMATA.modes[mode]
      && Number.isInteger(Number(preset.id)) && Number(preset.id) > 0 && Number(preset.width) > 0 && Number(preset.height) > 0 &&
      (mode !== 'rule110' || Number(preset.height) === 1) &&
      Number(preset.width) <= COLS && Number(preset.height) <= ROWS && Array.isArray(preset.cells) && preset.cells.length > 0 &&
      preset.cells.every((cell) => Array.isArray(cell) && (cell.length === 2 || cell.length === 3)
        && Number.isInteger(Number(cell[0])) && Number.isInteger(Number(cell[1]))
        && validState(cell.length === 3 ? Number(cell[2]) : 1) &&
        Number(cell[0]) >= 0 && Number(cell[0]) < Number(preset.width) && Number(cell[1]) >= 0 && Number(cell[1]) < Number(preset.height));
  }

  function persistCustomPresets(presets = state.customPresets) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
      return true;
    } catch (error) {
      showToast('浏览器无法保存预设，请检查存储权限');
      return false;
    }
  }

  function deletePreset(id) {
    const preset = state.customPresets.find((item) => item.id === id);
    state.customPresets = state.customPresets.filter((item) => item.id !== id);
    delete state.presetTransforms[`custom:${id}`];
    persistCustomPresets();
    renderPresetLibrary();
    if (preset) showToast(`已删除${preset.label}`);
  }

  function getNextPresetId() {
    const used = new Set(state.customPresets.map((preset) => preset.id));
    let nextId = 1;
    while (used.has(nextId)) nextId += 1;
    return nextId;
  }

  // ===== 重命名自定义预设 =====
  function openPresetRename(entry, card) {
    const footer = card.querySelector('.preset-card-footer');
    const name = footer.querySelector('.preset-name');
    if (state.presetRename || !state.customPresets.some((item) => item.id === entry.id)) return;
    cancelRegionSelection();
    viewTools.clearKeys();
    const input = document.createElement('input');
    input.className = 'preset-rename-input';
    input.type = 'text';
    input.maxLength = MAX_PRESET_LABEL;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = entry.label;
    input.setAttribute('aria-label', '形状名称');
    input.setAttribute('aria-describedby', 'presetRenameError');
    const error = document.createElement('span');
    error.id = 'presetRenameError';
    error.className = 'preset-rename-error';
    error.hidden = true;
    error.setAttribute('role', 'alert');

    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        if (event.key === 'Enter') saveRenamePreset();
        else closePresetRename();
      }
    });
    input.addEventListener('blur', () => {
      if (state.presetRename?.input === input) closePresetRename(false);
    });
    state.presetRename = { entry, card, footer, name, input, error };
    card.classList.add('is-renaming');
    footer.append(input, error);
    input.focus({ preventScroll: true });
    input.select();
  }

  function closePresetRename(restoreFocus = true) {
    const draft = state.presetRename;
    if (!draft) return;
    state.presetRename = null;
    draft.card.classList.remove('is-renaming');
    draft.footer.replaceChildren(draft.name);
    if (restoreFocus) draft.card.focus({ preventScroll: true });
  }

  function setRenameError(message) {
    const { error, input } = state.presetRename;
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }

  function saveRenamePreset() {
    const draft = state.presetRename;
    if (!draft) return;
    const { entry, card, input } = draft;
    const preset = state.customPresets.find((item) => item.id === entry.id);
    if (!preset) {
      closePresetRename();
      return;
    }

    const name = input.value.trim().slice(0, MAX_PRESET_LABEL);
    if (!name) {
      setRenameError('名称不能为空');
      return;
    }
    if (state.customPresets.some((item) => item.id !== preset.id && item.label === name)) {
      setRenameError('已经有同名的形状，请换一个名称');
      return;
    }
    if (name === preset.label) {
      closePresetRename();
      return;
    }

    const updated = state.customPresets.map((item) => item === preset ? { ...item, label: name } : item);
    if (!persistCustomPresets(updated)) {
      setRenameError('无法保存名称，请重试');
      return;
    }
    state.customPresets = updated;
    entry.label = name;
    draft.name.textContent = name;
    draft.name.title = name;
    card.setAttribute('aria-label', `${name}，左键拖拽放置，右键打开菜单`);
    closePresetRename();
    showToast(`已改名为${name}`);
  }

  // ===== 预设导出与导入 =====
  async function exportAllPresets() {
    if (state.presetExportBusy) return false;
    cancelRegionSelection();
    closePresetActionMenu();
    state.presetExportBusy = true;
    els.exportPresetsButton.disabled = true;
    try {
      const entries = getAllPresetEntries();
      if (!entries.length) throw new Error('预设库是空的，没有可导出的形状');
      // 使用与导入相同的上限，避免生成本程序无法再导入的备份。
      if (entries.length > MAX_IMPORT_PRESETS) throw new Error(`形状总数超过 ${MAX_IMPORT_PRESETS} 个，无法导出单个备份文件`);
      const contents = buildPresetPayload(entries);
      if (new TextEncoder().encode(contents).byteLength > MAX_IMPORT_BYTES) throw new Error('形状备份超过文件大小上限，无法导出');
      // 原生分支保留实际保存路径、取消和错误提示。
      if (canSaveWithDialog()) return await savePresetsWithDialog(entries, contents);
      if (!downloadPresetFile(entries, contents)) return false;
      showToast(`已导出全部游戏的 ${entries.length} 个形状`);
      return true;
    } catch (error) {
      showToast(error?.message || '导出失败');
      return false;
    } finally {
      state.presetExportBusy = false;
      els.exportPresetsButton.disabled = false;
    }
  }

  function presetFileName() {
    return `conway-life-presets-${dateStamp(new Date())}.json`;
  }

  function buildPresetPayload(entries) {
    return JSON.stringify({
      type: PRESET_FILE_TYPE,
      version: PRESET_FILE_VERSION,
      exportedAt: new Date().toISOString(),
      presets: entries.map((entry) => ({
        label: entry.label,
        mode: entry.mode || 'conway',
        width: entry.width,
        height: entry.height,
        cells: entry.cells.map(([x, y, value = 1]) => entry.mode === 'wireworld' || entry.mode === 'brain'
          ? [x, y, value] : [x, y])
      }))
    });
  }

  function canSaveWithDialog() {
    // Tauri 桌面版开了 withGlobalTauri，能直接调用 Rust 侧命令。
    return Boolean(globalThis.__TAURI__?.core?.invoke);
  }

  function savePresetsWithDialog(entries, contents = buildPresetPayload(entries)) {
    return globalThis.__TAURI__.core
      .invoke('export_presets_file', {
        fileName: presetFileName(),
        contents
      })
      .then((savedPath) => {
        if (!savedPath) {
          showToast('已取消导出');
          return false;
        }
        showToast(`已保存到 ${savedPath}`);
        return true;
      })
      .catch((error) => {
        const detail = error && error.message ? error.message : String(error);
        showToast(`导出失败：${detail}`);
        return false;
      });
  }

  function downloadPresetFile(entries, contents = buildPresetPayload(entries)) {
    if (typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') {
      showToast('当前环境不支持导出文件');
      return false;
    }

    const blob = new Blob([contents], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = presetFileName();
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }

  function dateStamp(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  }

  function importPresetsFromFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      showToast('文件过大，可能不是预设文件');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => showToast('无法读取所选文件');
    reader.onload = () => {
      try {
        const result = mergeImportedPresets(String(reader.result));
        renderPresetLibrary();
        els.presetLibrary.scrollTop = els.presetLibrary.scrollHeight;
        const details = [`已导入 ${result.count} 个预设`];
        if (result.duplicates) details.push(`跳过 ${result.duplicates} 个重复项`);
        if (result.skipped) details.push(`跳过 ${result.skipped} 个无效项`);
        if (result.renamed) details.push(`${result.renamed} 个重名预设已加数字区分`);
        showToast(details.join('，'));
      } catch (error) {
        showToast(error && error.message ? error.message : '导入失败');
      }
    };
    reader.readAsText(file);
  }

  function parsePresetFile(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error('文件不是有效的 JSON');
    }

    if (!Array.isArray(data) && data?.type && data.type !== PRESET_FILE_TYPE) throw new Error('文件类型不是预设库');
    if (!Array.isArray(data) && data?.version !== undefined && data.version !== 1 && data.version !== PRESET_FILE_VERSION) {
      throw new Error('不支持此预设文件版本');
    }
    // 兼容旧的纯预设数组及 v1 文件。
    const list = Array.isArray(data)
      ? data
      : (data && Array.isArray(data.presets) ? data.presets : null);
    if (!list) throw new Error('文件里没有预设数据');
    if (!list.length) throw new Error('文件里没有预设');
    if (list.length > MAX_IMPORT_PRESETS) throw new Error(`一次最多导入 ${MAX_IMPORT_PRESETS} 个预设`);
    return list;
  }

  function normalizeImportedPreset(entry) {
    if (!entry || typeof entry !== 'object') return null;
    if (!Array.isArray(entry.cells) || !entry.cells.length) return null;
    const mode = entry.mode || 'conway';
    if (!globalThis.CONWAY_AUTOMATA.modes[mode]) return null;

    const unique = new Map();
    for (const cell of entry.cells) {
      if (!Array.isArray(cell) || (cell.length !== 2 && cell.length !== 3)) return null;
      const x = Number(cell[0]);
      const y = Number(cell[1]);
      const value = cell.length === 3 ? Number(cell[2]) : 1;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return null;
      const validState = mode === 'conway' ? value === 1
        : mode === 'wireworld' ? Number.isInteger(value) && value >= 1 && value <= 3
          : mode === 'brain' ? value === 1 || value === 2
            : mode === 'rule110' ? value === 1 : false;
      if (!validState) return null;
      unique.set(`${x},${y}`, mode === 'conway' ? [x, y] : [x, y, value]);
    }

    // 与编辑器保存一致：按活细胞范围裁剪外围空白，再据此确定宽高。
    const cells = [...unique.values()];
    const minX = Math.min(...cells.map(([x]) => x));
    const minY = Math.min(...cells.map(([, y]) => y));
    const normalized = cells.map(([x, y, value]) => mode === 'conway' ? [x - minX, y - minY] : [x - minX, y - minY, value]);
    const width = Math.max(...normalized.map(([x]) => x)) + 1;
    const height = Math.max(...normalized.map(([, y]) => y)) + 1;
    if (width > COLS || height > ROWS) return null;
    if (mode === 'rule110' && height !== 1) return null;

    normalized.sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
    return { mode, width, height, cells: normalized };
  }

  function normalizeImportedLabel(value, fallbackId) {
    const text = typeof value === 'string' ? value.trim().slice(0, MAX_PRESET_LABEL) : '';
    return text || `预设${fallbackId}`;
  }

  function presetShapeKey(preset) {
    const normalized = normalizeImportedPreset(preset);
    if (!normalized) return null;
    // 名称、编号、外围空白和原始坐标顺序都不影响形状身份。
    return JSON.stringify([normalized.mode, normalized.cells.map(([x, y, value = 1]) => [x, y, value])]);
  }

  function uniqueImportedLabel(label, usedNames) {
    if (!usedNames.has(label)) return label;
    for (let number = 1; ; number += 1) {
      const suffix = String(number);
      const candidate = label.slice(0, MAX_PRESET_LABEL - suffix.length) + suffix;
      if (!usedNames.has(candidate)) return candidate;
    }
  }

  function mergeImportedPresets(text) {
    const list = parsePresetFile(text);
    const existing = getAllPresetEntries();
    const knownShapes = new Set(existing.map(presetShapeKey).filter((key) => key !== null));
    const usedNames = new Set(existing.map((preset) => preset.label));
    const used = new Set(state.customPresets.map((preset) => preset.id));
    const accepted = [];
    let skipped = 0;
    let duplicates = 0;
    let renamed = 0;

    list.forEach((entry) => {
      const pattern = normalizeImportedPreset(entry);
      if (!pattern) {
        skipped += 1;
        return;
      }
      const key = presetShapeKey(pattern);
      if (knownShapes.has(key)) {
        duplicates += 1;
        return;
      }
      // 只有实际新增的形状才占用编号和名称；同一文件中先出现的形状优先。
      let nextId = 1;
      while (used.has(nextId)) nextId += 1;
      used.add(nextId);
      const originalLabel = normalizeImportedLabel(entry.label, nextId);
      const label = uniqueImportedLabel(originalLabel, usedNames);
      if (label !== originalLabel) renamed += 1;
      knownShapes.add(key);
      usedNames.add(label);
      accepted.push({
        id: nextId,
        label,
        mode: pattern.mode,
        width: pattern.width,
        height: pattern.height,
        cells: pattern.cells
      });
    });

    if (!accepted.length && !duplicates) throw new Error('文件里没有可导入的预设');
    if (accepted.length) {
      const candidate = [...state.customPresets, ...accepted].sort((a, b) => a.id - b.id);
      if (!persistCustomPresets(candidate)) throw new Error('无法保存导入的预设，原预设库已保留');
      state.customPresets = candidate;
    }
    return { count: accepted.length, skipped, duplicates, renamed };
  }

  // ===== 形状管理弹窗 =====
  function openShapeManager() {
    cancelRegionSelection();
    viewTools.clearKeys();
    if (els.shapeManagerModal.classList.contains('is-open')) return;
    renderShapeManager();
    els.shapeManagerModal.classList.add('is-open');
    els.closeShapeManagerButton.focus();
  }

  function closeShapeManager() {
    if (!els.shapeManagerModal.classList.contains('is-open')) return;
    els.shapeManagerModal.classList.remove('is-open');
    els.openShapeManagerButton.focus();
  }

  function renderShapeManager() {
    els.shapeManagerList.replaceChildren();
    els.shapeManagerHelp.textContent = state.modeId === 'rule110'
      ? 'Rule 110 使用单行种子，二维编辑器不可用。可在场地框选单行另存；预设库菜单支持改名、删除和左右翻转。'
      : '点形状卡片进入编辑器修改；系统预设不能直接修改，先“复制一份”就能自由改。';

    if (state.modeId !== 'rule110') {
      const createCard = document.createElement('button');
      createCard.type = 'button';
      createCard.className = 'shape-manager-card is-new';
      createCard.textContent = '＋ 新建空白形状';
      createCard.addEventListener('click', openEditor);
      els.shapeManagerList.appendChild(createCard);
    }

    getPresetEntries().forEach((entry) => {
      const card = document.createElement('article');
      card.className = 'shape-manager-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', entry.type === 'system'
        ? `${entry.label}，系统预设，不能直接修改`
        : `修改${entry.label}`);
      if (state.modeId === 'rule110') {
        card.setAttribute('aria-label', `${entry.label}，单行种子，二维编辑器不可用`);
        card.setAttribute('role', 'group');
        card.setAttribute('tabindex', '-1');
      }

      const thumb = document.createElement('canvas');
      thumb.className = 'shape-manager-thumb';
      thumb.width = 240;
      thumb.height = 120;
      thumb.setAttribute('aria-hidden', 'true');
      renderPatternThumb(thumb, entry);

      const top = document.createElement('div');
      top.className = 'shape-manager-top';
      const name = document.createElement('span');
      name.className = 'shape-manager-name';
      name.textContent = entry.label;
      name.title = entry.label;
      const kind = document.createElement('span');
      kind.className = 'shape-manager-kind';
      kind.textContent = entry.type === 'system' ? '系统' : '自定义';
      top.append(name, kind);

      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'shape-manager-copy';
      copy.textContent = '复制一份';
      copy.setAttribute('aria-label', `复制一份${entry.label}`);
      copy.addEventListener('click', (event) => {
        event.stopPropagation();
        duplicatePreset(entry);
      });

      card.append(thumb, top, copy);

      const activate = () => {
        if (state.modeId === 'rule110') {
          showToast('Rule 110 使用单行种子，不能打开二维形状编辑器');
          return;
        }
        if (entry.type === 'system') {
          showToast('系统预设不能直接修改，先“复制一份”再改');
          return;
        }
        openEditorForPreset(entry.id);
      };
      card.addEventListener('click', activate);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate();
        }
      });

      els.shapeManagerList.appendChild(card);
    });
  }

  function duplicatePreset(entry) {
    const nextId = getNextPresetId();
    const pattern = {
      id: nextId,
      label: makeCopyLabel(entry.label),
      mode: entry.mode,
      width: entry.width,
      height: entry.height,
      cells: entry.cells.map(([x, y, value = 1]) => entry.mode === 'wireworld' || entry.mode === 'brain'
        ? [x, y, value] : [x, y])
    };

    state.customPresets.push(pattern);
    state.customPresets.sort((a, b) => a.id - b.id);
    persistCustomPresets();
    renderPresetLibrary();
    renderShapeManager();
    showToast(`已复制为${pattern.label}`);
  }

  function makeCopyLabel(label) {
    const used = new Set(state.customPresets.map((preset) => preset.label));
    const build = (suffix) => {
      const head = String(label).slice(0, Math.max(1, MAX_PRESET_LABEL - suffix.length));
      return `${head}${suffix}`;
    };

    const first = build(' 副本');
    if (!used.has(first)) return first;
    for (let index = 2; index <= 99; index += 1) {
      const candidate = build(` 副本${index}`);
      if (!used.has(candidate)) return candidate;
    }
    return build(' 副本99');
  }

  // ===== 自定义编辑器 =====
  function resetEditorSize(width = EDITOR_COLS, height = EDITOR_ROWS) {
    state.editorDrawing = null;
    state.editorCols = Math.max(EDITOR_COLS, width);
    state.editorRows = Math.max(EDITOR_ROWS, height);
    state.editorGrid = new Uint8Array(state.editorCols * state.editorRows);
    editorCanvas.parentElement.style.setProperty('--editor-ratio', `${state.editorCols} / ${state.editorRows}`);
  }

  function openEditor() {
    if (state.modeId === 'rule110') {
      showToast('Rule 110 使用单行种子，请通过框选或导入预设');
      return;
    }
    // 新建空白形状
    state.editorPresetId = null;
    resetEditorSize();
    state.brushState = 1;
    els.editorTitle.textContent = '新建形状';
    els.editorSubtitle.textContent = '使用上方笔刷绘制；右键擦除。保存时会裁剪外围空白。';
    els.saveEditorButton.textContent = '保存为新预设';
    renderBrushPalette();
    showEditor();
  }

  function openEditorForPreset(id) {
    if (state.modeId === 'rule110') {
      showToast('Rule 110 使用单行种子，不能打开二维形状编辑器');
      return;
    }
    const preset = state.customPresets.find((item) => item.id === id);
    if (!preset) return;

    state.editorPresetId = id;
    resetEditorSize(preset.width, preset.height);
    state.brushState = 1;
    // 形状坐标相对自己的左上角，放进编辑区左上角，方便继续增删格子。
    preset.cells.forEach(([x, y, value = 1]) => {
      if (x >= 0 && x < state.editorCols && y >= 0 && y < state.editorRows) {
        state.editorGrid[y * state.editorCols + x] = value;
      }
    });
    els.editorTitle.textContent = `修改「${preset.label}」`;
    els.editorSubtitle.textContent = '使用上方笔刷绘制；右键擦除。从空白处拖动可移动整体。保存后覆盖原形状。';
    els.saveEditorButton.textContent = '保存修改';
    renderBrushPalette();
    showEditor();
  }

  function showEditor() {
    cancelRegionSelection();
    viewTools.clearKeys();
    closeShapeManager();
    drawEditor();
    els.editorModal.classList.add('is-open');
    els.closeEditorButton.focus();
    window.requestAnimationFrame(() => {
      resizeCanvas(editorCanvas, editorCtx, state.editorView);
      drawEditor();
    });
  }

  function closeEditor() {
    state.editorDrawing = null;
    els.editorModal.classList.remove('is-open');
    state.editorPresetId = null;
  }

  function clearEditor() {
    state.editorDrawing = null;
    state.editorGrid.fill(0);
    drawEditor();
  }

  function bindEditorCanvasEvents() {
    const updateMove = (event, cell) => {
      const drawing = state.editorDrawing;
      if (drawing.mode === 'pending-move') {
        const distance = Math.hypot(event.clientX - drawing.startX, event.clientY - drawing.startY);
        if (distance < EDITOR_DRAG_THRESHOLD) return;
        drawing.mode = 'move';
      }
      if (cell) {
        moveEditorShape(cell.x - drawing.startCell.x, cell.y - drawing.startCell.y, drawing.sourceGrid);
      }
    };
    editorCanvas.addEventListener('contextmenu', (event) => event.preventDefault());
    editorCanvas.addEventListener('pointerdown', (event) => {
      if (state.editorDrawing) return;
      if (event.button !== 0 && event.button !== 2) return;
      event.preventDefault();
      const cell = canvasToCell(editorCanvas, event.clientX, event.clientY);
      if (!cell) return;
      const index = cell.y * state.editorCols + cell.x;
      const line = event.button === 0 && state.lineDrawing;
      const canMoveShape = !line && event.button === 0 && state.editorPresetId !== null && state.editorGrid[index] === 0;
      // 空白格先等待手势结束：单击新增细胞，超过阈值后才整体移动。
      state.editorDrawing = canMoveShape
        ? {
          pointerId: event.pointerId,
          mode: 'pending-move',
          startCell: cell,
          startX: event.clientX,
          startY: event.clientY,
          sourceGrid: state.editorGrid.slice()
        }
        : {
          pointerId: event.pointerId,
          mode: event.button === 2 ? 'erase' : 'draw',
          value: event.button === 2 ? 0 : line ? state.brushState : state.editorGrid[index] === state.brushState ? 0 : state.brushState,
          dragAllowed: line || event.button === 2 || state.modeId !== 'wireworld' || state.brushState === 1,
          lastCell: cell, line, axis: null, startCell: cell
        };
      editorCanvas.setPointerCapture?.(event.pointerId);
      if (state.editorDrawing.mode !== 'pending-move') setEditorCell(cell.x, cell.y, state.editorDrawing.value);
    });
    editorCanvas.addEventListener('pointermove', (event) => {
      if (!state.editorDrawing || event.pointerId !== state.editorDrawing.pointerId) return;
      const cell = canvasToCell(editorCanvas, event.clientX, event.clientY);
      if (state.editorDrawing.mode === 'pending-move' || state.editorDrawing.mode === 'move') {
        updateMove(event, cell);
      } else if (state.editorDrawing.dragAllowed) {
        const target = linePointerCell(editorCanvas, event, state.editorDrawing);
        if (target) {
          paintEditorLine(state.editorDrawing.lastCell, target, state.editorDrawing.value);
          state.editorDrawing.lastCell = target;
        }
      }
    });
    const finish = (event, cancelled = false) => {
      const drawing = state.editorDrawing;
      if (!drawing || event.pointerId !== drawing.pointerId) return;
      const cell = cancelled ? null : linePointerCell(editorCanvas, event, drawing);
      if (!cancelled && (drawing.mode === 'pending-move' || drawing.mode === 'move')) {
        // 松开时也核对位移，兼容中间没有收到 pointermove 的情况。
        updateMove(event, cell);
        if (drawing.mode === 'pending-move' && cell) setEditorCell(drawing.startCell.x, drawing.startCell.y, state.brushState);
      } else if (!cancelled && cell && drawing.dragAllowed) {
        paintEditorLine(drawing.lastCell, cell, drawing.value);
      }
      state.editorDrawing = null;
    };
    editorCanvas.addEventListener('pointerup', finish);
    const cancel = (event) => finish(event, true);
    editorCanvas.addEventListener('pointercancel', cancel);
    editorCanvas.addEventListener('lostpointercapture', cancel);
  }

  function setEditorCell(x, y, value) {
    state.editorGrid[y * state.editorCols + x] = value;
    drawEditor();
  }

  function paintEditorLine(from, to, value) {
    let changed = false;
    drawCellLine(from, to, (x, y) => {
      const index = y * state.editorCols + x;
      if (state.editorGrid[index] === value) return;
      state.editorGrid[index] = value;
      changed = true;
    });
    if (changed) drawEditor();
  }

  function moveEditorShape(deltaX, deltaY, sourceGrid) {
    const cells = [];
    for (let y = 0; y < state.editorRows; y += 1) {
      for (let x = 0; x < state.editorCols; x += 1) {
        const value = sourceGrid[y * state.editorCols + x];
        if (value) cells.push([x, y, value]);
      }
    }
    if (!cells.length) return;

    const minX = Math.min(...cells.map(([x]) => x));
    const maxX = Math.max(...cells.map(([x]) => x));
    const minY = Math.min(...cells.map(([, y]) => y));
    const maxY = Math.max(...cells.map(([, y]) => y));
    const boundedX = Math.max(-minX, Math.min(state.editorCols - 1 - maxX, deltaX));
    const boundedY = Math.max(-minY, Math.min(state.editorRows - 1 - maxY, deltaY));

    state.editorGrid.fill(0);
    cells.forEach(([x, y, value]) => {
      state.editorGrid[(y + boundedY) * state.editorCols + x + boundedX] = value;
    });
    drawEditor();
  }

  function drawEditor() {
    const { width, height } = state.editorView;
    if (!width || !height) return;
    editorCtx.clearRect(0, 0, width, height);
    const colors = globalThis.CONWAY_THEME.stateColors(viewTools.preferences, state.modeId);
    editorCtx.fillStyle = colors[0];
    editorCtx.fillRect(0, 0, width, height);
    const cellWidth = width / state.editorCols;
    const cellHeight = height / state.editorRows;

    editorCtx.fillStyle = colors[1];
    for (let y = 0; y < state.editorRows; y += 1) {
      for (let x = 0; x < state.editorCols; x += 1) {
        const value = state.editorGrid[y * state.editorCols + x];
        if (!value) continue;
        editorCtx.fillStyle = colors[state.modeId === 'conway' ? 1 : value] || colors[1];
        editorCtx.fillRect(x * cellWidth + 1, y * cellHeight + 1, Math.max(1, cellWidth - 2), Math.max(1, cellHeight - 2));
      }
    }

    editorCtx.beginPath();
    editorCtx.strokeStyle = 'rgba(130, 211, 215, 0.24)';
    editorCtx.lineWidth = 1;
    for (let x = 1; x < state.editorCols; x += 1) {
      const px = Math.round(x * cellWidth) + 0.5;
      editorCtx.moveTo(px, 0);
      editorCtx.lineTo(px, height);
    }
    for (let y = 1; y < state.editorRows; y += 1) {
      const py = Math.round(y * cellHeight) + 0.5;
      editorCtx.moveTo(0, py);
      editorCtx.lineTo(width, py);
    }
    editorCtx.stroke();
  }

  function saveEditorPreset() {
    const cells = [];
    for (let y = 0; y < state.editorRows; y += 1) {
      for (let x = 0; x < state.editorCols; x += 1) {
        const value = state.editorGrid[y * state.editorCols + x];
        if (value) cells.push([x, y, value]);
      }
    }

    if (!cells.length) {
      showToast('请至少绘制一个非空格子');
      return;
    }

    const minX = Math.min(...cells.map(([x]) => x));
    const maxX = Math.max(...cells.map(([x]) => x));
    const minY = Math.min(...cells.map(([, y]) => y));
    const maxY = Math.max(...cells.map(([, y]) => y));
    const shape = {
      mode: state.modeId,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      cells: cells.map(([x, y, value]) => state.modeId === 'conway'
        ? [x - minX, y - minY] : [x - minX, y - minY, value])
    };

    // 从形状管理进来修改已有形状：覆盖原预设，编号和名称都不变。
    const editing = state.customPresets.find((item) => item.id === state.editorPresetId);
    if (editing) {
      editing.width = shape.width;
      editing.height = shape.height;
      editing.cells = shape.cells;
      delete state.presetTransforms[`custom:${editing.id}`];
      persistCustomPresets();
      renderPresetLibrary();
      closeEditor();
      showToast(`已保存「${editing.label}」的修改`);
      return;
    }

    const nextId = getNextPresetId();
    const pattern = {
      id: nextId,
      label: `预设${nextId}`,
      mode: shape.mode,
      width: shape.width,
      height: shape.height,
      cells: shape.cells
    };

    state.customPresets.push(pattern);
    state.customPresets.sort((a, b) => a.id - b.id);
    persistCustomPresets();
    renderPresetLibrary();
    els.presetLibrary.scrollTop = els.presetLibrary.scrollHeight;
    closeEditor();
    showToast(`已保存${pattern.label}`);
  }

  // ===== 画布适配与键盘 =====
  function resizeCanvases() {
    const scale = Math.min(stageColumn.clientWidth / COLS, stageColumn.clientHeight / ROWS);
    if (Number.isFinite(scale) && scale > 0) {
      gameStage.style.width = `${COLS * scale}px`;
      gameStage.style.height = `${ROWS * scale}px`;
    }
    resizeCanvas(gameCanvas, gameCtx, state.gameView);
    resizeCanvas(editorCanvas, editorCtx, state.editorView);
    draw();
    drawEditor();
  }

  function resizeCanvas(canvas, ctx, view) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.width = rect.width;
    view.height = rect.height;
    view.dpr = dpr;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function handleKeydown(event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (state.presetMenu) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closePresetActionMenu(true);
      }
      return;
    }
    if (state.regionSelection && event.key === 'Escape') {
      event.preventDefault();
      cancelRegionSelection();
      return;
    }
    if (state.historyDisablePending) {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelHistoryDisable();
      }
      return;
    }
    if (event.key === 'Escape' && els.replayConfirmModal.classList.contains('is-open')) {
      cancelReplayImport(); return;
    }
    if (event.key === 'Escape') {
      if (els.mutationModal.classList.contains('is-open')) {
        cancelMutationSettings();
        return;
      }
      if (els.shapeManagerModal.classList.contains('is-open')) {
        closeShapeManager();
        return;
      }
      if (els.editorModal.classList.contains('is-open')) {
        closeEditor();
        return;
      }
    }

    if (!state.modeId) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const selected = els.modeCards.indexOf(document.activeElement);
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        if (!els.modeCards.length) return;
        event.preventDefault();
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        const next = selected < 0 ? direction > 0 ? 0 : els.modeCards.length - 1
          : (selected + direction + els.modeCards.length) % els.modeCards.length;
        els.modeCards[next].focus();
        return;
      }
      if (/^[1-4]$/.test(event.key)) {
        const card = els.modeCards[Number(event.key) - 1];
        if (card) { event.preventDefault(); selectMode(card.dataset.mode); }
        return;
      }
      if (event.key === 'Enter') {
        if (els.modeCards.includes(event.target)) return;
        const card = els.modeCards[selected < 0 ? 0 : selected];
        if (card) { event.preventDefault(); selectMode(card.dataset.mode); }
      }
      return;
    }

    const tag = event.target?.tagName;
    const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable;
    if (isEditable || state.presetRename) return;
    const blocked = modalOpen();
    const editorOpen = els.editorModal.classList.contains('is-open');
    if ((!blocked || editorOpen) && !state.replayIoBusy && !state.modeSwitchPending
      && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && /^[0-9]$/.test(event.key)) {
      const brush = getBrushes()[Number(event.key) - 1];
      if (event.key === '0' || brush) {
        event.preventDefault();
        if (!event.repeat && !state.drawing && !state.editorDrawing && !state.presetDrag && !state.regionSelection) {
          if (brush) setBrush(brush.value);
          else toggleLineDrawing();
        }
      }
      return;
    }
    // 编辑器仅接收笔刷快捷键，其他弹窗不接收游戏快捷键。
    if (blocked) return;
    if (viewTools.handleKeydown(event)) return;
    if (state.regionSelection) {
      if (event.code === 'Space' || ['arrowleft', 'arrowright', 'n', 'r', 'c'].includes(event.key.toLowerCase())) event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const key = event.key.toLowerCase();
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) toggleRunning();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      backwardOne();
    } else if (key === 'n' || event.key === 'ArrowRight') {
      event.preventDefault();
      forwardOne();
    } else if (key === 'r') {
      event.preventDefault();
      randomize();
    } else if (key === 'c') {
      event.preventDefault();
      clearBoard(true);
    } else if (event.key === 'F11') {
      event.preventDefault();
      window.CONWAY_PLATFORM?.toggleFullscreen().catch(() => {});
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2200);
  }

  init();
})();
