// State management
let state = {
  systems: [],
  selectedSystem: null,
  selectedBody: null,
  targetBodyId: null,
  currentSystemData: null,
  currentView: 'sysmap', // 'sysmap', 'orrery', 'tree', 'flat', 'bio', 'visits'
  searchQuery: '',
  filters: {
    has_elw: false,
    has_water_world: false,
    has_ammonia: false,
    has_terraformable: false,
    has_bio: false,
    has_first_discover: false,
    has_high_g: false,
    has_anomalies: false,
    has_ggg: false,
    has_landable_hmc: false,
    has_landable_metal_rich: false,
    has_landable_rocky: false,
    has_landable_icy: false,
    has_landable_rocky_ice: false,
    has_landable_ringed: false,
    has_mining_signals: false,
    has_bookmarks: false,
    is_shared: false,
    age_lt_my: 0,
    age_gte_my: 0
  },
  ageFilterValues: { age_lt_my: 2, age_gte_my: 2 },
  starTypes: [],
  starCounts: {},
  starMatchMode: 'any',
  luminosityClasses: [],
  lumCounts: {},
  luminosityMatchMode: 'any',
  celestialFilters: [],
  celestialCounts: {},
  celestialMatchMode: 'all',
  externalFootprintCheck: localStorage.getItem('ed_external_footprint_check') === 'true',
  uiLayoutMode: localStorage.getItem('ed_ui_layout') || '1col',
  headerStatsCollapsed: localStorage.getItem('ed_header_stats_collapsed') === 'true',
  collapsedGroups: JSON.parse(localStorage.getItem('ed_collapsed_groups') || '{}'),
  showMiningGravity: localStorage.getItem('mining_display_gravity') !== 'false',
  showMiningTemp: localStorage.getItem('mining_display_temp') !== 'false',
  miningSubFilter: 'all',
  miningScout: '',
  hasLargePad: false,
  maxArrivalDistLs: null,
  regionFilter: null,
  sortBy: 'last_visited',
  sortOrder: 'desc',
  sortBy2: null,
  sortOrder2: 'desc',
  sortBy3: null,
  sortOrder3: 'desc',
  savedSortBy: 'last_visited',
  savedSortOrder: 'desc',
  savedSortBy2: null,
  savedSortOrder2: 'desc',
  savedSortBy3: null,
  savedSortOrder3: 'desc',
  sortMode: 'composite',
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  dateField: 'last_visited',
  bodySortBy: 'distance',
  bodySortOrder: 'asc',
  page: 1,
  limit: 50,
  appMode: 'explorer',
  liveSyncEnabled: false,
  liveCompactEnabled: (typeof localStorage !== 'undefined' ? localStorage.getItem('ed_live_compact_mode') === 'true' : false),
  liveCompactAutoCollapse: (typeof localStorage !== 'undefined' ? localStorage.getItem('ed_live_compact_auto_panes') !== 'false' : true),
  lastEventVersion: 0,
  lastJournalEventVersion: 0,
  jumpState: 'idle', // 'idle' | 'hyperspace' | 'arrived_waiting_fss' | 'scanned'
  targetJumpSystem: '',
  sysmapZoom: 1.0,
  sysmapScroll: null,
};

if (typeof window !== 'undefined') {
  window.state = state;
}

// Core utilities, domain parsers, and module settings are loaded from utils.js

// I18n UI Update
function updateStaticTexts() {
  if (typeof applyI18n === 'function') {
    applyI18n();
  } else {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.dataset.i18n;
      if (key) {
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          el.placeholder = t(key);
        } else {
          el.innerText = t(key);
        }
      }
    });

    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      const key = el.dataset.i18nHtml;
      if (key) {
        el.innerHTML = t(key);
      }
    });
  }

  if (typeof window.refreshAgeChips === 'function') window.refreshAgeChips();
  if (typeof window.refreshGlobalSearchLabels === 'function') window.refreshGlobalSearchLabels();
  updateHeaderPeriodLabel();
  updateHeaderValueDisplay();

  // Update language buttons
  const btnJa = document.getElementById('btn-lang-ja');
  const btnEn = document.getElementById('btn-lang-en');
  if (btnJa && btnEn) {
    btnJa.classList.toggle('active', currentLang === 'ja');
    btnEn.classList.toggle('active', currentLang === 'en');
  }
  const modalBtnJa = document.getElementById('btn-modal-lang-ja');
  const modalBtnEn = document.getElementById('btn-modal-lang-en');
  if (modalBtnJa && modalBtnEn) {
    modalBtnJa.classList.toggle('active', currentLang === 'ja');
    modalBtnEn.classList.toggle('active', currentLang === 'en');
  }
  const modalHeaderBtnJa = document.getElementById('btn-modal-header-lang-ja');
  const modalHeaderBtnEn = document.getElementById('btn-modal-header-lang-en');
  if (modalHeaderBtnJa && modalHeaderBtnEn) {
    modalHeaderBtnJa.classList.toggle('active', currentLang === 'ja');
    modalHeaderBtnEn.classList.toggle('active', currentLang === 'en');
  }

  // Update layout toggle text
  const layoutToggleText = document.getElementById('layout-toggle-text');
  if (layoutToggleText) {
    layoutToggleText.innerText = state.uiLayoutMode === '2col' ? (t('btn_layout_1col') || '1列表示') : (t('btn_layout_2col') || '2列表示');
  }

  // Re-render dynamic components with translated labels
  if (state.currentSystemData) {
    state.currentSystemData._orreryHtml = null;
    state.currentSystemData._orreryCacheKey = null;
  }
  updateLiveSyncButtonUI();
  updateSortControlsUI();
  renderSystemList();
  renderSystemHeader();
  renderCurrentView();
  renderBodyInspector();
  if (typeof renderActiveRegionFilterBanner === 'function') renderActiveRegionFilterBanner();
  if (typeof window.refreshRegionMapLabels === 'function') window.refreshRegionMapLabels();
  if (typeof window.syncLiveCompactModeUI === 'function') window.syncLiveCompactModeUI();
}

let lastCachedJumpStats = null;
const JUMP_DIST_UNITS = ['ly', 'kly', 'Mly', 'Gly'];

function formatJumpDistance(distLy, unit) {
  if (typeof distLy !== 'number' || isNaN(distLy)) return '-- ly';
  switch (unit) {
    case 'kly':
      return `${(distLy / 1e3).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kly`;
    case 'Mly':
      return `${(distLy / 1e6).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} Mly`;
    case 'Gly':
      return `${(distLy / 1e9).toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 4 })} Gly`;
    case 'ly':
    default:
      return `${distLy.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ly`;
  }
}

function getJumpUnitMode() {
  try {
    const saved = localStorage.getItem('ed_jump_unit_mode');
    if (JUMP_DIST_UNITS.includes(saved)) return saved;
  } catch (e) {}
  return 'ly';
}

function setJumpUnitMode(unit) {
  try {
    localStorage.setItem('ed_jump_unit_mode', unit);
  } catch (e) {}
}

function cycleJumpUnitMode() {
  const current = getJumpUnitMode();
  const nextIdx = (JUMP_DIST_UNITS.indexOf(current) + 1) % JUMP_DIST_UNITS.length;
  const nextUnit = JUMP_DIST_UNITS[nextIdx];
  setJumpUnitMode(nextUnit);
  if (lastCachedJumpStats) {
    updateHeaderJumpStats(lastCachedJumpStats);
  }
}

// Credits / Value Display Unit Helpers
let lastCachedPayoutValue = 0;

function getValueUnitMode() {
  try {
    const saved = localStorage.getItem('ed_value_unit_mode');
    if (['raw', 'mcr', 'bcr', 'japanese'].includes(saved)) return saved;
  } catch (e) {}
  return 'raw';
}

function setValueUnitMode(unit) {
  try {
    localStorage.setItem('ed_value_unit_mode', unit);
  } catch (e) {}
  const sel = document.getElementById('setting-value-unit');
  if (sel && sel.value !== unit) {
    sel.value = unit;
  }
}

function cycleValueUnitMode() {
  const units = ['raw', 'mcr', 'bcr', 'japanese'];
  const current = getValueUnitMode();
  const nextIdx = (units.indexOf(current) + 1) % units.length;
  const nextUnit = units[nextIdx];
  setValueUnitMode(nextUnit);
  updateHeaderValueDisplay();
}

function updateHeaderValueDisplay(val) {
  if (val !== undefined && val !== null) {
    lastCachedPayoutValue = Number(val);
  }
  const el = document.getElementById('stat-total-payout');
  const container = document.getElementById('stat-payout-container');
  if (!el) return;

  const unit = getValueUnitMode();
  const rawNum = lastCachedPayoutValue;
  const formattedVal = (typeof formatCreditsUnit === 'function')
    ? formatCreditsUnit(rawNum, unit)
    : `${rawNum.toLocaleString()} Cr`;

  el.innerText = formattedVal;

  const rawFormatted = rawNum.toLocaleString();
  const cycleTip = (typeof t === 'function' && t('tip_cycle_value_unit')) || '💡 クリックして単位切替 (Cr ➔ MCr ➔ BCr ➔ 億/万)';
  const baseTip = (typeof t === 'function' && t('tip_total_payout_format', { val: formattedVal, raw: rawFormatted })) || `💰 累積探査総価値: ${formattedVal} (${rawFormatted} Cr)`;
  const fullTip = `${baseTip}\n\n${cycleTip}`;

  if (container) {
    container.title = fullTip;
    container.style.cursor = 'pointer';
  } else {
    el.title = fullTip;
  }
}

function updateHeaderJumpStats(jumpStats) {
  if (jumpStats) lastCachedJumpStats = jumpStats;
  const jumpDistEl = document.getElementById('stat-jump-dist');
  if (!jumpDistEl) return;
  if (!lastCachedJumpStats) {
    jumpDistEl.innerText = '-- ly';
    return;
  }
  const totalDist = Number(lastCachedJumpStats.total_jump_dist ?? 0);
  const straightDist = lastCachedJumpStats.straight_dist !== null && lastCachedJumpStats.straight_dist !== undefined ? Number(lastCachedJumpStats.straight_dist) : null;
  const jumpCount = Number(lastCachedJumpStats.jump_count ?? 0);
  const initSys = lastCachedJumpStats.initial_system || (typeof t === 'function' ? t('sys_initial_fallback') : '初期星系');
  const curSys = lastCachedJumpStats.current_system || (typeof t === 'function' ? t('sys_current_fallback') : '現在星系');
  const unit = getJumpUnitMode();

  if (totalDist > 0 || straightDist !== null) {
    jumpDistEl.innerText = formatJumpDistance(totalDist, unit);
    const rawTotalFormatted = totalDist.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const formattedTotalDist = formatJumpDistance(totalDist, unit);
    const jumpCountStr = jumpCount.toLocaleString();

    let tip = (typeof t === 'function' && t('tip_total_jump_dist', {
      dist: formattedTotalDist,
      raw: rawTotalFormatted,
      count: jumpCountStr
    })) || `🚀 累計ジャンプ距離: ${formattedTotalDist} (${rawTotalFormatted} ly / ${jumpCountStr} Jumps)`;

    if (straightDist !== null) {
      const rawStraightFormatted = straightDist.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const formattedStraightDist = formatJumpDistance(straightDist, unit);
      const straightTip = (typeof t === 'function' && t('tip_straight_jump_dist', {
        dist: formattedStraightDist,
        raw: rawStraightFormatted,
        from: initSys,
        to: curSys
      })) || `\n📏 直線距離: ${formattedStraightDist} (${rawStraightFormatted} ly)\n(${initSys} ➔ ${curSys})`;
      tip += `\n${straightTip}`;
    }
    const cycleTip = t('tip_cycle_jump_unit') || '💡 クリックして単位切替 (ly ➔ kly ➔ Mly ➔ Gly)';
    tip += `\n\n${cycleTip}`;
    jumpDistEl.title = tip;
    const container = document.getElementById('stat-jump-dist-container');
    if (container) {
      container.title = tip;
      container.style.cursor = 'pointer';
    }
  } else {
    jumpDistEl.innerText = '-- ly';
  }
}

// API Calls
let statsRetryTimeout = null;
let systemsRetryTimeout = null;

function updateHeaderPeriodLabel() {
  const periodLabelEl = document.getElementById('header-logged-period');
  if (!periodLabelEl) return;
  if (!state.dateFrom && !state.dateTo) {
    periodLabelEl.innerText = t('stat_period_all') || '全期間';
  } else if (state.dateFrom && !state.dateTo) {
    const tpl = t('stat_period_from_today') || '{from} 〜 今日';
    periodLabelEl.innerText = tpl.replace('{from}', state.dateFrom);
  } else if (!state.dateFrom && state.dateTo) {
    const tpl = t('stat_period_beginning_to') || '最初 〜 {to}';
    periodLabelEl.innerText = tpl.replace('{to}', state.dateTo);
  } else {
    periodLabelEl.innerText = `${state.dateFrom} 〜 ${state.dateTo}`;
  }
}

async function fetchGlobalStats() {
  try {
    const params = new URLSearchParams();
    if (state.dateFrom) params.append('date_from', state.dateFrom);
    if (state.dateTo) params.append('date_to', state.dateTo);
    if (state.dateField) params.append('date_field', state.dateField);

    const url = `/api/stats${params.toString() ? '?' + params.toString() : ''}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const pc = data.celestial_counts || {};
    if (document.getElementById('stat-systems')) document.getElementById('stat-systems').innerText = Number(data.total_systems ?? 0).toLocaleString();
    if (document.getElementById('stat-bodies')) document.getElementById('stat-bodies').innerText = Number(data.total_bodies ?? 0).toLocaleString();
    if (document.getElementById('stat-elw')) document.getElementById('stat-elw').innerText = Number(pc.earth_like !== undefined ? pc.earth_like : (data.elw_systems ?? 0)).toLocaleString();
    if (document.getElementById('stat-ww')) document.getElementById('stat-ww').innerText = Number(pc.water_world !== undefined ? pc.water_world : (data.ww_systems ?? 0)).toLocaleString();
    if (document.getElementById('stat-ammonia')) document.getElementById('stat-ammonia').innerText = Number(pc.ammonia_world !== undefined ? pc.ammonia_world : (data.ammonia_systems ?? 0)).toLocaleString();
    if (document.getElementById('stat-hmc')) document.getElementById('stat-hmc').innerText = Number(pc.high_metal_content ?? 0).toLocaleString();
    if (document.getElementById('stat-mr')) document.getElementById('stat-mr').innerText = Number(pc.metal_rich ?? 0).toLocaleString();
    if (document.getElementById('stat-icy')) document.getElementById('stat-icy').innerText = Number(pc.icy_body ?? 0).toLocaleString();
    if (document.getElementById('stat-rocky')) document.getElementById('stat-rocky').innerText = Number(pc.rocky_body ?? 0).toLocaleString();
    if (document.getElementById('stat-rocky-ice')) document.getElementById('stat-rocky-ice').innerText = Number(pc.rocky_ice ?? 0).toLocaleString();
    if (document.getElementById('stat-gg')) document.getElementById('stat-gg').innerText = Number(pc.gas_giants_total ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-c1')) document.getElementById('stat-gg-c1').innerText = Number(pc.sudarsky_class_1 ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-c2')) document.getElementById('stat-gg-c2').innerText = Number(pc.sudarsky_class_2 ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-c3')) document.getElementById('stat-gg-c3').innerText = Number(pc.sudarsky_class_3 ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-c4')) document.getElementById('stat-gg-c4').innerText = Number(pc.sudarsky_class_4 ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-c5')) document.getElementById('stat-gg-c5').innerText = Number(pc.sudarsky_class_5 ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-wbl')) document.getElementById('stat-gg-wbl').innerText = Number(pc.gas_giant_water_life_unringed ?? pc.gas_giant_water_life ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-wblr')) document.getElementById('stat-gg-wblr').innerText = Number(pc.gas_giant_water_life_ringed ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-abl')) document.getElementById('stat-gg-abl').innerText = Number(pc.gas_giant_ammonia_life_unringed ?? pc.gas_giant_ammonia_life ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-ablr')) document.getElementById('stat-gg-ablr').innerText = Number(pc.gas_giant_ammonia_life_ringed ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-herich')) document.getElementById('stat-gg-herich').innerText = Number(pc.helium_rich_gas_giant ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-he')) document.getElementById('stat-gg-he').innerText = Number(pc.helium_gas_giant ?? 0).toLocaleString();
    if (document.getElementById('stat-gg-wg')) document.getElementById('stat-gg-wg').innerText = Number(pc.water_giant ?? 0).toLocaleString();
    if (document.getElementById('stat-ggg')) document.getElementById('stat-ggg').innerText = Number(pc.green_gas_giant ?? 0).toLocaleString();
    const bioSysCount = Number(data.bio_systems ?? 0).toLocaleString();
    const bioSigCount = Number(data.total_bio_signals ?? 0).toLocaleString();
    if (document.getElementById('stat-bio')) document.getElementById('stat-bio').innerText = `${bioSysCount} (${bioSigCount} Sig)`;
    if (document.getElementById('stat-total-payout')) {
      updateHeaderValueDisplay(data.total_potential_value ?? 0);
    }
    if (data.app_version) {
      const versionEl = document.getElementById('settings-app-version');
      if (versionEl) versionEl.innerText = `v${data.app_version}`;
    }

    // Update Header Period Label
    updateHeaderPeriodLabel();

    // CMDR Current Location
    const cmdrLocEl = document.getElementById('stat-cmdr-loc');
    if (cmdrLocEl) {
      if (data.current_location && data.current_location.star_system) {
        const cl = data.current_location;
        cmdrLocEl.innerText = cl.star_system;
        cmdrLocEl.title = `${cl.star_system} [${cl.star_pos_x.toFixed(6)}, ${cl.star_pos_y.toFixed(6)}, ${cl.star_pos_z.toFixed(6)}]`;
      } else {
        cmdrLocEl.innerText = '--';
      }
    }

    // CMDR Jump Stats
    if (data.jump_stats) {
      updateHeaderJumpStats(data.jump_stats);
    }
  } catch (err) {
    console.warn('fetchStats failed, retrying in 1.5s:', err);
    if (!statsRetryTimeout) {
      statsRetryTimeout = setTimeout(() => {
        statsRetryTimeout = null;
        fetchGlobalStats();
      }, 1500);
    }
  }
}

async function fetchSystems(options = {}) {
  const autoSelectTop = (options && options.autoSelectTop) || state.autoSelectTopNext || false;
  state.autoSelectTopNext = false;

  const activeSortBy = state.liveSyncEnabled ? 'last_visited' : (state.savedSortBy || state.sortBy || 'last_visited');
  const activeSortOrder = state.liveSyncEnabled ? 'desc' : (state.savedSortOrder || 'desc');
  const activeSortBy2 = state.liveSyncEnabled ? null : state.savedSortBy2;
  const activeSortOrder2 = state.liveSyncEnabled ? 'desc' : state.savedSortOrder2;
  const activeSortBy3 = state.liveSyncEnabled ? null : state.savedSortBy3;
  const activeSortOrder3 = state.liveSyncEnabled ? 'desc' : state.savedSortOrder3;
  const activeSortMode = state.liveSyncEnabled ? 'strict' : (state.sortMode || 'composite');

  const params = new URLSearchParams({
    q: state.searchQuery || '',
    sort_by: activeSortBy,
    sort_order: activeSortOrder,
    sort_mode: activeSortMode,
    page: state.page || 1,
    limit: state.limit || 50
  });

  if (activeSortBy2 && activeSortBy2 !== 'none') {
    params.append('sort_by_2', activeSortBy2);
    params.append('sort_order_2', activeSortOrder2);
  }

  if (activeSortBy3 && activeSortBy3 !== 'none') {
    params.append('sort_by_3', activeSortBy3);
    params.append('sort_order_3', activeSortOrder3);
  }

  if (state.dateFrom) {
    params.append('date_from', state.dateFrom);
  }
  if (state.dateTo) {
    params.append('date_to', state.dateTo);
  }
  if (state.dateField) {
    params.append('date_field', state.dateField);
  }

  const starEntries = Object.entries(state.starCounts || {});
  if (starEntries.length > 0) {
    params.append('star_types', starEntries.map(([k, c]) => (c > 1 ? `${k}:${c}` : k)).join(','));
    params.append('star_match_mode', state.starMatchMode || 'any');
  } else if (state.starTypes && state.starTypes.length > 0) {
    params.append('star_types', state.starTypes.join(','));
    params.append('star_match_mode', state.starMatchMode || 'any');
  }

  const lumEntries = Object.entries(state.lumCounts || {});
  if (lumEntries.length > 0) {
    params.append('luminosity_classes', lumEntries.map(([k, c]) => (c > 1 ? `${k}:${c}` : k)).join(','));
    params.append('luminosity_match_mode', state.luminosityMatchMode || 'any');
  } else if (state.luminosityClasses && state.luminosityClasses.length > 0) {
    params.append('luminosity_classes', state.luminosityClasses.join(','));
    params.append('luminosity_match_mode', state.luminosityMatchMode || 'any');
  }

  const celestialEntries = Object.entries(state.celestialCounts || {});
  if (celestialEntries.length > 0) {
    const serialized = celestialEntries.map(([k, c]) => (c > 1 ? `${k}:${c}` : k)).join(',');
    params.append('celestial_filters', serialized);
    params.append('celestial_match_mode', state.celestialMatchMode || 'all');
  } else if (state.celestialFilters && state.celestialFilters.length > 0) {
    params.append('celestial_filters', state.celestialFilters.join(','));
    params.append('celestial_match_mode', state.celestialMatchMode || 'all');
  }

  Object.entries(state.filters).forEach(([k, v]) => {
    if (typeof v === 'number' && v > 0) {
      params.append(k, v.toString());
    } else if (v === true) {
      params.append(k, '1');
    }
  });

  if (state.miningScout) {
    params.append('mining_scout', state.miningScout);
  }
  if (state.hasLargePad) {
    params.append('has_large_pad', 'true');
  }
  if (state.maxArrivalDistLs !== null && state.maxArrivalDistLs !== undefined && state.maxArrivalDistLs !== '') {
    params.append('max_arrival_dist_ls', state.maxArrivalDistLs);
  }
  if (state.regionFilter && state.regionFilter.region_id) {
    params.append('region_id', String(state.regionFilter.region_id));
    if (state.regionFilter.sector_named_only) {
      params.append('sector_named_only', 'true');
    } else if (state.regionFilter.sector) {
      params.append('sector', state.regionFilter.sector);
    }
  }

  const fetchParams = (state.appMode === 'live')
    ? new URLSearchParams({
        sort_by: 'last_visited',
        sort_order: 'desc',
        sort_mode: 'strict',
        page: '1',
        limit: '10',
      })
    : params;
  if (state.appMode === 'live' && state.filters && state.filters.q) {
    fetchParams.set('q', state.filters.q);
  }

  try {
    const res = await fetch(`/api/systems?${fetchParams.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.systems = data.systems;
    if (typeof window.refreshExternalFootprintActions === 'function') window.refreshExternalFootprintActions();
    state.totalPages = Math.ceil(data.total / state.limit) || 1;

    // Update CMDR location in header if returned
    let jumpedToNewSystem = false;
    if (data.current_location && data.current_location.star_system) {
      const cl = data.current_location;
      const prevCmdrSys = state.currentCmdrSystemAddress;
      state.currentCmdrSystemAddress = cl.system_address;

      const cmdrLocEl = document.getElementById('stat-cmdr-loc');
      if (cmdrLocEl) {
        cmdrLocEl.innerText = cl.star_system;
        if (cl.star_pos_x !== undefined) {
          cmdrLocEl.title = `${cl.star_system} [${cl.star_pos_x.toFixed(1)}, ${cl.star_pos_y.toFixed(1)}, ${cl.star_pos_z.toFixed(1)}]`;
        }
      }

      // If LIVE sync is active and CMDR jumped to a new system (or selected system differs from current location), auto-switch!
      if (state.liveSyncEnabled && cl.system_address && !options.suppressAutoSelect) {
        const isDifferentFromPrev = prevCmdrSys && prevCmdrSys !== cl.system_address;
        const isDifferentFromSelected = !state.selectedSystem || Number(state.selectedSystem.system_address) !== Number(cl.system_address);
        if (isDifferentFromPrev || isDifferentFromSelected) {
          jumpedToNewSystem = true;
          await selectSystem(cl.system_address, false, true);
        }
      }
    }

    // CMDR Jump Stats
    if (data.jump_stats) {
      updateHeaderJumpStats(data.jump_stats);
    }

    renderSystemList();
    renderPagination(data.total);

    // Auto select first system if requested by user sort/filter, or if none selected or not in current list (and not just jumped)
    if (!jumpedToNewSystem && state.systems && state.systems.length > 0) {
      if (autoSelectTop) {
        state.jumpState = 'idle';
        selectSystem(state.systems[0].system_address);
      } else if (!state.selectedSystem || !state.systems.some(s => s.system_address === state.selectedSystem.system_address)) {
        const targetAddress = (state.liveSyncEnabled && state.currentCmdrSystemAddress)
          ? state.currentCmdrSystemAddress
          : ((state.currentCmdrSystemAddress && state.systems.some(s => s.system_address === state.currentCmdrSystemAddress))
              ? state.currentCmdrSystemAddress
              : state.systems[0].system_address);
        selectSystem(targetAddress);
      }
    }
  } catch (err) {
    console.warn('fetchSystems failed, retrying in 1.5s:', err);
    if (!systemsRetryTimeout) {
      systemsRetryTimeout = setTimeout(() => {
        systemsRetryTimeout = null;
        fetchSystems();
      }, 1500);
    }
  }
}

let isSelectingSystem = false;
let queuedSelectSystemArgs = null;

async function selectSystem(systemAddress, preserveSelectedBody = false, resetJumpState = true, isLiveGggTrigger = false) {
  if (isSelectingSystem) {
    queuedSelectSystemArgs = [systemAddress, preserveSelectedBody, resetJumpState, isLiveGggTrigger];
    return;
  }
  isSelectingSystem = true;
  try {
    if (resetJumpState) {
      state.jumpState = 'idle';
    }

    const prevSystemAddress = state.selectedSystem ? state.selectedSystem.system_address : null;
    const isSameSystem = prevSystemAddress !== null && Number(prevSystemAddress) === Number(systemAddress);

    const res = await fetch(`/api/system/${systemAddress}`);
    const data = await res.json();
    state.currentSystemData = data;
    state.selectedSystem = data.system;
    state.previewExternalMap = false; // Reset external preview on system change
    if (!isSameSystem) {
      state.sysmapZoom = 1.0;
      state.sysmapScroll = null;
    }

    if (data.system && data.system.last_targeted_body_id !== undefined && data.system.last_targeted_body_id !== null) {
      state.targetBodyId = data.system.last_targeted_body_id;
    }
    
    // Auto select target body, preserved body, or first body
    if (data.bodies && data.bodies.length > 0) {
      const isSameSystem = state.selectedSystem && Number(state.selectedSystem.system_address) === Number(systemAddress);
      const shouldPreserve = preserveSelectedBody || (isSameSystem && Boolean(state.selectedBody));

      if (shouldPreserve && state.selectedBody) {
        const selBodyId = Number(state.selectedBody.body_id);
        const matchingBody = data.bodies.find(b => Number(b.body_id) === selBodyId);
        state.selectedBody = matchingBody || data.bodies[0];
      } else if (state.targetBodyId !== null && state.targetBodyId !== undefined) {
        const targetId = Number(state.targetBodyId);
        const targetMatching = data.bodies.find(b => Number(b.body_id) === targetId);
        state.selectedBody = targetMatching || data.bodies[0];
      } else {
        state.selectedBody = data.bodies[0];
      }

      // Check high value bio alert (40M+ Cr) on 1st discover systems (live events only)
      if (isLiveGggTrigger && ttsState.highBioEnabled) {
        data.bodies.forEach(b => {
          checkAndAnnounceHighBioBody(data.system, b);
        });
      }
      // Check Green Gas Giant (GGG) alert. Only announce on a genuine live journal
      // event (arrival/scan), never when the user is just browsing an already-known
      // system's history via the left pane or system map.
      if (isLiveGggTrigger && ttsState.gggEnabled !== false) {
        data.bodies.forEach(b => {
          checkAndAnnounceGggBody(data.system, b);
        });
      }
    } else {
      state.selectedBody = null;
    }

    renderSystemHeader();
    renderCurrentView();
    if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
    if (state.jumpState === 'idle' || state.jumpState === 'scanned') {
      renderBodyInspector();
    }
    highlightSelectedSystemCard();
    if (state.selectedBody && (state.jumpState === 'idle' || state.jumpState === 'scanned')) {
      focusAndScrollToTargetBody(state.selectedBody.body_id);
    }
  } catch (err) {
    console.error('Failed to select system:', err);
  } finally {
    isSelectingSystem = false;
    if (queuedSelectSystemArgs) {
      const nextArgs = queuedSelectSystemArgs;
      queuedSelectSystemArgs = null;
      await selectSystem(...nextArgs);
    }
  }
}

// Module Display Settings (Exobiology & Rhino Mining) are defined in utils.js

function updateModuleVisibilityUI() {
  const modSettings = getModuleSettings();
  
  // View switcher buttons in Central Pane
  const btnViewBio = document.getElementById('btn-view-bio');
  const btnViewBioLog = document.getElementById('btn-view-biolog');
  const btnViewMining = document.getElementById('btn-view-mining');
  if (btnViewBio) btnViewBio.style.display = modSettings.exobiology ? 'inline-block' : 'none';
  if (btnViewBioLog) btnViewBioLog.style.display = modSettings.exobiology ? 'inline-block' : 'none';
  if (btnViewMining) btnViewMining.style.display = modSettings.rhino ? 'inline-block' : 'none';

  // Left pane Mining Landable Filters group
  const groupMining = document.getElementById('group-mining-filters');
  if (groupMining) {
    groupMining.style.display = modSettings.rhino ? '' : 'none';
  }

  // If Rhino is disabled, turn off any active mining filters
  if (!modSettings.rhino) {
    let filterReset = false;
    const miningKeys = ['has_landable_hmc', 'has_landable_metal_rich', 'has_landable_rocky', 'has_landable_icy', 'has_landable_rocky_ice', 'has_landable_ringed', 'has_mining_signals'];
    miningKeys.forEach(k => {
      if (state.filters && state.filters[k]) {
        state.filters[k] = false;
        filterReset = true;
      }
    });
    if (state.miningScout) {
      state.miningScout = '';
      filterReset = true;
    }
    if (state.hasLargePad) {
      state.hasLargePad = false;
      filterReset = true;
    }
    if (state.maxArrivalDistLs !== null && state.maxArrivalDistLs !== undefined && state.maxArrivalDistLs !== '') {
      state.maxArrivalDistLs = null;
      filterReset = true;
    }

    if (filterReset) {
      document.querySelectorAll('#group-mining-filters .chip').forEach(chip => {
        chip.classList.remove('active');
      });
      document.querySelectorAll('.scout-chip').forEach(c => {
        c.classList.toggle('active', Boolean(c.dataset && c.dataset.scout === ''));
      });
      const chkPad = document.getElementById('chk-has-large-pad');
      if (chkPad) chkPad.checked = false;
      const selDist = document.getElementById('sel-max-arrival-dist');
      if (selDist) selDist.value = '';

      if (typeof updateCollapsibleBadges === 'function') {
        updateCollapsibleBadges();
      }
      if (typeof fetchSystems === 'function') {
        state.page = 1;
        fetchSystems({ autoSelectTop: true });
      }
    }
  }

  // If currently selected view became hidden, fallback to sysmap
  if ((state.currentView === 'bio' || state.currentView === 'biolog') && !modSettings.exobiology) {
    state.currentView = 'sysmap';
    if (typeof updateViewButtons === 'function') updateViewButtons();
  }
  if (state.currentView === 'mining' && !modSettings.rhino) {
    state.currentView = 'sysmap';
    if (typeof updateViewButtons === 'function') updateViewButtons();
  }
}

function updateViewButtons() {
  const btnSys = document.getElementById('btn-view-sysmap');
  const btnFlat = document.getElementById('btn-view-flat');
  const btnOrrery = document.getElementById('btn-view-orrery');
  const btnBio = document.getElementById('btn-view-bio');
  const btnBioLog = document.getElementById('btn-view-biolog');
  const btnMining = document.getElementById('btn-view-mining');
  const btnVis = document.getElementById('btn-view-visits');
  const btnPhys = document.getElementById('btn-view-physics');

  if (btnSys) btnSys.classList.toggle('active', state.currentView === 'sysmap');
  if (btnFlat) btnFlat.classList.toggle('active', state.currentView === 'flat');
  if (btnOrrery) btnOrrery.classList.toggle('active', state.currentView === 'orrery');
  if (btnBio) btnBio.classList.toggle('active', state.currentView === 'bio');
  if (btnBioLog) btnBioLog.classList.toggle('active', state.currentView === 'biolog');
  if (btnMining) btnMining.classList.toggle('active', state.currentView === 'mining');
  if (btnVis) btnVis.classList.toggle('active', state.currentView === 'visits');
  if (btnPhys) btnPhys.classList.toggle('active', state.currentView === 'physics');

  // Show completed bio filter container only on bio view
  const bioFilterContainer = document.getElementById('bio-filter-hide-completed-container');
  if (bioFilterContainer) {
    bioFilterContainer.style.display = state.currentView === 'bio' ? 'inline-flex' : 'none';
  }

  // Show body sort controls only for list-based views (flat, bio, mining)
  const bodySortWrapper = document.getElementById('body-sort-wrapper');
  if (bodySortWrapper) {
    const showSort = (state.currentView === 'flat' || state.currentView === 'bio' || state.currentView === 'mining');
    bodySortWrapper.style.display = showSort ? 'flex' : 'none';
  }
}

function switchCenterPaneView(viewName, options = {}) {
  const modSettings = (typeof getModuleSettings === 'function') ? getModuleSettings() : {};
  if (viewName && (viewName === 'bio' || viewName === 'biolog') && modSettings.exobiology === false) return;
  if (viewName && viewName === 'mining' && modSettings.rhino === false) return;
  if (state.appMode === 'live' && viewName === 'sysmap') {
    viewName = null;
  }

  if (options.forceClose || viewName === null) {
    state.currentView = null;
  } else if (!options.forceOpen && state.currentView === viewName) {
    // Push-on / Push-off toggle behavior: clicking active view closes lower panel
    state.currentView = null;
  } else {
    state.currentView = viewName;
  }

  updateViewButtons();
  renderCurrentView();
  if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
}

const CENTER_PANE_TAB_KEY_MAP = {
  '1': 'sysmap',
  '１': 'sysmap',
  'Digit1': 'sysmap',
  'Numpad1': 'sysmap',
  '2': 'flat',
  '２': 'flat',
  'Digit2': 'flat',
  'Numpad2': 'flat',
  '3': 'orrery',
  '３': 'orrery',
  'Digit3': 'orrery',
  'Numpad3': 'orrery',
  '4': 'bio',
  '４': 'bio',
  'Digit4': 'bio',
  'Numpad4': 'bio',
  '5': 'visits',
  '５': 'visits',
  'Digit5': 'visits',
  'Numpad5': 'visits',
  '6': 'physics',
  '６': 'physics',
  'Digit6': 'physics',
  'Numpad6': 'physics',
  '7': 'biolog',
  '７': 'biolog',
  'Digit7': 'biolog',
  'Numpad7': 'biolog'
};

function initCenterPaneTabShortcuts() {
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (typeof isInputOrModalActive === 'function') {
      if (isInputOrModalActive(e)) return;
    } else {
      const target = e.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
    }

    const targetView = CENTER_PANE_TAB_KEY_MAP[e.key] || CENTER_PANE_TAB_KEY_MAP[e.code];
    if (targetView) {
      e.preventDefault();
      switchCenterPaneView(targetView);
    }
  });
}

// System navigation and rendering functions are defined in system_list.js

function getSortedBodies(bodies) {
  if (!bodies) return [];
  const list = [...bodies];
  const by = state.bodySortBy;
  const order = state.bodySortOrder;

  list.sort((a, b) => {
    let valA = 0, valB = 0;
    if (by === 'value') {
      valA = a.max_potential_value || a.fss_value || 0;
      valB = b.max_potential_value || b.fss_value || 0;
    } else if (by === 'bio') {
      valA = a.bio_signals || 0;
      valB = b.bio_signals || 0;
    } else if (by === 'pml' || by === 'mining') {
      valA = a.mining_signals || (a.rhino_mining_sites ? a.rhino_mining_sites.length : 0) || 0;
      valB = b.mining_signals || (b.rhino_mining_sites ? b.rhino_mining_sites.length : 0) || 0;
    } else if (by === 'radius') {
      valA = a.radius || 0;
      valB = b.radius || 0;
    } else if (by === 'gravity') {
      valA = a.surface_gravity_g || 0;
      valB = b.surface_gravity_g || 0;
    } else { // distance
      valA = a.distance_from_arrival_ls || 0;
      valB = b.distance_from_arrival_ls || 0;
    }

    if (valA !== valB) {
      if (order === 'asc') return valA - valB;
      return valB - valA;
    }
    // Tie-break by arrival distance (nearest first)
    const distA = a.distance_from_arrival_ls !== null && a.distance_from_arrival_ls !== undefined ? a.distance_from_arrival_ls : 999999999;
    const distB = b.distance_from_arrival_ls !== null && b.distance_from_arrival_ls !== undefined ? b.distance_from_arrival_ls : 999999999;
    return distA - distB;
  });
  return list;
}

function renderBodyExobiologyBlock(node) {
  const modSettings = getModuleSettings();
  if (modSettings.exobiology === false) return '';
  const bioSig = node.bio_signals || 0;
  const scannedList = node.scanned_organics || [];
  const rawPotential = node.exobiology || node.potential_exobiology || [];

  if (bioSig === 0 && scannedList.length === 0) return '';

  const scannedGenusSet = new Set(scannedList.map(s => (s.genus_localised || s.genus || '').toLowerCase()));
  const scannedSpeciesSet = new Set(scannedList.map(s => (s.species_localised || s.species || '').toLowerCase()));

  const slotRows = [];

  // 1. Scanned / Confirmed Species Rows
  scannedList.forEach(org => {
    const spName = org.species_localised || org.species || org.genus_localised || org.genus || 'Confirmed Flora';
    const genName = org.genus_localised || org.genus || '';
    const baseVal = org.base_value || 0;
    const fdVal = org.first_discovery_value || (baseVal * 5);
    const dist = org.colony_distance_m || 500;
    const stage = org.stage_level || 3;
    const variant = org.variant_localised || org.variant || '';

    let stageDots = "●●●";
    let badgeClass = "bio-badge-confirmed";
    let badgeText = `✓ [3/3 ${t('bio_status_analyzed_short') || t('bio_status_analyzed')}]`;
    let rowClass = "confirmed";

    if (stage === 1) {
      stageDots = "●○○";
      badgeClass = "tag-badge";
      badgeText = `🔬 [1/3 ${t('bio_status_sample_1_short') || t('bio_status_sample_1')}]`;
      rowClass = "in-progress";
    } else if (stage === 2) {
      stageDots = "●●○";
      badgeClass = "tag-badge";
      badgeText = `🔬 [2/3 ${t('bio_status_sample_2_short') || t('bio_status_sample_2')}]`;
      rowClass = "in-progress";
    }

    const varColor = variant.includes(" - ") ? variant.split(" - ")[1].trim() : "";
    const colorBadge = varColor ? `<span class="tag-badge" style="background: rgba(0, 255, 136, 0.15); color: #6ee7b7; border: 1px solid rgba(0, 255, 136, 0.35); font-size: 0.65rem;">🎨 ${escapeHtml(varColor)}</span>` : '';

    slotRows.push(`
      <div class="bio-slot-row ${rowClass}">
        <div class="bio-slot-left">
          <span class="${badgeClass}">${badgeText}</span>
          <span style="font-weight: bold; color: #f8fafc;">${escapeHtml(spName)}</span>
          ${genName && !spName.includes(genName) ? `<span style="color:var(--text-secondary); font-size:0.7rem;">(${escapeHtml(genName)})</span>` : ''}
          ${colorBadge}
          <span style="color: var(--ed-green); font-size: 0.75rem; letter-spacing: 1px; margin-left: 2px;">${stageDots}</span>
          <span class="bio-colony-tag" title="${t('bio_colony_dist')} ${dist}m">📍 ${dist}m</span>
        </div>
        <div class="bio-slot-payouts">
          <span style="color: #a7f3d0;">${t('bio_normal_val')} ${formatCredits(baseVal)}</span>
          <span style="color: var(--ed-green); font-weight: bold;">${t('bio_first_val')} ${formatCredits(fdVal)}</span>
        </div>
      </div>
    `);
  });

  // 2. Candidate Potential Species Rows (BioInsights & ED Exploration Buddy Slot Allocation)
  const isFullyScanned = (bioSig > 0 && scannedList.length >= bioSig);
  const remainingSlots = Math.max(0, bioSig - scannedList.length);

  // Filter un-scanned potential candidates
  const unscannedCandidates = [];
  const excludedCandidates = [];

  rawPotential.forEach(pot => {
    const sp = (pot.species || '').toLowerCase();
    const gen = (pot.genus || '').toLowerCase();
    if (scannedSpeciesSet.has(sp)) return;

    if (scannedGenusSet.has(gen) || isFullyScanned) {
      excludedCandidates.push(pot);
    } else {
      unscannedCandidates.push(pot);
    }
  });

  // Sort candidates conservatively: if probability/fit scores are within 10% (0.10), prefer lower base_value
  unscannedCandidates.sort((a, b) => {
    const scoreA = a.fit_score ?? a.probability_score ?? 0;
    const scoreB = b.fit_score ?? b.probability_score ?? 0;
    if (Math.abs(scoreB - scoreA) < 0.10) {
      return (a.base_value || 0) - (b.base_value || 0) || (scoreB - scoreA);
    }
    return (scoreB - scoreA) || ((a.base_value || 0) - (b.base_value || 0));
  });

  // Primary prediction slots (up to remainingSlots)
  const primaryCandidates = unscannedCandidates.slice(0, remainingSlots > 0 ? remainingSlots : undefined);
  const alternativeCandidates = unscannedCandidates.slice(remainingSlots > 0 ? remainingSlots : unscannedCandidates.length);

  primaryCandidates.forEach((pot, idx) => {
    const spName = pot.species_variant || pot.species || pot.genus || 'Candidate';
    const genName = pot.genus || '';
    const baseVal = pot.base_value || 0;
    const fdVal = pot.first_discovery_value || (baseVal * 5);
    const dist = pot.colony_distance_m || 500;
    const desc = pot.description || '';
    const variantColor = pot.variant_color || '';
    const slotNum = scannedList.length + idx + 1;
    const colorBadge = variantColor ? `<span class="tag-badge" style="background: rgba(250, 204, 21, 0.15); color: #fde047; border: 1px solid rgba(250, 204, 21, 0.35); font-size: 0.65rem;">🎨 ${escapeHtml(variantColor)}</span>` : '';
    const genusBadge = genName ? `<span class="tag-badge" style="background: rgba(0, 210, 255, 0.12); color: var(--ed-cyan); border: 1px solid rgba(0, 210, 255, 0.35); font-size: 0.68rem; font-weight: bold;">${escapeHtml(genName)}</span>` : '';

    slotRows.push(`
      <div class="bio-slot-row candidate" style="border-left: 3px solid var(--ed-green);">
        <div class="bio-slot-left">
          <span class="bio-badge-candidate">? [Slot ${slotNum}/${bioSig || '?'}]</span>
          ${genusBadge}
          <span style="color: #f1f5f9; font-weight: 600;">${escapeHtml(spName)}</span>
          ${colorBadge}
          <span class="bio-colony-tag" title="${t('bio_colony_dist')} ${dist}m">📍 ${dist}m</span>
          ${desc ? `<span style="color: var(--text-dim); font-size: 0.68rem; margin-left: 4px;">(${escapeHtml(desc)})</span>` : ''}
        </div>
        <div class="bio-slot-payouts">
          <span style="color: #94a3b8;">${t('bio_normal_val')} ${formatCredits(baseVal)}</span>
          <span style="color: var(--ed-green); font-weight: bold;">${t('bio_first_val')} ${formatCredits(fdVal)}</span>
        </div>
      </div>
    `);
  });

  // Optional alternative candidates (rendered cleanly in a collapsed or secondary block)
  if (alternativeCandidates.length > 0) {
    const altDetailsId = `alt-bio-${node.body_id || Math.random().toString(36).substr(2, 9)}`;
    const altRows = alternativeCandidates.map(pot => {
      const spName = pot.species_variant || pot.species || pot.genus || 'Candidate';
      const genName = pot.genus || '';
      const baseVal = pot.base_value || 0;
      const fdVal = pot.first_discovery_value || (baseVal * 5);
      const dist = pot.colony_distance_m || 500;
      const variantColor = pot.variant_color || '';
      const colorBadge = variantColor ? `<span class="tag-badge" style="background: rgba(250, 204, 21, 0.12); color: #fde047; font-size: 0.62rem;">🎨 ${variantColor}</span>` : '';
      const genusBadge = genName ? `<span class="tag-badge" style="background: rgba(0, 210, 255, 0.08); color: var(--ed-cyan-dim); border: 1px solid rgba(0, 210, 255, 0.2); font-size: 0.62rem;">${genName}</span>` : '';

      return `
        <div class="bio-slot-row candidate" style="opacity: 0.8; font-size: 0.8rem; padding: 4px 8px; background: rgba(0,0,0,0.15);">
          <div class="bio-slot-left">
            <span class="tag-badge" style="background: rgba(255,255,255,0.06); color: var(--text-secondary); font-size: 0.62rem;">alt</span>
            ${genusBadge}
            <span style="color: #cbd5e1;">${spName}</span>
            ${colorBadge}
            <span class="bio-colony-tag" style="font-size: 0.62rem;">📍 ${dist}m</span>
          </div>
          <div class="bio-slot-payouts" style="font-size: 0.72rem;">
            <span style="color: #94a3b8;">${formatCredits(baseVal)}</span>
            <span style="color: var(--ed-green); margin-left: 6px;">${formatCredits(fdVal)}</span>
          </div>
        </div>
      `;
    }).join('');

    slotRows.push(`
      <details style="margin-top: 4px; border: 1px dashed rgba(255,255,255,0.15); border-radius: 4px; padding: 4px 8px;">
        <summary style="font-size: 0.72rem; color: var(--text-secondary); cursor: pointer; user-select: none;">
          ${(t('bio_alt_candidates_toggle') || '🔍 他の候補の可能性 ({count}件を表示/非表示)').replace('{count}', alternativeCandidates.length)}
        </summary>
        <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
          ${altRows}
        </div>
      </details>
    `);
  }

  // Excluded candidates (already scanned genus)
  if (excludedCandidates.length > 0) {
    excludedCandidates.forEach(pot => {
      const spName = pot.species_variant || pot.species || pot.genus || 'Candidate';
      const baseVal = pot.base_value || 0;
      const dist = pot.colony_distance_m || 500;
      slotRows.push(`
        <div class="bio-slot-row candidate" style="opacity: 0.35; filter: grayscale(50%);">
          <div class="bio-slot-left">
            <span class="tag-badge" style="background: rgba(239, 68, 68, 0.12); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.25); font-size: 0.62rem;">✕ ${t('bio_status_excluded') || '除外'}</span>
            <span style="color: #94a3b8; text-decoration: line-through;">${escapeHtml(spName)}</span>
            <span class="bio-colony-tag" style="opacity: 0.6;">📍 ${dist}m</span>
          </div>
          <div class="bio-slot-payouts">
            <span style="color: #64748b;">${formatCredits(baseVal)}</span>
          </div>
        </div>
      `);
    });
  }

  // Environmental info (Gravity safety & Atmosphere/Temp)
  const envBadges = [];
  if (node.landable) {
    const g = node.surface_gravity_g || 0;
    if (g >= 3.0) {
      envBadges.push(`<span class="tag-badge tag-high-g" style="font-size:0.68rem;">⚠️ ${g.toFixed(2)}G (${t('danger_gravity')})</span>`);
    } else if (g > 0) {
      envBadges.push(`<span class="tag-badge" style="background: rgba(0,255,136,0.1); color: var(--ed-green); border:1px solid rgba(0,255,136,0.3); font-size:0.68rem;">🟢 ${g.toFixed(2)}G (${t('safe_gravity')})</span>`);
    }
  }
  if (node.atmosphere && node.atmosphere.toLowerCase() !== 'none') {
    envBadges.push(`<span class="tag-badge" style="background: rgba(255,255,255,0.06); color: var(--text-secondary); font-size:0.68rem;">🌫️ ${escapeHtml(node.atmosphere)}</span>`);
  }
  if (node.surface_temperature) {
    const kelvin = Math.round(node.surface_temperature);
    const celsius = Math.round(node.surface_temperature - 273.15);
    envBadges.push(`<span class="tag-badge" style="background: rgba(255,255,255,0.06); color: var(--text-secondary); font-size:0.68rem;">🌡️ ${kelvin}K (${celsius}℃)</span>`);
  }

  const scannedBase = node.bio_scanned_base_value || 0;
  const scannedFirst = node.bio_scanned_first_value || 0;
  const totalBase = node.bio_total_base_value || 0;
  const totalFirst = node.bio_total_first_value || 0;

  const scannedSubtotalHtml = scannedBase > 0 ? `
    <div style="display: flex; align-items: baseline; gap: 4px; background: rgba(0, 255, 136, 0.12); padding: 1px 6px; border-radius: 3px; border: 1px solid rgba(0, 255, 136, 0.3);">
      <span style="color: #6ee7b7; font-size: 0.72rem; font-weight: 500;">✓ ${t('bio_body_scanned_total')}</span>
      <span style="color: #d1fae5; font-size: 0.75rem;" title="${(typeof t === 'function' && t('tip_scanned_payout_base')) || 'スキャン確定 (通常)'}">${formatCredits(scannedBase)}</span>
      <span style="color: var(--text-secondary); font-size: 0.65rem;">/ 1st:</span>
      <span style="color: var(--ed-green); font-size: 0.78rem; font-weight: bold;" title="${(typeof t === 'function' && t('tip_scanned_payout_first')) || 'スキャン確定 (1st 5倍)'}">${formatCredits(scannedFirst)}</span>
    </div>
  ` : '';

  return `
    <div class="body-bio-panel">
      <div class="body-bio-header">
        <div class="body-bio-title">
          🌱 Exobiology (${t('filter_bio')}: ${bioSig} / ${t('bio_status_confirmed')}: ${node.completed_bio_count || 0})
          <div style="display: inline-flex; gap: 4px; margin-left: 6px; flex-wrap: wrap;">${envBadges.join('')}</div>
        </div>
        <div class="body-bio-total" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          ${scannedSubtotalHtml}
          <div style="display: flex; align-items: baseline; gap: 4px;">
            <span style="color: var(--text-secondary); font-size: 0.72rem;">${t('bio_body_total')}</span>
            <span style="color: #a7f3d0; font-size: 0.75rem;" title="${(typeof t === 'function' && t('tip_total_payout_base')) || '見込合計 (通常)'}">${formatCredits(totalBase)}</span>
            <span style="color: var(--text-secondary); font-size: 0.65rem;">/ 1st:</span>
            <span style="color: var(--ed-green); font-weight: bold; font-size: 0.8rem;" title="${(typeof t === 'function' && t('tip_total_payout_first')) || '1st Discover合計 (5倍)'}">${formatCredits(totalFirst)}</span>
          </div>
        </div>
      </div>
      <div class="body-bio-slots">
        ${slotRows.join('')}
      </div>
      <div style="font-size: 0.65rem; color: var(--text-dim); text-align: right; margin-top: 4px;">
        🔬 Prediction Ref: Canonn Research Group
      </div>
    </div>
  `;
}

function renderBodyGeoBlock(node) {
  const geoSig = node.geo_signals || 0;
  const volc = node.volcanism || '';
  if (geoSig === 0 && (!volc || volc.toLowerCase() === 'none')) return '';

  return `
    <div class="body-geo-panel">
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="font-weight: bold; color: var(--ed-orange);">🌋 ${t('geological_signals')} (${geoSig}):</span>
        <span>${escapeHtml(volc || 'Active Geological Formations')}</span>
      </div>
      <span class="tag-badge" style="background: rgba(255,113,0,0.2); color: var(--ed-orange); border: 1px solid rgba(255,113,0,0.4); font-size: 0.68rem;">GEO: ${geoSig}</span>
    </div>
  `;
}

// renderBodyMiningBlock() is defined in mining_view.js


function focusAndScrollToTargetBody(bodyId) {
  const targetId = (bodyId !== null && bodyId !== undefined) ? bodyId : (state.selectedBody ? state.selectedBody.body_id : state.targetBodyId);
  if (targetId === null || targetId === undefined) return;

  setTimeout(() => {
    const targetCard = document.querySelector(`.node-card[data-body-id="${targetId}"]`);
    if (targetCard) {
      // Remove pulse from all cards
      document.querySelectorAll('.node-card').forEach(nc => nc.classList.remove('target-pulse'));

      // Ensure card is selected visually
      document.querySelectorAll('.node-card').forEach(nc => nc.classList.remove('selected'));
      targetCard.classList.add('selected');

      // Smooth scroll to center of view
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });

      // Add visual pulse effect
      targetCard.classList.add('target-pulse');
      setTimeout(() => {
        targetCard.classList.remove('target-pulse');
      }, 3000);
    }
  }, 100);
}

// clearBodyInspector() is defined in inspector.js


async function dismissHonkWaitingAndShowCurrent() {
  state.jumpState = 'idle';
  const targetAddress = state.currentCmdrSystemAddress 
    || (state.selectedSystem ? state.selectedSystem.system_address : null)
    || (state.systems && state.systems.length > 0 ? state.systems[0].system_address : null);
  if (targetAddress) {
    await selectSystem(targetAddress, false, false);
  } else {
    renderCurrentView();
  }
}

function saveCurrentSysmapScroll() {
  const container = document.getElementById('map-content');
  if (!container) return;
  const mapWrapper = container.querySelector('.ed-system-map-container');
  if (mapWrapper && state.selectedSystem && state.selectedSystem.system_address) {
    state.sysmapScroll = {
      systemAddress: Number(state.selectedSystem.system_address),
      scrollLeft: mapWrapper.scrollLeft,
      scrollTop: mapWrapper.scrollTop
    };
  }
}

function renderCurrentView() {
  saveCurrentSysmapScroll();
  const container = document.getElementById('map-content');
  if (!container) return;

  if (!state.currentView || (state.appMode === 'live' && state.currentView === 'sysmap')) {
    container.innerHTML = '';
    container.classList.add('is-view-closed');
    if (document.body) document.body.classList.remove('live-view-is-open');
    return;
  }
  container.classList.remove('is-view-closed');
  if (document.body) document.body.classList.add('live-view-is-open');
  container.innerHTML = '';

  if (state.currentView === 'biolog') {
    renderBioLogView(container);
    return;
  }

  // 1. Arrived Waiting FSS (Honk) State Placeholder (only show if no bodies have been discovered yet)
  const hasExistingBodies = state.currentSystemData && Array.isArray(state.currentSystemData.bodies) && state.currentSystemData.bodies.length > 0;
  if (state.jumpState === 'arrived_waiting_fss' && !hasExistingBodies) {
    const curSys = state.selectedSystem ? state.selectedSystem.star_system : (state.targetJumpSystem || 'Current System');
    container.innerHTML = `
      <div class="jump-status-placeholder" style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; min-height: 420px; color: var(--ed-cyan); text-align: center; padding: 40px;">
        <div style="font-size: 3rem; margin-bottom: 16px;">📡</div>
        <div style="font-size: 1.2rem; font-weight: bold; letter-spacing: 1.5px; color: #fff;">ARRIVED: ${curSys}</div>
        <div style="font-size: 0.9rem; color: var(--ed-cyan); margin-top: 8px;">${t('fss_honk_waiting') || 'FSS ディスカバリースキャン (Honk) 待機中...'}</div>
        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 14px;">${t('fss_honk_hint') || 'Discovery Scanner (Honk) を実行すると System Map の確定描画を開始します'}</div>
        <button id="btn-dismiss-honk" class="btn-page" style="margin-top: 16px; padding: 6px 14px; font-size: 0.8rem; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.4); color: #38bdf8; cursor: pointer; border-radius: 4px; display: inline-flex; align-items: center; gap: 6px;">
          <span>${t('btn_dismiss_honk') || '▶ 現状判明している星系マップを表示 (Live)'}</span>
        </button>
      </div>
    `;
    const btnDismiss = document.getElementById('btn-dismiss-honk');
    if (btnDismiss) {
      btnDismiss.addEventListener('click', () => {
        dismissHonkWaitingAndShowCurrent();
      });
    }
    return;
  }

  if (!state.currentSystemData) return;

  // Guard against unvisited / external systems auto-rendering as if explored by CMDR
  const isUnvisitedSys = Boolean(
    state.selectedSystem && (
      !state.selectedSystem.visit_count ||
      state.selectedSystem.is_external === 1
    )
  );

  if (isUnvisitedSys && !state.previewExternalMap && (state.currentView === 'sysmap' || state.currentView === 'flat' || state.currentView === 'orrery' || state.currentView === 'bio')) {
    const curSysName = (state.selectedSystem && state.selectedSystem.star_system) ? state.selectedSystem.star_system : 'External System';
    container.classList.remove('is-sysmap');
    container.innerHTML = `
      <div class="unvisited-system-placeholder" style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; min-height: 420px; text-align: center; padding: 40px; color: var(--text-primary);">
        <div style="font-size: 3rem; margin-bottom: 16px;">🌐</div>
        <div style="font-size: 1.25rem; font-weight: bold; letter-spacing: 1.5px; color: #fff;">${escapeHtml(curSysName)} <span style="font-size: 0.8rem; color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.5); background: rgba(56, 189, 248, 0.15); border-radius: 4px; padding: 2px 7px; margin-left: 6px;">UNVISITED</span></div>
        <div style="font-size: 0.9rem; color: #38bdf8; margin-top: 10px;" data-i18n="unvisited_system_desc">この星系はCMDR自身が未訪問です。ゲーム内ジャーナルの探索記録はありません。</div>
        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 10px; max-width: 520px; line-height: 1.5;" data-i18n="unvisited_system_note">外部データベース (EDSM/Spansh) 参照データのみが存在します。自CMDRの探査データとの混同を防ぐため、自動マップ描画は保護されています。</div>
        <button id="btn-preview-external-map" class="btn-page" style="margin-top: 22px; padding: 8px 18px; font-size: 0.82rem; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.5); color: #38bdf8; cursor: pointer; border-radius: 4px; display: inline-flex; align-items: center; gap: 6px; font-weight: 500;">
          <span>🪐 外部観測マップをプレビュー表示</span>
        </button>
      </div>
    `;
    const btnPreview = document.getElementById('btn-preview-external-map');
    if (btnPreview) {
      btnPreview.addEventListener('click', () => {
        state.previewExternalMap = true;
        renderCurrentView();
      });
    }
    return;
  }

  container.classList.toggle('is-sysmap', state.currentView === 'sysmap');

  if (state.currentView === 'sysmap') {
    if (typeof renderSystemMapView === 'function') {
      renderSystemMapView(container, state.currentSystemData.hierarchy, state.currentSystemData.bodies);
    }
  } else if (state.currentView === 'flat') {
    const sorted = getSortedBodies(state.currentSystemData.bodies);
    renderFlatBodiesList(container, sorted);
  } else if (state.currentView === 'orrery') {
    renderOrreryView(container, state.currentSystemData);
  } else if (state.currentView === 'bio') {
    const sorted = getSortedBodies(state.currentSystemData.bodies);
    renderBioOnlyView(container, sorted);
  } else if (state.currentView === 'mining') {
    const sorted = getSortedBodies(state.currentSystemData.bodies);
    renderMiningView(container, sorted);
  } else if (state.currentView === 'visits') {
    renderVisitsTimeline(container, state.currentSystemData.visits);
  } else if (state.currentView === 'physics') {
    renderPhysicsReport(container, state.currentSystemData);
  }

  // Auto focus & scroll to target body
  const targetId = state.selectedBody ? state.selectedBody.body_id : state.targetBodyId;
  if (targetId !== null && targetId !== undefined && state.currentView !== 'physics' && state.currentView !== 'orrery') {
    focusAndScrollToTargetBody(targetId);
  }
}

// escapeHtml is defined in utils.js

async function renderOrreryView(container, systemData) {
  if (!systemData || !systemData.system) {
    container.innerHTML = `<div style="color: var(--text-secondary); text-align: center; padding: 40px;">${t('select_system_desc')}</div>`;
    return;
  }

  const sysAddr = systemData.system.system_address;
  const lang = (typeof getAppLang === 'function' ? getAppLang() : (window.currentLang || 'ja'));
  const cacheKey = `${sysAddr}_${lang}`;

  if (systemData._orreryHtml && systemData._orreryCacheKey === cacheKey) {
    container.innerHTML = systemData._orreryHtml;
    initOrreryInteractions(container, systemData);
    return;
  }

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 350px; color: #c084fc;">
      <div class="loading-spinner" style="width: 38px; height: 38px; border: 3px solid rgba(192, 132, 252, 0.2); border-top-color: #c084fc; border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 16px;"></div>
      <div style="font-size: 1.05rem; font-weight: bold;">🪐 ${t('orrery_generating') || (lang === 'en' ? 'Generating Orrery...' : 'Orrery を生成中...')}</div>
    </div>
  `;

  try {
    const res = await fetch(`/api/system/${sysAddr}/orrery?lang=${lang}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    systemData._orreryHtml = data.html;
    systemData._orreryCacheKey = cacheKey;

    if (state.currentView === 'orrery' && state.currentSystemData && state.currentSystemData.system && state.currentSystemData.system.system_address === sysAddr) {
      container.innerHTML = data.html;
      initOrreryInteractions(container, systemData);
    }
  } catch (err) {
    console.error("Failed to render Orrery:", err);
    container.innerHTML = `<div style="text-align: center; padding: 40px; color: var(--danger-color);">Orrery view loading error: ${escapeHtml(err.message)}</div>`;
  }
}

function initOrreryInteractions(container, systemData) {
  const wrapper = container.querySelector('#orrery-wrapper');
  const layer = container.querySelector('#orrery-pan-zoom-layer');
  const tooltip = container.querySelector('#orrery-tooltip');
  if (!wrapper || !layer) return;

  let scale = 1.0;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0, startY = 0;

  function updateTransform() {
    layer.setAttribute('transform', `matrix(${scale} 0 0 ${scale} ${panX} ${panY})`);
  }

  window.zoomOrrery = function(factor) {
    const newScale = Math.max(0.12, Math.min(35.0, scale * factor));
    const rect = wrapper.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    panX = cx - (cx - panX) * (newScale / scale);
    panY = cy - (cy - panY) * (newScale / scale);
    scale = newScale;
    updateTransform();
  };

  window.resetOrreryView = function() {
    scale = 1.0;
    panX = 0;
    panY = 0;
    updateTransform();
  };

  window.focusOrreryTarget = function(targetX, targetY, targetScale) {
    targetScale = targetScale || 2.4;
    const rect = wrapper.getBoundingClientRect();
    const svgW = 1000, svgH = 700;
    const ratioX = rect.width / svgW;
    const ratioY = rect.height / svgH;

    scale = targetScale;
    panX = (rect.width / 2) - (targetX * ratioX * scale);
    panY = (rect.height / 2) - (targetY * ratioY * scale);
    updateTransform();
  };

  wrapper.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = wrapper.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    const newScale = Math.max(0.12, Math.min(40.0, scale * factor));

    panX = mouseX - (mouseX - panX) * (newScale / scale);
    panY = mouseY - (mouseY - panY) * (newScale / scale);
    scale = newScale;
    updateTransform();
  }, { passive: false });

  wrapper.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    isDragging = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    wrapper.style.cursor = 'grabbing';
  });

  const onMouseMove = (e) => {
    if (!isDragging) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    updateTransform();
  };

  const onMouseUp = () => {
    if (isDragging) {
      isDragging = false;
      wrapper.style.cursor = 'grab';
    }
  };

  if (window._orreryMouseMove) window.removeEventListener('mousemove', window._orreryMouseMove);
  if (window._orreryMouseUp) window.removeEventListener('mouseup', window._orreryMouseUp);
  window._orreryMouseMove = onMouseMove;
  window._orreryMouseUp = onMouseUp;
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  // Touch support (mobile / pinch zoom)
  let initialTouchDist = null;
  let initialTouchScale = 1.0;
  wrapper.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      isDragging = true;
      startX = e.touches[0].clientX - panX;
      startY = e.touches[0].clientY - panY;
    } else if (e.touches.length === 2) {
      isDragging = false;
      initialTouchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      initialTouchScale = scale;
    }
  }, { passive: true });

  wrapper.addEventListener('touchmove', (e) => {
    if (isDragging && e.touches.length === 1) {
      panX = e.touches[0].clientX - startX;
      panY = e.touches[0].clientY - startY;
      updateTransform();
    } else if (e.touches.length === 2 && initialTouchDist) {
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = currentDist / initialTouchDist;
      scale = Math.max(0.12, Math.min(35.0, initialTouchScale * factor));
      updateTransform();
    }
  }, { passive: true });

  wrapper.addEventListener('touchend', () => {
    isDragging = false;
    initialTouchDist = null;
  });

  // Pre-select active body if one is currently selected in state
  if (state.selectedBody) {
    const selId = state.selectedBody.body_id;
    const selName = state.selectedBody.body_name;
    let selNode = null;
    if (selId !== undefined && selId !== null && selId !== '') {
      selNode = wrapper.querySelector(`.orrery-node[data-body-id="${selId}"]`);
    }
    if (!selNode && selName) {
      const allNodes = wrapper.querySelectorAll('.orrery-node');
      for (const n of allNodes) {
        if (n.getAttribute('data-name') === selName) {
          selNode = n;
          break;
        }
      }
    }
    if (selNode) {
      selNode.classList.add('selected');
    }
  }

  // Hover tooltip and click-to-select
  const appLang = (typeof getAppLang === 'function' ? getAppLang() : (window.currentLang || 'ja'));
  const isJa = (appLang === 'ja');
  const nodes = wrapper.querySelectorAll('.orrery-node');
  nodes.forEach(node => {
    node.addEventListener('mouseenter', (e) => {
      if (!tooltip) return;
      const name = node.getAttribute('data-name');
      const type = node.getAttribute('data-type');
      const dist = node.getAttribute('data-dist');
      const grav = node.getAttribute('data-grav');
      const temp = node.getAttribute('data-temp');

      let content = `<b style="color: var(--ed-orange);">${escapeHtml(name)}</b><br><span style="color: var(--ed-cyan);">${escapeHtml(type)}</span>`;
      if (dist && dist !== '0') content += `<br>${isJa ? '到着距離: ' : 'Distance: '}${Number(dist).toLocaleString()} Ls`;
      if (grav && grav !== '--') content += `<br>${isJa ? '重力: ' : 'Gravity: '}${escapeHtml(grav)}`;
      if (temp && temp !== '--') content += `<br>${isJa ? '表面温度: ' : 'Surface Temp: '}${escapeHtml(temp)}`;

      tooltip.innerHTML = content;
      tooltip.style.display = 'block';
    });

    node.addEventListener('mousemove', (e) => {
      if (!tooltip) return;
      const rect = wrapper.getBoundingClientRect();
      tooltip.style.left = (e.clientX - rect.left + 15) + 'px';
      tooltip.style.top = (e.clientY - rect.top + 10) + 'px';
    });

    node.addEventListener('mouseleave', () => {
      if (tooltip) tooltip.style.display = 'none';
    });

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      wrapper.querySelectorAll('.orrery-node').forEach(n => n.classList.remove('selected'));
      node.classList.add('selected');

      const bodyId = node.getAttribute('data-body-id');
      const name = node.getAttribute('data-name');
      const bodies = systemData.bodies || [];
      let found = null;
      if (bodyId) {
        found = bodies.find(b => String(b.body_id) === String(bodyId));
      }
      if (!found && name) {
        found = bodies.find(b => b.body_name === name);
      }
      if (found) {
        state.selectedBody = found;
        renderBodyInspector();
      }
    });
  });
}

async function renderPhysicsReport(container, systemData) {
  if (!systemData || !systemData.system) {
    container.innerHTML = `<div style="color: var(--text-secondary); text-align: center; padding: 40px;">${t('select_system_desc')}</div>`;
    return;
  }

  const sys = systemData.system;
  const sysAddr = sys.system_address;
  let evalData = systemData.physics_evaluation;

  // If not yet evaluated, fetch on-demand
  if (!evalData) {
    container.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 350px; color: var(--ed-cyan);">
        <div class="loading-spinner" style="width: 38px; height: 38px; border: 3px solid rgba(0, 210, 255, 0.2); border-top-color: var(--ed-cyan); border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 16px;"></div>
        <div style="font-size: 1.05rem; font-weight: bold;">🌌 ${t('scanning_banner') || 'ED_Analysys 天体物理解析を実行中...'}</div>
        <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 6px;">2014年天文学モデル・Kopparapu HZ・Gladman Hill・古在共鳴を計算中...</div>
      </div>
    `;

    try {
      const res = await fetch(`/api/systems/${sysAddr}/physics`);
      if (res.ok) {
        const json = await res.json();
        evalData = json;
        systemData.physics_evaluation = json;
        if (json.rarity_score !== undefined && json.rarity_score !== null) {
          systemData.system.rarity_score = json.rarity_score;
          if (state.selectedSystem && state.selectedSystem.system_address === sysAddr) {
            state.selectedSystem.rarity_score = json.rarity_score;
          }
          renderSystemHeader();
        }
      } else {
        container.innerHTML = `
          <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
            <div style="font-size: 1.5rem; margin-bottom: 10px;">⚠️</div>
            <div>${t('physics_no_data')}</div>
            <button id="btn-retry-eval" class="btn-primary" style="margin-top: 14px; padding: 6px 14px; font-size: 0.8rem;">
              ${t('btn_eval_physics')}
            </button>
          </div>
        `;
        const retryBtn = document.getElementById('btn-retry-eval');
        if (retryBtn) retryBtn.onclick = () => renderPhysicsReport(container, systemData);
        return;
      }
    } catch (err) {
      console.error('Physics eval fetch failed:', err);
      container.innerHTML = `<div style="color: var(--ed-red); text-align: center; padding: 40px;">天体物理データの取得に失敗しました: ${escapeHtml(err.message)}</div>`;
      return;
    }
  }

  // Determine display language
  const isJa = currentLang === 'ja';
  const rScore = Math.round((evalData.rarity_score || 0) * 10) / 10;
  let rClass = 'rarity-score-normal';
  let rLabel = t('physics_normal');
  let rGlowColor = '#94a3b8';
  if (rScore >= 95) {
    rClass = 'rarity-score-legendary';
    rLabel = t('physics_legendary');
    rGlowColor = '#fbbf24';
  } else if (rScore >= 80) {
    rClass = 'rarity-score-epic';
    rLabel = t('physics_epic');
    rGlowColor = '#c084fc';
  } else if (rScore >= 60) {
    rClass = 'rarity-score-rare';
    rLabel = t('physics_rare');
    rGlowColor = '#38bdf8';
  }

  const anomalies = (isJa ? evalData.anomalies_ja : evalData.anomalies_en) || [];
  const narrativeReport = (isJa ? evalData.narrative_report_ja : evalData.narrative_report_en) || '';
  const rawFeats = evalData.raw_features || {};

  // Build Anomalies Pills with body highlighting and collapsible fold
  let anomaliesHtml = '';
  if (anomalies.length > 0) {
    const formatAnomalyPill = (a) => {
      let icon = '⚡';
      if (a.includes('HZ') || a.includes('ハビタブル') || a.includes('Habitable')) icon = '🌱';
      else if (a.includes('Greenhouse') || a.includes('暴走温室') || a.includes('金星')) icon = '🌋';
      else if (a.includes('Mega-Earth') || a.includes('超巨大岩石')) icon = '🪐';
      else if (a.includes('Hill') || a.includes('共鳴') || a.includes('古在') || a.includes('ヒル')) icon = '🌀';
      else if (a.includes('Tidal') || a.includes('潮汐') || a.includes('ロシュ限界') || a.includes('Roche')) icon = '🌊';
      else if (a.includes('Binary') || a.includes('連星')) icon = '✨';
      else if (a.includes('Ring') || a.includes('環')) icon = '🪐';
      else if (a.includes('Remnant') || a.includes('Black Hole') || a.includes('Neutron') || a.includes('ブラックホール') || a.includes('中性子星')) icon = '💫';

      let escaped = escapeHtml(a);
      // Highlight body names (e.g. "天体 X:" or "X confirmed" or "Category: X & Y")
      escaped = escaped
        .replace(/^(天体\s+[^:：\s]+)/, '<strong style="color: #fff; text-shadow: 0 0 6px rgba(255,255,255,0.4);">$1</strong>')
        .replace(/^(.*?[:：]\s*)([A-Za-z0-9\-]+(?:\s+[A-Za-z0-9\-]+)*(?:\s*&\s*[A-Za-z0-9\-]+(?:\s+[A-Za-z0-9\-]+)*)?)/, (m, p1, p2) => {
          return `${p1}<strong style="color: #fff; text-shadow: 0 0 6px rgba(255,255,255,0.4);">${p2}</strong>`;
        });

      return `<span class="anomaly-pill">${icon} ${escaped}</span>`;
    };

    const initialCount = 5;
    const initialPills = anomalies.slice(0, initialCount).map(formatAnomalyPill).join('');
    const remainingPills = anomalies.slice(initialCount).map(formatAnomalyPill).join('');
    const hasMore = anomalies.length > initialCount;

    anomaliesHtml = `
      <div class="physics-narrative-card" style="border-left: 4px solid #ef4444;">
        <div style="font-size: 0.88rem; font-weight: bold; color: #f87171; display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span>★</span> <span>${t('physics_anomalies_title')} (${anomalies.length})</span>
          </div>
        </div>
        <div class="physics-anomalies-list">${initialPills}</div>
        ${hasMore ? `
          <div id="physics-anomalies-collapsed" class="physics-anomalies-collapsible hidden">
            ${remainingPills}
          </div>
          <button id="btn-toggle-anomalies" class="anomaly-collapse-btn">
            <span>${(t('physics_show_more_anomalies') || '他 {count} 件の特異点を表示 ▼').replace('{count}', anomalies.length - initialCount)}</span>
          </button>
        ` : ''}
      </div>
    `;
  }

  // Format Narrative Text (convert brackets, hyphens, markdown asterisks to colored elements)
  let formattedNarrative = escapeHtml(narrativeReport)
    .replace(/\[(\d+)\]/g, '<span class="report-idx-badge">[$1]</span>')
    .replace(/\{([^}]+)\}/g, '<span class="report-bracket-param">{$1}</span>')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color: #38bdf8;">$1</strong>')
    .replace(/^([ \t]*)[-–—]\s+(.*)$/gm, '$1<span class="report-bullet-dash">◆</span> $2')
    .replace(/^#+\s*(.*)$/gm, '<h3 style="font-size: 1.05rem; color: #fed7aa; margin: 14px 0 6px 0; border-bottom: 1px solid rgba(255,113,0,0.2); padding-bottom: 4px;">$1</h3>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');

  // Build 2014 Models Cards
  const m2014 = rawFeats.astrophysics_2014_models || {};

  // 1. Habitable Zone (Kopparapu et al. 2013, 2014)
  const hzList = m2014.habitable_zone_kopparapu || [];
  const hzConservative = hzList.filter(h => h.in_conservative_hz);
  const hzOptimistic = hzList.filter(h => h.in_optimistic_hz && !h.in_conservative_hz);
  const hzTotalCount = hzConservative.length + hzOptimistic.length;

  let hzDetailHtml = '';
  if (hzTotalCount > 0) {
    const conservativeNames = hzConservative.map(h => `<strong style="color:#4ade80;">${escapeHtml(h.planet)}</strong> (S_eff=${h.received_flux_seff.toFixed(2)})`).join(', ');
    const optimisticNames = hzOptimistic.map(h => `<strong style="color:#fed7aa;">${escapeHtml(h.planet)}</strong> (S_eff=${h.received_flux_seff.toFixed(2)})`).join(', ');
    hzDetailHtml = `
      <div style="font-size: 0.8rem; color: #cbd5e1; margin-top: 4px; line-height: 1.4;">
        ${conservativeNames ? `<div>${isJa ? '保守的HZ' : 'Conservative'}: ${conservativeNames}</div>` : ''}
        ${optimisticNames ? `<div>${isJa ? '楽観的HZ' : 'Optimistic'}: ${optimisticNames}</div>` : ''}
      </div>
    `;
  } else {
    hzDetailHtml = `
      <div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">
        ${isJa ? '放射平衡流束 (S_eff) 基準内の天体なし' : 'No terrestrial bodies within S_eff boundaries'}
      </div>
    `;
  }

  // 2. Mutual Hill Stability (Gladman 1993)
  const gladmanList = m2014.mutual_hill_stability_gladman || [];
  const unstablePairs = gladmanList.filter(h => h.is_gladman_unstable);
  let hillStatusText = '';
  let hillStatusColor = '#94a3b8';
  let hillDetailHtml = '';

  if (gladmanList.length === 0) {
    hillStatusText = isJa ? '単独・非摂動 (N/A)' : 'Single / Non-perturbed';
    hillDetailHtml = `<div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">${isJa ? '同一主星を周回する隣接ペアなし' : 'No adjacent planetary pairs sharing primary'}</div>`;
  } else if (unstablePairs.length > 0) {
    hillStatusText = isJa ? `⚠️ ${unstablePairs.length}組で不安定検出` : `⚠️ ${unstablePairs.length} Unstable Pairs`;
    hillStatusColor = '#ef4444';
    const pairDescriptions = unstablePairs.map(p => `&bull; ${escapeHtml(p.body1)} & ${escapeHtml(p.body2)} (Δ_H = ${p.delta_hill.toFixed(2)} &lt; 2√3)`).join('<br>');
    hillDetailHtml = `<div style="font-size: 0.78rem; color: #fca5a5; margin-top: 4px; line-height: 1.4;">${pairDescriptions}</div>`;
  } else {
    const minDeltaH = Math.min(...gladmanList.map(p => p.delta_hill));
    hillStatusText = isJa ? `✓ 長期安定 (${gladmanList.length}組評価)` : `✓ Stable (${gladmanList.length} pairs evaluated)`;
    hillStatusColor = 'var(--ed-cyan)';
    hillDetailHtml = `<div style="font-size: 0.78rem; color: #94a3b8; margin-top: 4px;">${isJa ? 'Gladman基準(Δ_H &gt; 3.46)適合' : 'Satisfies Gladman limit (Δ_H &gt; 3.46)'} (min Δ_H = ${minDeltaH.toFixed(2)})</div>`;
  }

  // 3. Kozai-Lidov Secular Resonance (Fabrycky & Tremaine 2007)
  const kozaiList = m2014.kozai_lidov_regime || [];
  let kozaiStatusText = '';
  let kozaiStatusColor = '#94a3b8';
  let kozaiDetailHtml = '';

  if (evalData.star_count < 2) {
    kozaiStatusText = isJa ? '非対象 (単一恒星系)' : 'Inactive (Single Star)';
    kozaiDetailHtml = `<div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">${isJa ? '外側摂動星が存在しないため共鳴なし' : 'No companion star perturber'}</div>`;
  } else if (kozaiList.length > 0) {
    kozaiStatusText = isJa ? `🌀 ${kozaiList.length}天体で共鳴励起` : `🌀 ${kozaiList.length} in Kozai Regime`;
    kozaiStatusColor = '#fbbf24';
    const kozaiDescriptions = kozaiList.map(k => `&bull; ${escapeHtml(k.body)}: i=${k.inclination_deg.toFixed(1)}°, e_max=${k.max_theoretical_eccentricity.toFixed(2)} (伴星: ${escapeHtml(k.companion_perturber)})`).join('<br>');
    kozaiDetailHtml = `<div style="font-size: 0.78rem; color: #fde68a; margin-top: 4px; line-height: 1.4;">${kozaiDescriptions}</div>`;
  } else {
    kozaiStatusText = isJa ? '共鳴なし (傾斜角安定)' : 'No Kozai Regime (Stable)';
    kozaiStatusColor = '#94a3b8';
    kozaiDetailHtml = `<div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">${isJa ? '軌道傾斜角が共鳴臨界領域 (39.2°〜140.8°) 外' : 'Inclinations outside critical 39.2°-140.8°'}</div>`;
  }

  // 4. Planetary Composition & Transition (Weiss & Marcy 2014)
  const compList = m2014.composition_weiss_marcy || [];
  const megaEarths = compList.filter(c => c.is_mega_earth);
  const superMercuries = compList.filter(c => c.is_super_mercury);
  const puffyBodies = compList.filter(c => c.is_low_density_puffy);
  const compAnomaliesCount = megaEarths.length + superMercuries.length + puffyBodies.length;

  let compDetailHtml = '';
  if (compAnomaliesCount > 0) {
    const parts = [];
    if (megaEarths.length > 0) {
      parts.push(`<div>Mega-Earth: <strong style="color: #f59e0b;">${megaEarths.length}</strong> (${megaEarths.map(c => escapeHtml(c.body)).join(', ')})</div>`);
    }
    if (superMercuries.length > 0) {
      parts.push(`<div>Super-Mercury: <strong style="color: #ef4444;">${superMercuries.length}</strong> (${superMercuries.map(c => escapeHtml(c.body)).join(', ')})</div>`);
    }
    if (puffyBodies.length > 0) {
      parts.push(`<div>Puffy Terrestrial: <strong style="color: #c084fc;">${puffyBodies.length}</strong> (${puffyBodies.map(c => escapeHtml(c.body)).join(', ')})</div>`);
    }
    compDetailHtml = `<div style="font-size: 0.8rem; color: #cbd5e1; margin-top: 4px; line-height: 1.4;">${parts.join('')}</div>`;
  } else {
    compDetailHtml = `
      <div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">
        ${isJa ? '岩石/ガス遷移境界 (1.5-1.6 R_Earth) に特異な偏位なし' : 'All planets conform to standard density curves'}
      </div>
    `;
  }

  const modelsHtml = `
    <div class="physics-models-grid">
      <div class="physics-model-card">
        <div class="physics-model-title">
          <span>🌱</span> <span>${t('physics_hz_title')}</span>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-secondary);">
          ${isJa ? '液体の水が存在可能な放射平衡ゾーン' : 'Liquid water radiation equilibrium boundary'}
        </div>
        <div style="font-size: 1.1rem; font-weight: bold; color: ${hzTotalCount > 0 ? 'var(--ed-green)' : '#94a3b8'}; margin-top: 4px;">
          ${hzTotalCount} ${isJa ? '個の天体がHZ内に存在' : 'bodies in HZ'}
        </div>
        ${hzDetailHtml}
      </div>

      <div class="physics-model-card">
        <div class="physics-model-title">
          <span>📐</span> <span>${t('physics_hill_title')}</span>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-secondary);">
          ${isJa ? '多重惑星系の相互重力摂動と軌道長期安定性' : 'Mutual gravitational perturbation & Hill limits'}
        </div>
        <div style="font-size: 1.1rem; font-weight: bold; color: ${hillStatusColor}; margin-top: 4px;">
          ${hillStatusText}
        </div>
        ${hillDetailHtml}
      </div>

      <div class="physics-model-card">
        <div class="physics-model-title">
          <span>🌀</span> <span>${t('physics_kozai_title')}</span>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-secondary);">
          ${isJa ? '高軌道傾斜角と離心率の交換振動メカニズム' : 'High orbital inclination & eccentricity oscillation'}
        </div>
        <div style="font-size: 1.1rem; font-weight: bold; color: ${kozaiStatusColor}; margin-top: 4px;">
          ${kozaiStatusText}
        </div>
        ${kozaiDetailHtml}
      </div>

      <div class="physics-model-card">
        <div class="physics-model-title">
          <span>🪐</span> <span>${t('physics_classification_title')}</span>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-secondary);">
          ${isJa ? '地球質量・半径限界に基づく岩石/ガス境界判定' : 'Rock-to-gas transition mass-radius boundary'}
        </div>
        <div style="font-size: 1.1rem; font-weight: bold; color: ${compAnomaliesCount > 0 ? '#f59e0b' : 'var(--ed-cyan)'}; margin-top: 4px;">
          ${compAnomaliesCount > 0 ? `${compAnomaliesCount} ${isJa ? '個の特異遷移天体' : 'boundary transition bodies'}` : (isJa ? '標準組成' : 'Standard')}
        </div>
        ${compDetailHtml}
      </div>
    </div>
  `;

  container.innerHTML = `
    <div class="physics-report-container">
      <!-- Report Top Bar -->
      <div class="physics-report-header">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 1.4rem;">🌌</span>
            <span style="font-size: 1.3rem; font-weight: 800; color: #fff;">${escapeHtml(sys.star_system)}</span>
            <span class="tag-badge ${rClass}" style="font-size: 0.85rem; padding: 3px 10px;">★ ${rLabel}</span>
          </div>
          <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 4px;">
            ${t('physics_report_title')} &bull; ${sys.scanned_bodies || (evalData.planet_count + evalData.star_count)} ${t('bodies_count')} (★ ${evalData.star_count} / 🪐 ${evalData.planet_count})
          </div>
        </div>

        <div class="physics-score-box">
          <div style="text-align: right;">
            <div style="font-size: 0.72rem; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">${t('rarity_score_label')}</div>
            <div style="font-size: 0.76rem; color: ${rGlowColor}; font-weight: bold;">Rarity Index</div>
          </div>
          <div class="physics-score-number" style="color: ${rGlowColor};">
            ${rScore.toFixed(1)}<span style="font-size: 1rem; color: var(--text-secondary); font-weight: normal;"> / 100</span>
          </div>
          <button id="btn-re-eval-physics" class="btn-icon" style="background: rgba(0, 210, 255, 0.12); border: 1px solid var(--ed-cyan); color: var(--ed-cyan); border-radius: 4px; padding: 4px 8px; cursor: pointer;" title="${(typeof t === 'function' && t('tip_recalc_physics')) || '天体物理評価を再計算'}">
            🔄
          </button>
        </div>
      </div>

      <!-- Anomalies List if any -->
      ${anomaliesHtml}

      <!-- System Narrative / Analogies Box -->
      <div class="physics-narrative-card" style="border-left: 4px solid #00d2ff;">
        <div style="font-size: 0.95rem; font-weight: bold; color: var(--ed-cyan); display: flex; align-items: center; gap: 6px; margin-bottom: 12px; border-bottom: 1px solid rgba(0, 210, 255, 0.2); padding-bottom: 6px;">
          <span>📖</span> <span>${t('physics_narrative_title')}</span>
        </div>
        <div class="physics-narrative-text">
          ${formattedNarrative || `<div style="color: var(--text-secondary);">${isJa ? '特異な記述はありません。' : 'No exceptional narrative notes for this system.'}</div>`}
        </div>
      </div>

      <!-- 2014 Models Analysis Grid -->
      <div style="margin-top: 6px;">
        <div style="font-size: 0.9rem; font-weight: bold; color: #fed7aa; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
          <span>🔬</span> <span>${t('physics_models_title')}</span>
        </div>
        ${modelsHtml}
      </div>
    </div>
  `;

  // Re-evaluation button click
  const reEvalBtn = document.getElementById('btn-re-eval-physics');
  if (reEvalBtn) {
    reEvalBtn.onclick = async () => {
      systemData.physics_evaluation = null;
      renderPhysicsReport(container, systemData);
    };
  }

  // Anomalies collapsible toggle button
  const toggleAnomaliesBtn = document.getElementById('btn-toggle-anomalies');
  if (toggleAnomaliesBtn) {
    toggleAnomaliesBtn.onclick = () => {
      const collapsedEl = document.getElementById('physics-anomalies-collapsed');
      if (!collapsedEl) return;
      const isHidden = collapsedEl.classList.contains('hidden');
      if (isHidden) {
        collapsedEl.classList.remove('hidden');
        toggleAnomaliesBtn.querySelector('span').textContent = t('physics_show_less_anomalies') || '特異点を折りたたむ ▲';
      } else {
        collapsedEl.classList.add('hidden');
        toggleAnomaliesBtn.querySelector('span').textContent = (t('physics_show_more_anomalies') || '他 {count} 件の特異点を表示 ▼').replace('{count}', anomalies.length - 5);
      }
    };
  }
}

function renderHierarchyTree(container, nodes) {
  if (!nodes || nodes.length === 0) {
    container.innerHTML = `<div style="color: var(--text-secondary); text-align: center;">${t('no_bodies')}</div>`;
    return;
  }

  function createNodeElement(node) {
    const nodeWrapper = document.createElement('div');
    nodeWrapper.className = 'tree-node';

    const card = document.createElement('div');
    card.className = `node-card ${state.selectedBody && state.selectedBody.body_id === node.body_id ? 'selected' : ''}`;
    card.dataset.bodyId = node.body_id;
    card.onclick = (e) => {
      e.stopPropagation();
      state.selectedBody = node;
      renderBodyInspector();
      document.querySelectorAll('.node-card').forEach(nc => nc.classList.remove('selected'));
      card.classList.add('selected');
    };

    const iconClass = getBodyIconClass(node);
    const iconLabel = getBodyIconLabel(node);

    const badges = [];
    if (node.bookmark) {
      const bmTitle = (node.bookmark.alias_name ? `[${node.bookmark.alias_name}] ` : '') + (node.bookmark.note_markdown || '');
      badges.push(`<span class="tag-badge tag-bookmark" title="${escapeHtml(bmTitle)}">🔖 ${escapeHtml(node.bookmark.alias_name || 'BOOKMARK')}</span>`);
    }
    if (node.landable) badges.push('<span class="tag-badge tag-landable">LANDABLE</span>');
    
    // Gravity display
    if (state.showMiningGravity && node.landable && node.surface_gravity_g) {
      if (node.surface_gravity_g >= 3.0) badges.push(`<span class="tag-badge tag-high-g">${node.surface_gravity_g.toFixed(2)}G !</span>`);
      else if (node.surface_gravity_g >= 1.5) badges.push(`<span class="tag-badge" style="background: rgba(255,113,0,0.2); color: var(--ed-orange);">${node.surface_gravity_g.toFixed(2)}G</span>`);
      else badges.push(`<span class="tag-badge" style="background: rgba(255,255,255,0.1);">${node.surface_gravity_g.toFixed(2)}G</span>`);
    }

    // Temperature display
    if (state.showMiningTemp && node.landable && node.surface_temperature !== null && node.surface_temperature !== undefined) {
      badges.push(`<span class="tag-badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);">🌡️ ${Math.round(node.surface_temperature)}K</span>`);
    }

    if (node.geo_signals > 0) badges.push(`<span class="tag-badge" style="background: rgba(255,113,0,0.2); color: var(--ed-orange);">GEO: ${node.geo_signals}</span>`);
    const modSettings = getModuleSettings();
    if (modSettings.rhino !== false && node.mining_signals > 0) badges.push(`<span class="tag-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);">⛏️ MINING: ${node.mining_signals}</span>`);
    if (node.anomalies && node.anomalies.length > 0) {
      node.anomalies.forEach(a => {
        const isConfirmedGgg = a.type === 'confirmed_ggg' || (a.tag && a.tag.includes('Confirmed GGG'));
        const isGggCand = a.type === 'ggg_candidate' || (a.tag && a.tag.includes('GGG Candidate'));
        if (isConfirmedGgg) {
          badges.push(`<span class="tag-badge tag-ggg" title="${escapeHtml(a.desc || a.tag)}">🟢 ${escapeHtml(a.tag)}</span>`);
        } else if (isGggCand) {
          // GGG Candidate anomalies are never badged (unlike Confirmed GGG).
        } else {
          badges.push(`<span class="tag-badge tag-anomaly">${escapeHtml(a.tag)}</span>`);
        }
      });
    }

    const typeDesc = node.star_type ? `${t('star_type_label')} (${node.star_type})` : (node.planet_class || 'Planet');
    const aliasTag = (node.bookmark && node.bookmark.alias_name)
      ? `<span class="tag-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.5); font-size: 0.7rem; margin-left: 6px;">🏷️ ${escapeHtml(node.bookmark.alias_name)}</span>`
      : '';

    card.innerHTML = `
      <div class="node-card-top">
        <div class="node-info-left">
          <div class="body-icon ${iconClass}">${escapeHtml(iconLabel)}</div>
          <div class="node-details">
            <div class="node-name" style="display: flex; align-items: center; flex-wrap: wrap;">${escapeHtml(node.body_name)}${aliasTag}</div>
            <div class="node-subtext">${escapeHtml(typeDesc)}</div>
            <div class="node-badges">${badges.join('')}</div>
          </div>
        </div>
        <div class="node-info-right">
          <span class="node-value">${formatCredits(node.max_potential_value || node.fss_value)}</span>
          <span class="node-distance">${formatDistance(node.distance_from_arrival_ls)}</span>
        </div>
      </div>
    `;

    nodeWrapper.appendChild(card);

    if (node.children && node.children.length > 0) {
      const childrenWrapper = document.createElement('div');
      childrenWrapper.className = 'tree-children';
      node.children.forEach(child => {
        childrenWrapper.appendChild(createNodeElement(child));
      });
      nodeWrapper.appendChild(childrenWrapper);
    }

    return nodeWrapper;
  }

  nodes.forEach(rootNode => {
    container.appendChild(createNodeElement(rootNode));
  });
}

function renderFlatBodiesList(container, bodies) {
  if (!bodies || bodies.length === 0) {
    container.innerHTML = `<div style="color: var(--text-secondary); text-align: center;">${t('no_bodies')}</div>`;
    return;
  }

  const list = document.createElement('div');
  list.style.display = 'flex';
  list.style.flexDirection = 'column';
  list.style.gap = '10px';

  bodies.forEach(body => {
    const isTarget = state.targetBodyId !== null && body.body_id === state.targetBodyId;
    const card = document.createElement('div');
    card.className = `node-card ${state.selectedBody && state.selectedBody.body_id === body.body_id ? 'selected' : ''} ${isTarget ? 'is-current-target' : ''}`;
    card.dataset.bodyId = body.body_id;
    card.onclick = () => {
      state.selectedBody = body;
      renderBodyInspector();
      document.querySelectorAll('.node-card').forEach(nc => nc.classList.remove('selected'));
      card.classList.add('selected');
    };

    const iconClass = getBodyIconClass(body);
    const iconLabel = getBodyIconLabel(body);

    const badges = [];
    if (isTarget) badges.push('<span class="tag-badge" style="background: rgba(0, 210, 255, 0.2); color: var(--ed-cyan); border: 1px solid rgba(0, 210, 255, 0.6); font-weight: bold;">📍 ACTIVE TARGET</span>');
    if (body.bookmark) {
      const bmTitle = (body.bookmark.alias_name ? `[${body.bookmark.alias_name}] ` : '') + (body.bookmark.note_markdown || '');
      badges.push(`<span class="tag-badge tag-bookmark" title="${escapeHtml(bmTitle)}">🔖 ${escapeHtml(body.bookmark.alias_name || 'BOOKMARK')}</span>`);
    }
    if (body.landable) badges.push('<span class="tag-badge tag-landable">LANDABLE</span>');
    if (body.star_type) {
      const lum = (body.luminosity || '').trim();
      if (lum) {
        badges.push(`<span class="tag-badge" style="background: rgba(251, 146, 60, 0.2); color: #fb923c; border: 1px solid rgba(251, 146, 60, 0.5); font-weight: bold;" title="${(typeof t === 'function' && t('tip_luminosity_class', { lum })) || ('光度階級 (Luminosity Class): ' + lum)}">🌟 ${lum}</span>`);
      }
      if (body.absolute_magnitude !== null && body.absolute_magnitude !== undefined) {
        const magVal = Number(body.absolute_magnitude).toFixed(1);
        badges.push(`<span class="tag-badge" style="background: rgba(234, 179, 8, 0.15); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.4);" title="${(typeof t === 'function' && t('tip_absolute_magnitude', { mag: magVal })) || ('絶対等級 (Absolute Magnitude): ' + magVal + ' Mag')}">✨ ${magVal} Mag</span>`);
      }
    }
    let bRings = body.rings_list;
    if (!bRings && body.rings && body.rings !== '[]' && body.rings !== '""') {
      try { bRings = typeof body.rings === 'string' ? JSON.parse(body.rings) : body.rings; } catch (e) { bRings = []; }
    }
    bRings = Array.isArray(bRings) ? bRings : [];
    if (bRings.length > 0) {
      const appLang = (typeof getAppLang === 'function') ? getAppLang() : 'ja';
      bRings.forEach(r => {
        const isB = (r.Name || '').toLowerCase().includes('belt');
        const info = parseRingClass(r.RingClass);
        const ringTypeLabel = isB ? (appLang === 'en' ? 'Belt' : 'ベルト') : (appLang === 'en' ? 'Ring' : '環');
        const badgeName = appLang === 'en' ? `${info.nameEn || info.name} ${ringTypeLabel}` : `${info.nameJa || info.name}${ringTypeLabel}`;
        const icon = isB ? '🪐' : '💍';
        badges.push(`<span class="tag-badge" style="background: ${info.bg}; color: ${info.color}; border: 1px solid ${info.border}; font-weight: bold;" title="${escapeHtml(r.Name || '')} - ${escapeHtml(info.description)}">${icon} ${info.icon} ${escapeHtml(badgeName)}</span>`);
      });
    }
    if (state.showMiningGravity && body.landable && body.surface_gravity_g) {
      if (body.surface_gravity_g >= 3.0) badges.push(`<span class="tag-badge tag-high-g">${body.surface_gravity_g.toFixed(2)}G !</span>`);
      else badges.push(`<span class="tag-badge" style="background: rgba(255,255,255,0.1);">${body.surface_gravity_g.toFixed(2)}G</span>`);
    }
    if (state.showMiningTemp && body.surface_temperature !== null && body.surface_temperature !== undefined && body.landable) {
      badges.push(`<span class="tag-badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);">🌡️ ${Math.round(body.surface_temperature)}K</span>`);
    }
    if (state.appMode === 'live' && body.landable && !body.star_type && body.bio_signals > 0) {
      badges.push(`<span class="tag-badge" style="background: rgba(0, 255, 136, 0.16); color: var(--ed-green); border: 1px solid rgba(0, 255, 136, 0.45); font-weight: bold;">🌱 BIO: ${body.bio_signals}</span>`);
    }
    if (body.geo_signals > 0) badges.push(`<span class="tag-badge" style="background: rgba(255,113,0,0.2); color: var(--ed-orange);">GEO: ${body.geo_signals}</span>`);
    const modSettings = getModuleSettings();
    if (modSettings.rhino !== false && body.mining_signals > 0) badges.push(`<span class="tag-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);">⛏️ MINING: ${body.mining_signals}</span>`);
    if (body.anomalies && body.anomalies.length > 0) {
      body.anomalies.forEach(a => {
        const isConfirmedGgg = a.type === 'confirmed_ggg' || (a.tag && a.tag.includes('Confirmed GGG'));
        const isGggCand = a.type === 'ggg_candidate' || (a.tag && a.tag.includes('GGG Candidate'));
        if (isConfirmedGgg) {
          badges.push(`<span class="tag-badge tag-ggg" title="${escapeHtml(a.desc || a.tag)}">🟢 ${escapeHtml(a.tag)}</span>`);
        } else if (isGggCand) {
          // GGG Candidate anomalies are never badged (unlike Confirmed GGG).
        } else {
          badges.push(`<span class="tag-badge tag-anomaly">${escapeHtml(a.tag)}</span>`);
        }
      });
    }
    const aliasTag = (body.bookmark && body.bookmark.alias_name)
      ? `<span class="tag-badge" style="background: rgba(56, 189, 248, 0.2); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.5); font-size: 0.7rem; margin-left: 6px;">🏷️ ${escapeHtml(body.bookmark.alias_name)}</span>`
      : '';

    card.innerHTML = `
      <div class="node-card-top">
        <div class="node-info-left">
          <div class="body-icon ${iconClass}">${escapeHtml(iconLabel)}</div>
          <div class="node-details">
            <div class="node-name" style="display: flex; align-items: center; flex-wrap: wrap; ${isTarget ? 'color: var(--ed-cyan); font-weight: bold;' : ''}">${escapeHtml(body.body_name)}${aliasTag}</div>
            <div class="node-subtext">${body.star_type ? escapeHtml(t('star_type_label')) + ' ' + escapeHtml(body.star_type) : escapeHtml(body.planet_class || 'Body')}</div>
            <div class="node-badges">${badges.join('')}</div>
          </div>
        </div>
        <div class="node-info-right">
          <span class="node-value">${formatCredits(body.max_potential_value)}</span>
          <span class="node-distance">${formatDistance(body.distance_from_arrival_ls)}</span>
        </div>
      </div>
    `;
    list.appendChild(card);
  });
  container.appendChild(list);
}

function renderBioOnlyView(container, bodies) {
  if (!bodies) return;
  let bioBodies = bodies.filter(b => (b.bio_signals > 0) || (b.scanned_organics && b.scanned_organics.length > 0));

  const hideCompletedCb = document.getElementById('cb-hide-completed-bio');
  const shouldHideCompleted = hideCompletedCb ? hideCompletedCb.checked : false;

  if (shouldHideCompleted) {
    bioBodies = bioBodies.filter(b => !b.is_bio_completed);
  }

  if (bioBodies.length === 0) {
    container.innerHTML = `
      <div style="color: var(--text-secondary); text-align: center; margin-top: 40px; padding: 20px;">
        <div style="font-size: 1.5rem; margin-bottom: 8px;">🌱</div>
        <div>${t('no_bio_bodies')}</div>
      </div>
    `;
    return;
  }

  const list = document.createElement('div');
  list.style.display = 'flex';
  list.style.flexDirection = 'column';
  list.style.gap = '12px';

  // Place active/targeted body at the top if present in bioBodies
  const targetId = state.targetBodyId !== null && state.targetBodyId !== undefined ? state.targetBodyId : (state.selectedBody ? state.selectedBody.body_id : null);
  let displayBioBodies = [...bioBodies];
  if (targetId !== null) {
    const targetIdx = displayBioBodies.findIndex(b => b.body_id === targetId);
    if (targetIdx > 0) {
      const targetBody = displayBioBodies.splice(targetIdx, 1)[0];
      displayBioBodies.unshift(targetBody);
    }
  }

  displayBioBodies.forEach(body => {
    const isTarget = targetId !== null && body.body_id === targetId;
    const card = document.createElement('div');
    card.className = `node-card ${state.selectedBody && state.selectedBody.body_id === body.body_id ? 'selected' : ''} ${isTarget ? 'is-current-target' : ''}`;
    card.dataset.bodyId = body.body_id;
    card.style.borderColor = isTarget ? 'var(--ed-green)' : (body.is_bio_completed ? 'rgba(0, 255, 136, 0.2)' : 'rgba(0, 255, 136, 0.5)');
    card.onclick = () => {
      state.selectedBody = body;
      renderBodyInspector();
      document.querySelectorAll('.node-card').forEach(nc => nc.classList.remove('selected'));
      card.classList.add('selected');
    };

    const iconClass = getBodyIconClass(body);
    const iconLabel = getBodyIconLabel(body);
    const bioHtml = renderBodyExobiologyBlock(body);
    const geoHtml = renderBodyGeoBlock(body);
    const miningHtml = renderBodyMiningBlock(body);

    const isJa = ((typeof getAppLang === 'function' ? getAppLang() : (window.currentLang || 'ja')) === 'ja');
    const samplingProgressPattern = t('bio_sampling_progress') || (isJa ? '🌱 採取進捗: {current} / {total}' : '🌱 Sampling Progress: {current} / {total}');
    const completionBadge = body.is_bio_completed
      ? `<span class="tag-badge" style="background: rgba(0, 255, 136, 0.2); color: var(--ed-green); border: 1px solid rgba(0, 255, 136, 0.4); font-size: 0.72rem;">✅ ${t('bio_body_all_completed')}</span>`
      : `<span class="tag-badge" style="background: rgba(255, 113, 0, 0.15); color: var(--ed-orange); border: 1px solid rgba(255, 113, 0, 0.3); font-size: 0.72rem;">${samplingProgressPattern.replace('{current}', body.completed_bio_count || 0).replace('{total}', body.bio_signals || 0)}</span>`;

    const activeTargetText = t('active_target_survey') || (isJa ? '🎯 ACTIVE TARGET (探査中)' : '🎯 ACTIVE TARGET (Surveying)');
    const targetBadge = isTarget ? `<span class="tag-badge" style="background: rgba(0, 255, 136, 0.25); color: var(--ed-green); border: 1px solid rgba(0, 255, 136, 0.8); font-weight: bold; font-size: 0.72rem;">${activeTargetText}</span>` : '';

    card.innerHTML = `
      <div class="node-card-top">
        <div class="node-info-left">
          <div class="body-icon ${iconClass}">${escapeHtml(iconLabel)}</div>
          <div class="node-details">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <div class="node-name" style="color: var(--ed-green); font-weight: bold;">${escapeHtml(body.body_name)}</div>
              ${targetBadge}
              ${completionBadge}
            </div>
            <div class="node-subtext">${escapeHtml(body.planet_class || 'Landable World')}</div>
          </div>
        </div>
        <div class="node-info-right">
          <span class="node-distance">${formatDistance(body.distance_from_arrival_ls)}</span>
        </div>
      </div>
      ${geoHtml}
      ${miningHtml}
      ${bioHtml}
    `;
    list.appendChild(card);
  });
  container.appendChild(list);
}

// renderMiningView() is defined in mining_view.js

function renderVisitsTimeline(container, visits) {
  if (!visits || visits.length === 0) {
    container.innerHTML = `<div style="color: var(--text-secondary); text-align: center;">${t('no_visits')}</div>`;
    return;
  }

  const list = document.createElement('div');
  list.style.display = 'flex';
  list.style.flexDirection = 'column';
  list.style.gap = '10px';

  visits.forEach(v => {
    const item = document.createElement('div');
    item.style.background = 'var(--bg-card)';
    item.style.border = '1px solid var(--border-color)';
    item.style.borderRadius = '6px';
    item.style.padding = '10px 14px';
    item.style.display = 'flex';
    item.style.justifyContent = 'space-between';
    item.style.alignItems = 'center';

    item.innerHTML = `
      <div>
        <div style="font-family: var(--font-mono); font-weight: bold; color: var(--ed-orange);">${v.timestamp}</div>
        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">
          ${v.ship ? t('ship_label') + ': ' + v.ship : ''} ${v.is_taxi ? '(Apex Taxi)' : ''}
        </div>
      </div>
      <div style="text-align: right; font-family: var(--font-mono); font-size: 0.8rem; color: var(--text-primary);">
        <div>${t('jump_dist')}: ${v.jump_dist ? v.jump_dist.toFixed(2) + ' Ly' : '--'}</div>
        <div style="font-size: 0.72rem; color: var(--text-secondary);">${t('fuel_used')}: ${v.fuel_used ? v.fuel_used.toFixed(2) + ' t' : '--'}</div>
      </div>
    `;
    list.appendChild(item);
  });

  container.appendChild(list);
}

// renderBodyInspector() is defined in inspector.js


// Collapsible sections, stellar filters, layout and stats toggles are defined in system_list.js

// Custom confirm dialog: native window.confirm()/alert() are unreliable
// inside pywebview's embedded WebView2 window (some backends don't wire up
// JS dialogs at all, so the call can throw or resolve falsy immediately,
// silently cancelling whatever it was gating). Renders using the same
// .modal-overlay/.modal-content classes as the rest of the app's modals.
function showAppConfirm(message, options = {}) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.style.zIndex = '100000';

    const confirmLabel = options.confirmLabel || (typeof t === 'function' ? t('btn_confirm_generic') : null) || 'OK';
    const cancelLabel = options.cancelLabel || (typeof t === 'function' ? t('btn_cancel_generic') : null) || 'Cancel';

    overlay.innerHTML = `
      <div class="modal-content" style="max-width: 440px;">
        <div class="modal-body" style="padding: 20px; font-size: 0.88rem; color: var(--text-primary); line-height: 1.6;">
          ${message}
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 8px; padding: 0 20px 16px;">
          <button id="app-confirm-cancel" class="view-btn" style="padding: 6px 16px; font-size: 0.8rem;">${cancelLabel}</button>
          <button id="app-confirm-ok" class="btn-primary" style="padding: 6px 16px; font-size: 0.8rem;">${confirmLabel}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    function cleanup(result) {
      overlay.remove();
      resolve(result);
    }
    overlay.querySelector('#app-confirm-ok').addEventListener('click', () => cleanup(true));
    overlay.querySelector('#app-confirm-cancel').addEventListener('click', () => cleanup(false));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) cleanup(false);
    });
  });
}

// Side Panes Collapse & Drag Resizer Manager
function initPaneManager() {
  const initPaneCollapseManager = initPaneManager;
  const leftPane = document.getElementById('left-pane');
  const rightPane = document.getElementById('right-pane');
  const resizerLeft = document.getElementById('resizer-left');
  const resizerRight = document.getElementById('resizer-right');
  const btnToggleLeft = document.getElementById('btn-toggle-left-pane');
  const btnToggleRight = document.getElementById('btn-toggle-right-pane');
  const btnCollapseLeft = document.getElementById('btn-collapse-left-pane');
  const btnCollapseRight = document.getElementById('btn-collapse-right-pane');
  const btnFloatRight = document.getElementById('btn-float-right-pane');
  const tabExpandLeft = document.getElementById('pane-expand-tab-left');
  const tabExpandRight = document.getElementById('pane-expand-tab-right');
  const iconToggleLeft = document.getElementById('icon-toggle-left-pane');
  const iconToggleRight = document.getElementById('icon-toggle-right-pane');

  function getSavedLeftWidth() {
    try {
      const saved = parseInt(localStorage.getItem('ed_left_pane_width'), 10);
      if (!isNaN(saved) && saved >= 260 && saved <= 900) return saved;
    } catch (e) {}
    return null;
  }

  function getSavedRightWidth() {
    try {
      const saved = parseInt(localStorage.getItem('ed_right_pane_width'), 10);
      if (!isNaN(saved) && saved >= 300 && saved <= 900) return saved;
    } catch (e) {}
    return null;
  }

  function updateLeftPaneUI(isCollapsed) {
    if (leftPane) {
      leftPane.classList.toggle('collapsed', isCollapsed);
      if (!isCollapsed) {
        const savedW = getSavedLeftWidth();
        if (savedW) leftPane.style.width = savedW + 'px';
      }
    }
    if (tabExpandLeft) {
      tabExpandLeft.style.display = isCollapsed ? 'flex' : 'none';
    }
    if (iconToggleLeft) {
      iconToggleLeft.innerText = isCollapsed ? '▶' : '◀';
    }
    if (btnToggleLeft) {
      btnToggleLeft.classList.toggle('active', !isCollapsed);
    }
    try {
      localStorage.setItem('ed_left_pane_collapsed', isCollapsed ? 'true' : 'false');
    } catch (e) {}
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
    }, 260);
  }

  function updateRightPaneUI(isCollapsed) {
    if (rightPane) {
      rightPane.classList.toggle('collapsed', isCollapsed);
      if (!isCollapsed) {
        const savedW = getSavedRightWidth();
        if (savedW) rightPane.style.width = savedW + 'px';
      }
    }
    if (tabExpandRight) {
      tabExpandRight.style.display = isCollapsed ? 'flex' : 'none';
    }
    if (iconToggleRight) {
      iconToggleRight.innerText = isCollapsed ? '◀' : '▶';
    }
    if (btnToggleRight) {
      btnToggleRight.classList.toggle('active', !isCollapsed);
    }
    try {
      localStorage.setItem('ed_right_pane_collapsed', isCollapsed ? 'true' : 'false');
    } catch (e) {}
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
    }, 260);
  }

  function toggleLeft(forceState) {
    const currentState = leftPane ? leftPane.classList.contains('collapsed') : false;
    const nextState = typeof forceState === 'boolean' ? forceState : !currentState;
    updateLeftPaneUI(nextState);
  }

  function toggleRight(forceState) {
    const currentState = rightPane ? rightPane.classList.contains('collapsed') : false;
    const nextState = typeof forceState === 'boolean' ? forceState : !currentState;
    updateRightPaneUI(nextState);
  }

  // Restore saved collapse states and custom widths
  try {
    const savedLeftCollapsed = localStorage.getItem('ed_left_pane_collapsed') === 'true';
    if (savedLeftCollapsed) {
      updateLeftPaneUI(true);
    } else {
      const savedW = getSavedLeftWidth();
      if (savedW && leftPane) leftPane.style.width = savedW + 'px';
    }

    const savedRightCollapsed = localStorage.getItem('ed_right_pane_collapsed') === 'true';
    if (savedRightCollapsed) {
      updateRightPaneUI(true);
    } else {
      const savedW = getSavedRightWidth();
      if (savedW && rightPane) rightPane.style.width = savedW + 'px';
    }
  } catch (e) {}

  if (typeof window !== 'undefined') {
    window.setSidePanesCollapsed = (leftCollapsed, rightCollapsed) => {
      if (typeof leftCollapsed === 'boolean') updateLeftPaneUI(leftCollapsed);
      if (typeof rightCollapsed === 'boolean') updateRightPaneUI(rightCollapsed);
    };
    window.getSidePanesCollapsed = () => ({
      left: Boolean(leftPane && leftPane.classList.contains('collapsed')),
      right: Boolean(rightPane && rightPane.classList.contains('collapsed')),
    });
  }

  // Event Listeners for Header Toggle Buttons
  btnToggleLeft?.addEventListener('click', () => toggleLeft());
  btnToggleRight?.addEventListener('click', () => toggleRight());

  // Controls column collapse management (allows collapsing search box in 2-column mode)
  const leftControlsCol = document.getElementById('left-controls-col');
  const btnExpandLeftControls = document.getElementById('btn-expand-left-controls');

  function toggleLeftControls(collapse) {
    const is2Col = document.querySelector('.main-container')?.classList.contains('layout-2col-left');
    if (!is2Col || !leftControlsCol) {
      toggleLeft(collapse);
      return;
    }
    const shouldCollapse = collapse !== undefined ? collapse : !leftControlsCol.classList.contains('collapsed');
    leftControlsCol.classList.toggle('collapsed', shouldCollapse);
    if (btnExpandLeftControls) {
      btnExpandLeftControls.style.display = shouldCollapse ? 'flex' : 'none';
    }
    try {
      localStorage.setItem('ed_left_controls_collapsed', shouldCollapse ? 'true' : 'false');
    } catch (e) {}
    window.dispatchEvent(new Event('resize'));
  }

  // Restore 2-col left controls collapsed state if previously saved
  try {
    if (document.querySelector('.main-container')?.classList.contains('layout-2col-left')) {
      if (localStorage.getItem('ed_left_controls_collapsed') === 'true' && leftControlsCol) {
        leftControlsCol.classList.add('collapsed');
        if (btnExpandLeftControls) btnExpandLeftControls.style.display = 'flex';
      }
    }
  } catch (e) {}

  // Event Listeners for Pane Header Collapse Buttons
  btnCollapseLeft?.addEventListener('click', () => toggleLeftControls(true));
  btnCollapseRight?.addEventListener('click', () => toggleRight(true));
  btnExpandLeftControls?.addEventListener('click', () => toggleLeftControls(false));

  // Event Listeners for Floating Expand Tabs
  tabExpandLeft?.addEventListener('click', () => toggleLeft(false));
  tabExpandRight?.addEventListener('click', () => toggleRight(false));

  // Global Keyboard Shortcuts (Ctrl+[ or Alt+[ for left, Ctrl+] or Alt+] for right)
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) {
      return;
    }

    if ((e.ctrlKey || e.altKey) && e.key === '[') {
      e.preventDefault();
      toggleLeft();
    } else if ((e.ctrlKey || e.altKey) && e.key === ']') {
      e.preventDefault();
      toggleRight();
    }
  });

  // --- Floating Undocked Inspector Logic ---
  function getSavedFloatingPos() {
    try {
      const saved = JSON.parse(localStorage.getItem('ed_right_pane_floating_pos') || 'null');
      if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
        const maxL = Math.max(10, window.innerWidth - 100);
        const maxT = Math.max(50, window.innerHeight - 80);
        return {
          left: Math.max(10, Math.min(maxL, saved.left)),
          top: Math.max(50, Math.min(maxT, saved.top))
        };
      }
    } catch (e) {}
    return null;
  }

  function setRightPaneFloating(isFloating) {
    if (!rightPane) return;
    rightPane.classList.toggle('floating', isFloating);

    if (btnFloatRight) {
      btnFloatRight.innerText = isFloating ? '📌' : '🗗';
      btnFloatRight.title = isFloating
        ? (typeof t === 'function' ? t('tip_dock_right_pane') : '右サイドバーへ再ドッキング')
        : (typeof t === 'function' ? t('tip_float_right_pane') : 'フローティング化 / ドッキング解除');
    }

    if (isFloating) {
      if (resizerRight) resizerRight.style.display = 'none';
      // If currently collapsed, uncollapse it
      if (rightPane.classList.contains('collapsed')) {
        updateRightPaneUI(false);
      }
      const pos = getSavedFloatingPos();
      if (pos) {
        rightPane.style.left = pos.left + 'px';
        rightPane.style.top = pos.top + 'px';
        rightPane.style.right = 'auto';
      } else {
        rightPane.style.left = '';
        rightPane.style.top = '90px';
        rightPane.style.right = '25px';
      }
      try { localStorage.setItem('ed_right_pane_is_floating', 'true'); } catch (e) {}
    } else {
      rightPane.style.left = '';
      rightPane.style.top = '';
      rightPane.style.right = '';
      rightPane.style.position = '';
      if (resizerRight && !rightPane.classList.contains('collapsed')) {
        resizerRight.style.display = '';
      }
      const savedW = getSavedRightWidth();
      if (savedW) rightPane.style.width = savedW + 'px';
      else rightPane.style.width = '';
      try { localStorage.setItem('ed_right_pane_is_floating', 'false'); } catch (e) {}
    }

    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
    }, 260);
  }

  function toggleRightPaneFloating() {
    const isFloating = rightPane ? rightPane.classList.contains('floating') : false;
    setRightPaneFloating(!isFloating);
  }

  btnFloatRight?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleRightPaneFloating();
  });

  // Drag-to-move floating right pane via inspector header
  const inspectorHeader = rightPane ? rightPane.querySelector('.inspector-header') : null;
  if (inspectorHeader && rightPane) {
    let isHeaderDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let initialL = 0;
    let initialT = 0;

    inspectorHeader.addEventListener('mousedown', (e) => {
      if (!rightPane.classList.contains('floating')) return;
      if (e.button !== 0) return;
      // Ignore if clicking on buttons or inputs inside header
      const targetTag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (targetTag === 'BUTTON' || targetTag === 'INPUT' || e.target.closest('button')) {
        return;
      }

      isHeaderDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      const rect = rightPane.getBoundingClientRect();
      initialL = rect.left;
      initialT = rect.top;

      rightPane.classList.add('dragging');
      document.body.classList.add('resizing-pane');

      function onHeaderMove(ev) {
        if (!isHeaderDragging) return;
        const deltaX = ev.clientX - dragStartX;
        const deltaY = ev.clientY - dragStartY;
        const minL = 10;
        const maxL = Math.max(10, window.innerWidth - rightPane.offsetWidth - 10);
        const minT = 50;
        const maxT = Math.max(50, window.innerHeight - 80);

        const curL = Math.max(minL, Math.min(maxL, initialL + deltaX));
        const curT = Math.max(minT, Math.min(maxT, initialT + deltaY));

        rightPane.style.left = curL + 'px';
        rightPane.style.top = curT + 'px';
        rightPane.style.right = 'auto';
        ev.preventDefault();
      }

      function onHeaderUp() {
        if (!isHeaderDragging) return;
        isHeaderDragging = false;
        rightPane.classList.remove('dragging');
        document.body.classList.remove('resizing-pane');

        document.removeEventListener('mousemove', onHeaderMove);
        document.removeEventListener('mouseup', onHeaderUp);

        const rect = rightPane.getBoundingClientRect();
        try {
          localStorage.setItem('ed_right_pane_floating_pos', JSON.stringify({
            left: Math.round(rect.left),
            top: Math.round(rect.top)
          }));
        } catch (e) {}
      }

      document.addEventListener('mousemove', onHeaderMove);
      document.addEventListener('mouseup', onHeaderUp);
      e.preventDefault();
    });
  }

  // Restore floating state on startup
  try {
    if (localStorage.getItem('ed_right_pane_is_floating') === 'true') {
      setRightPaneFloating(true);
    }
  } catch (e) {}

  // --- Resizer Drag Logic ---
  function setupResizer(resizerEl, paneEl, isRight) {
    if (!resizerEl || !paneEl) return;

    let startX = 0;
    let startWidth = 0;
    let isDragging = false;

    function onMouseDown(e) {
      if (e.button !== 0) return;
      isDragging = true;
      startX = e.clientX;
      startWidth = paneEl.getBoundingClientRect().width;

      resizerEl.classList.add('dragging');
      document.body.classList.add('resizing-pane');
      paneEl.style.transition = 'none';

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      e.preventDefault();
    }

    function onMouseMove(e) {
      if (!isDragging) return;
      const delta = isRight ? (startX - e.clientX) : (e.clientX - startX);
      const is2Col = !isRight && document.querySelector('.main-container')?.classList.contains('layout-2col-left');
      const minW = isRight ? 320 : (is2Col ? 320 : 260);
      const maxW = Math.min(window.innerWidth * 0.70, 1200);
      const newWidth = Math.max(minW, Math.min(maxW, startWidth + delta));

      paneEl.style.width = newWidth + 'px';
      e.preventDefault();
    }

    function onMouseUp() {
      if (!isDragging) return;
      isDragging = false;
      resizerEl.classList.remove('dragging');
      document.body.classList.remove('resizing-pane');
      paneEl.style.transition = '';

      const finalWidth = Math.round(paneEl.getBoundingClientRect().width);
      try {
        localStorage.setItem(isRight ? 'ed_right_pane_width' : 'ed_left_pane_width', finalWidth);
      } catch (e) {}

      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);

      window.dispatchEvent(new Event('resize'));
    }

    resizerEl.addEventListener('mousedown', onMouseDown);

    // Double-click to reset default width
    resizerEl.addEventListener('dblclick', () => {
      paneEl.style.width = '';
      try {
        localStorage.removeItem(isRight ? 'ed_right_pane_width' : 'ed_left_pane_width');
      } catch (e) {}
      window.dispatchEvent(new Event('resize'));
    });
  }

  setupResizer(resizerLeft, leftPane, false);
  setupResizer(resizerRight, rightPane, true);

  // --- LIVE Mode Vertical Splitter between View controls bar and #map-content ---
  function initCenterVerticalSplitter() {
    const splitter = document.getElementById('center-view-splitter');
    const headerBox = document.getElementById('center-header-collapsible');
    const centerPane = document.querySelector('.center-pane');
    const controlsBar = document.querySelector('.map-view-controls');
    if (!splitter || !headerBox || !centerPane || !controlsBar) return;

    const STORAGE_KEY = 'gm_live_center_header_height';

    const getMaxHeaderHeight = () => {
      const paneH = centerPane.getBoundingClientRect().height;
      const controlsH = controlsBar.offsetHeight || 0;
      const splitterH = splitter.offsetHeight || 6;
      return Math.max(0, Math.floor(paneH - controlsH - splitterH));
    };

    const applySavedHeight = () => {
      if (state.appMode !== 'live') {
        headerBox.style.height = '';
        return;
      }
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved !== null && saved !== '') {
          const parsed = Number(saved);
          if (Number.isFinite(parsed) && parsed >= 0) {
            const maxH = getMaxHeaderHeight();
            const clamped = maxH > 0 ? Math.min(parsed, maxH) : parsed;
            headerBox.style.height = `${Math.round(clamped)}px`;
          }
        }
      } catch (e) {}
    };

    applySavedHeight();

    splitter.addEventListener('mousedown', (e) => {
      if (state.appMode !== 'live') return;
      e.preventDefault();
      const startY = e.clientY;
      const startH = headerBox.getBoundingClientRect().height;

      splitter.classList.add('dragging');
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ns-resize';

      const onMouseMove = (ev) => {
        const maxH = getMaxHeaderHeight();
        const nextH = Math.round(Math.max(0, Math.min(maxH, startH + (ev.clientY - startY))));
        headerBox.style.height = `${nextH}px`;
      };

      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        splitter.classList.remove('dragging');
        document.body.style.userSelect = '';
        document.body.style.cursor = '';

        const currentH = Math.round(headerBox.getBoundingClientRect().height);
        try {
          localStorage.setItem(STORAGE_KEY, String(currentH));
        } catch (err) {}
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    });

    splitter.addEventListener('dblclick', () => {
      if (state.appMode !== 'live') return;
      headerBox.style.height = '';
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (e) {}
    });

    window.addEventListener('resize', () => {
      if (state.appMode !== 'live') {
        headerBox.style.height = '';
        return;
      }
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved !== null && saved !== '') {
          const parsed = Number(saved);
          if (Number.isFinite(parsed) && parsed >= 0) {
            const maxH = getMaxHeaderHeight();
            const clamped = maxH > 0 ? Math.min(parsed, maxH) : 0;
            headerBox.style.height = `${Math.round(clamped)}px`;
          }
        }
      } catch (e) {}
    });

    window.syncCenterVerticalSplitter = applySavedHeight;
  }

  initCenterVerticalSplitter();

  // Expose global methods
  window.toggleLeftPane = toggleLeft;
  window.toggleRightPane = toggleRight;
  window.toggleRightPaneFloating = toggleRightPaneFloating;
  window.initPaneCollapseManager = initPaneManager;
  window.initPaneManager = initPaneManager;
}

const initPaneCollapseManager = initPaneManager;

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
  updateStaticTexts();
  if (typeof syncLanguageFromServer === 'function') {
    syncLanguageFromServer();
  }
  updateModuleVisibilityUI();
  initSettingsModal();
  initExportImportModals();
  initGalacticExtremes();
  initMiningSiteModal();
  initCollapsibleSections();
  initStellarFilters();
  initLayoutSwitcher();
  initPaneManager(); // Initializes both collapse and drag resizers
  initHeaderStatsCollapse();
  if (typeof initHeaderDisplaySettingsUI === 'function') {
    initHeaderDisplaySettingsUI();
  }
  if (typeof initWindowControlsUI === 'function') {
    initWindowControlsUI();
  }

  // Header jump distance click: cycle unit mode (ly -> kly -> Mly -> Gly)
  const jumpDistContainer = document.getElementById('stat-jump-dist-container');
  if (jumpDistContainer) {
    jumpDistContainer.style.cursor = 'pointer';
    jumpDistContainer.addEventListener('click', (e) => {
      e.stopPropagation();
      cycleJumpUnitMode();
    });
  }

  // Header total payout click: cycle unit mode (Cr -> MCr -> BCr -> 万/億 Cr)
  const payoutContainer = document.getElementById('stat-payout-container');
  if (payoutContainer) {
    payoutContainer.style.cursor = 'pointer';
    payoutContainer.addEventListener('click', (e) => {
      e.stopPropagation();
      cycleValueUnitMode();
    });
  }
  if (typeof initSystemCardKeyboardNavigation === 'function') {
    initSystemCardKeyboardNavigation();
  }
  if (typeof initCenterPaneTabShortcuts === 'function') {
    initCenterPaneTabShortcuts();
  }
  if (typeof checkForAppUpdate === 'function') {
    checkForAppUpdate();
  }
  initAppMode().then(() => {
    fetchGlobalStats();
    fetchSystems();
    if (state.appMode !== 'live') {
      checkScanOnStartup();
    }
  });

  // Language Switchers (Header)
  document.getElementById('btn-lang-ja')?.addEventListener('click', () => setLanguage('ja'));
  document.getElementById('btn-lang-en')?.addEventListener('click', () => setLanguage('en'));

  // Language Switchers (Settings Modal)
  document.getElementById('btn-modal-lang-ja')?.addEventListener('click', () => setLanguage('ja'));
  document.getElementById('btn-modal-lang-en')?.addEventListener('click', () => setLanguage('en'));
  document.getElementById('btn-modal-header-lang-ja')?.addEventListener('click', () => setLanguage('ja'));
  document.getElementById('btn-modal-header-lang-en')?.addEventListener('click', () => setLanguage('en'));

  // After an EDSM load, a ringed system gets a button to fetch ring hotspots from Spansh. Nothing is
  // requested until the user presses it.
  function offerSpanshHotspots(container, systemAddress) {
    const bodies = (state.currentSystemData && state.currentSystemData.bodies) || [];
    if (!container || !bodies.some(b => Array.isArray(b.rings_list) && b.rings_list.length > 0)) return;
    const btn = document.createElement('button');
    btn.id = 'btn-spansh-hotspots-after-load';
    btn.setAttribute('data-requires-addon', 'spansh_sync');
    btn.className = 'btn-page';
    btn.style.cssText = 'margin-right: 6px; padding: 3px 8px; font-size: 0.72rem; background: rgba(250, 204, 21, 0.15); border: 1px solid #fbbf24; color: #fbbf24; cursor: pointer;';
    btn.title = t('spansh_hotspots_offer_tip');
    btn.textContent = t('spansh_hotspots_offer');
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = t('sync_spansh_querying');
      try {
        const resp = await fetch(`/api/systems/${systemAddress}/spansh_sync`, { method: 'POST' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        btn.textContent = t('spansh_hotspots_done', { count: data.hotspots_found || 0 });
        await selectSystem(systemAddress, true, false);
      } catch (e) {
        console.error('Spansh hotspot fetch failed:', e);
        btn.disabled = false;
        btn.textContent = t('sync_spansh_failed');
      }
    };
    container.insertBefore(btn, container.firstChild);
  }
  window.offerSpanshHotspots = offerSpanshHotspots;

  // Search input & External Footprint Check
  let searchTimeout = null;
  let footprintAbortController = null;

  // Delete buttons for EDSM-loaded (unvisited, external) systems: this system only / all of them
  async function refreshExternalFootprintActions() {
    const box = document.getElementById('external-footprint-actions');
    if (!box) return;
    const offline = document.body.classList.contains('addon-off-edsm_sync')
      && document.body.classList.contains('addon-off-spansh_sync');
    if (offline || !state.externalFootprintCheck) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    let summary = { systems: 0, bodies: 0, bookmarks: 0 };
    try {
      const resp = await fetch('/api/external/summary');
      if (resp.ok) summary = await resp.json();
    } catch (e) {}

    const q = (state.searchQuery || '').trim().toLowerCase();
    const target = q
      ? (state.systems || []).find(s => (s.star_system || '').toLowerCase() === q && s.is_external === 1 && !s.visit_count)
      : null;

    const parts = [];
    if (target) {
      parts.push(`<button type="button" id="btn-delete-external-this" class="btn-page ext-del-btn" title="${escapeHtml(t('footprint_delete_this_tip'))}">${t('footprint_delete_this')}</button>`);
    }
    if (summary.systems > 0) {
      parts.push(`<button type="button" id="btn-delete-external-all" class="btn-page ext-del-btn" title="${escapeHtml(t('footprint_delete_all_tip'))}">${t('footprint_delete_all', { n: summary.systems })}</button>`);
    }
    box.innerHTML = parts.join('');
    box.style.display = parts.length ? 'flex' : 'none';

    const runDelete = async (url, deletesSelected) => {
      try {
        const resp = await fetch(url, { method: 'DELETE' });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        await fetchSystems({ autoSelectTop: deletesSelected });
        triggerExternalFootprintCheck(state.searchQuery);
      } catch (e) {
        console.error('External data delete error:', e);
        await showAppConfirm(`${t('footprint_delete_failed')}: ${escapeHtml(e.message)}`);
      }
    };
    const selected = state.selectedSystem;

    const btnThis = document.getElementById('btn-delete-external-this');
    if (btnThis && target) {
      btnThis.onclick = async () => {
        const ok = await showAppConfirm(t('footprint_delete_this_confirm', { name: escapeHtml(target.star_system) }));
        if (ok) runDelete(`/api/external/systems/${target.system_address}`, !!selected && selected.system_address === target.system_address);
      };
    }
    const btnAll = document.getElementById('btn-delete-external-all');
    if (btnAll) {
      btnAll.onclick = async () => {
        const note = summary.bookmarks > 0 ? t('footprint_delete_bookmarks_note', { n: summary.bookmarks }) : '';
        const ok = await showAppConfirm(t('footprint_delete_all_confirm', { systems: summary.systems, bodies: summary.bodies, bookmarks_note: note }));
        if (ok) runDelete('/api/external/systems', !!selected && selected.is_external === 1 && !selected.visit_count);
      };
    }
  }
  window.refreshExternalFootprintActions = refreshExternalFootprintActions;

  async function triggerExternalFootprintCheck(sysName) {
    const resContainer = document.getElementById('external-footprint-result');
    if (!resContainer) return;
    refreshExternalFootprintActions();

    const trimmed = (sysName || '').trim();
    const offline = document.body.classList.contains('addon-off-edsm_sync')
      && document.body.classList.contains('addon-off-spansh_sync');
    if (offline || !state.externalFootprintCheck || trimmed.length < 2) {
      resContainer.style.display = 'none';
      resContainer.innerHTML = '';
      return;
    }

    // Check if the system is already found in local DB (state.systems)
    const exactLocalMatch = state.systems.some(s => (s.star_system || '').toLowerCase() === trimmed.toLowerCase());
    if (exactLocalMatch) {
      resContainer.style.display = 'flex';
      resContainer.className = 'external-footprint-result local';
      resContainer.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <span style="font-weight: bold;">${t('footprint_local_db')}</span>
          <span style="font-size: 0.65rem; opacity: 0.85;">${trimmed}</span>
        </div>
      `;
      return;
    }

    // Show checking animation
    resContainer.style.display = 'flex';
    resContainer.className = 'external-footprint-result checking';
    resContainer.innerHTML = `
      <div style="display: flex; align-items: center; gap: 6px;">
        <span class="spinner" style="width: 10px; height: 10px; border-width: 1.5px;"></span>
        <span>${t('footprint_checking')} (${trimmed})</span>
      </div>
    `;

    if (footprintAbortController) {
      footprintAbortController.abort();
    }
    footprintAbortController = new AbortController();

    try {
      const resp = await fetch(`/api/external_footprint?system_name=${encodeURIComponent(trimmed)}`, {
        signal: footprintAbortController.signal
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      if (data.offline) {
        resContainer.style.display = 'none';
        resContainer.innerHTML = '';
        return;
      }

      // If user typed something else while waiting, ignore
      if ((state.searchQuery || '').trim().toLowerCase() !== trimmed.toLowerCase()) return;

      if (data.in_local_db) {
        resContainer.className = 'external-footprint-result local';
        resContainer.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <span style="font-weight: bold;">${t('footprint_local_db')}</span>
            <span style="font-size: 0.65rem; opacity: 0.85;">${trimmed}</span>
          </div>
        `;
        return;
      }

      const services = data.services || {};
      const edsm = services.edsm || {};
      const spansh = services.spansh || {};
      const inara = services.inara || {};

      const edsmBadge = `
        <a href="${edsm.url || '#'}" target="_blank" rel="noopener" class="external-service-badge ${edsm.found ? 'hit' : 'miss'}" title="${edsm.found ? (edsm.details || (typeof t === 'function' ? t('external_edsm_registered') : 'EDSM登録済')) : (typeof t === 'function' ? t('external_edsm_unregistered') : 'EDSM未登録')}">
          EDSM ${edsm.found ? '✓' : '✕'}
        </a>
      `;
      const spanshBadge = `
        <a href="${spansh.url || '#'}" target="_blank" rel="noopener" class="external-service-badge ${spansh.found ? 'hit' : 'miss'}" title="${spansh.found ? (spansh.details || (typeof t === 'function' ? t('external_spansh_registered') : 'Spansh登録済')) : (typeof t === 'function' ? t('external_spansh_unregistered') : 'Spansh未登録')}">
          Spansh ${spansh.found ? '✓' : '✕'}
        </a>
      `;
      const inaraBadge = `
        <a href="${inara.url || '#'}" target="_blank" rel="noopener" class="external-service-badge ${inara.found ? 'hit' : 'miss'}" title="${inara.found ? (typeof t === 'function' ? t('external_inara_registered') : 'Inara登録済') : (typeof t === 'function' ? t('external_inara_unregistered') : 'Inara未登録')}">
          Inara ${inara.found ? '✓' : '✕'}
        </a>
      `;

      const loadBtnHtml = edsm.found ? `
        <div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(56, 189, 248, 0.3); display: flex; justify-content: flex-end;">
          <button id="btn-import-external-edsm" class="btn-primary" style="background: rgba(56, 189, 248, 0.18); border: 1px solid #38bdf8; color: #38bdf8; padding: 3px 8px; border-radius: 4px; font-size: 0.72rem; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="${(typeof t === 'function' && t('tip_import_external_edsm')) || '未訪問星系ですが、EDSMの星系・天体データを取得してSystem Mapや天体リストで閲覧可能にします（Web共有/パッケージ書き出しは利用不可）'}">
            <span>🚀 EDSMから星系データをロード（未訪問参照）</span>
          </button>
        </div>
      ` : '';

      if (data.has_footprint) {
        resContainer.className = 'external-footprint-result found';
        resContainer.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; font-weight: bold;">
            <span>${t('footprint_found')}</span>
            <span style="font-size: 0.65rem; color: var(--text-dim);">${trimmed}</span>
          </div>
          <div class="external-footprint-services">
            ${edsmBadge}
            ${spanshBadge}
            ${inaraBadge}
          </div>
          ${loadBtnHtml}
        `;
      } else {
        resContainer.className = 'external-footprint-result uncharted';
        resContainer.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; font-weight: bold;">
            <span>${t('footprint_none')}</span>
            <span style="font-size: 0.65rem; color: var(--text-dim);">${trimmed}</span>
          </div>
          <div class="external-footprint-services">
            ${edsmBadge}
            ${spanshBadge}
            ${inaraBadge}
          </div>
          ${loadBtnHtml}
        `;
      }

      if (edsm.found) {
        const loadBtn = document.getElementById('btn-import-external-edsm');
        if (loadBtn) {
          loadBtn.onclick = async () => {
            loadBtn.disabled = true;
            loadBtn.innerHTML = '<span>⏳ EDSMよりデータ取得中...</span>';
            try {
              const resp = await fetch(`/api/external/import_edsm?system_name=${encodeURIComponent(trimmed)}`, { method: 'POST' });
              if (!resp.ok) {
                const errJson = await resp.json().catch(() => ({}));
                throw new Error(errJson.error || errJson.detail || `HTTP ${resp.status}`);
              }
              const resData = await resp.json();
              loadBtn.innerHTML = '<span>✓ ロード完了</span>';
              await fetchSystems();
              if (resData.system_address) {
                await selectSystem(resData.system_address);
                offerSpanshHotspots(loadBtn.parentElement, resData.system_address);
              }
            } catch (e) {
              console.error('EDSM unvisited import error:', e);
              alert(`EDSM星系ロードエラー: ${e.message}`);
              loadBtn.disabled = false;
              loadBtn.innerHTML = '<span>🚀 EDSMから星系データをロード（未訪問参照）</span>';
            }
          };
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      resContainer.className = 'external-footprint-result';
      resContainer.innerHTML = `<span style="color: #f87171;">${t('footprint_error')}</span>`;
    }
  }

  // Checkbox toggle listener
  const cbFootprint = document.getElementById('cb-external-footprint');
  if (cbFootprint) {
    cbFootprint.checked = state.externalFootprintCheck;
    cbFootprint.addEventListener('change', () => {
      state.externalFootprintCheck = cbFootprint.checked;
      try {
        localStorage.setItem('ed_external_footprint_check', state.externalFootprintCheck);
      } catch (e) {}

      if (state.externalFootprintCheck) {
        triggerExternalFootprintCheck(state.searchQuery);
      } else {
        const resContainer = document.getElementById('external-footprint-result');
        if (resContainer) {
          resContainer.style.display = 'none';
          resContainer.innerHTML = '';
        }
        refreshExternalFootprintActions();
      }
    });
  }

  const searchInput = document.getElementById('system-search');
  const btnSearchClear = document.getElementById('btn-search-clear');
  if (searchInput) {
    // 検索入力時のリアルタイム同期とクリアボタン表示制御
    const handleSearchInput = (val) => {
      if (btnSearchClear) {
        btnSearchClear.style.display = (val && val.trim().length > 0) ? 'block' : 'none';
      }
      if (typeof updateCollapsibleBadges === 'function') updateCollapsibleBadges();
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        state.searchQuery = val;
        state.page = 1;
        fetchSystems({ autoSelectTop: true });
        triggerExternalFootprintCheck(state.searchQuery);
      }, 300);
    };

    searchInput.addEventListener('input', (e) => {
      handleSearchInput(e.target.value);
    });

    // 右クリックでクリップボードから文字列を挿入
    // 検索ボックスに文字がある場合は挿入不可（空の場合のみ挿入）
    searchInput.addEventListener('contextmenu', async (e) => {
      if (searchInput.value && searchInput.value.trim().length > 0) {
        return;
      }
      e.preventDefault();
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const text = await navigator.clipboard.readText();
          const cleanText = (text || '').trim();
          if (cleanText.length > 0) {
            searchInput.value = cleanText;
            handleSearchInput(cleanText);
            searchInput.focus();
          }
        }
      } catch (err) {
        console.warn('Failed to read clipboard on right-click:', err);
      }
    });

    // 3. クリア（×）ボタンおよびアコーディオン内クリアボタンの処理
    const clearSearchBox = () => {
      searchInput.value = '';
      if (btnSearchClear) btnSearchClear.style.display = 'none';
      state.searchQuery = '';
      state.page = 1;
      if (typeof updateCollapsibleBadges === 'function') updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
      const resContainer = document.getElementById('external-footprint-result');
      if (resContainer) {
        resContainer.style.display = 'none';
        resContainer.innerHTML = '';
      }
      searchInput.focus();
    };

    if (btnSearchClear) {
      btnSearchClear.addEventListener('click', clearSearchBox);
    }

    const btnClearSearchGroup = document.getElementById('btn-clear-search-group');
    if (btnClearSearchGroup) {
      btnClearSearchGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        clearSearchBox();
      });
    }
  }

  // Filter chips (General & Mining) - Numeric min count support (>= N)
  const COUNTABLE_FILTERS = new Set([
    'has_elw', 'has_water_world', 'has_ammonia', 'has_terraformable', 'has_bio',
    'has_first_discover', 'has_high_g', 'has_anomalies', 'has_ggg', 'has_bookmarks',
    'has_landable_hmc', 'has_landable_metal_rich', 'has_landable_rocky',
    'has_landable_icy', 'has_landable_rocky_ice', 'has_landable_ringed',
    'has_mining_signals'
  ]);

  function updateFilterChipUI(chip, count) {
    const num = (typeof count === 'number') ? count : (count ? 1 : 0);
    chip.classList.toggle('active', num > 0);
    let badge = chip.querySelector('.chip-count-badge');
    if (num > 1) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'chip-count-badge';
        chip.appendChild(badge);
      }
      badge.innerText = `≧${num}`;
    } else {
      if (badge) badge.remove();
    }
  }

  let activeFilterPopover = null;
  function closeActiveFilterPopover() {
    if (activeFilterPopover && activeFilterPopover.parentElement) {
      activeFilterPopover.remove();
    }
    activeFilterPopover = null;
  }
  window.updateFilterChipUI = updateFilterChipUI;
  window.closeActiveFilterPopover = closeActiveFilterPopover;
  window.showFilterCountPopover = showFilterCountPopover;

  function showFilterCountPopover(chip, filterKeyOrVal, onApplyCallback) {
    closeActiveFilterPopover();
    let currentVal = 0;
    let onApply = null;

    if (typeof onApplyCallback === 'function') {
      currentVal = (typeof filterKeyOrVal === 'number') ? filterKeyOrVal : (filterKeyOrVal ? 1 : 0);
      onApply = onApplyCallback;
    } else {
      const filterKey = filterKeyOrVal;
      currentVal = (typeof state.filters[filterKey] === 'number') ? state.filters[filterKey] : (state.filters[filterKey] ? 1 : 0);
      onApply = (n) => {
        state.filters[filterKey] = n;
        updateFilterChipUI(chip, n);
        state.page = 1;
        updateCollapsibleBadges();
        fetchSystems({ autoSelectTop: true });
      };
    }

    const pop = document.createElement('div');
    pop.className = 'filter-count-popover';

    const rect = chip.getBoundingClientRect();
    pop.style.left = `${Math.max(10, Math.min(window.innerWidth - 175, rect.left))}px`;
    pop.style.top = `${rect.bottom + 6}px`;

    const titleText = (typeof t === 'function' && t('filter_min_count_title')) || '最小個数を指定 (≧N)';
    const clearText = (typeof t === 'function' && t('filter_count_reset')) || 'フィルター解除 (OFF)';
    const quickText = (typeof t === 'function' && t('filter_count_quick')) || 'クイック:';

    pop.innerHTML = `
      <div class="filter-count-popover-title">
        <span>${titleText}</span>
        <span style="cursor: pointer; padding: 0 4px; font-weight: bold;" class="popover-close">✕</span>
      </div>
      <div class="filter-count-stepper">
        <button type="button" class="filter-count-btn btn-minus">−</button>
        <input type="number" min="1" max="99" class="filter-count-input" value="${currentVal > 0 ? currentVal : 1}">
        <button type="button" class="filter-count-btn btn-plus">＋</button>
      </div>
      <div style="font-size: 0.68rem; color: var(--text-dim); margin-top: 2px;">${quickText}</div>
      <div class="filter-count-quick-list">
        <button type="button" class="filter-count-quick-btn ${currentVal === 1 ? 'active' : ''}" data-val="1">≧1</button>
        <button type="button" class="filter-count-quick-btn ${currentVal === 2 ? 'active' : ''}" data-val="2">≧2</button>
        <button type="button" class="filter-count-quick-btn ${currentVal === 3 ? 'active' : ''}" data-val="3">≧3</button>
        <button type="button" class="filter-count-quick-btn ${currentVal === 5 ? 'active' : ''}" data-val="5">≧5</button>
      </div>
      <button type="button" class="filter-count-reset-btn">${clearText}</button>
    `;

    document.body.appendChild(pop);
    activeFilterPopover = pop;

    const input = pop.querySelector('.filter-count-input');
    const applyCount = (val) => {
      const n = Math.max(0, parseInt(val, 10) || 0);
      onApply(n);
    };

    pop.querySelector('.popover-close').onclick = (e) => {
      e.stopPropagation();
      closeActiveFilterPopover();
    };

    pop.querySelector('.btn-minus').onclick = (e) => {
      e.stopPropagation();
      let cur = parseInt(input.value, 10) || 1;
      cur = Math.max(1, cur - 1);
      input.value = cur;
      applyCount(cur);
    };

    pop.querySelector('.btn-plus').onclick = (e) => {
      e.stopPropagation();
      let cur = parseInt(input.value, 10) || 1;
      cur = Math.min(99, cur + 1);
      input.value = cur;
      applyCount(cur);
    };

    input.onchange = () => {
      let cur = parseInt(input.value, 10) || 1;
      cur = Math.max(1, Math.min(99, cur));
      input.value = cur;
      applyCount(cur);
    };

    pop.querySelectorAll('.filter-count-quick-btn').forEach(qb => {
      qb.onclick = (e) => {
        e.stopPropagation();
        const v = parseInt(qb.dataset.val, 10);
        input.value = v;
        applyCount(v);
        closeActiveFilterPopover();
      };
    });

    pop.querySelector('.filter-count-reset-btn').onclick = (e) => {
      e.stopPropagation();
      applyCount(0);
      closeActiveFilterPopover();
    };

    pop.onclick = (e) => e.stopPropagation();
  }

  window.addEventListener('click', () => {
    closeActiveFilterPopover();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeActiveFilterPopover();
  });

  document.querySelectorAll('.chip[data-filter]').forEach(chip => {
    const filterKey = chip.dataset.filter;
    const isCountable = COUNTABLE_FILTERS.has(filterKey);

    chip.addEventListener('click', () => {
      closeActiveFilterPopover();
      const current = state.filters[filterKey];

      if (isCountable) {
        // Toggle: if inactive (0/false), set to 1. If active (>=1), turn off to 0.
        const nextVal = (typeof current === 'number' && current > 0) || current === true ? 0 : 1;
        state.filters[filterKey] = nextVal;
        updateFilterChipUI(chip, nextVal);
      } else {
        state.filters[filterKey] = !state.filters[filterKey];
        chip.classList.toggle('active', state.filters[filterKey]);
      }
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });

    if (isCountable) {
      chip.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showFilterCountPopover(chip, filterKey);
      });
      const hintSuffix = (typeof t === 'function' && t('tip_chip_count_filter_hint')) || '(右クリック/長押しで個数指定)';
        chip.setAttribute('title', `${chip.getAttribute('title') || ''} ${hintSuffix}`.trim());
    }
  });

  // System-age filter chips: "Age < N MY" and "Age >= N MY" (N editable via right-click)
  const AGE_FILTER_KEYS = ['age_lt_my', 'age_gte_my'];

  function refreshAgeChip(chip) {
    const key = chip.dataset.ageFilter;
    const n = state.ageFilterValues[key];
    chip.textContent = t(key === 'age_lt_my' ? 'filter_age_lt' : 'filter_age_gte', { n: n.toLocaleString() });
    chip.classList.toggle('active', state.filters[key] > 0);
  }
  function refreshAgeChips() {
    document.querySelectorAll('.chip[data-age-filter]').forEach(refreshAgeChip);
  }
  function resetAgeFilters() {
    AGE_FILTER_KEYS.forEach(k => { state.filters[k] = 0; });
    refreshAgeChips();
  }
  function setAgeFilter(key, value) {
    if (value > 0) state.ageFilterValues[key] = value;
    state.filters[key] = value > 0 ? state.ageFilterValues[key] : 0;
    refreshAgeChips();
    state.page = 1;
    updateCollapsibleBadges();
    fetchSystems({ autoSelectTop: true });
  }
  window.refreshAgeChips = refreshAgeChips;
  window.resetAgeFilters = resetAgeFilters;

  function showAgeThresholdPopover(chip, key) {
    closeActiveFilterPopover();
    const isLt = key === 'age_lt_my';
    const current = state.ageFilterValues[key];
    const quick = isLt ? [1, 2, 5, 10] : [2, 1000, 5000, 10000];
    const pop = document.createElement('div');
    pop.className = 'filter-count-popover';
    const rect = chip.getBoundingClientRect();
    pop.style.left = `${Math.max(10, Math.min(window.innerWidth - 175, rect.left))}px`;
    pop.style.top = `${rect.bottom + 6}px`;
    pop.innerHTML = `
      <div class="filter-count-popover-title">
        <span>${t(isLt ? 'filter_age_threshold_title_lt' : 'filter_age_threshold_title_gte')}</span>
        <span style="cursor: pointer; padding: 0 4px; font-weight: bold;" class="popover-close">✕</span>
      </div>
      <div class="filter-count-stepper">
        <input type="number" min="0.1" step="any" class="filter-count-input" style="width: 100%;" value="${current}">
      </div>
      <div style="font-size: 0.68rem; color: var(--text-dim); margin-top: 2px;">${t('filter_age_unit_hint')} / ${t('filter_count_quick')}</div>
      <div class="filter-count-quick-list">
        ${quick.map(v => `<button type="button" class="filter-count-quick-btn ${v === current ? 'active' : ''}" data-val="${v}">${v.toLocaleString()}</button>`).join('')}
      </div>
      <button type="button" class="filter-count-reset-btn">${t('filter_count_reset')}</button>
    `;
    document.body.appendChild(pop);
    activeFilterPopover = pop;

    const input = pop.querySelector('.filter-count-input');
    const apply = () => {
      const v = parseFloat(input.value);
      if (!isNaN(v) && v > 0) setAgeFilter(key, v);
    };
    pop.querySelector('.popover-close').onclick = (e) => { e.stopPropagation(); closeActiveFilterPopover(); };
    input.onchange = apply;
    input.onkeydown = (e) => { if (e.key === 'Enter') { apply(); closeActiveFilterPopover(); } };
    pop.querySelectorAll('.filter-count-quick-btn').forEach(qb => {
      qb.onclick = (e) => {
        e.stopPropagation();
        setAgeFilter(key, parseFloat(qb.dataset.val));
        closeActiveFilterPopover();
      };
    });
    pop.querySelector('.filter-count-reset-btn').onclick = (e) => {
      e.stopPropagation();
      setAgeFilter(key, 0);
      closeActiveFilterPopover();
    };
    pop.onclick = (e) => e.stopPropagation();
    input.focus();
    input.select();
  }

  document.querySelectorAll('.chip[data-age-filter]').forEach(chip => {
    const key = chip.dataset.ageFilter;
    chip.addEventListener('click', () => {
      closeActiveFilterPopover();
      setAgeFilter(key, state.filters[key] > 0 ? 0 : state.ageFilterValues[key]);
    });
    chip.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showAgeThresholdPopover(chip, key);
    });
  });
  refreshAgeChips();

  // Celestial & Orbital Anomaly Filter chips
  document.querySelectorAll('.celestial-chip').forEach(chip => {
    const cKey = chip.dataset.celestial;
    if (!cKey) return;

    chip.addEventListener('click', () => {
      closeActiveFilterPopover();
      const current = state.celestialCounts[cKey] || 0;
      const nextVal = current > 0 ? 0 : 1;
      if (nextVal > 0) {
        state.celestialCounts[cKey] = 1;
        if (!state.celestialFilters.includes(cKey)) state.celestialFilters.push(cKey);
      } else {
        delete state.celestialCounts[cKey];
        const idx = state.celestialFilters.indexOf(cKey);
        if (idx >= 0) state.celestialFilters.splice(idx, 1);
      }
      updateFilterChipUI(chip, nextVal);
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });

    chip.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showFilterCountPopover(chip, state.celestialCounts[cKey] || 0, (n) => {
        if (n > 0) {
          state.celestialCounts[cKey] = n;
          if (!state.celestialFilters.includes(cKey)) state.celestialFilters.push(cKey);
        } else {
          delete state.celestialCounts[cKey];
          const idx = state.celestialFilters.indexOf(cKey);
          if (idx >= 0) state.celestialFilters.splice(idx, 1);
        }
        updateFilterChipUI(chip, n);
        state.page = 1;
        updateCollapsibleBadges();
        fetchSystems({ autoSelectTop: true });
      });
    });

    const hintSuffix = (typeof t === 'function' && t('tip_chip_count_filter_hint')) || '(右クリック/長押しで個数指定)';
        chip.setAttribute('title', `${chip.getAttribute('title') || ''} ${hintSuffix}`.trim());
  });

  // Celestial Match Mode Radio (AND vs OR)
  document.querySelectorAll('input[name="celestial-match-mode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      state.celestialMatchMode = e.target.value;
      if (state.celestialFilters && state.celestialFilters.length > 0) {
        state.page = 1;
        fetchSystems({ autoSelectTop: true });
      }
    });
  });

  // Clear Filter Buttons (General, Celestial & Mining groups)
  const btnClearGeneral = document.getElementById('btn-clear-general-filters');
  if (btnClearGeneral) {
    btnClearGeneral.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('#group-general-filters .chip[data-filter]').forEach(chip => {
        updateFilterChipUI(chip, 0);
        state.filters[chip.dataset.filter] = false;
      });
      resetAgeFilters();
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  const btnClearCelestial = document.getElementById('btn-clear-celestial-filters');
  if (btnClearCelestial) {
    btnClearCelestial.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.celestial-chip').forEach(chip => {
        updateFilterChipUI(chip, 0);
      });
      state.celestialFilters = [];
      state.celestialCounts = {};
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  const btnClearMining = document.getElementById('btn-clear-mining-filters');
  if (btnClearMining) {
    btnClearMining.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('#group-mining-filters .chip').forEach(chip => {
        updateFilterChipUI(chip, 0);
        if (chip.dataset.filter) {
          state.filters[chip.dataset.filter] = false;
        }
      });
      document.querySelectorAll('.scout-chip').forEach(c => {
        c.classList.toggle('active', c.dataset.scout === '');
      });
      state.miningScout = '';

      const chkPad = document.getElementById('chk-has-large-pad');
      if (chkPad) chkPad.checked = false;
      state.hasLargePad = false;

      const selDist = document.getElementById('sel-max-arrival-dist');
      if (selDist) selDist.value = '';
      state.maxArrivalDistLs = null;

      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  const btnClearStars = document.getElementById('btn-clear-stars-filters');
  if (btnClearStars) {
    btnClearStars.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.star-chip').forEach(chip => {
        updateFilterChipUI(chip, 0);
      });
      state.starTypes = [];
      state.starCounts = {};
      const rStarAny = document.querySelector('input[name="star-match-mode"][value="any"]');
      if (rStarAny) rStarAny.checked = true;
      state.starMatchMode = 'any';

      document.querySelectorAll('.lum-chip').forEach(chip => {
        updateFilterChipUI(chip, 0);
      });
      state.luminosityClasses = [];
      state.lumCounts = {};
      const rLumAny = document.querySelector('input[name="lum-match-mode"][value="any"]');
      if (rLumAny) rLumAny.checked = true;
      state.luminosityMatchMode = 'any';

      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Mining Scout Filter Chips
  document.querySelectorAll('.scout-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const val = chip.dataset.scout || '';
      state.miningScout = val;
      document.querySelectorAll('.scout-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  });

  // Large Pad Filter Checkbox
  const chkLargePad = document.getElementById('chk-has-large-pad');
  if (chkLargePad) {
    chkLargePad.addEventListener('change', () => {
      state.hasLargePad = chkLargePad.checked;
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Max Arrival Distance Select Dropdown
  const selArrivalDist = document.getElementById('sel-max-arrival-dist');
  if (selArrivalDist) {
    selArrivalDist.addEventListener('change', () => {
      state.maxArrivalDistLs = selArrivalDist.value ? Number(selArrivalDist.value) : null;
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Mining display toggles (Gravity & Temperature)
  const toggleGrav = document.getElementById('toggle-mining-gravity');
  const toggleTemp = document.getElementById('toggle-mining-temp');
  if (toggleGrav) {
    toggleGrav.checked = state.showMiningGravity;
    toggleGrav.addEventListener('change', () => {
      state.showMiningGravity = toggleGrav.checked;
      localStorage.setItem('mining_display_gravity', state.showMiningGravity);
      renderSystemList();
      renderCurrentView();
    });
  }
  if (toggleTemp) {
    toggleTemp.checked = state.showMiningTemp;
    toggleTemp.addEventListener('change', () => {
      state.showMiningTemp = toggleTemp.checked;
      localStorage.setItem('mining_display_temp', state.showMiningTemp);
      renderSystemList();
      renderCurrentView();
    });
  }

  // Date Preset & Filter
  const presetSelect = document.getElementById('date-preset-select');
  const customInputs = document.getElementById('custom-date-inputs');
  const dateFromInput = document.getElementById('filter-date-from');
  const dateToInput = document.getElementById('filter-date-to');
  const dateFieldSelect = document.getElementById('date-field-select');
  const btnClearDate = document.getElementById('btn-clear-date');

  function formatDateIso(d) {
    return d.toISOString().split('T')[0];
  }

  function applyDatePreset(preset) {
    const now = new Date();
    const todayStr = formatDateIso(now);

    if (preset === 'all') {
      state.dateFrom = '';
      state.dateTo = '';
      dateFromInput.value = '';
      dateToInput.value = '';
      customInputs.style.display = 'none';
    } else if (preset === 'before_today') {
      state.dateFrom = '';
      state.dateTo = todayStr;
      dateFromInput.value = '';
      dateToInput.value = todayStr;
      customInputs.style.display = 'flex';
    } else if (preset === 'last_7_days') {
      const past = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      state.dateFrom = formatDateIso(past);
      state.dateTo = todayStr;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'last_30_days') {
      const past = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      state.dateFrom = formatDateIso(past);
      state.dateTo = todayStr;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'last_90_days') {
      const past = new Date(now.getTime() - 90 * 24 * 3600 * 1000);
      state.dateFrom = formatDateIso(past);
      state.dateTo = todayStr;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'last_1_year') {
      const past = new Date(now.getTime() - 365 * 24 * 3600 * 1000);
      state.dateFrom = formatDateIso(past);
      state.dateTo = todayStr;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'this_year') {
      const curYear = now.getFullYear();
      state.dateFrom = `${curYear}-01-01`;
      state.dateTo = `${curYear}-12-31`;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'last_year') {
      const lastYear = now.getFullYear() - 1;
      state.dateFrom = `${lastYear}-01-01`;
      state.dateTo = `${lastYear}-12-31`;
      dateFromInput.value = state.dateFrom;
      dateToInput.value = state.dateTo;
      customInputs.style.display = 'flex';
    } else if (preset === 'custom') {
      customInputs.style.display = 'flex';
    }
    state.datePreset = preset;
    state.page = 1;
    fetchSystems({ autoSelectTop: true });
    fetchGlobalStats();
  }

  if (presetSelect) {
    presetSelect.addEventListener('change', (e) => {
      applyDatePreset(e.target.value);
    });
  }

  if (dateFromInput) {
    dateFromInput.addEventListener('change', (e) => {
      state.dateFrom = e.target.value;
      presetSelect.value = 'custom';
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
      fetchGlobalStats();
    });
  }

  if (dateToInput) {
    dateToInput.addEventListener('change', (e) => {
      state.dateTo = e.target.value;
      presetSelect.value = 'custom';
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
    });
  }

  if (dateFieldSelect) {
    dateFieldSelect.addEventListener('change', (e) => {
      state.dateField = e.target.value;
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
    });
  }

  if (btnClearDate) {
    btnClearDate.addEventListener('click', () => {
      presetSelect.value = 'all';
      applyDatePreset('all');
    });
  }

  // Sort select 1 for systems
  document.getElementById('sort-select').addEventListener('change', (e) => {
    if (state.liveSyncEnabled || e.target.value === 'live-locked') return;
    const [by, order] = e.target.value.split('-');
    state.savedSortBy = by;
    state.savedSortOrder = order;
    state.sortBy = by;
    state.sortOrder = order;
    state.page = 1;
    fetchSystems({ autoSelectTop: true });
  });

  // Sort select 2 for systems
  const sortSelect2 = document.getElementById('sort-select-2');
  if (sortSelect2) {
    sortSelect2.addEventListener('change', (e) => {
      if (state.liveSyncEnabled) return;
      if (e.target.value === 'none') {
        state.savedSortBy2 = null;
        state.sortBy2 = null;
      } else {
        const [by, order] = e.target.value.split('-');
        state.savedSortBy2 = by;
        state.savedSortOrder2 = order;
        state.sortBy2 = by;
        state.sortOrder2 = order;
      }
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Sort select 3 for systems
  const sortSelect3 = document.getElementById('sort-select-3');
  if (sortSelect3) {
    sortSelect3.addEventListener('change', (e) => {
      if (state.liveSyncEnabled) return;
      if (e.target.value === 'none') {
        state.savedSortBy3 = null;
        state.sortBy3 = null;
      } else {
        const [by, order] = e.target.value.split('-');
        state.savedSortBy3 = by;
        state.savedSortOrder3 = order;
        state.sortBy3 = by;
        state.sortOrder3 = order;
      }
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Composite sort mode toggle checkbox
  const cbSortComposite = document.getElementById('cb-sort-composite');
  if (cbSortComposite) {
    cbSortComposite.addEventListener('change', (e) => {
      state.sortMode = e.target.checked ? 'composite' : 'strict';
      state.page = 1;
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Clear Sort & Date Filter Handlers
  function resetDateFilter() {
    if (presetSelect) presetSelect.value = 'all';
    applyDatePreset('all');
  }

  function resetSortSettings() {
    const sortSelect1 = document.getElementById('sort-select');
    const sortSelect2 = document.getElementById('sort-select-2');
    const sortSelect3 = document.getElementById('sort-select-3');
    const cbSort = document.getElementById('cb-sort-composite');

    state.sortBy = 'rarity_score';
    state.sortOrder = 'desc';
    state.savedSortBy = 'last_visited';
    state.savedSortOrder = 'desc';
    if (sortSelect1) sortSelect1.value = 'rarity_score-desc';

    state.sortBy2 = null;
    state.sortOrder2 = null;
    state.savedSortBy2 = null;
    state.savedSortOrder2 = null;
    if (sortSelect2) sortSelect2.value = 'none';

    state.sortBy3 = null;
    state.sortOrder3 = null;
    state.savedSortBy3 = null;
    state.savedSortOrder3 = null;
    if (sortSelect3) sortSelect3.value = 'none';

    state.sortMode = 'composite';
    if (cbSort) cbSort.checked = true;

    if (state.liveSyncEnabled) {
      state.liveSyncEnabled = false;
      updateLiveSyncButtonUI();
    }
    updateSortControlsUI();
  }

  function resetAllSearchAndFilters() {
    // 1. Search text
    const searchInput = document.getElementById('system-search');
    const btnSearchClear = document.getElementById('btn-search-clear');
    if (searchInput) searchInput.value = '';
    if (btnSearchClear) btnSearchClear.style.display = 'none';
    state.searchQuery = '';

    // 2. General filters
    document.querySelectorAll('#group-general-filters .chip').forEach(chip => {
      updateFilterChipUI(chip, 0);
      if (chip.dataset.filter) {
        state.filters[chip.dataset.filter] = false;
      }
    });
    resetAgeFilters();

    // 3. Celestial filters
    document.querySelectorAll('.celestial-chip').forEach(chip => {
      updateFilterChipUI(chip, 0);
    });
    state.celestialFilters = [];
    state.celestialCounts = {};

    // 4. Mining filters
    document.querySelectorAll('#group-mining-filters .chip').forEach(chip => {
      updateFilterChipUI(chip, 0);
      if (chip.dataset.filter) {
        state.filters[chip.dataset.filter] = false;
      }
    });
    document.querySelectorAll('.scout-chip').forEach(c => {
      c.classList.toggle('active', c.dataset.scout === '');
    });
    state.miningScout = '';
    const chkPad = document.getElementById('chk-has-large-pad');
    if (chkPad) chkPad.checked = false;
    state.hasLargePad = false;
    const selDist = document.getElementById('sel-max-arrival-dist');
    if (selDist) selDist.value = '';
    state.maxArrivalDistLs = null;

    // 5. Star & Lum filters
    document.querySelectorAll('.star-chip').forEach(chip => {
      updateFilterChipUI(chip, 0);
    });
    state.starTypes = [];
    state.starCounts = {};
    const rStarAny = document.querySelector('input[name="star-match-mode"][value="any"]');
    if (rStarAny) rStarAny.checked = true;
    state.starMatchMode = 'any';

    document.querySelectorAll('.lum-chip').forEach(chip => {
      updateFilterChipUI(chip, 0);
    });
    state.luminosityClasses = [];
    state.lumCounts = {};
    const rLumAny = document.querySelector('input[name="lum-match-mode"][value="any"]');
    if (rLumAny) rLumAny.checked = true;
    state.luminosityMatchMode = 'any';

    state.regionFilter = null;
    if (typeof renderActiveRegionFilterBanner === 'function') {
      renderActiveRegionFilterBanner();
    }

    // 6. Date filter
    resetDateFilter();

    // 7. Sort & Live settings
    resetSortSettings();

    // 8. Re-fetch
    state.page = 1;
    updateCollapsibleBadges();
    fetchSystems({ autoSelectTop: true });
    fetchGlobalStats();
  }

  const btnClearAllFilters = document.getElementById('btn-clear-all-filters');
  if (btnClearAllFilters) {
    btnClearAllFilters.addEventListener('click', (e) => {
      e.stopPropagation();
      resetAllSearchAndFilters();
    });
  }

  const btnClearSortFilters = document.getElementById('btn-clear-sort-filters');
  if (btnClearSortFilters) {
    btnClearSortFilters.addEventListener('click', (e) => {
      e.stopPropagation();
      resetDateFilter();
      resetSortSettings();
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
      fetchGlobalStats();
    });
  }

  const btnClearDateTop = document.getElementById('btn-clear-date-top');
  if (btnClearDateTop) {
    btnClearDateTop.addEventListener('click', () => {
      resetDateFilter();
    });
  }

  const btnClearSortOnly = document.getElementById('btn-clear-sort-only');
  if (btnClearSortOnly) {
    btnClearSortOnly.addEventListener('click', (e) => {
      e.stopPropagation();
      resetSortSettings();
      state.page = 1;
      updateCollapsibleBadges();
      fetchSystems({ autoSelectTop: true });
    });
  }

  // Copy System Name
  function copySelectedSystem() {
    if (!state.selectedSystem || !state.selectedSystem.star_system) return;
    const sysName = state.selectedSystem.star_system;
    navigator.clipboard.writeText(sysName).then(() => {
      const copyLabel = document.getElementById('copy-label');
      if (copyLabel) {
        const origText = copyLabel.innerText;
        copyLabel.innerText = t('copied_name');
        setTimeout(() => {
          copyLabel.innerText = t('copy_name');
        }, 1500);
      }
    }).catch(err => {
      console.error('Failed to copy system name:', err);
    });
  }

  const btnCopy = document.getElementById('btn-copy-system');
  if (btnCopy) {
    btnCopy.addEventListener('click', copySelectedSystem);
  }
  const sysNameEl = document.getElementById('current-system-name');
  if (sysNameEl) {
    sysNameEl.addEventListener('click', copySelectedSystem);
  }

  // Sort select for bodies
  document.getElementById('body-sort-select').addEventListener('change', (e) => {
    const [by, order] = e.target.value.split('-');
    state.bodySortBy = by;
    state.bodySortOrder = order;
    renderCurrentView();
  });

  // Pagination
  document.getElementById('btn-prev-page').addEventListener('click', () => {
    if (state.page > 1) {
      state.page--;
      // Previous page preserves current scroll offset/card level without jumping to top
      fetchSystems();
    }
  });

  document.getElementById('btn-next-page').addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page++;
      // Next page shifts cursor and scrolls to the top of system cards
      fetchSystems().then(() => {
        scrollToTopOfSystemCards();
      });
    }
  });

  // View Controls
  document.getElementById('btn-view-sysmap')?.addEventListener('click', () => switchCenterPaneView('sysmap'));
  document.getElementById('btn-view-flat')?.addEventListener('click', () => switchCenterPaneView('flat'));
  document.getElementById('btn-view-orrery')?.addEventListener('click', () => switchCenterPaneView('orrery'));
  document.getElementById('btn-view-bio')?.addEventListener('click', () => switchCenterPaneView('bio'));
  document.getElementById('btn-view-biolog')?.addEventListener('click', () => switchCenterPaneView('biolog'));
  document.getElementById('btn-view-mining')?.addEventListener('click', () => switchCenterPaneView('mining'));
  document.getElementById('btn-view-visits')?.addEventListener('click', () => switchCenterPaneView('visits'));
  document.getElementById('btn-view-physics')?.addEventListener('click', () => switchCenterPaneView('physics'));

  // Concept Mode Switcher Tabs (Header & Left Pane synchronization)
  function initConceptTabs() {
    const headerBtnExplorer = document.getElementById('btn-tab-explorer');
    const headerBtnPhysics = document.getElementById('btn-tab-physics');
    const paneBtnExplorer = document.getElementById('btn-pane-tab-explorer');
    const paneBtnPhysics = document.getElementById('btn-pane-tab-physics');

    function setConceptMode(mode) {
      state.conceptMode = mode;

      if (headerBtnExplorer) headerBtnExplorer.classList.toggle('active', mode === 'explorer');
      if (headerBtnPhysics) headerBtnPhysics.classList.toggle('active', mode === 'physics');
      if (paneBtnExplorer) paneBtnExplorer.classList.toggle('active', mode === 'explorer');
      if (paneBtnPhysics) paneBtnPhysics.classList.toggle('active', mode === 'physics');

      if (mode === 'physics') {
        // Switch view to physics
        if (state.selectedSystem) {
          state.currentView = 'physics';
          updateViewButtons();
          renderCurrentView();
        }
        // Set sort to astrophysical rarity desc and refresh
        const sortSelect = document.getElementById('sort-select');
        const sortPrimary = document.getElementById('sort-primary');
        if (sortPrimary) {
          sortPrimary.value = 'rarity-desc';
          state.sortPrimary = 'rarity-desc';
        }
        if (sortSelect) {
          sortSelect.value = 'rarity-desc';
          state.sort = 'rarity-desc';
        }
        fetchSystems(true);
      } else {
        // Return to journal exploration mode
        if (state.currentView === 'physics') {
          state.currentView = 'sysmap';
          updateViewButtons();
          renderCurrentView();
        }
      }
    }

    if (headerBtnExplorer) headerBtnExplorer.addEventListener('click', () => setConceptMode('explorer'));
    if (headerBtnPhysics) headerBtnPhysics.addEventListener('click', () => setConceptMode('physics'));
    if (paneBtnExplorer) paneBtnExplorer.addEventListener('click', () => setConceptMode('explorer'));
    if (paneBtnPhysics) paneBtnPhysics.addEventListener('click', () => setConceptMode('physics'));
  }

  initConceptTabs();

  // Hide completed bio checkbox event
  const cbHideCompletedBio = document.getElementById('cb-hide-completed-bio');
  if (cbHideCompletedBio) {
    cbHideCompletedBio.addEventListener('change', () => {
      renderCurrentView();
    });
  }

  // Credits Modal Events
  const btnCreditsOpen = document.getElementById('btn-credits-open');
  const btnCreditsClose = document.getElementById('btn-credits-close');
  const creditsModal = document.getElementById('credits-modal');

  if (btnCreditsOpen && creditsModal) {
    btnCreditsOpen.addEventListener('click', () => {
      creditsModal.style.display = 'flex';
    });
  }
  if (btnCreditsClose && creditsModal) {
    btnCreditsClose.addEventListener('click', () => {
      creditsModal.style.display = 'none';
    });
  }
  if (creditsModal) {
    creditsModal.addEventListener('click', (e) => {
      if (e.target === creditsModal) {
        creditsModal.style.display = 'none';
      }
    });
  }

  // Live Sync Toggle Buttons (Header & Accordion)
  const btnLiveToggle = document.getElementById('btn-live-toggle');
  if (btnLiveToggle) {
    btnLiveToggle.addEventListener('click', toggleLiveSync);
  }

  const btnAccordionLiveToggle = document.getElementById('btn-accordion-live-toggle');
  if (btnAccordionLiveToggle) {
    btnAccordionLiveToggle.addEventListener('click', toggleLiveSync);
  }

  // Manual Rescan Button (Header)
  const btnRescan = document.getElementById('btn-rescan');
  if (btnRescan) {
    btnRescan.addEventListener('click', async () => {
      await triggerManualRescan();
    });
  }

  // Start Realtime Live Sync
  initLiveSync();
});

async function triggerManualRescan(forceFull = false) {
  updateRescanButtonUI(true);
  try {
    const url = forceFull ? '/api/scan_now?force=true' : '/api/scan_now';
    await fetch(url, { method: 'POST' });
    pollScanProgress();
  } catch (err) {
    console.error('Failed to trigger scan:', err);
    updateRescanButtonUI(false);
  }
}

function updateRescanButtonUI(isScanning) {
  const btn = document.getElementById('btn-rescan');
  const icon = document.getElementById('rescan-icon');
  const text = document.getElementById('rescan-text');
  const modalBtn = document.getElementById('btn-modal-rescan');
  const modalForceBtn = document.getElementById('btn-modal-force-rescan');
  if (modalForceBtn) modalForceBtn.disabled = isScanning;

  if (btn) {
    btn.disabled = isScanning;
    btn.style.opacity = isScanning ? '0.7' : '1';
    btn.style.cursor = isScanning ? 'wait' : 'pointer';
  }
  if (icon) {
    if (isScanning) {
      icon.style.display = 'inline-block';
      icon.style.animation = 'spin 1s linear infinite';
    } else {
      icon.style.animation = 'none';
    }
  }
  if (text) {
    text.innerText = isScanning ? (t('btn_scanning') || '解析中...') : (t('btn_rescan') || 'ログスキャン');
  }
  if (modalBtn) {
    modalBtn.disabled = isScanning;
  }
}

async function toggleLiveSync() {
  // If currently on Honk waiting screen or hyperspace, dismiss it and show current known system
  if (state.jumpState === 'arrived_waiting_fss' || state.jumpState === 'hyperspace') {
    state.liveSyncEnabled = true;
    updateLiveSyncButtonUI();
    updateSortControlsUI();
    await dismissHonkWaitingAndShowCurrent();
    return;
  }

  state.liveSyncEnabled = !state.liveSyncEnabled;
  state.page = 1;
  updateLiveSyncButtonUI();
  updateSortControlsUI();
  if (state.liveSyncEnabled) {
    state.jumpState = 'idle';
    // Reconnect websocket immediately if disconnected
    if (!liveWebSocket || liveWebSocket.readyState === WebSocket.CLOSED || liveWebSocket.readyState === WebSocket.CLOSING) {
      connectLiveWebSocket();
    }
    // Fetch fresh stats to ensure current CMDR location is up to date
    try {
      const statsRes = await fetch('/api/stats');
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        if (statsData.current_location && statsData.current_location.system_address) {
          state.currentCmdrSystemAddress = statsData.current_location.system_address;
        }
      }
    } catch (e) {}

    await fetchSystems({ autoSelectTop: false });
    const target = state.currentCmdrSystemAddress || (state.systems && state.systems.length > 0 ? state.systems[0].system_address : null);
    if (target) {
      await selectSystem(target, false, true);
    }
  } else {
    fetchSystems();
  }
}

function updateLiveSyncButtonUI() {
  const btn = document.getElementById('btn-live-toggle');
  const txt = document.getElementById('live-status-text');
  if (btn && txt) {
    if (state.liveSyncEnabled) {
      btn.className = 'btn-live active';
      btn.title = t('live_sync_tip');
      txt.innerText = t('live_sync_on');
    } else {
      btn.className = 'btn-live paused';
      btn.title = t('live_sync_tip');
      txt.innerText = t('live_sync_off');
    }
  }

  // Synchronize accordion helper row
  const accRow = document.getElementById('accordion-live-sync-row');
  const accBtn = document.getElementById('btn-accordion-live-toggle');
  const accTxt = document.getElementById('accordion-live-status-text');
  const accDot = document.getElementById('accordion-live-dot');
  if (accRow && accBtn && accTxt) {
    if (state.liveSyncEnabled) {
      accRow.className = 'live-sync-accordion-row';
      accBtn.className = 'btn-live-accordion-toggle active';
      accBtn.innerText = t('sort_live_unlock_btn') || 'LIVE解除';
      accTxt.innerText = t('sort_live_hint') || '⚡ リアルタイム追従中（手動ソートするにはLIVEを解除してください）';
      if (accDot) {
        accDot.style.background = 'var(--ed-orange)';
        accDot.style.animation = 'pulse 2s infinite';
      }
    } else {
      accRow.className = 'live-sync-accordion-row paused';
      accBtn.className = 'btn-live-accordion-toggle';
      accBtn.innerText = t('sort_live_resume_btn') || 'LIVE再開';
      accTxt.innerText = '⏹️ LIVE停止中（手動ソート有効）';
      if (accDot) {
        accDot.style.background = '#888';
        accDot.style.animation = 'none';
      }
    }
  }

  // Regular-card badges (e.g. Nebula membership) are intentionally hidden in Live mode
  if (typeof renderSystemList === 'function' && state.systems && state.systems.length > 0) {
    renderSystemList();
  }
  if (typeof renderSystemHeader === 'function') {
    renderSystemHeader();
  }
  if (typeof window.syncLiveCompactModeUI === 'function') {
    window.syncLiveCompactModeUI();
  }
}

function updateSortControlsUI() {
  const sortSelect1 = document.getElementById('sort-select');
  const sortSelect2 = document.getElementById('sort-select-2');
  const sortSelect3 = document.getElementById('sort-select-3');
  const cbSortComposite = document.getElementById('cb-sort-composite');
  if (!sortSelect1) return;

  if (state.liveSyncEnabled) {
    sortSelect1.disabled = true;
    if (sortSelect2) sortSelect2.disabled = true;
    if (sortSelect3) sortSelect3.disabled = true;
    if (cbSortComposite) cbSortComposite.disabled = true;

    // Insert or update live-locked option at the top
    let optLocked = sortSelect1.querySelector('option[value="live-locked"]');
    if (!optLocked) {
      optLocked = document.createElement('option');
      optLocked.value = 'live-locked';
      sortSelect1.insertBefore(optLocked, sortSelect1.firstChild);
    }
    optLocked.innerText = t('sort_live_locked');
    sortSelect1.value = 'live-locked';
    if (sortSelect2) sortSelect2.value = 'none';
    if (sortSelect3) sortSelect3.value = 'none';

    document.querySelectorAll('.sort-row').forEach(el => el.classList.add('sort-locked'));
  } else {
    sortSelect1.disabled = false;
    if (sortSelect2) sortSelect2.disabled = false;
    if (sortSelect3) sortSelect3.disabled = false;
    if (cbSortComposite) cbSortComposite.disabled = false;

    // Remove live-locked option
    const optLocked = sortSelect1.querySelector('option[value="live-locked"]');
    if (optLocked) {
      optLocked.remove();
    }

    // Restore saved user sort selections cleanly
    const effectiveSortBy = state.savedSortBy || (state.sortBy && state.sortBy !== 'live-locked' ? state.sortBy : 'last_visited');
    const effectiveSortOrder = state.savedSortOrder || state.sortOrder || 'desc';
    state.sortBy = effectiveSortBy;
    state.sortOrder = effectiveSortOrder;
    state.savedSortBy = effectiveSortBy;
    state.savedSortOrder = effectiveSortOrder;
    sortSelect1.value = `${effectiveSortBy}-${effectiveSortOrder}`;

    if (sortSelect2) {
      state.sortBy2 = state.savedSortBy2 || null;
      state.sortOrder2 = state.savedSortOrder2 || null;
      sortSelect2.value = state.sortBy2 ? `${state.sortBy2}-${state.sortOrder2}` : 'none';
    }
    if (sortSelect3) {
      state.sortBy3 = state.savedSortBy3 || null;
      state.sortOrder3 = state.savedSortOrder3 || null;
      sortSelect3.value = state.sortBy3 ? `${state.sortBy3}-${state.sortOrder3}` : 'none';
    }
    if (cbSortComposite) {
      cbSortComposite.checked = (state.sortMode === 'composite');
    }

    document.querySelectorAll('.sort-row').forEach(el => el.classList.remove('sort-locked'));
  }

  // Always refresh collapsible filter/sort badges to ensure markers reset cleanly on live mode changes
  if (typeof updateCollapsibleBadges === 'function') {
    updateCollapsibleBadges();
  }
}

let liveBatchTimer = null;
let pendingLiveSystemAddress = null;
let pendingLiveIsNewSystem = false;
let pendingLiveStarSystemName = '';

function scheduleLiveSystemRefresh(sysAddr = null, isNewSystem = false, starSystemName = '') {
  if (sysAddr) {
    pendingLiveSystemAddress = sysAddr;
    if (isNewSystem) pendingLiveIsNewSystem = true;
    if (starSystemName) pendingLiveStarSystemName = starSystemName;
  }

  if (liveBatchTimer) {
    clearTimeout(liveBatchTimer);
  }

  liveBatchTimer = setTimeout(async () => {
    liveBatchTimer = null;
    const targetAddr = pendingLiveSystemAddress;
    const isNew = pendingLiveIsNewSystem;
    const starName = pendingLiveStarSystemName;
    pendingLiveSystemAddress = null;
    pendingLiveIsNewSystem = false;
    pendingLiveStarSystemName = '';

    try {
      fetchGlobalStats();
      if (targetAddr) {
        await selectSystem(targetAddr, !isNew, false, true);
        checkAndAnnounceLiveFirstDiscovery(targetAddr, starName);
        await fetchSystems({ suppressAutoSelect: true });
      } else {
        await fetchSystems();
        if (state.selectedSystem && state.selectedSystem.system_address) {
          await selectSystem(state.selectedSystem.system_address, true, false, false);
        }
      }
    } catch (err) {
      console.warn('Batch live refresh error:', err);
    }
  }, 250);
}

async function triggerLiveRefresh() {
  if (!state.liveSyncEnabled) return;
  scheduleLiveSystemRefresh(null, false, '');
}

// Real-time Live Sync (WebSocket + Polling Fallback)
let liveWebSocket = null;
let liveWsRetryTimeout = null;
let liveWsRetryCount = 0;

function initLiveSync() {
  updateLiveSyncButtonUI();
  updateSortControlsUI();
  connectLiveWebSocket();

  // High-frequency polling fallback (every 600ms) to ensure instant updates
  setInterval(async () => {
    if (!state.liveSyncEnabled) return;
    try {
      const res = await fetch('/api/events/latest');
      if (res.ok) {
        const evt = await res.json();
        let changed = false;

        if (evt.event_version && evt.event_version !== state.lastJournalEventVersion) {
          state.lastJournalEventVersion = evt.event_version;
          if (evt.last_event && evt.last_event.event) {
            handleLiveJournalEvent(evt.last_event.event, evt.last_event.data || {});
            changed = true;
          }
        }

        if (evt.version && evt.version !== state.lastEventVersion) {
          state.lastEventVersion = evt.version;
          if (!changed) {
            triggerLiveRefresh();
          }
        }
      }
    } catch (err) {
      // Ignore background network jitter
    }
  }, 600);
}

const announcedFirstDiscSystems = new Set();

async function checkAndAnnounceLiveFirstDiscovery(sysAddr, defaultName = '') {
  if (!ttsState.enabled || !sysAddr) return;
  if (announcedFirstDiscSystems.has(String(sysAddr))) return;

  try {
    const res = await fetch(`/api/system/${sysAddr}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.system && (data.system.has_first_discover || (data.system.first_discovered_bodies && data.system.first_discovered_bodies > 0))) {
      announcedFirstDiscSystems.add(String(sysAddr));
      announceFirstDiscovery(data.system.star_system || defaultName, data.system.first_discovered_bodies || 1);
    }
  } catch (e) {
    console.warn('Failed to check live first discovery:', e);
  }
}

// clearSystemBioSummary() is defined in system_list.js

function handleLiveJournalEvent(eventName, eventData) {
  if (!state.liveSyncEnabled) return;

  if (eventName === 'StartJump') {
    const jumpType = eventData.JumpType || 'Hyperspace';
    if (jumpType === 'Hyperspace') {
      state.targetJumpSystem = eventData.StarSystem || 'Unknown';
      if (typeof window.renderLiveCompactHudStrip === 'function') window.renderLiveCompactHudStrip();
      // Hyperspace Jump中の画面は不要のため、直前の星系表示を維持
    }
  } else if (eventName === 'FSDJump' || eventName === 'Location' || eventName === 'CarrierJump') {
    state.jumpState = 'arrived_waiting_fss';
    state.targetJumpSystem = eventData.StarSystem || '';
    clearSystemBioSummary();
    if (state.appMode !== 'live') {
      switchCenterPaneView('sysmap', { forceOpen: true });
    }
    scheduleLiveSystemRefresh(eventData.SystemAddress, true, eventData.StarSystem || '');
  } else if (eventName === 'FSSDiscoveryScan') {
    state.jumpState = 'scanned';
    const sysAddr = eventData.SystemAddress || (state.selectedSystem ? state.selectedSystem.system_address : null);
    scheduleLiveSystemRefresh(sysAddr, false, eventData.StarSystem || (state.selectedSystem ? state.selectedSystem.star_system : ''));
  } else if (eventName === 'Scan' || eventName === 'SAAScanComplete' || eventName === 'ScanOrganic' || eventName === 'FSSBodySignals' || eventName === 'SAASignalsFound') {
    const sysAddr = eventData.SystemAddress || (state.selectedSystem ? state.selectedSystem.system_address : null);
    scheduleLiveSystemRefresh(sysAddr, false, eventData.StarSystem || (state.selectedSystem ? state.selectedSystem.star_system : ''));
  }
}

function connectLiveWebSocket() {
  if (liveWsRetryTimeout) {
    clearTimeout(liveWsRetryTimeout);
    liveWsRetryTimeout = null;
  }

  const loc = (typeof window !== 'undefined' && window.location && window.location.host) ? window.location : { protocol: 'http:', host: '127.0.0.1:8686' };
  const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${loc.host}/ws/live`;

  try {
    liveWebSocket = new WebSocket(wsUrl);

    liveWebSocket.onopen = () => {
      liveWsRetryCount = 0;
      if (liveWebSocket._pingInterval) clearInterval(liveWebSocket._pingInterval);
      liveWebSocket._pingInterval = setInterval(() => {
        if (liveWebSocket && liveWebSocket.readyState === WebSocket.OPEN) {
          liveWebSocket.send('ping');
        }
      }, 10000);
    };

    liveWebSocket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'journal_event') {
          if (data.version) state.lastJournalEventVersion = data.version;
          handleLiveJournalEvent(data.event, data.data || {});
        } else if (data.type === 'journal_updated') {
          state.lastEventVersion = data.version;
          triggerLiveRefresh();
        }
      } catch (err) {
        // Ping/pong or text messages
      }
    };

    liveWebSocket.onclose = () => {
      if (liveWebSocket && liveWebSocket._pingInterval) {
        clearInterval(liveWebSocket._pingInterval);
      }
      const delay = Math.min(10000, 1500 * Math.pow(1.5, Math.min(liveWsRetryCount++, 5)));
      liveWsRetryTimeout = setTimeout(connectLiveWebSocket, delay);
    };

    liveWebSocket.onerror = () => {
      try {
        liveWebSocket.close();
      } catch (e) {}
    };
  } catch (err) {
    liveWsRetryTimeout = setTimeout(connectLiveWebSocket, 2000);
  }
}

async function initAppMode() {
  const btn = document.getElementById('btn-switch-app-mode');
  const iconEl = document.getElementById('switch-mode-icon');
  const textEl = document.getElementById('switch-mode-text');

  function updateSwitchButtonUI(mode) {
    const isLiveApp = (mode === 'live');
    document.body.classList.toggle('mode-live', isLiveApp);
    if (typeof window.syncCenterVerticalSplitter === 'function') {
      window.syncCenterVerticalSplitter();
    }
    if (!btn) return;
    if (isLiveApp) {
      if (iconEl) iconEl.textContent = '🔭';
      if (textEl) {
        textEl.setAttribute('data-i18n', 'btn_switch_to_explorer');
        textEl.textContent = (typeof t === 'function' ? t('btn_switch_to_explorer') : null) || '旅のしおりへ切替';
      }
      btn.setAttribute('data-i18n-title', 'tip_switch_to_explorer');
      btn.title = (typeof t === 'function' ? t('tip_switch_to_explorer') : null) || '通常版「旅のしおり」（全機能・分析用）へ切り替えます';
    } else {
      if (iconEl) iconEl.textContent = '📡';
      if (textEl) {
        textEl.setAttribute('data-i18n', 'btn_switch_to_live');
        textEl.textContent = (typeof t === 'function' ? t('btn_switch_to_live') : null) || 'LIVEへ切替';
      }
      btn.setAttribute('data-i18n-title', 'tip_switch_to_live');
      btn.title = (typeof t === 'function' ? t('tip_switch_to_live') : null) || 'LIVE専用アプリへ切り替えます';
    }
  }

  let canSwitchAppMode = true;
  let missingTargetExe = '';
  try {
    const res = await fetch('/api/app_mode');
    if (res.ok) {
      const data = await res.json();
      state.appMode = data.mode === 'live' ? 'live' : 'explorer';
      canSwitchAppMode = (data.can_switch !== false);
      missingTargetExe = data.target_exe || '';
    }
  } catch (e) {
    state.appMode = 'explorer';
  }
  updateSwitchButtonUI(state.appMode);
  if (btn && !canSwitchAppMode) {
    btn.disabled = true;
    btn.style.opacity = '0.45';
    btn.style.cursor = 'not-allowed';
    const lang = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en' : 'ja';
    btn.title = lang === 'en'
      ? `Cannot switch: ${missingTargetExe || 'target executable'} not found in the same folder.`
      : `同じフォルダに ${missingTargetExe || '切り替え先EXE'} が見つからないため切り替えできません。`;
  }
  if (state.appMode === 'live') {
    if (state.currentView === 'sysmap') {
      switchCenterPaneView(null, { forceClose: true });
    }
    if (typeof window.setSidePanesCollapsed === 'function') {
      window.setSidePanesCollapsed(true, true);
    }
    if (typeof scheduleLiveWindowFit === 'function') {
      scheduleLiveWindowFit();
    }
  }
  if (state.appMode === 'live' && !state.liveSyncEnabled) {
    state.liveSyncEnabled = true;
    if (typeof updateLiveSyncButtonUI === 'function') updateLiveSyncButtonUI();
    if (typeof updateSortControlsUI === 'function') updateSortControlsUI();
    if (typeof connectLiveWebSocket === 'function') connectLiveWebSocket();
  }

  if (btn && !btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', async () => {
      const targetMode = state.appMode === 'live' ? 'explorer' : 'live';
      btn.disabled = true;
      if (textEl) textEl.textContent = (typeof t === 'function' ? t('switching_mode_status') : null) || '⏳ 切り替え中...';
      try {
        const res = await fetch('/api/switch_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target_mode: targetMode })
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
      } catch (err) {
        console.error('Mode switch failed:', err);
        btn.disabled = false;
        updateSwitchButtonUI(state.appMode);
        const failMsg = (typeof t === 'function' ? t('switch_mode_failed') : null) || '❌ モード切り替えに失敗しました';
        if (typeof showAppConfirm === 'function') {
          await showAppConfirm(`${failMsg}: ${err.message}`);
        } else {
          alert(`${failMsg}: ${err.message}`);
        }
      }
    });
  }
}

async function checkScanOnStartup() {
  try {
    const res = await fetch('/api/scan_status');
    const st = await res.json();
    if (st.is_scanning) {
      pollScanProgress();
    } else if (st.total === 0) {
      // If db has 0 files, trigger scan
      const triggerRes = await fetch('/api/scan_now', { method: 'POST' });
      pollScanProgress();
    }
  } catch (err) {
    // Ignore on startup
  }
}

// Scan Polling
let scanPollInterval = null;

function pollScanProgress() {
  const banner = document.getElementById('scan-banner');
  const bannerTitle = document.getElementById('scan-banner-title');
  const bannerCount = document.getElementById('scan-banner-count');
  const bannerPercent = document.getElementById('scan-banner-percent');
  const bannerFile = document.getElementById('scan-banner-file');
  const progressFill = document.getElementById('scan-progress-bar-fill');
  const spinner = document.getElementById('scan-banner-spinner');

  if (banner) {
    banner.classList.remove('completed');
    banner.style.display = 'block';
  }
  if (spinner) spinner.style.display = 'inline-block';

  if (scanPollInterval) {
    clearInterval(scanPollInterval);
    scanPollInterval = null;
  }

  let pollCount = 0;
  scanPollInterval = setInterval(async () => {
    try {
      const res = await fetch('/api/scan_status');
      const st = await res.json();

      if (st.is_scanning) {
        if (bannerTitle) bannerTitle.innerText = t('scanning_banner');
        if (bannerCount) bannerCount.innerText = `${st.current} / ${st.total}`;
        if (bannerPercent) bannerPercent.innerText = `${st.percent || 0}%`;
        if (bannerFile) bannerFile.innerText = st.filename ? `📁 ${st.filename}` : '';
        if (progressFill) progressFill.style.width = `${Math.max(2, st.percent || 0)}%`;

        pollCount++;
        // Refresh UI list and stats every 16 polls (~4s) to avoid SQLite read contention during batch scan
        if (pollCount % 16 === 0) {
          fetchGlobalStats();
          fetchSystems();
        }
      } else {
        const hasError = Boolean(st.error || (st.message && String(st.message).startsWith('Error:')));
        if (hasError) {
          if (bannerTitle) bannerTitle.innerText = t('scan_error_title') || '⚠️ ジャーナル解析エラー';
          if (bannerCount) bannerCount.innerText = `${st.current || 0} / ${st.total || 0}`;
          if (bannerPercent) bannerPercent.innerText = `${st.percent || 0}%`;
          if (bannerFile) bannerFile.innerText = st.message || 'Scan interrupted';
          if (spinner) spinner.style.display = 'none';
        } else {
          if (bannerTitle) bannerTitle.innerText = t('scan_complete') || 'ジャーナル解析完了';
          if (bannerCount) bannerCount.innerText = `${st.total} / ${st.total}`;
          if (bannerPercent) bannerPercent.innerText = '100%';
          if (bannerFile) bannerFile.innerText = t('scan_success_tip') || `${st.total} 件のジャーナルログを正常に同期しました`;
          if (progressFill) progressFill.style.width = '100%';
          if (spinner) spinner.style.display = 'none';
          if (banner) banner.classList.add('completed');
        }

        clearInterval(scanPollInterval);
        scanPollInterval = null;
        updateRescanButtonUI(false);

        // Instant full UI refresh
        fetchGlobalStats();
        fetchSystems();

        setTimeout(() => {
          if (banner) {
            banner.style.display = 'none';
            banner.classList.remove('completed');
          }
        }, 2500);
      }
    } catch (err) {
      if (scanPollInterval) {
        clearInterval(scanPollInterval);
        scanPollInterval = null;
      }
      updateRescanButtonUI(false);
    }
  }, 250);
}

// =============================================================================
// Text-to-Speech (TTS) Voice Notification System
// Supports Web Speech API (Microsoft Natural / Multilingual) & VOICEVOX (Local)
// =============================================================================

const ttsState = {
  enabled: false,
  highBioEnabled: false,
  highBioMode: 'both', // 'both' | 'tts' | 'buzzer'
  highBioThreshold: 8000000,
  highBioThresholdType: 'base',
  highBioText: '{body}、高額生物反応です。見込額{value}クレジット。',
  gggEnabled: true, // GGGは極めて希少なためデフォルト有効
  gggConfirmedEnabled: true,
  gggMode: 'both', // 'both' | 'tts' | 'buzzer'
  gggConfirmedText: '{body}はグリーンガスジャイアント、目視確認を推奨。種別は、{variant}です。',
  engine: 'web_speech', // 'web_speech' | 'voicevox'
  webVoiceURI: '',
  voicevoxSpeakerId: '3', // ずんだもん (ノーマル)
  voicevoxUrl: 'http://127.0.0.1:50021',
  customText: 'First discover.',
  volume: 1.0,
  rate: 1.0
};
if (typeof window !== 'undefined') window.ttsState = ttsState;

let sharedAudioCtx = null;

function getSharedAudioContext() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextClass();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(e => console.warn('AudioContext resume on get failed:', e));
    }
    return sharedAudioCtx;
  } catch (e) {
    console.warn('Failed to get AudioContext:', e);
    return null;
  }
}

// Unlock audio context on initial user interaction (click or keypress)
if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
  };
  window.addEventListener('click', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
}

const announcedHighBioBodies = new Set();
const announcedGggBodies = new Set();

function _executeGggChime(ctx) {
  const now = ctx.currentTime;
  // Sci-fi high mystery alert: 523.25Hz (C5) -> 659.25Hz (E5) -> 783.99Hz (G5) -> 1046.50Hz (C6)
  const notes = [
    { freq: 523.25, start: 0, dur: 0.1 },
    { freq: 659.25, start: 0.1, dur: 0.1 },
    { freq: 783.99, start: 0.2, dur: 0.12 },
    { freq: 1046.50, start: 0.32, dur: 0.4 }
  ];
  notes.forEach(n => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(n.freq, now + n.start);
    gain.gain.setValueAtTime(0, now + n.start);
    gain.gain.linearRampToValueAtTime(0.35 * (ttsState.volume || 1.0), now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur);
  });
}

function playGggChime() {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => _executeGggChime(ctx)).catch(() => _executeGggChime(ctx));
    } else {
      _executeGggChime(ctx);
    }
  } catch (e) {
    console.warn('GGG chime audio failed:', e);
  }
}

function _executeHighBioBuzzer(ctx) {
  const now = ctx.currentTime;
  // Harmonic 3-tone chime: 587.33Hz (D5) -> 880Hz (A5) -> 1174.66Hz (D6)
  const notes = [
    { freq: 587.33, start: 0, dur: 0.12 },
    { freq: 880.00, start: 0.12, dur: 0.14 },
    { freq: 1174.66, start: 0.26, dur: 0.35 }
  ];

  notes.forEach(n => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    gain.gain.setValueAtTime(0, now + n.start);
    gain.gain.linearRampToValueAtTime(0.3 * (ttsState.volume || 1.0), now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur);
  });
}

function playHighBioBuzzer() {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => _executeHighBioBuzzer(ctx)).catch(() => _executeHighBioBuzzer(ctx));
    } else {
      _executeHighBioBuzzer(ctx);
    }
  } catch (e) {
    console.warn('Audio buzzer failed:', e);
  }
}

function checkAndAnnounceHighBioBody(sysData, bodyData) {
  if (!ttsState.highBioEnabled) return;
  if (!bodyData) return;

  const bodyName = bodyData.body_name || bodyData.BodyName;
  const sysAddr = bodyData.system_address || (sysData ? sysData.system_address : null);
  if (!bodyName) return;

  const alertKey = `${sysAddr || 'sys'}_${bodyName}`;
  if (announcedHighBioBodies.has(alertKey)) return;

  // Check if system is 1st Discover or currently unvisited / has undiscovered bodies
  const isFirstDiscoverSystem = sysData && (
    sysData.has_first_discover === 1 || 
    sysData.has_first_discover === true || 
    sysData.edsm_registered === 0 || 
    sysData.edsm_registered === false ||
    !sysData.edsm_registered
  );

  if (!isFirstDiscoverSystem) return;

  // Calculate estimated Exobiology total payout with 1st Discover bonus (5x multiplier)
  let predictedCandidates = [];
  if (bodyData.exobiology && Array.isArray(bodyData.exobiology)) {
    predictedCandidates = bodyData.exobiology;
  } else if (bodyData.potential_exobiology && Array.isArray(bodyData.potential_exobiology)) {
    predictedCandidates = bodyData.potential_exobiology;
  } else if (bodyData.predicted_bio_candidates && Array.isArray(bodyData.predicted_bio_candidates)) {
    predictedCandidates = bodyData.predicted_bio_candidates;
  }

  if (!predictedCandidates || predictedCandidates.length === 0) return;

  // Sum top definite candidates' first_discovery_value (or base_value * 5)
  let totalEstimatedBio = 0;
  let totalBaseBio = 0;
  const bioBudget = bodyData.bio_signals || predictedCandidates.length;
  const definiteCandidates = predictedCandidates.slice(0, bioBudget);

  definiteCandidates.forEach(cand => {
    const baseVal = cand.base_value ?? 1000000;
    const bonusVal = cand.first_discovery_value ?? (baseVal * 5);
    totalEstimatedBio += bonusVal;
    totalBaseBio += baseVal;
  });

  // Threshold: default 40,000,000 Cr (40M) with 1st Discover bonus, or custom threshold
  const threshold = ttsState.highBioThreshold ?? 40000000;
  const isBaseMetric = (ttsState.highBioThresholdType === 'base') || (threshold < 20000000);
  const compareVal = isBaseMetric ? totalBaseBio : totalEstimatedBio;

  if (compareVal >= threshold) {
    announcedHighBioBodies.add(alertKey);

    const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
    const baseM = (totalBaseBio / 1000000).toFixed(1) + 'M';
    const bonusM = (totalEstimatedBio / 1000000).toFixed(1) + 'M';
    const formattedPayout = isEn
      ? `base ${baseM}, first discovery ${bonusM}`
      : `基本額${baseM}、初回ボーナス${bonusM}`;
    const defaultJaTpls = [
      '{body}、高額生物反応です。見込額{value}クレジット。',
      '{body}、生体シグナル{bio_count}件。推定額{value}クレジットです。'
    ];
    const defaultEnTpl = '{body}, {bio_count} biological signals detected. Estimated value {value} credits.';

    let template = ttsState.highBioText;
    if (isEn) {
      if (!template || defaultJaTpls.includes(template)) {
        template = defaultEnTpl;
      }
    } else {
      if (template === defaultEnTpl) {
        template = defaultJaTpls[1];
      } else if (!template) {
        template = defaultJaTpls[1];
      }
    }

    const msg = formatTTSMessage(template, {
      body: bodyName,
      value: formattedPayout,
      payout: formattedPayout,
      bio_count: bioBudget,
      signals: bioBudget,
      bio: bioBudget,
      system: sysData ? (sysData.star_system || '') : ''
    });

    // Trigger Mode
    if (ttsState.highBioMode === 'buzzer' || ttsState.highBioMode === 'both') {
      playHighBioBuzzer();
    }
    if (ttsState.highBioMode === 'tts' || ttsState.highBioMode === 'both') {
      if (ttsState.engine !== 'voicevox') {
        setTimeout(() => {
          playWebSpeech(msg);
        }, ttsState.highBioMode === 'both' ? 600 : 0);
      }
    }
  }
}

function checkAndAnnounceGggBody(sysData, bodyData) {
  if (ttsState.gggEnabled === false) return;
  if (!bodyData) return;

  const bodyName = bodyData.body_name || bodyData.BodyName;
  const sysAddr = bodyData.system_address || (sysData ? sysData.system_address : null);
  if (!bodyName) return;

  const alertKey = `${sysAddr || 'sys'}_${bodyName}`;
  if (announcedGggBodies.has(alertKey)) return;

  let isConfirmedGgg = Boolean(bodyData.is_confirmed_ggg);
  let confirmedVariant = bodyData.confirmed_ggg_variant || '';

  // Check anomalies list if available
  let anomalies = bodyData.anomalies || [];
  if (typeof anomalies === 'string') {
    try { anomalies = JSON.parse(anomalies); } catch (e) { anomalies = []; }
  }
  if (!Array.isArray(anomalies) && bodyData.anomalies_json) {
    try { anomalies = JSON.parse(bodyData.anomalies_json); } catch (e) { anomalies = []; }
  }
  if (Array.isArray(anomalies)) {
    anomalies.forEach(a => {
      if (!a) return;
      const typeStr = String(a.type || '');
      const tagStr = String(a.tag || '');
      if (typeStr === 'confirmed_ggg' || tagStr.includes('Confirmed GGG')) {
        isConfirmedGgg = true;
        if (a.desc && a.desc.includes('確定GGG:')) {
          confirmedVariant = a.desc.replace('確定GGG:', '').trim();
        }
      }
    });
  }

  // Candidate (unconfirmed) GGG detections are never announced via TTS --
  // only Codex-confirmed sightings are voiced. The candidate tag/badge
  // itself still renders on the system map; this only gates the alert.
  if (!isConfirmedGgg) return;
  if (ttsState.gggConfirmedEnabled === false) return;

  announcedGggBodies.add(alertKey);

  const mode = ttsState.gggMode || 'both';
  if (mode === 'both' || mode === 'buzzer') {
    playGggChime();
  }

  if (mode === 'both' || mode === 'tts') {
    if (ttsState.engine !== 'voicevox') {
      const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
      const defaultJaTpl = '{body}はグリーンガスジャイアント、目視確認を推奨。種別は、{variant}です。';
      const defaultEnTpl = '{body} is a Green Gas Giant, visual confirmation recommended. Type is {variant}.';

      let template = ttsState.gggConfirmedText;
      if (isEn) {
        if (!template || template === defaultJaTpl) {
          template = defaultEnTpl;
        }
      } else {
        if (template === defaultEnTpl) {
          template = defaultJaTpl;
        } else if (!template) {
          template = defaultJaTpl;
        }
      }

      let variantDisplay = confirmedVariant || (isEn ? 'Gas Giant' : 'ガスジャイアント');
      if (isEn) {
        variantDisplay = translateGGGVariantToEn(variantDisplay);
      }

      const msg = formatTTSMessage(template, {
        body: bodyName,
        variant: variantDisplay,
        system: sysData ? (sysData.star_system || '') : ''
      });

      setTimeout(() => {
        playWebSpeech(msg);
      }, mode === 'both' ? 600 : 0);
    }
  }
}

async function loadTTSSettings() {
  try {
    const res = await fetch('/api/tts_settings');
    if (res.ok) {
      const data = await res.json();
      Object.assign(ttsState, data);
    } else {
      const saved = localStorage.getItem('ed_analyzer_tts_settings');
      if (saved) Object.assign(ttsState, JSON.parse(saved));
    }
  } catch (e) {
    const saved = localStorage.getItem('ed_analyzer_tts_settings');
    if (saved) Object.assign(ttsState, JSON.parse(saved));
  }
  updateTTSHeaderIcon();
  if (state.selectedSystem && typeof renderSystemHeader === 'function') {
    renderSystemHeader();
    if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
  }
}

async function saveTTSSettings() {
  try {
    localStorage.setItem('ed_analyzer_tts_settings', JSON.stringify(ttsState));
    await fetch('/api/tts_settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ttsState)
    });
  } catch (e) {
    console.warn('Failed to save TTS settings to server:', e);
  }
  updateTTSHeaderIcon();
  if (state.selectedSystem && typeof renderSystemHeader === 'function') {
    renderSystemHeader();
    if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
  }
}

function updateTTSHeaderIcon() {
  const iconEl = document.getElementById('tts-header-icon');
  const btnEl = document.getElementById('btn-tts-settings-open');
  if (iconEl && btnEl) {
    if (ttsState.enabled) {
      iconEl.innerText = '🔊 TTS';
      btnEl.style.color = 'var(--ed-cyan)';
      btnEl.style.borderColor = 'rgba(0, 210, 255, 0.4)';
    } else {
      iconEl.innerText = '🔇 TTS';
      btnEl.style.color = 'var(--text-secondary)';
      btnEl.style.borderColor = 'transparent';
    }
  }
}

function translateGGGVariantToEn(variant) {
  if (!variant) return 'Gas Giant';
  const v = String(variant).trim();
  const map = {
    'sudarsky_class_i': 'Sudarsky Class I Gas Giant',
    'sudarsky_class_ii': 'Sudarsky Class II Gas Giant',
    'sudarsky_class_iii': 'Sudarsky Class III Gas Giant',
    'sudarsky_class_iv': 'Sudarsky Class IV Gas Giant',
    'sudarsky_class_v': 'Sudarsky Class V Gas Giant',
    'スダルスキー・クラス1 ガスジャイアント': 'Sudarsky Class I Gas Giant',
    'スダルスキー・クラス2 ガスジャイアント': 'Sudarsky Class II Gas Giant',
    'スダルスキー・クラス3 ガスジャイアント': 'Sudarsky Class III Gas Giant',
    'スダルスキー・クラス4 ガスジャイアント': 'Sudarsky Class IV Gas Giant',
    'スダルスキー・クラス5 ガスジャイアント': 'Sudarsky Class V Gas Giant',
    '水生生命保有ガスジャイアント': 'Gas Giant with Water-based Life',
    'アンモニア生命保有ガスジャイアント': 'Gas Giant with Ammonia-based Life',
    '高ヘリウム含有ガスジャイアント': 'Helium-rich Gas Giant',
    'ヘリウムガスジャイアント': 'Helium Gas Giant',
    'ウォーター・ジャイアント': 'Water Giant',
    'ガスジャイアント': 'Gas Giant'
  };
  if (map[v]) return map[v];
  const vLow = v.toLowerCase().replace(/ /g, '_');
  if (map[vLow]) return map[vLow];
  if (v.includes('クラス1') || v.includes('Class I') || v.includes('Class 1')) return 'Sudarsky Class I Gas Giant';
  if (v.includes('クラス2') || v.includes('Class II') || v.includes('Class 2')) return 'Sudarsky Class II Gas Giant';
  if (v.includes('クラス3') || v.includes('Class III') || v.includes('Class 3')) return 'Sudarsky Class III Gas Giant';
  if (v.includes('クラス4') || v.includes('Class IV') || v.includes('Class 4')) return 'Sudarsky Class IV Gas Giant';
  if (v.includes('クラス5') || v.includes('Class V') || v.includes('Class 5')) return 'Sudarsky Class V Gas Giant';
  return v;
}

function formatTTSMessage(template, params = {}) {
  const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
  let text = template || (isEn ? 'First discovery in {system}.' : '{system}で未発見の天体を検出しました。');
  const systemName = params.system || params.system_name || (state.selectedSystem ? state.selectedSystem.star_system : 'Sol');
  const bodiesCount = params.bodies !== undefined ? String(params.bodies) : '1';
  const bodyName = params.body || params.body_name || '';
  const bioCount = params.bio_count !== undefined ? String(params.bio_count) : (params.signals !== undefined ? String(params.signals) : (params.bio !== undefined ? String(params.bio) : ''));
  const value = params.value || params.payout || '';
  const variant = params.variant || '';

  text = text.replace(/\{system\}/gi, systemName);
  text = text.replace(/\{system_name\}/gi, systemName);
  text = text.replace(/\{bodies\}/gi, bodiesCount);
  text = text.replace(/\{body\}/gi, bodyName);
  text = text.replace(/\{body_name\}/gi, bodyName);
  text = text.replace(/\{bio_count\}/gi, bioCount);
  text = text.replace(/\{signals\}/gi, bioCount);
  text = text.replace(/\{bio\}/gi, bioCount);
  text = text.replace(/\{value\}/gi, value);
  text = text.replace(/\{payout\}/gi, value);
  text = text.replace(/\{variant\}/gi, variant);
  return text;
}

function populateWebVoices() {
  if (!('speechSynthesis' in window)) return;
  const select = document.getElementById('tts-web-voice-select');
  if (!select) return;

  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return;

  const currentSelection = ttsState.webVoiceURI || select.value;
  select.innerHTML = '<option value="">システム既定の音声 (Default)</option>';

  const jaVoices = [];
  const enVoices = [];
  const otherVoices = [];

  voices.forEach(v => {
    if (v.lang.startsWith('ja')) jaVoices.push(v);
    else if (v.lang.startsWith('en')) enVoices.push(v);
    else otherVoices.push(v);
  });

  const appendVoiceGroup = (groupLabel, voiceList) => {
    if (!voiceList || voiceList.length === 0) return;
    const optgroup = document.createElement('optgroup');
    optgroup.label = groupLabel;

    voiceList.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      const isOnline = v.name.includes('Online') || v.name.includes('Natural');
      const onlineTag = isOnline ? ' [🌐 Natural]' : '';
      const defTag = v.default ? ' ★' : '';
      opt.innerText = `${v.name}${onlineTag} (${v.lang})${defTag}`;
      if (v.voiceURI === currentSelection) {
        opt.selected = true;
      }
      optgroup.appendChild(opt);
    });
    select.appendChild(optgroup);
  };

  appendVoiceGroup('日本語 (Japanese)', jaVoices);
  appendVoiceGroup('英語 (English)', enVoices);
  appendVoiceGroup('その他の言語 (Other Languages)', otherVoices);
}

let voicevoxSpeakersMap = {};

async function updateTtsPolicyView() {
  const policyStatusEl = document.getElementById('tts-policy-status');
  const policyActionArea = document.getElementById('tts-policy-action-area');
  const policyContentEl = document.getElementById('tts-policy-content');
  const btnViewPolicy = document.getElementById('btn-view-tts-policy');
  if (!policyStatusEl) return;

  const engineSelect = document.getElementById('tts-engine-select');
  const engine = engineSelect ? engineSelect.value : (ttsState.engine || 'web_speech');

  if (policyContentEl) {
    policyContentEl.style.display = 'none';
    policyContentEl.innerText = '';
  }

  if (engine === 'web_speech') {
    if (policyActionArea) policyActionArea.style.display = 'none';
    policyStatusEl.innerHTML = `
      <div style="color: #94a3b8; margin-bottom: 3px;">${t('tts_terms_web_speech_note')}</div>
      <div style="color: #f59e0b;">${t('tts_terms_unverified_notice')}</div>
    `;
    return;
  }

  // VOICEVOX engine: attempt to check speaker policy
  const speakerSelect = document.getElementById('tts-voicevox-speaker-select');
  const speakerId = speakerSelect ? speakerSelect.value : ttsState.voicevoxSpeakerId;
  const spInfo = voicevoxSpeakersMap[String(speakerId)];

  if (!spInfo || !spInfo.speaker_uuid) {
    if (policyActionArea) policyActionArea.style.display = 'none';
    policyStatusEl.innerHTML = `<span style="color: #f59e0b;">${t('tts_terms_unverified_notice')}</span>`;
    return;
  }

  try {
    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 2500) : null;
    const fetchOpts = { method: 'GET' };
    if (controller) fetchOpts.signal = controller.signal;

    const res = await fetch(`${ttsState.voicevoxUrl}/speaker_info?speaker_uuid=${encodeURIComponent(spInfo.speaker_uuid)}`, fetchOpts);
    if (timeoutId) clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data && data.policy && typeof data.policy === 'string' && data.policy.trim().length > 0) {
        const detectedMsg = t('tts_terms_policy_detected', { speaker: spInfo.name });
        policyStatusEl.innerHTML = `
          <div style="color: #6ee7b7; font-weight: 500;">${escapeHtml(detectedMsg)}</div>
          <div style="color: #94a3b8; font-size: 0.7rem; margin-top: 2px;">${t('tts_terms_unverified_notice')}</div>
        `;
        if (policyActionArea) policyActionArea.style.display = 'block';
        if (policyContentEl) policyContentEl.innerText = data.policy;
        if (btnViewPolicy) {
          btnViewPolicy.onclick = () => {
            if (policyContentEl.style.display === 'none') {
              policyContentEl.style.display = 'block';
              btnViewPolicy.innerText = `▲ ${t('btn_hide_speaker_policy')}`;
            } else {
              policyContentEl.style.display = 'none';
              btnViewPolicy.innerText = `📜 ${t('btn_view_speaker_policy')}`;
            }
          };
          btnViewPolicy.innerText = `📜 ${t('btn_view_speaker_policy')}`;
        }
        return;
      }
    }
    throw new Error('Policy not available');
  } catch (err) {
    if (policyActionArea) policyActionArea.style.display = 'none';
    policyStatusEl.innerHTML = `<span style="color: #f59e0b;">${t('tts_terms_unverified_notice')}</span>`;
  }
}

async function checkVoicevoxConnection() {
  const statusEl = document.getElementById('tts-voicevox-status');
  const speakerSelect = document.getElementById('tts-voicevox-speaker-select');
  const urlInput = document.getElementById('tts-voicevox-url');
  if (!statusEl) return;

  const targetUrl = (urlInput && urlInput.value.trim())
    ? urlInput.value.trim().replace(/\/+$/, '')
    : (ttsState.voicevoxUrl || 'http://127.0.0.1:50021');

  try {
    const res = await fetch(`${targetUrl}/speakers`, { method: 'GET' });
    if (!res.ok) throw new Error('Status ' + res.status);
    const speakers = await res.json();

    if (speakerSelect && Array.isArray(speakers)) {
      speakerSelect.innerHTML = '';
      let matched = false;
      speakers.forEach(sp => {
        const group = document.createElement('optgroup');
        group.label = sp.name;
        if (sp.styles && Array.isArray(sp.styles)) {
          sp.styles.forEach(st => {
            voicevoxSpeakersMap[String(st.id)] = {
              name: sp.name,
              speaker_uuid: sp.speaker_uuid,
              style_name: st.name
            };
            const opt = document.createElement('option');
            opt.value = String(st.id);
            opt.innerText = `${sp.name} (${st.name})`;
            if (String(st.id) === String(ttsState.voicevoxSpeakerId)) {
              opt.selected = true;
              matched = true;
            }
            group.appendChild(opt);
          });
        }
        speakerSelect.appendChild(group);
      });
      if (!matched && speakerSelect.options.length > 0) {
        // Keep current ttsState.voicevoxSpeakerId if valid, otherwise select first
        const hasOption = Array.from(speakerSelect.options).some(o => o.value === String(ttsState.voicevoxSpeakerId));
        if (!hasOption) {
          speakerSelect.options[0].selected = true;
        }
      }
    }

    statusEl.innerHTML = `<span style="color: #6ee7b7;">${(typeof t === 'function' ? t('voicevox_connected') : null) || '🟢 VOICEVOX 接続成功 (' + targetUrl + ')'}</span>`;
  } catch (err) {
    statusEl.innerHTML = `<span style="color: #94a3b8;">${(typeof t === 'function' ? t('voicevox_not_found') : null) || '🔴 VOICEVOX 未検出 (起動すると自動連携されます。未起動時はWeb Speech APIが使われます)'}</span>`;
  } finally {
    updateTtsPolicyView();
  }
}

function playWebSpeech(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const uttr = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  if (ttsState.webVoiceURI && voices && voices.length > 0) {
    const v = voices.find(v => v.voiceURI === ttsState.webVoiceURI);
    if (v) uttr.voice = v;
  }
  uttr.volume = Math.max(0, Math.min(1, ttsState.volume));
  uttr.rate = Math.max(0.5, Math.min(2.0, ttsState.rate));
  window.speechSynthesis.speak(uttr);
}

async function playVoicevoxSpeech(text, overrideConfig = null) {
  try {
    const activeCfg = overrideConfig || ttsState;
    // 1. Sync backend TTS service config with current UI/modal settings
    await fetch('/api/tts/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: Boolean(activeCfg.enabled ?? true),
        voicevox_url: activeCfg.voicevoxUrl || 'http://127.0.0.1:50021',
        speaker_id: parseInt(activeCfg.voicevoxSpeakerId, 10) || 1,
        speed_scale: parseFloat(activeCfg.rate) || 1.0,
        volume_scale: parseFloat(activeCfg.volume) || 1.0
      })
    });

    // 2. Play audio directly from the Python backend process (OBS Application Audio Capture hookable)
    const speakRes = await fetch('/api/tts/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text })
    });
    if (!speakRes.ok) throw new Error('Backend TTS request failed');
    const speakData = await speakRes.json();
    if (speakData.status !== 'success' || !speakData.data?.enqueued) {
      throw new Error('Backend TTS speak was not enqueued');
    }
  } catch (err) {
    console.warn('Backend VOICEVOX play failed, falling back to Web Speech:', err);
    playWebSpeech(text);
  }
}

function speakText(rawText, params = {}) {
  if (!ttsState.enabled) return;
  const processedText = formatTTSMessage(rawText || ttsState.customText || 'First discover.', params);

  if (ttsState.engine === 'voicevox') {
    playVoicevoxSpeech(processedText);
  } else {
    playWebSpeech(processedText);
  }
}

function announceFirstDiscovery(systemName, bodiesCount = 1) {
  if (!ttsState.enabled) return;
  if (!systemName) return;

  if (announcedFirstDiscSystems.has(systemName)) return;
  announcedFirstDiscSystems.add(systemName);

  const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
  const defaultText = isEn ? 'First discovery in {system}.' : '{system}、初回発見です。';
  speakText(ttsState.customText || defaultText, { system: systemName, bodies: bodiesCount });
}

async function initSettingsModal() {
  await loadTTSSettings();
  updateTTSHeaderIcon();

  // Populate Web Voices when ready with multiple delayed retries for online/natural voices
  if ('speechSynthesis' in window) {
    populateWebVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      populateWebVoices();
    };
    setTimeout(populateWebVoices, 300);
    setTimeout(populateWebVoices, 1000);
    setTimeout(populateWebVoices, 2500);
  }

  // UI Font Size / Scaling Control
  function initFontSizeControl() {
    const inputSize = document.getElementById('input-font-size');
    const btnDec = document.getElementById('btn-font-dec');
    const btnInc = document.getElementById('btn-font-inc');
    const btnReset = document.getElementById('btn-reset-font-size');
    const presetBtns = document.querySelectorAll('.btn-font-preset');

    function getCurrentFontSize() {
      const saved = localStorage.getItem('app_base_font_size');
      const parsed = saved ? parseInt(saved, 10) : 18;
      return (!isNaN(parsed) && parsed >= 8 && parsed <= 60) ? parsed : 18;
    }

    function setFontSize(sizePx) {
      const clamped = Math.max(8, Math.min(60, sizePx));
      document.documentElement.style.fontSize = `${clamped}px`;
      localStorage.setItem('app_base_font_size', clamped);
      if (inputSize) inputSize.value = clamped;

      if (presetBtns) {
        presetBtns.forEach(btn => {
          const bSize = parseInt(btn.dataset.size, 10);
          if (bSize === clamped) {
            btn.classList.add('active');
            btn.style.borderColor = 'var(--ed-cyan)';
            btn.style.color = 'var(--ed-cyan)';
            btn.style.fontWeight = 'bold';
          } else {
            btn.classList.remove('active');
            btn.style.borderColor = 'var(--border-color)';
            btn.style.color = 'var(--text-primary)';
            btn.style.fontWeight = 'normal';
          }
        });
      }
    }

    // Initial apply
    const curSize = getCurrentFontSize();
    setFontSize(curSize);
    window.setBaseFontSize = setFontSize;

    if (inputSize) {
      inputSize.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        if (!isNaN(val)) setFontSize(val);
      });
      inputSize.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (!isNaN(val) && val >= 8 && val <= 60) setFontSize(val);
      });
    }

    if (btnDec) {
      btnDec.addEventListener('click', () => {
        const current = getCurrentFontSize();
        setFontSize(current - 1);
      });
    }

    if (btnInc) {
      btnInc.addEventListener('click', () => {
        const current = getCurrentFontSize();
        setFontSize(current + 1);
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', () => {
        setFontSize(18);
      });
    }

    window.resetAllUIElements = function resetAllUIElements() {
      const uiKeys = [
        'ed_left_pane_width',
        'ed_right_pane_width',
        'ed_left_pane_collapsed',
        'ed_right_pane_collapsed',
        'ed_left_controls_collapsed',
        'ed_right_pane_is_floating',
        'ed_right_pane_floating_pos',
        'gm_live_center_header_height',
        'ed_header_stats_collapsed',
        'ed_collapsed_groups',
        'ed_inspector_notes_collapsed',
        'ed_ui_layout',
        'app_base_font_size',
        'ed_theme',
        'ed_header_display_prefs',
        'ed_live_compact_mode',
        'ed_live_compact_auto_panes',
        'ed_jump_unit_mode',
        'ed_value_unit_mode',
      ];
      uiKeys.forEach((k) => {
        try { localStorage.removeItem(k); } catch (e) {}
      });

      if (typeof window.setBaseFontSize === 'function') {
        window.setBaseFontSize(18);
      } else {
        document.documentElement.style.fontSize = '18px';
      }

      const headerBox = document.getElementById('center-header-collapsible');
      if (headerBox) headerBox.style.height = '';

      const leftPane = document.getElementById('left-pane');
      const rightPane = document.getElementById('right-pane');
      const leftControlsCol = document.getElementById('left-controls-col');
      if (leftPane) leftPane.style.width = '';
      if (rightPane) {
        rightPane.style.width = '';
        rightPane.classList.remove('floating-mode');
        rightPane.style.left = '';
        rightPane.style.top = '';
        rightPane.style.height = '';
      }
      if (leftControlsCol) leftControlsCol.classList.remove('collapsed');

      const isLive = state.appMode === 'live';
      if (typeof window.toggleLeftPane === 'function') window.toggleLeftPane(isLive);
      if (typeof window.toggleRightPane === 'function') window.toggleRightPane(isLive);

      if (typeof window.applyHeaderDisplayPrefs === 'function') {
        const defPrefs = {
          showRegion: true,
          showDistances: true,
          showEdsmBadge: true,
          showCoords: true,
          showCopyBtn: true,
          showScanPayouts: true,
          showBioPayouts: true,
        };
        document.querySelectorAll('.hdr-pref-cb').forEach((cb) => {
          cb.checked = true;
        });
        window.applyHeaderDisplayPrefs(defPrefs);
      }

      const cbCompact = document.getElementById('cb-live-compact-mode');
      const cbCompactPanes = document.getElementById('cb-live-compact-auto-panes');
      if (cbCompact) cbCompact.checked = false;
      if (cbCompactPanes) cbCompactPanes.checked = true;
      document.body.classList.remove('live-compact-active');

      document.body.removeAttribute('data-theme');
      document.querySelectorAll('.theme-card-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.theme === 'default');
      });

      try {
        const targetSize = isLive ? { width: 1024, height: 640 } : { width: 1380, height: 840 };
        fetch('/api/window/resize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(targetSize),
        }).catch(() => {});
      } catch (e) {}

      window.dispatchEvent(new Event('resize'));
    };

    function showUiResetConfirmModal(message, onConfirm) {
      const existing = document.getElementById('ui-reset-confirm-overlay');
      if (existing) existing.remove();

      const lang = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en' : 'ja';
      const overlay = document.createElement('div');
      overlay.id = 'ui-reset-confirm-overlay';
      overlay.style.cssText = 'position: fixed; inset: 0; background: rgba(5, 8, 14, 0.82); z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 8px;';

      const card = document.createElement('div');
      card.style.cssText = 'background: #111827; border: 1px solid rgba(239, 68, 68, 0.65); border-radius: 6px; padding: 10px 14px; max-width: 420px; width: 100%; box-shadow: 0 8px 24px rgba(0,0,0,0.7); display: flex; flex-direction: column; gap: 8px;';

      const textEl = document.createElement('div');
      textEl.style.cssText = 'font-size: 0.78rem; color: #f1f5f9; line-height: 1.4;';
      textEl.textContent = message;

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display: flex; justify-content: flex-end; gap: 8px;';

      const btnCancel = document.createElement('button');
      btnCancel.type = 'button';
      btnCancel.className = 'view-btn';
      btnCancel.style.cssText = 'padding: 4px 12px; font-size: 0.75rem;';
      btnCancel.textContent = lang === 'en' ? 'Cancel' : 'キャンセル';
      btnCancel.addEventListener('click', () => overlay.remove());

      const btnOk = document.createElement('button');
      btnOk.type = 'button';
      btnOk.className = 'view-btn';
      btnOk.style.cssText = 'padding: 4px 12px; font-size: 0.75rem; background: rgba(239, 68, 68, 0.25); border-color: #ef4444; color: #fecaca; font-weight: bold;';
      btnOk.textContent = lang === 'en' ? 'Reset UI' : 'リセット実行';
      btnOk.addEventListener('click', () => {
        overlay.remove();
        onConfirm();
      });

      btnRow.appendChild(btnCancel);
      btnRow.appendChild(btnOk);
      card.appendChild(textEl);
      card.appendChild(btnRow);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
    }

    const btnResetUiElements = document.getElementById('btn-reset-ui-elements');
    if (btnResetUiElements) {
      btnResetUiElements.addEventListener('click', () => {
        const lang = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en' : 'ja';
        const msg = lang === 'en'
          ? 'Reset all UI elements to defaults?'
          : 'UIエレメントを初期状態に戻しますか？';
        showUiResetConfirmModal(msg, () => {
          window.resetAllUIElements();
          const statusEl = document.getElementById('status-reset-ui-elements');
          if (statusEl) {
            statusEl.textContent = lang === 'en' ? 'UI elements have been reset to defaults.' : 'UIエレメントを初期状態に戻しました。';
            statusEl.style.display = 'block';
            setTimeout(() => { statusEl.style.display = 'none'; }, 3500);
          }
        });
      });
    }

    const btnHeaderUiReset = document.getElementById('btn-header-ui-reset');
    if (btnHeaderUiReset) {
      let uiResetArmed = false;
      let uiResetArmTimer = null;

      const disarmHeaderUiReset = () => {
        uiResetArmed = false;
        if (uiResetArmTimer) {
          clearTimeout(uiResetArmTimer);
          uiResetArmTimer = null;
        }
        const labelEl = document.getElementById('header-ui-reset-label');
        const lang = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en' : 'ja';
        if (labelEl) labelEl.textContent = lang === 'en' ? 'Reset UI' : 'UIリセット';
        btnHeaderUiReset.style.background = 'rgba(239, 68, 68, 0.1)';
        btnHeaderUiReset.style.borderColor = 'rgba(239, 68, 68, 0.45)';
        btnHeaderUiReset.style.color = '#fca5a5';
      };

      btnHeaderUiReset.addEventListener('click', () => {
        const lang = (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en' : 'ja';
        const labelEl = document.getElementById('header-ui-reset-label');

        if (!uiResetArmed) {
          uiResetArmed = true;
          if (labelEl) labelEl.textContent = lang === 'en' ? 'Confirm?' : '再クリックで実行';
          btnHeaderUiReset.style.background = 'rgba(239, 68, 68, 0.35)';
          btnHeaderUiReset.style.borderColor = '#ef4444';
          btnHeaderUiReset.style.color = '#ffffff';
          if (uiResetArmTimer) clearTimeout(uiResetArmTimer);
          uiResetArmTimer = setTimeout(disarmHeaderUiReset, 4000);
          return;
        }

        disarmHeaderUiReset();
        const confirmMsg = lang === 'en'
          ? 'Reset all UI elements to defaults?'
          : 'UIエレメントを初期状態にリセットしますか？';
        showUiResetConfirmModal(confirmMsg, () => {
          if (typeof window.resetAllUIElements === 'function') {
            window.resetAllUIElements();
          }
        });
      });
    }

    if (presetBtns) {
      presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const targetSize = parseInt(btn.dataset.size, 10);
          if (!isNaN(targetSize)) setFontSize(targetSize);
        });
      });
    }

    // Emergency safety keyboard shortcut: Ctrl + 0 or Alt + 0 resets font size to standard 18px
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
        e.preventDefault();
        setFontSize(18);
      }
    });
  }

  // Bind Unified Settings Modal & Tabs
  const modal = document.getElementById('settings-modal');
  const btnOpen = document.getElementById('btn-settings-open');
  const btnClose = document.getElementById('btn-settings-close');
  const btnSave = document.getElementById('btn-settings-save');

  const tabBtnLogs = document.getElementById('tab-btn-logs');
  const tabBtnUI = document.getElementById('tab-btn-ui');
  const tabBtnTTS = document.getElementById('tab-btn-tts');
  const tabBtnAddons = document.getElementById('tab-btn-addons');
  const tabBtnCredits = document.getElementById('tab-btn-credits');

  const tabPaneLogs = document.getElementById('tab-pane-logs');
  const tabPaneUI = document.getElementById('tab-pane-ui');
  const tabPaneTTS = document.getElementById('tab-pane-tts');
  const tabPaneAddons = document.getElementById('tab-pane-addons');
  const tabPaneCredits = document.getElementById('tab-pane-credits');

  function switchTab(tabName) {
    [tabBtnLogs, tabBtnUI, tabBtnTTS, tabBtnAddons, tabBtnCredits].forEach(btn => {
      if (btn) {
        btn.classList.remove('active');
        btn.style.borderBottom = 'none';
      }
    });
    [tabPaneLogs, tabPaneUI, tabPaneTTS, tabPaneAddons, tabPaneCredits].forEach(pane => {
      if (pane) pane.style.display = 'none';
    });

    if (tabName === 'logs') {
      if (tabBtnLogs) {
        tabBtnLogs.classList.add('active');
        tabBtnLogs.style.borderBottom = '2px solid var(--ed-orange)';
      }
      if (tabPaneLogs) tabPaneLogs.style.display = 'flex';
      loadAppSettingsToUI();
    } else if (tabName === 'ui') {
      if (tabBtnUI) {
        tabBtnUI.classList.add('active');
        tabBtnUI.style.borderBottom = '2px solid var(--ed-cyan)';
      }
      if (tabPaneUI) tabPaneUI.style.display = 'flex';
    } else if (tabName === 'tts') {
      if (tabBtnTTS) {
        tabBtnTTS.classList.add('active');
        tabBtnTTS.style.borderBottom = '2px solid var(--ed-cyan)';
      }
      if (tabPaneTTS) tabPaneTTS.style.display = 'flex';
      updateTTSModalFields();
    } else if (tabName === 'addons') {
      if (tabBtnAddons) {
        tabBtnAddons.classList.add('active');
        tabBtnAddons.style.borderBottom = '2px solid #a78bfa';
      }
      if (tabPaneAddons) tabPaneAddons.style.display = 'flex';
      if (typeof loadAddonSettingsToUI === 'function') loadAddonSettingsToUI();
    } else if (tabName === 'credits') {
      if (tabBtnCredits) {
        tabBtnCredits.classList.add('active');
        tabBtnCredits.style.borderBottom = '2px solid var(--ed-green)';
      }
      if (tabPaneCredits) tabPaneCredits.style.display = 'block';
    }
  }

  if (tabBtnLogs) tabBtnLogs.addEventListener('click', () => switchTab('logs'));
  if (tabBtnUI) tabBtnUI.addEventListener('click', () => switchTab('ui'));
  if (tabBtnTTS) tabBtnTTS.addEventListener('click', () => switchTab('tts'));
  if (tabBtnAddons) tabBtnAddons.addEventListener('click', () => switchTab('addons'));
  if (tabBtnCredits) tabBtnCredits.addEventListener('click', () => switchTab('credits'));

  initFontSizeControl();

  // Landmark Display Settings in UI Tab
  function initLandmarkSettingsUI() {
    const currentLmSettings = getLandmarkSettings();
    const cbs = document.querySelectorAll('.landmark-toggle-cb');
    cbs.forEach(cb => {
      const lmKey = cb.getAttribute('data-landmark');
      if (lmKey && currentLmSettings[lmKey] !== undefined) {
        cb.checked = Boolean(currentLmSettings[lmKey]);
      }
      cb.addEventListener('change', () => {
        const updated = getLandmarkSettings();
        updated[lmKey] = cb.checked;
        saveLandmarkSettings(updated);
        // Re-render system cards and details header immediately
        renderSystemList();
        if (state.selectedSystem) {
          updateCurrentSystemDistances(state.selectedSystem);
        }
      });
    });
  }

  // Module Display Settings in UI Tab
  function initModuleSettingsUI() {
    const currentModSettings = getModuleSettings();
    const cbs = document.querySelectorAll('.module-toggle-cb');
    cbs.forEach(cb => {
      const modKey = cb.getAttribute('data-module');
      if (modKey && currentModSettings[modKey] !== undefined) {
        cb.checked = Boolean(currentModSettings[modKey]);
      }
      cb.addEventListener('change', () => {
        const updated = getModuleSettings();
        updated[modKey] = cb.checked;
        saveModuleSettings(updated);
        updateModuleVisibilityUI();
        if (state.selectedSystem && typeof renderSystemHeader === 'function') {
          renderSystemHeader();
        }
        renderSystemList();
        renderCurrentView();
        if (state.selectedBody) {
          renderBodyInspector();
        }
      });
    });
  }

  initModuleSettingsUI();
  updateModuleVisibilityUI();
  initLandmarkSettingsUI();

  // Value Display Unit Settings in UI Tab
  function initValueUnitSettingsUI() {
    const sel = document.getElementById('setting-value-unit');
    if (!sel) return;
    sel.value = getValueUnitMode();
    sel.addEventListener('change', () => {
      setValueUnitMode(sel.value);
      updateHeaderValueDisplay();
    });
  }
  initValueUnitSettingsUI();

  // UI Color Theme Settings in UI Tab
  function initThemeSettingsUI() {
    const themeBtns = document.querySelectorAll('.theme-card-btn');
    const validThemes = ['default', 'elite-amber', 'cyan-explorer'];

    function applyTheme(themeName) {
      if (!validThemes.includes(themeName)) {
        themeName = 'default';
      }
      if (themeName === 'default') {
        document.documentElement.removeAttribute('data-theme');
      } else {
        document.documentElement.setAttribute('data-theme', themeName);
      }
      try {
        localStorage.setItem('ed_theme', themeName);
      } catch (e) {
        console.warn('Could not save ed_theme to localStorage:', e);
      }
      themeBtns.forEach(btn => {
        if (btn.getAttribute('data-theme') === themeName) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
    }

    const savedTheme = localStorage.getItem('ed_theme') || 'default';
    applyTheme(savedTheme);

    themeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const theme = btn.getAttribute('data-theme');
        if (theme) {
          applyTheme(theme);
        }
      });
    });
  }

  initThemeSettingsUI();

  // App Settings (Journal Dir)
  const inputJournalDir = document.getElementById('setting-journal-dir');
  const btnResetJournalDir = document.getElementById('btn-reset-journal-dir');
  const btnModalRescan = document.getElementById('btn-modal-rescan');
  const modalScanStatusText = document.getElementById('modal-scan-status-text');

  let defaultJournalDirCache = '';

  async function loadAppSettingsToUI() {
    try {
      const res = await fetch('/api/app_settings');
      if (res.ok) {
        const data = await res.json();
        defaultJournalDirCache = data.default_journal_dir || '';
        if (inputJournalDir) inputJournalDir.value = data.journal_dir || '';
      }
    } catch (e) {
      console.warn('loadAppSettingsToUI error:', e);
    }
  }

  if (btnResetJournalDir) {
    btnResetJournalDir.addEventListener('click', () => {
      if (defaultJournalDirCache && inputJournalDir) {
        inputJournalDir.value = defaultJournalDirCache;
      }
    });
  }

  // User Data Backup (Export / Import JSON)
  (function initUserDataBackupUI() {
    const btnExport = document.getElementById('btn-export-user-data');
    const btnImport = document.getElementById('btn-import-user-data');
    const fileInput = document.getElementById('input-import-user-data-file');
    const conflictSel = document.getElementById('select-user-data-conflict');
    const statusEl = document.getElementById('user-data-backup-status');

    function setBackupStatus(msg, isError = false) {
      if (!statusEl) return;
      statusEl.style.display = msg ? 'block' : 'none';
      statusEl.style.color = isError ? '#f87171' : 'var(--ed-cyan)';
      statusEl.textContent = msg || '';
    }

    if (btnExport && !btnExport.dataset.bound) {
      btnExport.dataset.bound = '1';
      btnExport.addEventListener('click', async () => {
        btnExport.disabled = true;
        try {
          const res = await fetch('/api/user_data/export');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const payload = await res.json();
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const d = new Date();
          const ts = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
          a.href = url;
          a.download = `ed_memoir_backup_${ts}.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          const bmCount = (payload.bookmarks || []).length;
          const mnCount = (payload.mining_sites || []).length;
          const ntCount = (payload.system_notes || []).length;
          const msg = t('user_data_export_success', { bm: bmCount, mining: mnCount, notes: ntCount })
            || `✅ Exported (${bmCount} bookmarks, ${mnCount} mining sites, ${ntCount} notes)`;
          setBackupStatus(msg, false);
        } catch (err) {
          console.error('User data export failed:', err);
          setBackupStatus(`${t('user_data_export_failed') || '❌ Export failed'}: ${err.message}`, true);
        } finally {
          btnExport.disabled = false;
        }
      });
    }

    if (btnImport && fileInput && !btnImport.dataset.bound) {
      btnImport.dataset.bound = '1';
      btnImport.addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
      });

      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        btnImport.disabled = true;
        setBackupStatus(t('user_data_importing') || '⏳ Importing...', false);
        try {
          const rawText = await file.text();
          const parsedData = JSON.parse(rawText);
          const mode = conflictSel ? conflictSel.value : 'skip';
          const res = await fetch('/api/user_data/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: parsedData, conflict_mode: mode })
          });
          const resJson = await res.json();
          if (!res.ok) {
            throw new Error(resJson.error || `HTTP ${res.status}`);
          }
          const bm = resJson.bookmarks || {};
          const mn = resJson.mining_sites || {};
          const nt = resJson.system_notes || {};
          const msg = t('user_data_import_success', {
            bm_add: bm.added || 0,
            bm_upd: bm.updated || 0,
            mn_add: mn.added || 0,
            mn_upd: mn.updated || 0,
            nt_upd: nt.updated || 0
          }) || `✅ Imported: Bookmarks +${bm.added || 0}/${bm.updated || 0}, Mining +${mn.added || 0}/${mn.updated || 0}`;
          setBackupStatus(msg, false);

          // Refresh UI to reflect newly imported bookmarks/notes
          if (typeof fetchSystems === 'function') {
            await fetchSystems({ suppressAutoSelect: true });
          }
          if (state.selectedSystem && state.selectedSystem.system_address && typeof selectSystem === 'function') {
            await selectSystem(state.selectedSystem.system_address, true, false, false);
          }
        } catch (err) {
          console.error('User data import failed:', err);
          setBackupStatus(`${t('user_data_import_failed') || '❌ Import failed'}: ${err.message}`, true);
        } finally {
          btnImport.disabled = false;
        }
      });
    }
  })();

  const addonToggleList = document.getElementById('addon-toggle-list');
  const addonRestartBanner = document.getElementById('addon-restart-banner');
  const btnAddonRestartNow = document.getElementById('btn-addon-restart-now');

  function showAddonRestartBanner() {
    if (addonRestartBanner) addonRestartBanner.style.display = 'flex';
  }

  async function loadEdsmAutoLookupSetting() {
    const cb = document.getElementById('cb-edsm-auto-lookup');
    if (!cb) return;
    try {
      const res = await fetch('/api/app_settings');
      if (res.ok) cb.checked = !!(await res.json()).edsm_auto_lookup;
    } catch (e) {}
    if (cb.dataset.bound) return;
    cb.dataset.bound = '1';
    cb.addEventListener('change', async () => {
      const wanted = cb.checked;
      try {
        const res = await fetch('/api/app_settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ edsm_auto_lookup: wanted })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (e) {
        cb.checked = !wanted;
      }
    });
  }

  async function loadAddonSettingsToUI() {
    if (!addonToggleList) return;
    loadEdsmAutoLookupSetting();
    addonToggleList.innerHTML = `<div style="color: var(--text-secondary); font-size: 0.8rem;">${(typeof t === 'function' ? t('addons_loading') : null) || '読み込み中...'}</div>`;
    let addons = [];
    try {
      const res = await fetch('/api/addons');
      const json = await res.json();
      addons = json.data ?? [];
      if (state.appMode === 'live') {
        const liveHiddenAddons = new Set(['rarity_scorer', 'export_share']);
        addons = addons.filter((a) => !liveHiddenAddons.has(a?.id));
      }
    } catch (e) {
      addonToggleList.innerHTML = `<div style="color: #f87171; font-size: 0.8rem;">${(typeof t === 'function' ? t('addons_load_failed') : null) || 'アドオン一覧の取得に失敗しました。'}</div>`;
      return;
    }

    if (addons.length === 0) {
      addonToggleList.innerHTML = `<div style="color: var(--text-secondary); font-size: 0.8rem;">${(typeof t === 'function' ? t('addons_none_found') : null) || 'アドオンが見つかりません。'}</div>`;
      return;
    }

    addonToggleList.innerHTML = '';

    async function postToggle(addonId, enabled) {
      const res = await fetch(`/api/addons/${encodeURIComponent(addonId)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
      });
      return res.ok;
    }

    function displayName(addon) {
      return (typeof getAddonDisplayName === 'function' ? getAddonDisplayName(addon) : null) || addon.name;
    }
    function displayDesc(addon) {
      return (typeof getAddonDisplayDescription === 'function' ? getAddonDisplayDescription(addon) : null) || addon.description;
    }

    function buildRow({ title, version, description, checked, errNote, onToggle }) {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 10px; background: rgba(0,0,0,0.2); border: 1px solid var(--border-color); border-radius: 6px; padding: 10px 12px;';

      const info = document.createElement('div');
      info.style.cssText = 'flex: 1; min-width: 0;';
      const versionHtml = version ? ` <span style="color: var(--text-secondary); font-weight: normal; font-size: 0.72rem;">v${escapeHtml(version)}</span>` : '';
      info.innerHTML = `
        <div style="font-weight: bold; color: #fff; font-size: 0.85rem;">${escapeHtml(title)}${versionHtml}</div>
        <div style="color: var(--text-secondary); font-size: 0.75rem; margin-top: 2px;">${escapeHtml(description || '')}</div>
        ${errNote || ''}
      `;

      const label = document.createElement('label');
      label.className = 'switch';
      label.style.flexShrink = '0';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = checked;
      const slider = document.createElement('span');
      slider.className = 'slider';
      label.appendChild(input);
      label.appendChild(slider);

      input.addEventListener('change', async () => {
        const nextEnabled = input.checked;
        input.disabled = true;
        try {
          const ok = await onToggle(nextEnabled);
          if (ok) {
            showAddonRestartBanner();
          } else {
            input.checked = !nextEnabled;
          }
        } catch (e) {
          input.checked = !nextEnabled;
        } finally {
          input.disabled = false;
        }
      });

      row.appendChild(info);
      row.appendChild(label);
      return row;
    }

    // Addons flagged requires_network (EDSM/Spansh: they call external
    // servers) are consolidated into a single Online/Offline switch rather
    // than one toggle per addon, and enabling it asks for confirmation
    // since it means outbound internet access.
    const networkAddons = addons.filter((a) => a.requires_network);
    const standaloneAddons = addons.filter((a) => !a.requires_network);

    if (networkAddons.length > 0) {
      const allEnabled = networkAddons.every((a) => a.enabled);
      const constituentNames = networkAddons.map(displayName).join(' / ');
      addonToggleList.appendChild(buildRow({
        title: (typeof t === 'function' ? t('addon_network_group_name') : null) || '🌐 External Online Access (EDSM / Spansh)',
        description: `${(typeof t === 'function' ? t('addon_network_group_desc') : null) || ''} (${constituentNames})`,
        checked: allEnabled,
        onToggle: async (nextEnabled) => {
          if (nextEnabled) {
            const msg = (typeof t === 'function' ? t('addon_network_confirm') : null)
              || 'Enabling this feature will contact external servers. An internet connection is required. Continue?';
            const confirmed = await showAppConfirm(msg);
            if (!confirmed) return false;
          }
          const results = await Promise.all(networkAddons.map((a) => postToggle(a.id, nextEnabled)));
          return results.every(Boolean);
        }
      }));
    }

    for (const addon of standaloneAddons) {
      const errNote = addon.enabled && !addon.loaded
        ? `<div style="color: #f87171; font-size: 0.7rem; margin-top: 2px;">⚠️ ${(typeof t === 'function' ? t('addon_load_error') : null) || '読み込みエラー'}: ${escapeHtml(addon.error || '')}</div>`
        : '';
      addonToggleList.appendChild(buildRow({
        title: displayName(addon),
        version: addon.version,
        description: displayDesc(addon),
        checked: !!addon.enabled,
        errNote,
        onToggle: (nextEnabled) => postToggle(addon.id, nextEnabled)
      }));
    }
  }

  if (btnAddonRestartNow) {
    btnAddonRestartNow.addEventListener('click', async () => {
      btnAddonRestartNow.disabled = true;
      btnAddonRestartNow.innerText = (typeof t === 'function' ? t('addon_restarting') : null) || '⏳ 再起動中...';
      try {
        await fetch('/api/app/restart', { method: 'POST' });
      } catch (e) {
        // The process may exit before the response completes; that's expected.
      }
    });
  }

  if (btnModalRescan) {
    btnModalRescan.addEventListener('click', async () => {
      // Save directory first if changed
      if (inputJournalDir && inputJournalDir.value.trim()) {
        try {
          await fetch('/api/app_settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ journal_dir: inputJournalDir.value.trim() })
          });
        } catch (e) {}
      }

      // Trigger scan
      await triggerManualRescan();
      if (modalScanStatusText) {
        modalScanStatusText.innerText = (typeof t === 'function' ? t('scan_started') : null) || 'ログスキャンを開始しました...';
      }
    });
  }

  const btnModalForceRescan = document.getElementById('btn-modal-force-rescan');
  if (btnModalForceRescan) {
    btnModalForceRescan.addEventListener('click', async () => {
      const msg = (typeof t === 'function' ? t('confirm_force_rescan') : null)
        || '全てのジャーナルログを最初から読み直しますか？';
      const ok = (typeof showAppConfirm === 'function') ? await showAppConfirm(msg) : window.confirm(msg);
      if (!ok) return;

      if (inputJournalDir && inputJournalDir.value.trim()) {
        try {
          await fetch('/api/app_settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ journal_dir: inputJournalDir.value.trim() })
          });
        } catch (e) {}
      }

      await triggerManualRescan(true);
      if (modalScanStatusText) {
        modalScanStatusText.innerText = (typeof t === 'function' ? t('scan_started') : null) || 'ログスキャンを開始しました...';
      }
    });
  }

  // TTS Controls
  const enabledToggle = document.getElementById('tts-enabled-toggle');
  const highBioToggle = document.getElementById('tts-high-bio-toggle');
  const highBioModeSelect = document.getElementById('tts-high-bio-mode');
  const highBioThresholdSelect = document.getElementById('tts-high-bio-threshold');
  const highBioTextInput = document.getElementById('tts-high-bio-text');
  const btnHighBioTest = document.getElementById('btn-tts-high-bio-test');
  const gggToggle = document.getElementById('tts-ggg-toggle');
  const gggConfirmedToggle = document.getElementById('tts-ggg-confirmed-toggle');
  const gggModeSelect = document.getElementById('tts-ggg-mode');
  const gggConfirmedTextInput = document.getElementById('tts-ggg-confirmed-text');
  const engineSelect = document.getElementById('tts-engine-select');
  const webVoiceSelect = document.getElementById('tts-web-voice-select');
  const voicevoxSpeakerSelect = document.getElementById('tts-voicevox-speaker-select');
  const voicevoxGroup = document.getElementById('tts-voicevox-group');
  const customTextInput = document.getElementById('tts-custom-text');
  const volumeRange = document.getElementById('tts-volume');
  const rateRange = document.getElementById('tts-rate');
  const volVal = document.getElementById('tts-vol-val');
  const rateVal = document.getElementById('tts-rate-val');
  const btnTest = document.getElementById('btn-tts-test');
  const btnGggTest = document.getElementById('btn-tts-ggg-test');
  const btnCloseFooter = document.getElementById('btn-settings-close-footer');

  function updateTTSModalFields() {
    if (enabledToggle) enabledToggle.checked = Boolean(ttsState.enabled);
    if (highBioToggle) highBioToggle.checked = Boolean(ttsState.highBioEnabled);
    if (highBioModeSelect) highBioModeSelect.value = ttsState.highBioMode || 'both';
    if (highBioThresholdSelect) {
      const rawThresh = Number(ttsState.highBioThreshold ?? 8000000);
      const isBonusLegacy = (ttsState.highBioThresholdType === 'bonus') && rawThresh >= 20000000;
      const baseDisplay = isBonusLegacy ? Math.round(rawThresh / 5) : rawThresh;
      highBioThresholdSelect.value = String(baseDisplay);
    }
    const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
    const defaultBioTpl = isEn
      ? '{body}, {bio_count} biological signals detected. Estimated value {value} credits.'
      : '{body}、生体シグナル{bio_count}件。推定額{value}クレジットです。';
    if (highBioTextInput) highBioTextInput.value = ttsState.highBioText || defaultBioTpl;
    if (gggToggle) gggToggle.checked = (ttsState.gggEnabled !== false);
    if (gggConfirmedToggle) gggConfirmedToggle.checked = (ttsState.gggConfirmedEnabled !== false);
    if (gggModeSelect) gggModeSelect.value = ttsState.gggMode || 'both';
    if (gggConfirmedTextInput) gggConfirmedTextInput.value = ttsState.gggConfirmedText || '{body}はグリーンガスジャイアント、目視確認を推奨。種別は、{variant}です。';
    if (engineSelect) engineSelect.value = ttsState.engine;
    if (customTextInput) customTextInput.value = ttsState.customText;
    const voicevoxUrlInput = document.getElementById('tts-voicevox-url');
    if (voicevoxUrlInput) voicevoxUrlInput.value = ttsState.voicevoxUrl || 'http://127.0.0.1:50021';
    if (volumeRange) {
      volumeRange.value = ttsState.volume;
      if (volVal) volVal.innerText = `${Math.round(ttsState.volume * 100)}%`;
    }
    if (rateRange) {
      rateRange.value = ttsState.rate;
      if (rateVal) rateVal.innerText = `${ttsState.rate.toFixed(1)}x`;
    }

    if (ttsState.engine === 'voicevox') {
      if (webVoiceSelect) webVoiceSelect.style.display = 'none';
      if (voicevoxGroup) voicevoxGroup.style.display = 'flex';
      checkVoicevoxConnection();
    } else {
      if (webVoiceSelect) webVoiceSelect.style.display = 'block';
      if (voicevoxGroup) voicevoxGroup.style.display = 'none';
      populateWebVoices();
      updateTtsPolicyView();
    }
  }

  if (btnOpen && modal) {
    btnOpen.addEventListener('click', async () => {
      await loadTTSSettings();
      switchTab('logs');
      modal.style.display = 'flex';
    });
  }

  if (btnClose && modal) {
    btnClose.addEventListener('click', () => {
      // Close without saving unapplied modifications
      modal.style.display = 'none';
    });
  }

  if (btnCloseFooter && modal) {
    btnCloseFooter.addEventListener('click', () => {
      // Close without saving unapplied modifications
      modal.style.display = 'none';
    });
  }

  if (btnSave && modal) {
    btnSave.addEventListener('click', async () => {
      // Save Journal Path
      if (inputJournalDir && inputJournalDir.value.trim()) {
        try {
          await fetch('/api/app_settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ journal_dir: inputJournalDir.value.trim() })
          });
        } catch (e) {}
      }

      // Save TTS only when Apply button is explicitly clicked
      if (enabledToggle) ttsState.enabled = enabledToggle.checked;
      if (highBioToggle) ttsState.highBioEnabled = highBioToggle.checked;
      if (highBioModeSelect) ttsState.highBioMode = highBioModeSelect.value;
      if (highBioThresholdSelect) {
        const parsedVal = parseInt(highBioThresholdSelect.value, 10);
        ttsState.highBioThreshold = Number.isFinite(parsedVal) && parsedVal >= 0 ? parsedVal : 8000000;
        ttsState.highBioThresholdType = 'base';
      }
      if (highBioTextInput) ttsState.highBioText = highBioTextInput.value || '{body}、高額生物反応です。見込額{value}クレジット。';
      if (gggToggle) ttsState.gggEnabled = gggToggle.checked;
      if (gggConfirmedToggle) ttsState.gggConfirmedEnabled = gggConfirmedToggle.checked;
      if (gggModeSelect) ttsState.gggMode = gggModeSelect.value;
      if (gggConfirmedTextInput) ttsState.gggConfirmedText = gggConfirmedTextInput.value || '{body}はグリーンガスジャイアント、目視確認を推奨。種別は、{variant}です。';
      if (engineSelect) ttsState.engine = engineSelect.value;
      if (webVoiceSelect) ttsState.webVoiceURI = webVoiceSelect.value;
      if (voicevoxSpeakerSelect) ttsState.voicevoxSpeakerId = voicevoxSpeakerSelect.value;
      const voicevoxUrlInput = document.getElementById('tts-voicevox-url');
      if (voicevoxUrlInput && voicevoxUrlInput.value.trim()) {
        ttsState.voicevoxUrl = voicevoxUrlInput.value.trim().replace(/\/+$/, '');
      }
      if (customTextInput) ttsState.customText = customTextInput.value || 'First discover.';
      if (volumeRange) ttsState.volume = parseFloat(volumeRange.value) || 1.0;
      if (rateRange) ttsState.rate = parseFloat(rateRange.value) || 1.0;

      await saveTTSSettings();
      updateTTSHeaderIcon();
      const selCloseApply = document.getElementById('setting-live-close-behavior');
      if (selCloseApply) {
        const closeVal = selCloseApply.value === 'tray' ? 'tray' : 'exit';
        try { localStorage.setItem('ed_live_close_behavior', closeVal); } catch (e) {}
        if (typeof sendWindowControl === 'function') {
          sendWindowControl('/api/window/close_behavior', 'set_close_behavior', { behavior: closeVal }, [closeVal]);
        }
      }
      if (state.selectedSystem && typeof renderSystemHeader === 'function') {
        renderSystemHeader();
        if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
      }

      // Feedback on Apply button without closing the modal
      const origText = btnSave.innerText;
      btnSave.innerText = (typeof t === 'function' && t('settings_applied_toast')) || '✅ 設定を適用しました';
      btnSave.style.background = '#22c55e';
      setTimeout(() => {
        btnSave.innerText = origText;
        btnSave.style.background = 'var(--ed-orange)';
      }, 1500);
    });
  }

  // Preset quick buttons for bio text order
  const btnPresetBioSignalsValue = document.getElementById('btn-preset-bio-signals-value');
  const btnPresetBioValueSignals = document.getElementById('btn-preset-bio-value-signals');
  if (btnPresetBioSignalsValue) {
    btnPresetBioSignalsValue.addEventListener('click', () => {
      const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
      const val = isEn
        ? '{body}, {bio_count} biological signals detected. Estimated value {value} credits.'
        : '{body}、生体シグナル{bio_count}件。推定額{value}クレジットです。';
      if (highBioTextInput) highBioTextInput.value = val;
      ttsState.highBioText = val;
      saveTTSSettings();
    });
  }
  if (btnPresetBioValueSignals) {
    btnPresetBioValueSignals.addEventListener('click', () => {
      const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
      const val = isEn
        ? '{body}, estimated value {value} credits. {bio_count} biological signals detected.'
        : '{body}、推定額{value}クレジット。生体シグナル{bio_count}件です。';
      if (highBioTextInput) highBioTextInput.value = val;
      ttsState.highBioText = val;
      saveTTSSettings();
    });
  }

  if (btnHighBioTest) {
    btnHighBioTest.addEventListener('click', () => {
      const mode = (highBioModeSelect ? highBioModeSelect.value : ttsState.highBioMode) || 'both';
      const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
      const defaultSample = isEn
        ? '{body}, {bio_count} biological signals detected. Estimated value {value} credits.'
        : '{body}、生体シグナル{bio_count}件。推定額{value}クレジットです。';
      const sampleText = (highBioTextInput ? highBioTextInput.value : ttsState.highBioText) || defaultSample;
      const testMsg = formatTTSMessage(sampleText, {
        body: 'Planet A 1',
        bio_count: '4',
        signals: '4',
        bio: '4',
        value: '95.1M',
        payout: '95.1M',
        system: (state.selectedSystem ? state.selectedSystem.star_system : null) || 'Praea Euq YZ-Y d100'
      });

      if (mode === 'both' || mode === 'buzzer') {
        playHighBioBuzzer();
      }
      if (mode === 'both' || mode === 'tts') {
        setTimeout(() => {
          if (engineSelect && engineSelect.value === 'voicevox') {
            playVoicevoxSpeech(testMsg);
          } else {
            playWebSpeech(testMsg);
          }
        }, mode === 'both' ? 500 : 0);
      }
    });
  }

  if (btnGggTest) {
    btnGggTest.addEventListener('click', () => {
      const mode = gggModeSelect ? gggModeSelect.value : (ttsState.gggMode || 'both');
      if (mode === 'both' || mode === 'buzzer') {
        playGggChime();
      }
      if (mode === 'both' || mode === 'tts') {
        const isEn = (typeof currentLang !== 'undefined' && currentLang === 'en');
        const defaultSample = isEn
          ? '{body} is a Green Gas Giant, visual confirmation recommended. Type is {variant}.'
          : '{body}はグリーンガスジャイアント、目視確認を推奨。種別は、{variant}です。';
        const rawText = gggConfirmedTextInput ? gggConfirmedTextInput.value : ttsState.gggConfirmedText;
        const variantSample = isEn ? 'Sudarsky Class I Gas Giant' : 'スダルスキー・クラス1 ガスジャイアント';
        const msg = formatTTSMessage(rawText || defaultSample, {
          body: 'Planet A 1',
          variant: variantSample,
          system: (state.selectedSystem ? state.selectedSystem.star_system : null) || 'Praea Euq YZ-Y d100'
        });
        setTimeout(() => {
          if (engineSelect && engineSelect.value === 'voicevox') {
            playVoicevoxSpeech(msg);
          } else {
            playWebSpeech(msg);
          }
        }, mode === 'both' ? 500 : 0);
      }
    });
  }

  if (btnTest) {
    btnTest.addEventListener('click', () => {
      const tempState = {
        enabled: true,
        engine: engineSelect ? engineSelect.value : ttsState.engine,
        webVoiceURI: webVoiceSelect ? webVoiceSelect.value : ttsState.webVoiceURI,
        voicevoxSpeakerId: voicevoxSpeakerSelect ? voicevoxSpeakerSelect.value : ttsState.voicevoxSpeakerId,
        customText: customTextInput ? customTextInput.value : ttsState.customText,
        volume: volumeRange ? parseFloat(volumeRange.value) : ttsState.volume,
        rate: rateRange ? parseFloat(rateRange.value) : ttsState.rate
      };
      
      const textToSpeak = formatTTSMessage(tempState.customText || 'First discover.', {
        system: (state.selectedSystem ? state.selectedSystem.star_system : 'Hypoe Pra DM-U d3-557'),
        bodies: 4
      });

      if (tempState.engine === 'voicevox') {
        playVoicevoxSpeech(textToSpeak, tempState);
      } else {
        if (!('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const uttr = new SpeechSynthesisUtterance(textToSpeak);
        const voices = window.speechSynthesis.getVoices();
        if (tempState.webVoiceURI && voices) {
          const v = voices.find(v => v.voiceURI === tempState.webVoiceURI);
          if (v) uttr.voice = v;
        }
        uttr.volume = tempState.volume;
        uttr.rate = tempState.rate;
        window.speechSynthesis.speak(uttr);
      }
    });
  }

  if (engineSelect) {
    engineSelect.addEventListener('change', () => {
      if (engineSelect.value === 'voicevox') {
        if (webVoiceSelect) webVoiceSelect.style.display = 'none';
        if (voicevoxGroup) voicevoxGroup.style.display = 'flex';
        checkVoicevoxConnection();
      } else {
        if (webVoiceSelect) webVoiceSelect.style.display = 'block';
        if (voicevoxGroup) voicevoxGroup.style.display = 'none';
        populateWebVoices();
      }
      updateTtsPolicyView();
    });
  }

  if (voicevoxSpeakerSelect) {
    voicevoxSpeakerSelect.addEventListener('change', () => {
      updateTtsPolicyView();
    });
  }

  if (volumeRange && volVal) {
    volumeRange.addEventListener('input', () => {
      volVal.innerText = `${Math.round(volumeRange.value * 100)}%`;
    });
  }

  if (rateRange && rateVal) {
    rateRange.addEventListener('input', () => {
      rateVal.innerText = `${parseFloat(rateRange.value).toFixed(1)}x`;
    });
  }
}

function initExportImportModals() {
  // Method 2: Standalone Web Share HTML Export
  function showExportSuccessToast(title, filePath, type = 'html') {
    let toast = document.getElementById('app-export-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'app-export-toast';
      toast.style.position = 'fixed';
      toast.style.bottom = '24px';
      toast.style.right = '24px';
      toast.style.background = 'rgba(10, 16, 26, 0.96)';
      toast.style.border = '1px solid var(--ed-cyan)';
      toast.style.borderRadius = '8px';
      toast.style.padding = '14px 18px';
      toast.style.color = '#fff';
      toast.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.7)';
      toast.style.zIndex = '99999';
      toast.style.maxWidth = '460px';
      toast.style.fontSize = '0.85rem';
      toast.style.lineHeight = '1.5';
      document.body.appendChild(toast);
    }

    if (type === 'snippet') {
      const msg = title || (typeof t === 'function' ? t('toast_snippet_copied') : null) || '📋 配信・SNS向け短評テキストをクリップボードにコピーしました！';
      const closeText = (typeof t === 'function' ? t('btn_toast_close') : null) || '閉じる';
      toast.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 8px; font-weight: bold; color: var(--ed-cyan); font-size: 0.9rem;">
            <span>${escapeHtml(msg)}</span>
          </div>
          <button id="btn-toast-close" class="view-btn" style="padding: 2px 8px; font-size: 0.75rem; cursor: pointer;">
            ${closeText}
          </button>
        </div>
      `;
    } else {
      const defaultDir = (typeof t === 'function' ? t('toast_default_export_dir') : null) || 'exports/ フォルダ';
      const saveLocLabel = (typeof t === 'function' ? t('toast_save_location') : null) || '保存先:';
      const aiFeatureHtml = type === 'png'
        ? ((typeof t === 'function' ? t('toast_ai_feature_png') : null) || '🤖 <b>観測データ内包</b>: ComfyUI方式で観測データを内包。本アプリにドラッグ＆ドロップで星系を展開できます。')
        : ((typeof t === 'function' ? t('toast_ai_feature_html') : null) || '🤖 <b>AI推論対応</b>: 全天体の天体物理・軌道観測JSONが内包されています。各種生成AIに本HTMLをそのまま読み込ませて星系形成史シナリオを推論できます。');
      const openFolderText = (typeof t === 'function' ? t('btn_toast_open_folder') : null) || '📂 保存フォルダーを開く';
      const closeText = (typeof t === 'function' ? t('btn_toast_close') : null) || '閉じる';

      toast.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px; font-weight: bold; color: var(--ed-cyan); font-size: 0.95rem; margin-bottom: 6px;">
          <span>🌐</span> <span>${escapeHtml(title)}</span>
        </div>
        <div style="color: #cbd5e1; font-size: 0.78rem; word-break: break-all; margin-bottom: 8px; background: rgba(0,0,0,0.3); padding: 6px 8px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.08);">
          <b>${saveLocLabel}</b> <code style="color: #38bdf8;">${escapeHtml(filePath || defaultDir)}</code>
        </div>
        <div style="color: #94a3b8; font-size: 0.72rem; margin-bottom: 10px;">
          ${aiFeatureHtml}
        </div>
        <div style="display: flex; gap: 8px; justify-content: flex-end;">
          <button id="btn-toast-open-folder" class="btn-primary" style="padding: 4px 12px; font-size: 0.78rem; background: rgba(0, 210, 255, 0.2); border: 1px solid var(--ed-cyan); color: var(--ed-cyan); cursor: pointer;">
            ${openFolderText}
          </button>
          <button id="btn-toast-close" class="view-btn" style="padding: 4px 10px; font-size: 0.78rem; cursor: pointer;">
            ${closeText}
          </button>
        </div>
      `;
    }

    toast.style.display = 'block';

    document.getElementById('btn-toast-open-folder')?.addEventListener('click', async () => {
      try {
        await fetch('/api/export/open_location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: filePath })
        });
      } catch (e) {}
    });

    document.getElementById('btn-toast-close')?.addEventListener('click', () => {
      toast.style.display = 'none';
    });

    setTimeout(() => {
      if (toast && toast.style.display !== 'none') {
        toast.style.display = 'none';
      }
    }, 12000);
  }

  // CMDR Data Share Warning Modal & Dropdown Toggle
  const btnShareToggle = document.getElementById('btn-share-dropdown-toggle');
  const shareMenu = document.getElementById('share-dropdown-menu');
  const modalShareWarning = document.getElementById('modal-share-warning');
  const btnCloseShareWarn = document.getElementById('btn-close-share-warning');
  const btnCancelShareWarn = document.getElementById('btn-cancel-share-warning');
  const btnConfirmShareWarn = document.getElementById('btn-confirm-share-warning');
  const cbShareWarnDismiss = document.getElementById('cb-share-warning-dismiss');
  const btnResetShareWarn = document.getElementById('btn-reset-share-warning');
  const statusResetShareWarn = document.getElementById('status-reset-share-warning');

  function isShareWarningDismissed() {
    try {
      return localStorage.getItem('ed_share_warning_dismissed') === 'true';
    } catch (e) {
      return false;
    }
  }

  function openShareWarningModal() {
    if (!modalShareWarning) return;
    if (cbShareWarnDismiss) {
      cbShareWarnDismiss.checked = false;
    }
    modalShareWarning.style.display = 'flex';
  }

  function closeShareWarningModal() {
    if (modalShareWarning) {
      modalShareWarning.style.display = 'none';
    }
  }

  if (btnCloseShareWarn) {
    btnCloseShareWarn.addEventListener('click', closeShareWarningModal);
  }
  if (btnCancelShareWarn) {
    btnCancelShareWarn.addEventListener('click', closeShareWarningModal);
  }

  if (btnConfirmShareWarn) {
    btnConfirmShareWarn.addEventListener('click', () => {
      if (cbShareWarnDismiss && cbShareWarnDismiss.checked) {
        try {
          localStorage.setItem('ed_share_warning_dismissed', 'true');
        } catch (e) {}
      }
      closeShareWarningModal();
      if (shareMenu) {
        shareMenu.style.display = 'flex';
      }
    });
  }

  if (modalShareWarning) {
    modalShareWarning.addEventListener('click', (e) => {
      if (e.target === modalShareWarning) {
        closeShareWarningModal();
      }
    });
  }

  // Re-enable warning button in settings
  if (btnResetShareWarn) {
    btnResetShareWarn.addEventListener('click', () => {
      try {
        localStorage.removeItem('ed_share_warning_dismissed');
      } catch (e) {}
      if (statusResetShareWarn) {
        statusResetShareWarn.textContent = t('settings_reset_share_warn_done') || '警告表示を再有効化しました';
        statusResetShareWarn.style.display = 'block';
        setTimeout(() => {
          if (statusResetShareWarn) statusResetShareWarn.style.display = 'none';
        }, 3000);
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.isShareWarningDismissed = isShareWarningDismissed;
    window.openShareWarningModal = openShareWarningModal;
    window.closeShareWarningModal = closeShareWarningModal;
  }

  if (btnShareToggle && shareMenu) {
    btnShareToggle.addEventListener('click', (e) => {
      e.stopPropagation();

      // If warning has not been dismissed with the checkbox, intercept and show warning modal
      if (!isShareWarningDismissed()) {
        shareMenu.style.display = 'none';
        openShareWarningModal();
        return;
      }

      const isOpen = shareMenu.style.display === 'flex';
      shareMenu.style.display = isOpen ? 'none' : 'flex';
    });

    // Close dropdown on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#share-dropdown-container')) {
        shareMenu.style.display = 'none';
      }
    });

    // Close dropdown when any share item is clicked
    shareMenu.querySelectorAll('.share-dropdown-item').forEach(item => {
      item.addEventListener('click', () => {
        shareMenu.style.display = 'none';
      });
    });
  }

  const btnExportHtml = document.getElementById('btn-export-html');
  if (btnExportHtml) {
    btnExportHtml.addEventListener('click', async () => {
      if (!state.selectedSystem || !state.selectedSystem.system_address) return;
      const sysAddr = state.selectedSystem.system_address;
      const sysName = (state.selectedSystem.star_system || 'System').replace(/[^a-zA-Z0-9_-]/g, '_');
      
      const origHtml = btnExportHtml.innerHTML;
      btnExportHtml.innerHTML = `<span>⏳ ${t('exporting') || '生成中...'}</span>`;
      btnExportHtml.disabled = true;

      try {
        const lang = (typeof getAppLang === 'function') ? getAppLang() : (typeof currentLang !== 'undefined' ? currentLang : 'ja');
        const res = await fetch(`/api/export/html/${sysAddr}?lang=${encodeURIComponent(lang)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        
        const exportPath = res.headers.get('X-Export-Path') || '';
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sysName}_share.html`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        // Show toast with location & trigger explorer reveal
        const successMsg = (typeof t === 'function' ? t('toast_export_html_success') : null) || 'Web共有HTMLを出力しました';
        showExportSuccessToast(successMsg, exportPath, 'html');
        if (exportPath) {
          try {
            await fetch('/api/export/open_location', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: exportPath })
            });
          } catch (e) {}
        }
      } catch (err) {
        console.error('Failed to export HTML:', err);
        const failMsg = (typeof t === 'function' ? (t('export_html_failed') || t('export_failed')) : null) || 'HTML出力に失敗しました';
        alert(failMsg);
      } finally {
        btnExportHtml.innerHTML = origHtml;
        btnExportHtml.disabled = false;
      }
    });
  }

  // Method 4: ComfyUI-style Summary PNG Card Export
  const btnExportPng = document.getElementById('btn-export-png');
  if (btnExportPng) {
    btnExportPng.addEventListener('click', async () => {
      if (!state.selectedSystem || !state.selectedSystem.system_address) return;
      const sysAddr = state.selectedSystem.system_address;
      const sysName = (state.selectedSystem.star_system || 'System').replace(/[^a-zA-Z0-9_-]/g, '_');

      const origHtml = btnExportPng.innerHTML;
      btnExportPng.innerHTML = `<span>⏳ ${t('exporting') || '生成中...'}</span>`;
      btnExportPng.disabled = true;

      try {
        const lang = (typeof getAppLang === 'function') ? getAppLang() : (typeof currentLang !== 'undefined' ? currentLang : 'ja');
        const res = await fetch(`/api/export/image/${sysAddr}?lang=${encodeURIComponent(lang)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const exportPath = res.headers.get('X-Export-Path') || '';
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sysName}_summary.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        // Show toast with location & trigger explorer reveal
        const successMsg = (typeof t === 'function' ? t('toast_export_png_success') : null) || 'サマリー画像を出力しました';
        showExportSuccessToast(successMsg, exportPath, 'png');
        if (exportPath) {
          try {
            await fetch('/api/export/open_location', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: exportPath })
            });
          } catch (e) {}
        }
      } catch (err) {
        console.error('Failed to export PNG card:', err);
        const failMsg = (typeof t === 'function' ? (t('export_png_failed') || t('export_failed')) : null) || 'サマリー画像の出力に失敗しました';
        alert(failMsg);
      } finally {
        btnExportPng.innerHTML = origHtml;
        btnExportPng.disabled = false;
      }
    });
  }

  // Method 3: Compact SNS / Twitch Stream Snippet Copy
  const btnCopySnsSnippet = document.getElementById('btn-copy-sns-snippet');
  if (btnCopySnsSnippet) {
    btnCopySnsSnippet.addEventListener('click', async () => {
      if (!state.selectedSystem || !state.selectedSystem.system_address) return;
      const sysAddr = state.selectedSystem.system_address;
      const origHtml = btnCopySnsSnippet.innerHTML;
      btnCopySnsSnippet.innerHTML = `<span>⏳ ...</span>`;
      btnCopySnsSnippet.disabled = true;

      try {
        const lang = (typeof getAppLang === 'function') ? getAppLang() : (typeof currentLang !== 'undefined' ? currentLang : 'ja');
        const res = await fetch(`/api/export/snippet/${sysAddr}?lang=${encodeURIComponent(lang)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const snippetText = data.snippet || '';

        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(snippetText);
        } else {
          const ta = document.createElement('textarea');
          ta.value = snippetText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }

        btnCopySnsSnippet.innerHTML = `<span>✅ ${t('copied_name') || 'コピー完了!'}</span>`;
        if (typeof showExportSuccessToast === 'function') {
          const copyMsg = (typeof t === 'function' ? t('toast_snippet_copied') : null) || '📋 配信・SNS向け短評テキストをクリップボードにコピーしました！';
          showExportSuccessToast(copyMsg, '', 'snippet');
        }
        setTimeout(() => {
          btnCopySnsSnippet.innerHTML = origHtml;
          btnCopySnsSnippet.disabled = false;
        }, 2000);
      } catch (err) {
        console.error('Failed to copy SNS snippet:', err);
        const failMsg = (typeof t === 'function' ? t('snippet_copy_failed') : null) || '短評テキストの取得に失敗しました';
        alert(failMsg);
        btnCopySnsSnippet.innerHTML = origHtml;
        btnCopySnsSnippet.disabled = false;
      }
    });
  }

  // Method 1: Locked Package Export (.edsys)
  const modalExportLocked = document.getElementById('modal-export-locked');
  const btnExportPkg = document.getElementById('btn-export-pkg');
  const btnCloseExportModal = document.getElementById('btn-close-export-modal');
  const btnCancelExport = document.getElementById('btn-cancel-export');
  const btnSubmitExportPkg = document.getElementById('btn-submit-export-pkg');
  const cbExportConsent = document.getElementById('cb-export-consent');
  const exportTargetSysName = document.getElementById('export-target-system-name');
  const exportCmdrName = document.getElementById('export-cmdr-name');
  const exportNotes = document.getElementById('export-notes');

  function openExportLockedModal() {
    if (!state.selectedSystem) return;
    if (exportTargetSysName) exportTargetSysName.innerText = state.selectedSystem.star_system || '--';
    if (cbExportConsent) cbExportConsent.checked = false;
    if (btnSubmitExportPkg) {
      btnSubmitExportPkg.disabled = true;
      btnSubmitExportPkg.style.opacity = '0.5';
      btnSubmitExportPkg.style.cursor = 'not-allowed';
    }
    if (modalExportLocked) modalExportLocked.style.display = 'flex';
  }

  function closeExportLockedModal() {
    if (modalExportLocked) modalExportLocked.style.display = 'none';
  }

  if (btnExportPkg) {
    btnExportPkg.addEventListener('click', openExportLockedModal);
  }
  if (btnCloseExportModal) {
    btnCloseExportModal.addEventListener('click', closeExportLockedModal);
  }
  if (btnCancelExport) {
    btnCancelExport.addEventListener('click', closeExportLockedModal);
  }

  if (cbExportConsent && btnSubmitExportPkg) {
    cbExportConsent.addEventListener('change', () => {
      btnSubmitExportPkg.disabled = !cbExportConsent.checked;
      btnSubmitExportPkg.style.opacity = cbExportConsent.checked ? '1' : '0.5';
      btnSubmitExportPkg.style.cursor = cbExportConsent.checked ? 'pointer' : 'not-allowed';
    });
  }

  if (btnSubmitExportPkg) {
    btnSubmitExportPkg.addEventListener('click', async () => {
      if (!cbExportConsent.checked || !state.selectedSystem) return;
      const sysAddr = state.selectedSystem.system_address;
      const sysName = (state.selectedSystem.star_system || 'System').replace(/[^a-zA-Z0-9_-]/g, '_');
      
      const origHtml = btnSubmitExportPkg.innerHTML;
      btnSubmitExportPkg.innerHTML = `<span>⏳ ${t('exporting') || '作成中...'}</span>`;
      btnSubmitExportPkg.disabled = true;

      const cbExportOpenFolder = document.getElementById('cb-export-open-folder');
      const shouldReveal = cbExportOpenFolder ? cbExportOpenFolder.checked : true;

      try {
        const payload = {
          system_addresses: [sysAddr],
          cmdr_name: exportCmdrName ? exportCmdrName.value.trim() : '',
          notes: exportNotes ? exportNotes.value.trim() : '',
          consent_token: true,
          reveal: shouldReveal
        };

        const res = await fetch('/api/export/package/save-local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || errData.detail || `HTTP ${res.status}`);
        }

        const data = await res.json();
        const savedPath = data.saved_path;

        closeExportLockedModal();

        // Show Export Success Modal with path & reveal button
        const modalExportSuccess = document.getElementById('modal-export-success');
        const exportSavedPathDisplay = document.getElementById('export-saved-path-display');
        const btnRevealFolder = document.getElementById('btn-reveal-exported-folder');

        if (exportSavedPathDisplay) {
          exportSavedPathDisplay.innerText = savedPath || `${sysName}.edsys`;
        }
        if (btnRevealFolder) {
          btnRevealFolder.onclick = async () => {
            try {
              await fetch('/api/system/reveal-file', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ file_path: savedPath })
              });
            } catch (err) {
              console.error('Failed to reveal file:', err);
            }
          };
        }
        // Only show Export Success Modal if NOT auto-revealing in explorer
        if (!shouldReveal && modalExportSuccess) {
          modalExportSuccess.style.display = 'flex';
        }

        // Mark current system as shared in UI
        if (state.selectedSystem) {
          state.selectedSystem.is_shared = 1;
          if (state.currentSystemData && state.currentSystemData.system) {
            state.currentSystemData.system.is_shared = 1;
          }
          const listSys = state.systems.find(s => s.system_address === sysAddr);
          if (listSys) listSys.is_shared = 1;
          renderSystemHeader();
          renderSystemList();
        }
      } catch (err) {
        console.error('Failed to export package:', err);
        alert(err.message || 'パッケージ書き出しに失敗しました');
      } finally {
        btnSubmitExportPkg.innerHTML = origHtml;
        btnSubmitExportPkg.disabled = false;
      }
    });
  }

  // Export Success Modal Close Buttons
  const modalExportSuccess = document.getElementById('modal-export-success');
  const btnCloseExportSuccess = document.getElementById('btn-close-export-success');
  const btnOkExportSuccess = document.getElementById('btn-ok-export-success');
  if (btnCloseExportSuccess) {
    btnCloseExportSuccess.addEventListener('click', () => {
      if (modalExportSuccess) modalExportSuccess.style.display = 'none';
    });
  }
  if (btnOkExportSuccess) {
    btnOkExportSuccess.addEventListener('click', () => {
      if (modalExportSuccess) modalExportSuccess.style.display = 'none';
    });
  }

  // Import Package Modal (.edsys)
  const modalImportPkg = document.getElementById('modal-import-pkg');
  const btnImportOpen = document.getElementById('btn-import-open');
  const btnCloseImportModal = document.getElementById('btn-close-import-modal');
  const btnCancelImport = document.getElementById('btn-cancel-import');
  const importDropZone = document.getElementById('import-drop-zone');
  const importFileInput = document.getElementById('import-file-input');
  const importPreviewSection = document.getElementById('import-preview-section');
  const importSigBadge = document.getElementById('import-signature-badge');
  const importCmdrName = document.getElementById('import-cmdr-name');
  const importExportDate = document.getElementById('import-export-date');
  const importSysCount = document.getElementById('import-sys-count');
  const importBodyCount = document.getElementById('import-body-count');
  const importNotesText = document.getElementById('import-notes-text');
  const importSystemsList = document.getElementById('import-systems-list');
  const cbImportConsent = document.getElementById('cb-import-consent');
  const btnExecuteImport = document.getElementById('btn-execute-import-pkg');

  let pendingImportPackage = null;

  function resetImportModal() {
    pendingImportPackage = null;
    if (importFileInput) importFileInput.value = '';
    if (importPreviewSection) importPreviewSection.style.display = 'none';
    if (cbImportConsent) cbImportConsent.checked = false;
    if (btnExecuteImport) {
      btnExecuteImport.disabled = true;
      btnExecuteImport.style.opacity = '0.5';
      btnExecuteImport.style.cursor = 'not-allowed';
    }
  }

  function openImportModal() {
    resetImportModal();
    if (modalImportPkg) modalImportPkg.style.display = 'flex';
  }

  function closeImportModal() {
    if (modalImportPkg) modalImportPkg.style.display = 'none';
    resetImportModal();
  }

  if (btnImportOpen) {
    btnImportOpen.addEventListener('click', openImportModal);
  }
  if (btnCloseImportModal) {
    btnCloseImportModal.addEventListener('click', closeImportModal);
  }
  if (btnCancelImport) {
    btnCancelImport.addEventListener('click', closeImportModal);
  }

  if (importDropZone && importFileInput) {
    importDropZone.addEventListener('click', () => importFileInput.click());
    
    importDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      importDropZone.style.borderColor = 'var(--ed-cyan)';
      importDropZone.style.background = 'rgba(0, 210, 255, 0.1)';
    });

    importDropZone.addEventListener('dragleave', () => {
      importDropZone.style.borderColor = 'rgba(167, 139, 250, 0.4)';
      importDropZone.style.background = 'rgba(167, 139, 250, 0.05)';
    });

    importDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      importDropZone.style.borderColor = 'rgba(167, 139, 250, 0.4)';
      importDropZone.style.background = 'rgba(167, 139, 250, 0.05)';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleImportFile(e.dataTransfer.files[0]);
      }
    });

    importFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        handleImportFile(e.target.files[0]);
      }
    });
  }

  async function handleImportFile(file) {
    try {
      let preview;
      let pkg;

      const isPng = file.name.toLowerCase().endsWith('.png') || file.type === 'image/png';
      if (isPng) {
        // Upload PNG to /api/import/png to extract embedded package
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/import/png', {
          method: 'POST',
          body: formData
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.error || `HTTP ${res.status}`);
        }

        preview = await res.json();
        pkg = preview.package;
      } else {
        const text = await file.text();
        try {
          pkg = JSON.parse(text);
        } catch (pe) {
          throw new Error(t('import_invalid_format') || 'ファイルの形式が不正です (.edsys, .json または サマリーPNG を指定してください)');
        }

        // Call preview API
        const res = await fetch('/api/import/package/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pkg)
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.error || `HTTP ${res.status}`);
        }

        preview = await res.json();
      }

      pendingImportPackage = pkg;

      // Populate preview UI
      if (importCmdrName) importCmdrName.innerText = preview.cmdr_name || preview.created_by || '--';
      if (importExportDate) importExportDate.innerText = (preview.exported_at || preview.export_date || '').substring(0, 19).replace('T', ' ') || '--';
      if (importSysCount) importSysCount.innerText = preview.system_count != null ? preview.system_count : '--';
      if (importBodyCount) importBodyCount.innerText = preview.total_bodies != null ? preview.total_bodies : '--';
      if (importNotesText) importNotesText.innerText = preview.notes || '(なし)';

      if (importSigBadge) {
        if (preview.is_valid || preview.signature_valid) {
          importSigBadge.style.background = 'rgba(16, 185, 129, 0.15)';
          importSigBadge.style.color = '#6ee7b7';
          importSigBadge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
          importSigBadge.innerHTML = `<span>✓</span> <span>${t('import_sig_ok') || '電子署名確認済み (改ざんなし)'}</span>`;
        } else {
          importSigBadge.style.background = 'rgba(239, 68, 68, 0.15)';
          importSigBadge.style.color = '#f87171';
          importSigBadge.style.border = '1px solid rgba(239, 68, 68, 0.4)';
          importSigBadge.innerHTML = `<span>⚠️</span> <span>${t('import_sig_warn') || '電子署名不一致 / 未検証 (外部データ)'}</span>`;
        }
      }

      if (importSystemsList) {
        importSystemsList.innerHTML = (preview.systems || []).map(s => `
          <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.05);">
            <span style="font-weight: bold; color: var(--ed-orange);">${escapeHtml(s.star_system || 'System ' + s.system_address)}</span>
            <span style="color: var(--text-secondary);">${s.body_count || 0} 天体</span>
          </div>
        `).join('');
      }

      if (importPreviewSection) importPreviewSection.style.display = 'block';
    } catch (err) {
      console.error('Import preview failed:', err);
      alert(err.message || 'パッケージの読み込みに失敗しました');
    }
  }

  // Global Drag and Drop onto Window
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      const fn = file.name.toLowerCase();
      if (fn.endsWith('.png') || fn.endsWith('.edsys') || fn.endsWith('.json')) {
        openImportModal();
        handleImportFile(file);
      }
    }
  });

  if (cbImportConsent && btnExecuteImport) {
    cbImportConsent.addEventListener('change', () => {
      const ready = cbImportConsent.checked && pendingImportPackage !== null;
      btnExecuteImport.disabled = !ready;
      btnExecuteImport.style.opacity = ready ? '1' : '0.5';
      btnExecuteImport.style.cursor = ready ? 'pointer' : 'not-allowed';
    });
  }

  if (btnExecuteImport) {
    btnExecuteImport.addEventListener('click', async () => {
      if (!cbImportConsent.checked || !pendingImportPackage) return;

      const origHtml = btnExecuteImport.innerHTML;
      btnExecuteImport.innerHTML = `<span>⏳ ${t('importing') || '取り込み中...'}</span>`;
      btnExecuteImport.disabled = true;

      try {
        const res = await fetch('/api/import/package/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            package: pendingImportPackage,
            consent_token: true
          })
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.error || `HTTP ${res.status}`);
        }

        const resData = await res.json();
        closeImportModal();
        alert(`${resData.imported_systems} ${t('import_success')} (${resData.imported_bodies} 天体)`);

        // Refresh system list and select the first imported system
        await fetchSystems();
        if (pendingImportPackage.systems && pendingImportPackage.systems.length > 0) {
          const firstAddr = pendingImportPackage.systems[0].system_address;
          if (firstAddr) {
            selectSystem(firstAddr);
          }
        }
      } catch (err) {
        console.error('Import execution failed:', err);
        alert(err.message || 'パッケージの取り込みに失敗しました');
      } finally {
        btnExecuteImport.innerHTML = origHtml;
        btnExecuteImport.disabled = false;
      }
    });
  }
}

// Rhino Surface Mining Sites Modal & Management is defined in mining_view.js

// Window / Global Export
if (typeof window !== 'undefined') {
  window.selectSystem = selectSystem;
  window.fetchSystems = fetchSystems;
  window.getValueUnitMode = getValueUnitMode;
  window.setValueUnitMode = setValueUnitMode;
  window.cycleValueUnitMode = cycleValueUnitMode;
  window.updateHeaderValueDisplay = updateHeaderValueDisplay;
  window.saveCurrentSysmapScroll = saveCurrentSysmapScroll;
  window.fetchGlobalStats = fetchGlobalStats;
  window.renderCurrentView = renderCurrentView;
  window.getSortedBodies = getSortedBodies;
  window.renderHierarchyTree = renderHierarchyTree;
  window.renderFlatBodiesList = renderFlatBodiesList;
  window.renderBioOnlyView = renderBioOnlyView;
  window.renderVisitsTimeline = renderVisitsTimeline;
  window.renderPhysicsReport = renderPhysicsReport;
  window.scheduleLiveSystemRefresh = scheduleLiveSystemRefresh;
  window.handleLiveJournalEvent = handleLiveJournalEvent;
  window.updateModuleVisibilityUI = updateModuleVisibilityUI;
  window.updateTtsPolicyView = updateTtsPolicyView;
  window.renderActiveRegionFilterBanner = renderActiveRegionFilterBanner;
  window.toggleLiveSync = toggleLiveSync;
  window.switchCenterPaneView = switchCenterPaneView;
  window.initCenterPaneTabShortcuts = initCenterPaneTabShortcuts;
  window.updateViewButtons = updateViewButtons;
}


function renderActiveRegionFilterBanner() {
  const bar = document.getElementById('active-region-sector-bar');
  if (!bar) return;
  const rf = state.regionFilter;
  if (!rf || !rf.region_id) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  const secLabel = rf.sector_named_only
    ? (t('region_named_catalog_sector') || '固有名称・星表星系')
    : (rf.sector || '');
  const textParts = [rf.region_name_primary || `#${rf.region_id}`];
  if (secLabel) textParts.push(secLabel);

  bar.style.display = 'flex';
  bar.innerHTML = '';
  const lbl = document.createElement('span');
  lbl.className = 'active-region-sector-text';
  lbl.textContent = `🧭 ${textParts.join(' › ')}`;
  bar.appendChild(lbl);

  const clr = document.createElement('button');
  clr.type = 'button';
  clr.className = 'btn-page';
  clr.style.cssText = 'padding: 1px 6px; font-size: 0.68rem;';
  clr.textContent = '×';
  clr.title = t('filter_clear') || 'クリア';
  clr.addEventListener('click', () => {
    state.regionFilter = null;
    state.page = 1;
    renderActiveRegionFilterBanner();
    fetchSystems({ autoSelectTop: true });
  });
  bar.appendChild(clr);
}


function initGalacticExtremes() {
  const modal = document.getElementById('modal-galactic-extremes');
  const btnHeaderOpen = document.getElementById('btn-open-extremes');
  const btnLeftOpen = document.getElementById('btn-pane-extremes');
  const btnClose = document.getElementById('btn-close-galactic-extremes');
  const btnDismiss = document.getElementById('btn-dismiss-galactic-extremes');
  const container = document.getElementById('extremes-container');

  if (!modal) return;

  function closeModal() {
    modal.style.display = 'none';
  }

  async function openModal() {
    modal.style.display = 'flex';
    if (!container) return;
    container.innerHTML = `<div style="text-align: center; color: #94a3b8; padding: 24px; grid-column: 1 / -1;">${(typeof t === 'function' ? t('loading') : null) || '読み込み中...'}</div>`;

    try {
      const res = await fetch('/api/cmdr/galactic_extremes');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const ext = data.extremes || {};

      const directions = [
        { key: 'north', icon: '⬆️', title: (typeof t === 'function' ? t('extreme_north') : null) || '銀盤北端 (+Z)', desc: (typeof t === 'function' ? t('extreme_north_desc') : null) || 'Beagle Point / コア方面', border: 'rgba(56, 189, 248, 0.4)' },
        { key: 'south', icon: '⬇️', title: (typeof t === 'function' ? t('extreme_south') : null) || '銀盤南端 (-Z)', desc: (typeof t === 'function' ? t('extreme_south_desc') : null) || 'Sol南側 / 銀盤外縁', border: 'rgba(251, 146, 60, 0.4)' },
        { key: 'east', icon: '➡️', title: (typeof t === 'function' ? t('extreme_east') : null) || '銀盤東端 (+X)', desc: (typeof t === 'function' ? t('extreme_east_desc') : null) || '銀盤東端方面', border: 'rgba(74, 222, 128, 0.4)' },
        { key: 'west', icon: '⬅️', title: (typeof t === 'function' ? t('extreme_west') : null) || '銀盤西端 (-X)', desc: (typeof t === 'function' ? t('extreme_west_desc') : null) || '銀盤西端方面', border: 'rgba(192, 132, 252, 0.4)' },
        { key: 'zenith', icon: '🌌', title: (typeof t === 'function' ? t('extreme_zenith') : null) || '銀盤天頂 (+Y)', desc: (typeof t === 'function' ? t('extreme_zenith_desc') : null) || '銀盤上端（天頂）', border: 'rgba(234, 179, 8, 0.4)' },
        { key: 'nadir', icon: '⚓', title: (typeof t === 'function' ? t('extreme_nadir') : null) || '銀盤天底 (-Y)', desc: (typeof t === 'function' ? t('extreme_nadir_desc') : null) || '銀盤下端（天底）', border: 'rgba(244, 114, 182, 0.4)' },
        { key: 'farthest', icon: '🎯', title: (typeof t === 'function' ? t('extreme_farthest') : null) || 'Sol最遠到達点', desc: (typeof t === 'function' ? t('extreme_farthest_desc') : null) || 'Sol直線最遠到達距離', border: 'rgba(255, 113, 0, 0.5)' }
      ];

      let html = '';
      directions.forEach(d => {
        const item = ext[d.key];
        if (item) {
          const rawSysName = item.star_system || 'Unknown';
          const sysName = escapeHtml(rawSysName);
          const tipSysAttr = escapeHtml((typeof t === 'function' && t('tip_show_extreme_system', { sys: rawSysName })) || (rawSysName + ' を表示'));
          const distSol = Number(item.distance_sol).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
          const dateStr = item.last_visited ? item.last_visited.replace('T', ' ').substring(0, 16) : '--';
          const vCnt = item.visit_count || 1;
          const visitText = (typeof t === 'function' ? t('extreme_visits_fmt', { count: vCnt }) : null) || `${vCnt}回`;
          const solDistLabel = (typeof t === 'function' ? t('extreme_sol_dist') : null) || 'Sol 距離:';
          const lastVisitedLabel = (typeof t === 'function' ? t('extreme_last_visited') : null) || '最終訪問:';
          html += `
            <div class="extreme-card" style="background: rgba(15, 23, 42, 0.7); border: 1px solid ${d.border}; border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; cursor: pointer; transition: all 0.2s ease; position: relative;" data-sys-addr="${item.system_address}" title="${tipSysAttr}">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span style="font-weight: bold; font-size: 0.8rem; color: #fff; display: flex; align-items: center; gap: 5px;">
                  <span>${d.icon}</span> ${d.title}
                </span>
                <span style="font-size: 0.68rem; color: #94a3b8;">${d.desc}</span>
              </div>
              <div style="font-size: 0.95rem; font-weight: bold; color: var(--ed-orange); word-break: break-all; margin-top: 2px;">
                ${sysName}
              </div>
              <div style="display: flex; flex-direction: column; gap: 2px; font-size: 0.73rem; color: #cbd5e1; background: rgba(0,0,0,0.25); padding: 5px 8px; border-radius: 4px;">
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #94a3b8;">X / Y / Z:</span>
                  <span style="font-family: monospace;">${item.x} / ${item.y} / ${item.z}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #94a3b8;">${solDistLabel}</span>
                  <span style="color: var(--ed-cyan); font-weight: bold;">${distSol} ly</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #94a3b8;">${lastVisitedLabel}</span>
                  <span>${dateStr} (${visitText})</span>
                </div>
              </div>
              <button type="button" class="btn-page" style="margin-top: 4px; padding: 2px 8px; font-size: 0.7rem; align-self: flex-end; color: #38bdf8; border-color: rgba(56, 189, 248, 0.4);">
                🔍 ${(typeof t === 'function' ? t('extreme_btn_view') : null) || '星系を表示'}
              </button>
            </div>
          `;
        } else {
          html += `
            <div style="background: rgba(15, 23, 42, 0.4); border: 1px dashed rgba(255,255,255,0.15); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span style="font-weight: bold; font-size: 0.8rem; color: #94a3b8;"><span>${d.icon}</span> ${d.title}</span>
                <span style="font-size: 0.68rem; color: #64748b;">${d.desc}</span>
              </div>
              <div style="font-size: 0.78rem; color: #64748b; font-style: italic; margin-top: 6px;">
                ${(typeof t === 'function' ? t('extreme_no_record') : null) || '記録なし'}
              </div>
            </div>
          `;
        }
      });
      container.innerHTML = html;

      // Add click listener to cards
      container.querySelectorAll('.extreme-card').forEach(card => {
        card.addEventListener('mouseenter', () => {
          card.style.borderColor = 'var(--ed-orange)';
          card.style.background = 'rgba(255, 113, 0, 0.1)';
        });
        card.addEventListener('mouseleave', () => {
          const origBorder = directions.find(d => card.innerHTML.includes(d.title))?.border || 'rgba(255,255,255,0.2)';
          card.style.borderColor = origBorder;
          card.style.background = 'rgba(15, 23, 42, 0.7)';
        });
        card.addEventListener('click', () => {
          const addr = parseInt(card.dataset.sysAddr, 10);
          if (addr && typeof selectSystem === 'function') {
            closeModal();
            selectSystem(addr);
          }
        });
      });

    } catch (err) {
      console.error('Failed to fetch galactic extremes:', err);
      container.innerHTML = `<div style="text-align: center; color: #ef4444; padding: 20px; grid-column: 1 / -1;">取得エラー: ${escapeHtml(err.message)}</div>`;
    }
  }

  btnHeaderOpen?.addEventListener('click', openModal);
  btnLeftOpen?.addEventListener('click', openModal);
  btnClose?.addEventListener('click', closeModal);
  btnDismiss?.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
}

let liveWindowFitTimer = null;
let liveExpandedWindowHeight = 680;
let lastLiveRequestedHeight = null;
let liveOverlayShrinkTimer = null;
const LIVE_OVERLAY_SHRINK_DELAY_MS = 450;

function isAnyModalOpenForLiveFit() {
  const overlays = document.querySelectorAll('.modal-overlay, .modal');
  for (const el of overlays) {
    const cs = window.getComputedStyle(el);
    if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetHeight > 0) {
      return true;
    }
  }
  return false;
}

function syncLiveWindowHeight() {
  if (state.appMode !== 'live') return;
  const api = window.pywebview && window.pywebview.api;
  if (!api || typeof api.set_window_height !== 'function') return;

  const panes = (typeof window.getSidePanesCollapsed === 'function')
    ? window.getSidePanesCollapsed()
    : { left: true, right: true };
  const viewClosed = !state.currentView;
  const modalOpen = isAnyModalOpenForLiveFit();
  const overlayActive = document.body.classList.contains('live-overlay-active');
  const panesClosed = panes.left && panes.right;

  if (overlayActive) {
    fitLiveOverlayHeight(api, modalOpen);
    return;
  }

  if (viewClosed && panesClosed && !modalOpen) {
    if (window.outerHeight && window.outerHeight >= 440) {
      liveExpandedWindowHeight = window.outerHeight;
    }
    // The window must end where the lowest visible block ends. The title bar and
    // borders are added by the Python side.
    let contentH = 0;
    [
      document.getElementById('center-header-collapsible'),
      document.querySelector('.map-view-controls')
    ].forEach((el) => {
      if (el && el.offsetHeight > 0) {
        contentH = Math.max(contentH, el.getBoundingClientRect().bottom);
      }
    });
    if (contentH <= 0) return;
    // Addon panels sit below the main area, when an addon shows any
    contentH += document.getElementById('addon-panels')?.offsetHeight || 0;

    const targetH = Math.max(120, Math.ceil(contentH));
    lastLiveRequestedHeight = null;
    if (Math.abs(window.innerHeight - targetH) > 1 && typeof api.set_client_height === 'function') {
      api.set_client_height(targetH, window.devicePixelRatio || 1);
    }
  } else {
    const targetExpanded = Math.max(560, liveExpandedWindowHeight || 680);
    if (window.outerHeight && window.outerHeight < 480) {
      if (lastLiveRequestedHeight === null || Math.abs(lastLiveRequestedHeight - targetExpanded) > 12) {
        lastLiveRequestedHeight = targetExpanded;
        api.set_window_height(targetExpanded);
      }
    }
  }
}

// Height the overlay needs for what it shows. The view area is measured by its
// children, not by its own box, so that it can also shrink.
function liveOverlayContentHeight() {
  let contentH = 0;
  const header = document.getElementById('center-header-collapsible');
  if (header && header.offsetHeight > 0) contentH = header.getBoundingClientRect().bottom;
  const view = document.getElementById('map-content');
  if (state.currentView && view && view.offsetHeight > 0) {
    const top = view.getBoundingClientRect().top;
    let inner = 0;
    Array.from(view.children).forEach((child) => {
      const box = child.getBoundingClientRect();
      if (box.height <= 0) return;
      const margin = parseFloat(window.getComputedStyle(child).marginBottom) || 0;
      inner = Math.max(inner, box.bottom + margin - top + view.scrollTop);
    });
    if (inner > 0) {
      const padding = parseFloat(window.getComputedStyle(view).paddingBottom) || 0;
      contentH = Math.max(contentH, top + inner + padding);
    }
  }
  if (contentH <= 0) return 0;
  return Math.ceil(contentH + (document.getElementById('addon-panels')?.offsetHeight || 0));
}

// Asks for the content height; the Python side keeps it within the frame the
// overlay started with. Growing is immediate, shrinking waits for things to settle.
function fitLiveOverlayHeight(api, modalOpen, settled = false) {
  if (typeof api.set_client_height !== 'function') return;
  const contentH = modalOpen ? window.screen.height : liveOverlayContentHeight();
  if (contentH <= 0) return;
  const targetH = Math.max(60, contentH);
  clearTimeout(liveOverlayShrinkTimer);
  liveOverlayShrinkTimer = null;
  if (Math.abs(window.innerHeight - targetH) <= 1) return;
  if (targetH < window.innerHeight && !settled) {
    liveOverlayShrinkTimer = setTimeout(() => {
      liveOverlayShrinkTimer = null;
      if (document.body.classList.contains('live-overlay-active')) {
        fitLiveOverlayHeight(api, isAnyModalOpenForLiveFit(), true);
      }
    }, LIVE_OVERLAY_SHRINK_DELAY_MS);
    return;
  }
  api.set_client_height(targetH, window.devicePixelRatio || 1);
}

function scheduleLiveWindowFit(delayMs = 80) {
  if (state.appMode !== 'live') return;
  if (liveWindowFitTimer) clearTimeout(liveWindowFitTimer);
  liveWindowFitTimer = setTimeout(() => {
    liveWindowFitTimer = null;
    syncLiveWindowHeight();
  }, delayMs);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pywebviewready', () => {
    // Refit when the header grows or shrinks (payouts arriving, lines wrapping)
    const headerBox = document.getElementById('center-header-collapsible');
    if (headerBox && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => scheduleLiveWindowFit(80)).observe(headerBox);
    }
    // The overlay also follows content that arrives later (view rows, async views,
    // addon panels). It only reacts when the measured height has changed.
    let polledHeight = 0;
    setInterval(() => {
      if (!document.body.classList.contains('live-overlay-active')) {
        polledHeight = 0;
        return;
      }
      const height = liveOverlayContentHeight();
      if (height !== polledHeight) {
        polledHeight = height;
        scheduleLiveWindowFit(80);
      }
    }, 500);
    // Entering the overlay removes the window frame: fit again once that happened
    window.addEventListener('resize', () => {
      if (document.body.classList.contains('live-overlay-active')) scheduleLiveWindowFit(120);
    });
    scheduleLiveWindowFit(120);
    if (typeof syncWindowPrefsFromBackend === 'function') syncWindowPrefsFromBackend();
    pushOverlayAdjustLabels();
  });
}

const DEFAULT_HEADER_DISPLAY_PREFS = {
  showRegion: true,
  showDistances: true,
  showEdsmBadge: true,
  showCoords: true,
  showCopyBtn: true,
  showScanPayouts: true,
  showBioPayouts: true
};

function getHeaderDisplayPrefs() {
  try {
    const raw = localStorage.getItem('ed_header_display_prefs');
    if (raw) {
      return { ...DEFAULT_HEADER_DISPLAY_PREFS, ...JSON.parse(raw) };
    }
  } catch (e) {}
  return { ...DEFAULT_HEADER_DISPLAY_PREFS };
}

function applyHeaderDisplayPrefs(prefs) {
  if (typeof document === 'undefined' || !document.body) return;
  const p = prefs || getHeaderDisplayPrefs();
  document.body.classList.toggle('hide-hdr-region', p.showRegion === false);
  document.body.classList.toggle('hide-hdr-distances', p.showDistances === false);
  document.body.classList.toggle('hide-hdr-edsm', p.showEdsmBadge === false);
  document.body.classList.toggle('hide-hdr-coords', p.showCoords === false);
  document.body.classList.toggle('hide-hdr-copy', p.showCopyBtn === false);
  document.body.classList.toggle('hide-hdr-scan-payout', p.showScanPayouts === false);
  document.body.classList.toggle('hide-hdr-bio-payout', p.showBioPayouts === false);
  if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit(80);
}

function initHeaderDisplaySettingsUI() {
  const prefs = getHeaderDisplayPrefs();
  applyHeaderDisplayPrefs(prefs);
  document.querySelectorAll('.hdr-pref-cb').forEach((cb) => {
    const key = cb.getAttribute('data-hdr-pref');
    if (!key) return;
    cb.checked = prefs[key] !== false;
    cb.addEventListener('change', () => {
      const current = getHeaderDisplayPrefs();
      current[key] = Boolean(cb.checked);
      try {
        localStorage.setItem('ed_header_display_prefs', JSON.stringify(current));
      } catch (e) {}
      applyHeaderDisplayPrefs(current);
    });
  });
}

function setLiveOverlayUI(enabled) {
  const flag = Boolean(enabled);
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('live-overlay-active', flag);
  }
  const btnOverlay = document.getElementById('btn-live-overlay');
  if (btnOverlay) btnOverlay.classList.toggle('active', flag);
  if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit(80);
  if (!flag) {
    clearTimeout(liveOverlayShrinkTimer);
    liveOverlayShrinkTimer = null;
    // Fit once more after the previous window rectangle is back
    setTimeout(() => scheduleLiveWindowFit(80), 400);
  }
}
if (typeof window !== 'undefined') window.setLiveOverlayUI = setLiveOverlayUI;

async function syncWindowPrefsFromBackend() {
  try {
    let prefs = null;
    const api = window.pywebview && window.pywebview.api;
    if (api && typeof api.get_window_prefs === 'function') {
      prefs = await api.get_window_prefs();
    } else {
      const res = await fetch('/api/window/prefs');
      if (res.ok) prefs = await res.json();
    }
    if (prefs) {
      const selClose = document.getElementById('setting-live-close-behavior');
      if (selClose && prefs.close_behavior) {
        selClose.value = prefs.close_behavior;
      }
      const btnPin = document.getElementById('btn-pin-top');
      if (btnPin && typeof prefs.pinned === 'boolean') {
        btnPin.classList.toggle('active', prefs.pinned);
      }
      if (typeof prefs.overlay === 'boolean') {
        setLiveOverlayUI(prefs.overlay);
      }
      if (prefs.placement) {
        setWindowPlacementUI(prefs.placement);
      }
      setOverlayOpacityUI(prefs.overlay_opacity);
    }
  } catch (e) {}
}

function sendWindowControl(endpoint, pyMethodName, payload, pyArgs) {
  fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => {
    const api = window.pywebview && window.pywebview.api;
    if (api && typeof api[pyMethodName] === 'function') {
      try { api[pyMethodName](...pyArgs); } catch (e) {}
    }
  });
}

function setOverlayOpacityUI(percent) {
  if (typeof percent !== 'number') return;
  ['setting-live-overlay-opacity', 'setting-live-overlay-opacity-num'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = String(percent);
  });
}

// Slider and number box follow each other; the value is applied while it changes
function initOverlayOpacityUI() {
  const slider = document.getElementById('setting-live-overlay-opacity');
  const num = document.getElementById('setting-live-overlay-opacity-num');
  if (!slider || !num || slider.dataset.bound) return;
  slider.dataset.bound = '1';

  let sendTimer = null;
  const send = () => {
    if (sendTimer || state.appMode !== 'live') return;
    sendTimer = setTimeout(() => {
      sendTimer = null;
      const opacity = Number(slider.value);
      sendWindowControl('/api/window/overlay_opacity', 'set_overlay_opacity', { opacity }, [opacity]);
    }, 80);
  };

  slider.addEventListener('input', () => {
    num.value = slider.value;
    send();
  });
  // While typing, only values already in range are taken over
  num.addEventListener('input', () => {
    const value = Number(num.value);
    if (Number.isInteger(value) && value >= Number(slider.min) && value <= Number(slider.max)) {
      slider.value = String(value);
      send();
    }
  });
  num.addEventListener('change', () => {
    const value = Math.round(Number(num.value));
    if (num.value !== '' && Number.isFinite(value)) slider.value = String(value); // a range input clamps
    num.value = slider.value;
    send();
  });

  // The saved value may already be shown (pywebviewready) or still be on its way
  const api = window.pywebview && window.pywebview.api;
  const prefs = api && typeof api.get_window_prefs === 'function'
    ? api.get_window_prefs()
    : fetch('/api/window/prefs').then((res) => (res.ok ? res.json() : null));
  Promise.resolve(prefs).then((p) => setOverlayOpacityUI(p && p.overlay_opacity)).catch(() => {});
}

// The native adjustment window and its tray item take their texts from here
function pushOverlayAdjustLabels() {
  const api = window.pywebview && window.pywebview.api;
  if (!api || typeof api.set_adjust_labels !== 'function' || typeof t !== 'function') return;
  api.set_adjust_labels({
    title: t('overlay_adjust_title'),
    opacity: t('overlay_adjust_opacity'),
    pin: t('overlay_adjust_pin'),
    exit_overlay: t('overlay_adjust_exit'),
    tray_open: t('overlay_adjust_tray_open'),
    tray_close: t('overlay_adjust_tray_close'),
    'top-left': t('pin_anchor_tl'),
    'top-center': t('pin_anchor_tc'),
    'top-right': t('pin_anchor_tr'),
    'middle-left': t('pin_anchor_ml'),
    center: t('pin_anchor_mc'),
    'middle-right': t('pin_anchor_mr'),
    'bottom-left': t('pin_anchor_bl'),
    'bottom-center': t('pin_anchor_bc'),
    'bottom-right': t('pin_anchor_br')
  });
}
if (typeof window !== 'undefined') {
  window.pushOverlayAdjustLabels = pushOverlayAdjustLabels;
  window.setOverlayOpacityUI = setOverlayOpacityUI;
}

// Shows the saved window placement (also called from Python after a manual drag)
function setWindowPlacementUI(placement) {
  if (!placement) return;
  const cbPin = document.getElementById('cb-setting-live-pin');
  if (cbPin) cbPin.checked = Boolean(placement.enabled);
  const body = document.getElementById('live-pin-options-body');
  if (body) {
    body.classList.toggle('is-disabled', !placement.enabled);
    body.querySelectorAll('button, select, input').forEach((el) => { el.disabled = !placement.enabled; });
  }
  document.querySelectorAll('[data-pin-anchor]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-pin-anchor') === placement.anchor);
  });
  [
    ['setting-live-pin-area', placement.area],
    ['setting-live-pin-offset-x', placement.offset_x],
    ['setting-live-pin-offset-y', placement.offset_y],
    ['setting-live-snap-grid', placement.snap]
  ].forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el && value !== undefined) el.value = String(value);
  });
}
if (typeof window !== 'undefined') window.setWindowPlacementUI = setWindowPlacementUI;

async function changeWindowPlacement(patch) {
  try {
    let res = null;
    const api = window.pywebview && window.pywebview.api;
    if (api && typeof api.set_window_placement === 'function') {
      res = await api.set_window_placement(patch);
    } else {
      const r = await fetch('/api/window/placement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (r.ok) res = await r.json();
    }
    if (res && res.placement) setWindowPlacementUI(res.placement);
  } catch (e) {}
}

function initWindowPlacementUI() {
  const cbPin = document.getElementById('cb-setting-live-pin');
  if (!cbPin || cbPin.dataset.bound) return;
  cbPin.dataset.bound = '1';
  cbPin.addEventListener('change', () => changeWindowPlacement({ enabled: Boolean(cbPin.checked) }));

  document.querySelectorAll('[data-pin-anchor]').forEach((btn) => {
    btn.addEventListener('click', () => changeWindowPlacement({ anchor: btn.getAttribute('data-pin-anchor') }));
  });

  [
    ['setting-live-pin-area', 'area', (v) => v],
    ['setting-live-pin-offset-x', 'offset_x', (v) => parseInt(v, 10) || 0],
    ['setting-live-pin-offset-y', 'offset_y', (v) => parseInt(v, 10) || 0],
    ['setting-live-snap-grid', 'snap', (v) => parseInt(v, 10) || 0]
  ].forEach(([id, key, parse]) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => changeWindowPlacement({ [key]: parse(el.value) }));
  });

  document.getElementById('btn-live-pin-apply-now')?.addEventListener('click', () => {
    sendWindowControl('/api/window/placement/apply', 'apply_window_placement', {}, []);
  });

  // The saved settings may already be shown (pywebviewready) or still be on their way
  const body = document.getElementById('live-pin-options-body');
  body?.querySelectorAll('button, select, input').forEach((el) => { el.disabled = !cbPin.checked; });
  const api = window.pywebview && window.pywebview.api;
  if (api && typeof api.get_window_prefs === 'function') {
    api.get_window_prefs().then((prefs) => setWindowPlacementUI(prefs && prefs.placement)).catch(() => {});
  }
}

function initWindowControlsUI() {
  initWindowPlacementUI();
  initOverlayOpacityUI();
  const btnPin = document.getElementById('btn-pin-top');
  if (btnPin && !btnPin.dataset.bound) {
    btnPin.dataset.bound = '1';
    btnPin.addEventListener('click', () => {
      const next = !btnPin.classList.contains('active');
      btnPin.classList.toggle('active', next);
      sendWindowControl('/api/window/pin', 'set_always_on_top', { enabled: next }, [next]);
    });
  }

  const btnOverlay = document.getElementById('btn-live-overlay');
  if (btnOverlay && !btnOverlay.dataset.bound) {
    btnOverlay.dataset.bound = '1';
    btnOverlay.addEventListener('click', () => {
      if (state.appMode !== 'live') return;
      const next = !document.body.classList.contains('live-overlay-active');
      setLiveOverlayUI(next);
      sendWindowControl('/api/window/overlay', 'set_overlay_mode', { enabled: next, alpha: 205 }, [next, 205]);
    });
  }

  const cbSettingOverlay = document.getElementById('cb-setting-live-overlay');
  if (cbSettingOverlay && !cbSettingOverlay.dataset.bound) {
    cbSettingOverlay.dataset.bound = '1';
    let savedOverlayEnabled = false;
    try {
      savedOverlayEnabled = localStorage.getItem('ed_live_overlay_enabled') === 'true';
    } catch (e) {}
    cbSettingOverlay.checked = savedOverlayEnabled;
    document.body.classList.toggle('live-overlay-btn-enabled', savedOverlayEnabled);

    cbSettingOverlay.addEventListener('change', () => {
      if (state.appMode !== 'live') {
        cbSettingOverlay.checked = false;
        document.body.classList.remove('live-overlay-btn-enabled');
        return;
      }
      const next = Boolean(cbSettingOverlay.checked);
      try { localStorage.setItem('ed_live_overlay_enabled', next ? 'true' : 'false'); } catch (e) {}
      document.body.classList.toggle('live-overlay-btn-enabled', next);
      if (next) {
        const settingsModal = document.getElementById('settings-modal');
        if (settingsModal) settingsModal.style.display = 'none';
      }
      setLiveOverlayUI(next);
      sendWindowControl('/api/window/overlay', 'set_overlay_mode', { enabled: next, alpha: 205 }, [next, 205]);
    });
  }

  const selClose = document.getElementById('setting-live-close-behavior');
  if (selClose && !selClose.dataset.bound) {
    selClose.dataset.bound = '1';
    try {
      const saved = localStorage.getItem('ed_live_close_behavior');
      if (saved === 'tray' || saved === 'exit') selClose.value = saved;
    } catch (e) {}
    selClose.addEventListener('change', () => {
      const val = selClose.value === 'tray' ? 'tray' : 'exit';
      try { localStorage.setItem('ed_live_close_behavior', val); } catch (e) {}
      sendWindowControl('/api/window/close_behavior', 'set_close_behavior', { behavior: val }, [val]);
    });
  }

  const dssThreshInput = document.getElementById('setting-dss-route-threshold');
  if (dssThreshInput && !dssThreshInput.dataset.bound) {
    dssThreshInput.dataset.bound = '1';
    try {
      const savedThresh = localStorage.getItem('ed_dss_route_threshold');
      if (savedThresh !== null && savedThresh !== '') dssThreshInput.value = savedThresh;
    } catch (e) {}
    dssThreshInput.addEventListener('change', () => {
      const val = Math.max(0, parseInt(dssThreshInput.value, 10) || 2000000);
      dssThreshInput.value = String(val);
      try { localStorage.setItem('ed_dss_route_threshold', String(val)); } catch (e) {}
      if (state.dssRouteCache) state.dssRouteCache = {};
      if (state.selectedSystem && typeof renderSystemHeader === 'function') {
        renderSystemHeader();
        if (typeof scheduleLiveWindowFit === 'function') scheduleLiveWindowFit();
      }
    });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    state,
    selectSystem,
    fetchSystems,
    saveCurrentSysmapScroll,
    fetchGlobalStats,
    renderCurrentView,
    getSortedBodies,
    renderHierarchyTree,
    renderFlatBodiesList,
    renderBioOnlyView,
    renderVisitsTimeline,
    renderPhysicsReport,
    scheduleLiveSystemRefresh,
    handleLiveJournalEvent,
    updateModuleVisibilityUI,
    updateTtsPolicyView,
    switchCenterPaneView,
    initCenterPaneTabShortcuts,
    updateViewButtons
  };
}


