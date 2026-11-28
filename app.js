/**
 * 长沙 2 天周末游 · 全联动行程作战、双模地图与随身语音导游系统
 * Reactive Single-Source-of-Truth Architecture
 */
(function () {
  const { HOTEL, METRO_LINES, PHOTO_SPOTS, HOTEL_HUB_ROUTES, FOOD_SPOTS, haversineKm, buildAmapUrl } = window.CHANGSHA_DATA;
  const { NARRATIONS } = window.CHANGSHA_GUIDE;
  const STORAGE_KEY = 'changsha_trip_system_20261128_v2';

  // ==================== 1. Central Reactive State ====================
  const DEFAULT_STATE = {
    travelers: 2,
    airportMode: 'metro',       // 'metro' | 'taxi'
    maoPlan: 'city',            // 'city' | 'shaoshan'
    addQingshuitang: false,
    nightStyle: 'bar',          // 'bar' | 'chaozong' | 'food' | 'river'
    d2StartShift: 0,            // 0 | 60
    yueluDescent: 'south-bus',  // 'south-bus' | 'east-cable'
    d2Order: 'tianxin-first',   // 'tianxin-first' | 'tea-first'
    addChaozong: true,
    juziTrain: 'round',         // 'round' | 'oneway'
    hotelRoomPrice: 520,
    foodTier: 460,
    optShuyuan: true,
    optTianxin: true,
    optDufuIn: false,
    budgetView: 'per',          // 'per' | 'team'
    mapMode: 'gaode',           // 'gaode' | 'satellite' | 'topo'
    mapDay: 'all',              // 'all' | '1' | '2'
    showMetro: true,
    showPhoto: true,
    showRadius: true,
    activeTab: 'day1',
    photoTagFilter: 'all',
    foodCatFilter: 'all',
    selectedStopId: 'd1-arrive',
    selectedPhotoId: null,
    guideStopId: 'd1-arrive',
    doneStops: {},
    skippedStops: {},
    durationDeltas: {},
    actualCosts: {},
    notes: {},
    selectedPhotos: { p1: true, p2: true, p3: true, p4: true, p5: true, p6: true, p7: false },
    doneChecks: {},
    collapsedCards: {},
    theme: 'auto'
  };

  let state = JSON.parse(JSON.stringify(DEFAULT_STATE));
  let model = null; // Recomputed derived data snapshot

  // Map & Animation handles
  let leafletMap = null;
  let tileLayers = {};
  let mapGroups = {};
  let markerRegistry = {};
  let routeAnimTimer = null;
  let routeAnimMarker = null;
  let isAnimatingRoute = false;

  // Topo SVG Pan/Zoom state
  const topoView = { scale: 1, tx: 0, ty: 0, dragging: false, sx: 0, sy: 0 };

  // Audio Guide Runtime
  const audioState = {
    active: false,
    playing: false,
    paused: false,
    stopId: null,
    rate: 1.05,
    autoNext: true,
    utterance: null
  };

  // ==================== 2. Utilities ====================
  function fmtMin(totalMin) {
    const wrapped = totalMin >= 1440 ? totalMin - 1440 : totalMin;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    const prefix = totalMin >= 1440 ? '次日 ' : '';
    return `${prefix}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function restoreState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        state = Object.assign(JSON.parse(JSON.stringify(DEFAULT_STATE)), saved);
      }
    } catch (_) {}

    // Hydrate shareable options from URL query params
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.has('n')) {
        const n = Number(p.get('n'));
        if ([1, 2, 3, 4].includes(n)) state.travelers = n;
      }
      if (['metro', 'taxi'].includes(p.get('air'))) state.airportMode = p.get('air');
      if (['city', 'shaoshan'].includes(p.get('mao'))) state.maoPlan = p.get('mao');
      if (['bar', 'chaozong', 'food', 'river'].includes(p.get('night'))) state.nightStyle = p.get('night');
      if (['0', '60'].includes(p.get('shift'))) state.d2StartShift = Number(p.get('shift'));
      if (['south-bus', 'east-cable'].includes(p.get('yl'))) state.yueluDescent = p.get('yl');
      if (['tianxin-first', 'tea-first'].includes(p.get('d2'))) state.d2Order = p.get('d2');
      if (['round', 'oneway'].includes(p.get('jt'))) state.juziTrain = p.get('jt');
      if (p.get('qs') === '1') state.addQingshuitang = true;
      if (p.get('qs') === '0') state.addQingshuitang = false;
      if (p.get('cz') === '1') state.addChaozong = true;
      if (p.get('cz') === '0') state.addChaozong = false;
      if (['day1', 'day2', 'guide', 'photo', 'gantt', 'hub', 'prep'].includes(p.get('tab'))) {
        state.activeTab = p.get('tab');
      }
    } catch (_) {}
  }

  function syncUrl() {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('n', String(state.travelers));
      u.searchParams.set('air', state.airportMode);
      u.searchParams.set('mao', state.maoPlan);
      u.searchParams.set('night', state.nightStyle);
      u.searchParams.set('shift', String(state.d2StartShift));
      u.searchParams.set('yl', state.yueluDescent);
      u.searchParams.set('d2', state.d2Order);
      u.searchParams.set('jt', state.juziTrain);
      u.searchParams.set('qs', state.addQingshuitang ? '1' : '0');
      u.searchParams.set('cz', state.addChaozong ? '1' : '0');
      u.searchParams.set('tab', state.activeTab);
      window.history.replaceState(null, '', u.toString());
    } catch (_) {}
  }

  // ==================== 3. Verified A->B Transit Engine ====================
  function resolveTransit(fromStop, toStop, travelers) {
    const key = `${fromStop.id}->${toStop.id}`;
    const splitTaxi = total => `人均 ¥${Math.ceil(total / travelers)}（整车约 ¥${total}）`;
    const preferTaxi = travelers >= 2;

    const KNOWN = {
      'd1-arrive->d1-lunch': {
        mode: '🚇 地铁1号线 / 步行',
        lines: [{ name: '1号线', color: 'var(--metro-1)' }],
        durMin: 12,
        costPer: 2,
        detail: '培元桥站上 1 号线（往尚双塘方向）仅 1 站即到「五一广场站」（3分钟，¥2）；或沿黄兴北路慢逛穿过潮宗街步行约 14 分钟。'
      },
      'd1-lunch->d1-juzizhou': {
        mode: '🚇 地铁2号线直达洲心',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }],
        durMin: 18,
        costPer: 2,
        detail: '五一广场站乘 2 号线（往梅溪湖西方向）仅 2 站到「橘子洲站」1/2 号口，出站即洲上闸机（周末社会车禁上洲，地铁唯一最优）。'
      },
      'd1-juzizhou->d1-yishi': {
        mode: preferTaxi ? '🚕 推荐打车 / 🚇 2转4号线' : '🚇 地铁2转4号线 / 打车',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }, { name: '4号线', color: 'var(--metro-4)' }],
        durMin: 22,
        costPer: preferTaxi ? Math.ceil(16 / travelers) : 3,
        detail: `① 地铁：橘子洲站坐 2 号线往东 2 站五一广场换 1 号线至南门口站 1 口步行约 900m（约 25 分，¥3）；② 打车：出洲到湘江中路打车 12 分钟直达书院路356号，${splitTaxi(16)}。`
      },
      'd1-juzizhou->d1-qiatongxue': {
        mode: '🚇 地铁2转4号线直达',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }, { name: '4号线', color: 'var(--metro-4)' }],
        durMin: 24,
        costPer: 3,
        detail: '橘子洲站坐 2 号线往西 1 站「溁湾镇」换乘 4 号线（往杜家坪方向）4 站至「碧沙湖站」5 号口，步行 200 米即达江边广场。'
      },
      'd1-yishi->d1-qiatongxue': {
        mode: '🚲 共享单车 7分 / 🚕 打车 5分',
        lines: [],
        durMin: 10,
        costPer: preferTaxi ? Math.ceil(10 / travelers) : 2,
        detail: `两地实测距离约 1.8km（步行约 22 分钟偏累）：门口扫共享单车沿书院路→南湖路骑行 7 分钟，或打车 5 分钟直达（${splitTaxi(10)}），轻松占日落前排！`
      },
      'd1-qiatongxue->d1-dufu': {
        mode: '🚕 沿湘江中路向北打车',
        lines: [],
        durMin: 10,
        costPer: Math.ceil(12 / travelers),
        detail: `沿湘江中路直北 2.4km，打车约 8 分钟（${splitTaxi(12)}）或扫单车沿滨江骑行 10 分钟，稳稳卡 18:00 整杜甫江阁亮灯！`
      },
      'd1-dufu->d1-wenheyou': {
        mode: '🚶 湘江中路向北漫步',
        lines: [],
        durMin: 8,
        costPer: 0,
        detail: '沿湘江风光带向北步行约 500 米（5–6 分钟）即达海信广场（超级文和友），逛完再向东走 5 分钟无缝切入坡子街。'
      },
      'd1-wenheyou->d1-night': {
        mode: state.nightStyle === 'bar'
          ? '🚶 步行 6 分钟无缝切换'
          : state.nightStyle === 'chaozong'
            ? '🚇 1号线回培元桥步行 3 分'
            : state.nightStyle === 'food'
              ? '🚕 打车 8 分钟 / 1号线1站'
              : '🚕 过江打车 15 分钟',
        lines: state.nightStyle === 'chaozong' ? [{ name: '1号线', color: 'var(--metro-1)' }] : [],
        durMin: state.nightStyle === 'bar' ? 8 : state.nightStyle === 'food' ? 12 : 16,
        costPer: state.nightStyle === 'bar' ? 0 : state.nightStyle === 'chaozong' ? 2 : Math.ceil((state.nightStyle === 'river' ? 18 : 12) / travelers),
        detail: state.nightStyle === 'bar'
          ? '坡子街向东步行 5–8 分钟直达解放西酒吧街或化龙池麻石清吧老巷，免打车堵车。'
          : state.nightStyle === 'chaozong'
            ? '从黄兴广场/五一广场坐地铁 1 号线 1–2 站回培元桥站，步行 3 分钟即入潮宗街清吧微醺，喝完走 3 分钟直接回房睡！'
            : state.nightStyle === 'food'
              ? `从坡子街向南打车约 8–10 分钟直达冬瓜山（${splitTaxi(12)}），或坐 1 号线 1 站至南门口站步行 10 分钟。`
              : `从坡子街过湘江打车约 15 分钟至河西渔人码头（${splitTaxi(18)}），夜拍完经银盆岭大桥回培元桥酒店仅 10 分钟！`
      },
      'd2-yuelu->d2-jiangtan': {
        mode: state.yueluDescent === 'east-cable' ? '🚇 4号线1站 / 🚕 打车8分' : '🚶 出南门即大学城步行衔接',
        lines: state.yueluDescent === 'east-cable' ? [{ name: '4号线', color: 'var(--metro-4)' }] : [],
        durMin: state.yueluDescent === 'east-cable' ? 18 : 10,
        costPer: state.yueluDescent === 'east-cable' ? Math.ceil(12 / travelers) : 0,
        detail: state.yueluDescent === 'east-cable'
          ? `坐新索道下到岳麓山东门后，到溁湾镇坐 4 号线 2 站至「湖南大学站」或直接打车 8 分钟（${splitTaxi(12)}）至麓山南路吃午饭并去江滩公园。`
          : '坐南线观光车回到南门后，门口就是麓山南路学生美食街，吃完午饭步行约 10 分钟（或打车 5 分钟）直达天马山/赵洲港江滩步道！'
      },
      'd2-jiangtan->d2-tianxin': {
        mode: preferTaxi ? '🚕 推荐跨江打车 15分' : '🚇 4号线→南门口 / 🚕 打车15分',
        lines: [{ name: '4号线', color: 'var(--metro-4)' }],
        durMin: 18,
        costPer: Math.ceil(16 / travelers),
        detail: `从河西江滩跨湘江打车约 15 分钟直达天心阁（${splitTaxi(16)}）；或到「阜埠河站」乘地铁经黄土岭换 1 号线至南门口(天心阁)站（约 25 分，¥3）。`
      },
      'd2-jiangtan->d2-tea': {
        mode: preferTaxi ? '🚕 推荐跨江打车 15分' : '🚇 地铁跨江 / 🚕 打车15分',
        lines: [{ name: '4号线', color: 'var(--metro-4)' }],
        durMin: 18,
        costPer: Math.ceil(16 / travelers),
        detail: `河西江滩打车过江约 15 分钟直达东茅街附 023 号（${splitTaxi(16)}），省去多次地铁换乘。`
      },
      'd2-jiangtan->d2-qingshuitang': {
        mode: '🚕 跨江打车 18 分钟',
        lines: [],
        durMin: 20,
        costPer: Math.ceil(20 / travelers),
        detail: `从河西江滩经橘子洲大桥/营盘路隧道打车约 18 分钟直达八一路 538 号清水塘（${splitTaxi(20)}）。`
      },
      'd2-qingshuitang->d2-tianxin': {
        mode: '🚕 打车 10 分钟',
        lines: [],
        durMin: 12,
        costPer: Math.ceil(12 / travelers),
        detail: `从清水塘向南打车约 10 分钟（约 2.8km，${splitTaxi(12)}）直达天心阁大门。`
      },
      'd2-qingshuitang->d2-tea': {
        mode: '🚕 打车 8 分钟 / 🚲 骑行 10 分',
        lines: [],
        durMin: 12,
        costPer: Math.ceil(10 / travelers),
        detail: `从清水塘沿芙蓉路/五一大道向西南打车 8 分钟直达东茅街茶馆（${splitTaxi(10)}）。`
      },
      'd2-tianxin->d2-tea': {
        mode: '🚶 老城慢走 12 分钟',
        lines: [],
        durMin: 12,
        costPer: 0,
        detail: '从天心阁沿城南西路/蔡锷路向北漫步约 950 米（12 分钟）直达东茅街附 023 号，沿途老城巷弄极有烟火气。'
      },
      'd2-tea->d2-tianxin': {
        mode: '🚶 老城向南步行 12 分钟',
        lines: [],
        durMin: 12,
        costPer: 0,
        detail: '从东茅街茶馆向南步行约 950 米（12 分钟）直达天心阁，正好衔接 18:30 夜场开灯！'
      },
      'd2-shaoshan->d2-tianxin': {
        mode: '🚇 2号线换1号线「南门口(天心阁)」',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }, { name: '1号线', color: 'var(--metro-1)' }],
        durMin: 35,
        costPer: 4,
        detail: '高铁返回长沙南站后，乘地铁 2 号线（往梅溪湖西）到五一广场换 1 号线 2 站至「南门口(天心阁)站」，步行 8 分钟。'
      },
      'd2-shaoshan->d2-tea': {
        mode: '🚇 2号线直达五一广场步行 10 分',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }],
        durMin: 32,
        costPer: 4,
        detail: '长沙南站乘地铁 2 号线直达「五一广场站」8 号口，向东南步行约 10 分钟即到东茅街茶馆。'
      },
      'd2-shaoshan->d2-qingshuitang': {
        mode: '🚇 2号线迎宾路口站步行/打车',
        lines: [{ name: '2号线', color: 'var(--metro-2)' }],
        durMin: 30,
        costPer: 4,
        detail: '长沙南站乘地铁 2 号线至「迎宾路口站」，步行约 12 分钟或打车起步价直达清水塘（注意 16:30 停入！）。'
      },
      'd2-chaozong->d2-depart': {
        mode: '🚶 步行 4 分钟回酒店取行李',
        lines: [{ name: '1号线', color: 'var(--metro-1)' }, { name: '6号线', color: 'var(--metro-6)' }],
        durMin: 5,
        costPer: 0,
        detail: '潮宗街步行 4 分钟即回到「培元桥地铁站 4 号口」酒店取行李，零折返无缝去机场！'
      }
    };

    if (KNOWN[key]) {
      const k = KNOWN[key];
      const distKm = haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);
      return { ...k, distKm: Number(distKm.toFixed(2)) };
    }

    // Dynamic fallback for any skipped-stop / reordered combination (100% reactive!)
    const distKm = haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);
    if (toStop.id === 'd2-chaozong' || toStop.id === 'd2-depart') {
      const isShort = distKm < 2.6;
      return {
        mode: isShort ? '🚇 地铁1号线直达培元桥 (1–3站)' : '🚕 打车直回培元桥 4号口',
        lines: isShort ? [{ name: '1号线', color: 'var(--metro-1)' }] : [],
        durMin: Math.max(8, Math.round(distKm * 4 + 6)),
        costPer: isShort ? 2 : Math.ceil(Math.max(10, distKm * 3.5) / travelers),
        distKm: Number(distKm.toFixed(2)),
        detail: isShort
          ? `从附近地铁 1 号线（黄兴广场 / 五一广场 / 南门口站）向北坐 1–3 站直达「培元桥站 4号口」（免换乘，约 10 分钟，¥2）；或打车约 ${Math.max(6, Math.round(distKm * 3.5))} 分钟（${splitTaxi(Math.max(10, Math.round(distKm * 4.5)))}）。`
          : `直线距离 ${distKm.toFixed(1)} km，建议打车直回「培元桥地铁站 4号口」酒店（约 ${Math.round(distKm * 3.5 + 4)} 分钟，${splitTaxi(Math.max(12, Math.round(distKm * 4)))}）。`
      };
    }

    const walkOk = distKm <= 1.1;
    const estTaxi = Math.max(10, Math.round(distKm * 3.6 + 4));
    return {
      mode: walkOk ? `🚶 步行约 ${Math.round(distKm * 14)} 分钟` : `🚕 打车约 ${Math.max(7, Math.round(distKm * 3.2 + 4))} 分钟`,
      lines: [],
      durMin: walkOk ? Math.max(6, Math.round(distKm * 14)) : Math.max(8, Math.round(distKm * 3.2 + 5)),
      costPer: walkOk ? 0 : Math.ceil(estTaxi / travelers),
      distKm: Number(distKm.toFixed(2)),
      detail: walkOk
        ? `两地相距约 ${(distKm * 1000).toFixed(0)} 米，步行即可无缝衔接。`
        : `因你调整了行程顺序/跳过中间站，两地直线约 ${distKm.toFixed(1)} km，推荐直接打车衔接（${splitTaxi(estTaxi)}）。`
    };
  }

  // ==================== 4. Master Derived Model Builder ====================
  function buildModel() {
    const n = state.travelers;
    const isMetroAir = state.airportMode === 'metro';
    const splitTaxi = total => `人均 ¥${Math.ceil(total / n)}（整车约 ¥${total}）`;

    // ---- Build Day 1 raw stops ----
    const nightConfigs = {
      bar: {
        name: '解放西路酒吧街 / 化龙池清吧',
        shortName: '解放西/化龙池',
        area: '天心/芙蓉区 · 解放西 & 化龙池',
        address: '长沙市芙蓉区解放西路 / 化龙池麻石巷',
        lat: 28.187328,
        lng: 112.977246,
        steps: [
          '爱蹦迪/精酿：坡子街东行 5 分钟至解放西路（SUPRE MONKEY / X-STA / HIB HUB 精酿）',
          '爱民谣/微醺聊天：拐进化龙池麻石老巷挑一家民谣清吧，或打卡中药房概念酒吧「Bar Fable 寓」'
        ],
        ruleText: '22:30 后解放西核心路段打车极堵，切忌在主街傻等网约车！',
        returnHotel: `🏠 回培元桥4号口酒店：① 23:00 前走 5 分钟到 1 号线「黄兴广场/五一广场」坐 1–2 站直达培元桥（¥2）；② 23:00 后扫辆共享单车沿黄兴路直北 8 分钟回酒店，或走到五一大道北侧叫车（5 分钟，${splitTaxi(11)}）！`,
        baseDur: 135,
        energy: 2,
        stepsEst: 2600,
        photoIds: []
      },
      chaozong: {
        name: '酒店隔壁微醺：潮宗街精品清吧 & 精酿',
        shortName: '潮宗街微醺',
        area: '开福区 · 潮宗街（培元桥步行3分）',
        address: '长沙市开福区潮宗街历史文化街区',
        lat: 28.203101,
        lng: 112.973612,
        steps: [
          '从坡子街坐 1 号线 1–2 站回培元桥站，步行 3 分钟拐进潮宗街/连升街',
          '老麻石巷里的精酿屋、威士忌吧与复古小酒馆安静有格调，人少不吵、适合慢慢聊天'
        ],
        ruleText: '最省心且高级的夜生活方案：微醺结束步行 3 分钟直接躺回培元桥酒店！',
        returnHotel: '🏠 回培元桥4号口酒店：就在酒店楼下隔壁，步行 3–5 分钟零交通烦恼，周日还能多睡半小时！',
        baseDur: 115,
        energy: 1,
        stepsEst: 1800,
        photoIds: []
      },
      food: {
        name: '冬瓜山深夜江湖宵夜（烧烤 + 热卤 + 肉肠）',
        shortName: '冬瓜山宵夜',
        area: '天心区 · 裕南街冬瓜山',
        address: '长沙市天心区白沙路冬瓜山美食街',
        lat: 28.175814,
        lng: 112.975693,
        steps: [
          '必吃清单：盟重烧烤（烈火牛肉/湘西牛油）、丹丹热卤（猪油拌粉+卤菜）、冬瓜山现炸肉肠、紫苏桃子姜',
          '如还想听歌小酌，吃完顺路北上化龙池清吧收尾'
        ],
        ruleText: '⚠️ 盟重烧烤周末宵夜场极火爆，务必在 20:30 左右先用手机线上取号！',
        returnHotel: `🏠 回培元桥4号口酒店：① 23:00 前步行 9 分钟到 1 号线「南门口站」直坐 3 站到培元桥（免换乘，¥2）；② 深夜直接打车约 12 分钟回酒店（${splitTaxi(14)}）。`,
        baseDur: 120,
        energy: 2,
        stepsEst: 2200,
        photoIds: []
      },
      river: {
        name: '河西渔人码头 · 滨江夜宵 + 拍湘江灯光秀',
        shortName: '渔人码头夜游',
        area: '岳麓区 · 潇湘北路渔人码头',
        address: '长沙市岳麓区潇湘北路渔人码头（近银盆岭大桥）',
        lat: 28.230878,
        lng: 112.964075,
        steps: [
          '欧式滨江露台吃小龙虾/烧烤、听驻唱、吹湘江晚风',
          '【自动激活机位⑦】在木栈道栏杆架三脚架，慢门拍对岸万达+五一 CBD 灯光秀水面镜面倒影'
        ],
        ruleText: '江边部分网红店溢价较高，点单前先看点评/团购套餐；江风较大注意保暖。',
        returnHotel: `🏠 回培元桥4号口酒店：住培元桥的超大优势！经银盆岭大桥/营盘路隧道打车直回仅 10 分钟（${splitTaxi(14)}），完全避开五一广场拥堵！`,
        baseDur: 125,
        energy: 2,
        stepsEst: 2400,
        photoIds: ['p7']
      }
    };
    const nc = nightConfigs[state.nightStyle];

    const day1Raw = [
      {
        id: 'd1-arrive',
        day: 1,
        cat: 'transit',
        catLabel: '抵达放行李',
        name: '黄花机场 → 培元桥 4号口酒店寄存行李',
        shortName: '培元桥入住',
        area: '黄花机场 → 开福区培元桥4号口',
        address: HOTEL.address,
        lat: HOTEL.lat,
        lng: HOTEL.lng,
        fixedStartMin: 9 * 60 + 30,
        baseDur: isMetroAir ? 75 : 60,
        optional: false,
        energy: 1,
        stepsEst: 1500,
        photoIds: [],
        steps: [
          isMetroAir
            ? '黄花机场 T1/T2 乘地铁 6 号线（往谢家桥方向）至「文昌阁站」站内换乘 1 号线（往尚双塘方向）仅 1 站即到「培元桥站 4号口」（约 52–55 分钟，¥6/人）'
            : `机场出发层网约车直奔「培元桥地铁站 4 号口」酒店（约 40 分钟，${splitTaxi(75)}）`,
          '酒店前台办理入住或寄存大件行李，轻装背相机（带身份证原件、备用电池、CPL 滤镜与防风外套）出发',
          '10:35 左右顺手在手机给中午热门湘菜馆（笨萝卜/费大厨）线上提前取号！'
        ],
        ruleText: '酒店定位已锁死「培元桥地铁站 4 号口」：北 1 站文昌阁换 6 号线直通机场，南 1 站五一广场，步行 4 分钟即潮宗街。'
      },
      {
        id: 'd1-lunch',
        day: 1,
        cat: 'food',
        catLabel: '首顿湘菜',
        name: '五一商圈午餐：地道湘菜 + 第一杯茶颜',
        shortName: '首顿湘菜',
        area: '芙蓉/天心区 · 五一商圈',
        address: '长沙市芙蓉区五一广场 / 太平街 / IFS 周边',
        lat: 28.195163,
        lng: 112.976460,
        baseDur: 80,
        optional: false,
        energy: 1,
        stepsEst: 1800,
        photoIds: [],
        steps: [
          '11:00 刚开餐准点入座免排长龙：推荐笨萝卜（酸菜炒粉皮/醋蒸鸡）或费大厨辣椒炒肉 / 炊烟小炒黄牛肉',
          '饭后顺手买杯茶颜悦色（幽兰拿铁/声声乌龙）带去橘子洲边走边喝'
        ],
        ruleText: '周六 11:45 后五一商圈湘菜馆排队动辄 1.5 小时，卡 11:00 第一轮吃最省时间！'
      },
      {
        id: 'd1-juzizhou',
        day: 1,
        cat: 'sight',
        catLabel: '地标 + 机位③',
        name: '橘子洲（小火车打卡洲头 + 望江亭顺光拍 CBD）',
        shortName: '橘子洲头',
        area: '湘江江心 · 橘子洲景区',
        address: '长沙市岳麓区橘子洲头 2 号（地铁2号线橘子洲站1/2口）',
        lat: 28.167600,
        lng: 112.960304,
        baseDur: state.juziTrain === 'round' ? 115 : 145,
        optional: false,
        energy: state.juziTrain === 'round' ? 2 : 4,
        stepsEst: state.juziTrain === 'round' ? 4200 : 8800,
        photoIds: ['p3'],
        steps: [
          '地铁 2 号线「橘子洲站」1/2 号口出站几十米即闸机，刷身份证核验「12:00–17:00」午场预约',
          state.juziTrain === 'round'
            ? '在「城发橘子洲」小程序购往返小火车（¥40）直达南端洲头，省下 40 分钟体力稳赶下午第一师范'
            : '购单程小火车（¥25）直达洲头，看完雕塑后沿滨江步道北行徒步 4.5km 回地铁站（经海关公廨旧址与江景书店）',
          '打卡 32m 青年毛泽东雕塑（西侧竹林人最少）→ 望江亭花窗构图 → 东岸顺光用长焦拍河东 IFS 超高层天际线'
        ],
        ruleText: '2026 实况：入园免费但无现场通道，必须提前在「岳麓山橘子洲旅游区」预约并严格对应入园时段（12:00–17:00），21:00 停止入园。'
      }
    ];

    if (state.maoPlan === 'city') {
      day1Raw.push({
        id: 'd1-yishi',
        day: 1,
        cat: 'sight',
        catLabel: '红色 + 民国建筑',
        name: '湖南第一师范旧址（城南书院 · 零折返红色地标）',
        shortName: '第一师范',
        area: '天心区 · 书院路 356 号',
        address: '长沙市天心区书院路 356 号（湖南第一师范学院城南书院校区）',
        lat: 28.175889,
        lng: 112.972945,
        baseDur: 65,
        optional: true,
        energy: 2,
        stepsEst: 2400,
        photoIds: [],
        steps: [
          '重点参观：青年毛泽东求学 5 年半与执教的「第八班教室」、大礼堂、冷水浴古井与中庭民国红砖白柱拱廊',
          '下午 15:30 柔和斜阳射进连续拱廊极好拍，逛完 16:15 门口扫单车 7 分钟或打车 5 分钟直抵恰同学广场！'
        ],
        ruleText: '⚠️ 2026 实况红线：开放时间 09:00–17:00，【16:00 停止入场】！免费须提前实名预约并携带身份证原件。'
      });
    }

    day1Raw.push(
      {
        id: 'd1-qiatongxue',
        day: 1,
        cat: 'sight',
        catLabel: '17:32 落日 + 机位①',
        name: '恰同学少年广场 · 守候 17:32 湘江鎏金落日',
        shortName: '恰同学日落',
        area: '天心区 · 碧沙湖湘江中路',
        address: '长沙市天心区湘江中路（地铁4号线碧沙湖站5号口西行200m）',
        lat: 28.164342,
        lng: 112.965425,
        baseDur: 90,
        optional: false,
        energy: 1,
        stepsEst: 1400,
        photoIds: ['p1'],
        steps: [
          '先拍广场民国红砖墙与复古站台，17:00 前占好临江栏杆第一排中轴机位',
          '17:15–17:40 长焦 70–200mm（或手机 3x–5x）抓拍 17:32 湘江落日 + 隔江毛主席雕塑 + 岳麓山剪影',
          '17:45 落日收尾立即沿湘江中路向北出发，8 分钟赶赴杜甫江阁卡 18:00 整亮灯！'
        ],
        ruleText: '免费全天开放无需预约；2026 年 11 月 28 日长沙日落精确时间约 17:32，江边风大务必穿防风外套。'
      },
      {
        id: 'd1-dufu',
        day: 1,
        cat: 'night',
        catLabel: '18:00 亮灯 + 机位②',
        name: '杜甫江阁 · 卡 18:00 亮灯拍蓝调古今同框',
        shortName: '杜甫江阁',
        area: '天心区 · 湘江中路西湖桥',
        address: '长沙市天心区湘江中路二段 108 号',
        lat: 28.185008,
        lng: 112.968572,
        baseDur: 45,
        optional: false,
        energy: 1,
        stepsEst: 1200,
        photoIds: ['p2'],
        steps: [
          '17:55 站定湘江中路东侧人行道安全区，拍下 18:00 整暖金灯光瞬间点亮的震撼一幕',
          '18:00–18:30 蓝调天空深蓝通透，拍仿古飞檐 + 车流光轨 + 背后现代高楼古今同框（外景完全免费，登阁可选 ¥18）'
        ],
        ruleText: '✅ 2026 年 11 月官方公告：杜甫江阁每日亮灯时段已调整为 18:00–22:00；拍摄时切勿站在机动车道上。'
      },
      {
        id: 'd1-wenheyou',
        day: 1,
        cat: 'food',
        catLabel: '复古街景 + 晚饭',
        name: '超级文和友（海信广场）→ 坡子街晚饭 & 小吃',
        shortName: '文和友/坡子街',
        area: '天心区 · 海信广场 & 坡子街',
        address: '长沙市天心区湘江中路二段 36 号海信广场 / 坡子街',
        lat: 28.189766,
        lng: 112.970131,
        baseDur: 130,
        optional: false,
        energy: 2,
        stepsEst: 3200,
        photoIds: [],
        steps: [
          '免费走进海信广场超级文和友 1–5 层，广角拍摄 80 年代复古筒子楼与老长沙室内街景',
          '若刚好 19:30 出海信广场，马路对面江边顺手拍几张湘江两岸主楼灯光秀',
          '步行 5 分钟至坡子街 / 火宫殿吃地道晚餐、黑色经典臭豆腐与现炸金记糖油坨坨，垫好肚子迎战夜生活！'
        ],
        ruleText: '文和友逛拍完全免费（不一定非要排队吃店里高价龙虾），把胃口留给坡子街地道湘菜与下半场宵夜/清吧。'
      },
      {
        id: 'd1-night',
        day: 1,
        cat: 'night',
        catLabel: '长沙夜生活',
        name: nc.name,
        shortName: nc.shortName,
        area: nc.area,
        address: nc.address,
        lat: nc.lat,
        lng: nc.lng,
        baseDur: nc.baseDur,
        optional: true,
        energy: nc.energy,
        stepsEst: nc.stepsEst,
        photoIds: nc.photoIds,
        steps: nc.steps,
        ruleText: nc.ruleText,
        returnHotel: nc.returnHotel
      }
    );

    // ---- Build Day 2 raw stops ----
    const day2Raw = [];
    if (state.maoPlan === 'shaoshan') {
      day2Raw.push({
        id: 'd2-shaoshan',
        day: 2,
        cat: 'sight',
        catLabel: '高铁韶山 (5.5h)',
        name: '高铁赴韶山：毛泽东同志故居 & 铜像广场',
        shortName: '韶山故居',
        area: '湘潭韶山市（距长沙约 95km）',
        address: '湖南省湘潭市韶山市韶山乡韶山村（经长沙南站→韶山南站）',
        lat: 28.146676,
        lng: 113.065521, // Anchor on Changsha South HSR hub for city map visibility
        fixedStartMin: 7 * 60 + 15,
        baseDur: 390,
        optional: false,
        energy: 4,
        stepsEst: 8500,
        photoIds: [],
        steps: [
          '07:15 培元桥 1 号线→五一广场换 2 号线直达长沙南站（约 35 分），乘 08:00 左右高铁 23–30 分钟抵达「韶山南站」',
          '出站乘景区环保专线巴士（约 25–30 分）进核心区，参观上屋场毛泽东同志故居与毛泽东铜像广场',
          '12:30 左右乘返程高铁回长沙南站（约 13:45 抵长），下午稳稳衔接河东天心阁与东茅街茶馆！'
        ],
        ruleText: '⚠️ 必须提前在微信「天下韶山」小程序实名预约故居，并在 12306 提前购早班往返高铁票（约 ¥22–28/单程）。'
      });
    } else {
      const yueluStart = 9 * 60 + state.d2StartShift;
      day2Raw.push(
        {
          id: 'd2-yuelu',
          day: 2,
          cat: 'sight',
          catLabel: '红枫 + 机位④',
          name: '岳麓山 · 岳麓书院 · 爱晚亭 · 云麓宫/飞来石',
          shortName: '岳麓山/书院',
          area: '岳麓区 · 岳麓山风景区（南门进）',
          address: '长沙市岳麓区麓山路 273 号（岳麓山南门 / 岳麓书院）',
          lat: 28.180397,
          lng: 112.940564,
          fixedStartMin: yueluStart,
          baseDur: 180,
          optional: false,
          energy: 4,
          stepsEst: 9200,
          photoIds: ['p4'],
          startTransitFromHotel: n >= 2
            ? `🏨 培元桥4号口出发：强推门口直接打车经「营盘路过江隧道」直达岳麓山南门（仅 16 分钟，${splitTaxi(18)}），省去地铁换乘 2 次！`
            : '🏨 培元桥4号口出发：① 地铁 1→2→4 号线至「湖南大学站」2 口步行 600m（约 32 分，¥3）；② 打车经营盘路隧道 16 分钟直达（约 ¥18）。',
          steps: [
            '南门进 → 千年「岳麓书院」（07:50–18:00，单独预约 ¥40，逛约 50 分钟）',
            '书院后门出 → 「爱晚亭」拍 11 月底巅峰红枫与古亭（35/50/85mm 人文极美，此处看不到城景）',
            '沿山路登顶经「古麓山寺」→「云麓宫」红墙飞檐 &「飞来石」观景台（70–200mm 俯瞰湘江 + 橘子洲 + IFS！）',
            state.yueluDescent === 'east-cable'
              ? '【已选新索道下行】山顶平缓步行 600m 至东线索道站 → 乘封闭新索道下行至东门（¥40，下行排队短、空中拍全城全景！）'
              : '【已选南线观光车】山顶南线站乘观光车下行直回南门（¥20），下车无缝进入麓山南路大学城干饭！'
          ],
          ruleText: '⚠️ 2026 三大实况必看：① 山(免费)与书院(¥40)是两套独立公众号预约！② 滑道已自 2025.4 起停运改造！③ 2026.4 起观光车改为南线/东线「双线双站」不再穿山直通，索道现价上行¥50/下行¥40。'
        },
        {
          id: 'd2-jiangtan',
          day: 2,
          cat: 'walk',
          catLabel: '午饭 + 机位⑤',
          name: '麓山南路大学城午饭 + 河西江滩公园拍 CBD',
          shortName: '大学城/江滩',
          area: '岳麓区 · 麓山南路 & 潇湘中路江滩',
          address: '长沙市岳麓区潇湘中路（天马山/赵洲港江滩步道）',
          lat: 28.172351,
          lng: 112.953200,
          baseDur: 95,
          optional: true,
          energy: 2,
          stepsEst: 3400,
          photoIds: ['p5'],
          steps: [
            '在湖南大学麓山南路学生街吃顿高性价比午饭（长沙扁粉、天马牛肉饼、口碑高校湘菜馆，人均 ¥30–55）',
            '漫步天马山 / 阜埠河段河西江滩，以秋冬芦苇与江石作前景，长焦拍橘子洲头 + 杜甫江阁 + 河东 CBD 三层叠加'
          ],
          ruleText: '免费开放；逛完直接跨江回河东逛天心阁与东茅街茶馆，不走回头路。'
        }
      );
    }

    if (state.addQingshuitang) {
      day2Raw.push({
        id: 'd2-qingshuitang',
        day: 2,
        cat: 'sight',
        catLabel: '红色加餐 · 距酒店1.8km',
        name: '清水塘（毛泽东杨开慧故居 · 长沙历史馆）',
        shortName: '清水塘故居',
        area: '开福区 · 八一路 538 号',
        address: '长沙市开福区八一路 538 号中国共产党长沙历史馆',
        lat: 28.199383,
        lng: 112.989112,
        baseDur: 55,
        optional: true,
        energy: 1,
        stepsEst: 1800,
        photoIds: [],
        steps: [
          '参观 1938 年文夕大火中奇迹幸存的中共湘区委员会旧址（毛泽东杨开慧故居）与长沙党史陈列馆',
          '清幽安静游客少，离培元桥酒店仅 1.8km，非常适合补齐市区红色路线'
        ],
        ruleText: '⚠️ 2026 实况红线：免费须在「中国共产党长沙历史馆」预约，09:00–17:00 开放，【16:30 停止入馆】（周日正常开放）。'
      });
    }

    const tianxinStop = {
      id: 'd2-tianxin',
      day: 2,
      cat: 'sight',
      catLabel: state.d2Order === 'tea-first' ? '古城夜游 + 机位⑥' : '古城墙 + 机位⑥',
      name: state.d2Order === 'tea-first' ? '天心阁（日落余晖 + 18:30 夜场亮灯）' : '天心阁（长沙现存唯一古城墙）',
      shortName: '天心阁',
      area: '天心区 · 天心路 3 号（1号线南门口站）',
      address: '长沙市天心区天心路 3 号天心阁',
      lat: 28.186118,
      lng: 112.983493,
      baseDur: 85,
      optional: true,
      energy: 2,
      stepsEst: 2600,
      photoIds: ['p6'],
      steps: [
        '登明清古城墙栈道，参观三层飞檐主阁、崇烈门与古炮台，聆听文夕大火与长沙会战历史',
        state.d2Order === 'tea-first'
          ? '傍晚衔接 18:30 夜场亮灯与光影实景演艺，用 35–85mm 拍朱红古阁与现代城市夜景反差'
          : '下午斜阳扫过青砖垛口与斗拱，质感极强，逛完向北慢走 12 分钟即达东茅街茶馆！'
      ],
      ruleText: '2026 实况：外围公园免费，登阁日场 08:00–18:00（17:30 停入，约 ¥32）；夜场 18:30–22:00（21:30 停入）。距地铁 1 号线南门口(天心阁)站仅 700m。'
    };

    const teaStop = {
      id: 'd2-tea',
      day: 2,
      cat: 'food',
      catLabel: '市井慢时光',
      name: '东茅街茶馆（老厂房烟火茶桌收官）',
      shortName: '东茅街茶馆',
      area: '芙蓉区 · 东茅街附 023 号',
      address: '长沙市芙蓉区东茅街附 023 号',
      lat: 28.190183,
      lng: 112.979418,
      baseDur: 90,
      optional: true,
      energy: 1,
      stepsEst: 1100,
      photoIds: [],
      steps: [
        '坐进 1950 年代老厂房大茶馆，点一杯 ¥8 起的盖碗茶 + 葱油粑粑/瓜子，慢悠悠看片修图聊两天收获',
        '距地铁 1 号线黄兴广场站 1 号口步行 8 分钟 / 五一广场站 8 号口步行 10 分钟，回培元桥仅 1–2 站！'
      ],
      ruleText: '2026 实况：营业时间 07:00–21:00，周末下午人气极旺，建议主动与本地街坊拼方桌。'
    };

    if (state.d2Order === 'tea-first') {
      day2Raw.push(teaStop, tianxinStop);
    } else {
      day2Raw.push(tianxinStop, teaStop);
    }

    if (state.addChaozong) {
      day2Raw.push({
        id: 'd2-chaozong',
        day: 2,
        cat: 'walk',
        catLabel: '酒店步行 4 分',
        name: '潮宗街 Citywalk（400 年麻石老巷 & 手信收官）',
        shortName: '潮宗街老巷',
        area: '开福区 · 潮宗街/连升街（培元桥旁）',
        address: '长沙市开福区潮宗街历史文化街区',
        lat: 28.203101,
        lng: 112.973612,
        baseDur: 45,
        optional: true,
        energy: 1,
        stepsEst: 1900,
        photoIds: [],
        steps: [
          '回培元桥取行李前顺路逛酒店隔壁的 511 米古麻石街：打卡连升街九如里门坊、文化书社旧址、楠木厅 6 号',
          '独立文创、复古咖啡与不排队的茶颜家族店一站买齐伴手礼，走 4 分钟回酒店取箱子！'
        ],
        ruleText: '全天免费开放；就在培元桥 4 号口酒店旁，若周日晚航班较早可点击「跳过此站」直接回酒店取行李。'
      });
    }

    day2Raw.push({
      id: 'd2-depart',
      day: 2,
      cat: 'transit',
      catLabel: '取行李返程',
      name: '培元桥 4号口取行李 → 赴黄花机场返程',
      shortName: '培元桥→机场',
      area: '开福区培元桥4号口 → 黄花机场 T1/T2',
      address: HOTEL.address,
      lat: HOTEL.lat,
      lng: HOTEL.lng,
      baseDur: isMetroAir ? 65 : 50,
      optional: false,
      energy: 1,
      stepsEst: 1200,
      photoIds: [],
      steps: [
        '回到「培元桥地铁站 4 号口」酒店前台取回寄存行李，检查身份证、充电宝与相机装备',
        isMetroAir
          ? '进站坐 1 号线（往金盆丘方向）仅 1 站至「文昌阁站」→ 站内换乘 6 号线直达「黄花机场 T1/T2」（约 55 分钟，¥6/人，完全不怕晚高峰堵车！）'
          : `酒店门口打网约车赴黄花机场 T1/T2（约 40–48 分钟，${splitTaxi(75)}，周日傍晚建议多预留 15 分钟路况冗余）`
      ],
      ruleText: '国内航班建议至少提前 2.5 小时从培元桥酒店出发；6 号线机场末班约 23:00。',
      returnHotel: '✈️ 培元桥 4 号口回机场最大优势：1 号线往北 1 站即文昌阁换 6 号线，直通航站楼无需绕行五一广场！'
    });

    // ---- Cascade Time Engine & A->B Transit Computation ----
    function processDay(rawStops) {
      const processed = [];
      let prevActive = null;

      rawStops.forEach((raw) => {
        const isSkipped = Boolean(state.skippedStops[raw.id]) && raw.optional;
        const delta = Number(state.durationDeltas[raw.id] || 0);
        const durMin = Math.max(20, raw.baseDur + delta);
        const distHotelKm = Number(haversineKm(HOTEL.lat, HOTEL.lng, raw.lat, raw.lng).toFixed(2));

        let transitFromPrev = null;
        let startMin;

        if (!prevActive) {
          startMin = raw.fixedStartMin || (raw.day === 1 ? 570 : 540);
        } else {
          transitFromPrev = resolveTransit(prevActive, raw, n);
          if (isSkipped) {
            startMin = prevActive.endMin;
          } else {
            // Smooth start to nearest 5 min or exact arrival
            const rawStart = prevActive.endMin + transitFromPrev.durMin;
            // For d1-lunch if arriving early before 10:55, wait until 11:00 opening
            if (raw.id === 'd1-lunch' && rawStart < 11 * 60) {
              startMin = 11 * 60;
            } else {
              startMin = Math.ceil(rawStart / 5) * 5;
            }
          }
        }

        const endMin = isSkipped ? startMin : startMin + durMin;
        const stopObj = {
          ...raw,
          isSkipped,
          delta,
          durMin,
          startMin,
          endMin,
          distHotelKm,
          transitFromPrev,
          order: 0
        };

        processed.push(stopObj);
        if (!isSkipped) prevActive = stopObj;
      });

      let order = 1;
      processed.forEach(s => {
        if (!s.isSkipped) s.order = order++;
      });
      return processed;
    }

    const day1 = processDay(day1Raw);
    const day2 = processDay(day2Raw);
    const allStops = [...day1, ...day2];
    const activeStops = allStops.filter(s => !s.isSkipped);

    // ---- Real 2026 Feasibility Validator ----
    const alerts = [];
    const conflictStopIds = new Set();

    activeStops.forEach(s => {
      if (s.id === 'd1-yishi' && s.startMin > 15 * 60 + 45) {
        conflictStopIds.add(s.id);
        alerts.push({
          level: 'danger',
          stopId: s.id,
          text: `第一师范预计 ${fmtMin(s.startMin)} 到达，可能错过 16:00 停止入场红线！建议缩短橘子洲/午饭时长。`
        });
      }
      if (s.id === 'd1-qiatongxue' && (s.startMin > 17 * 60 + 22 || s.endMin < 17 * 60 + 35)) {
        conflictStopIds.add(s.id);
        alerts.push({
          level: 'warn',
          stopId: s.id,
          text: `恰同学广场当前排在 ${fmtMin(s.startMin)}–${fmtMin(s.endMin)}，未完整覆盖 17:32 日落黄金窗！`
        });
      }
      if (s.id === 'd1-dufu' && (s.startMin > 18 * 60 + 20 || s.endMin < 18 * 60 + 5)) {
        conflictStopIds.add(s.id);
        alerts.push({
          level: 'warn',
          stopId: s.id,
          text: `杜甫江阁当前排在 ${fmtMin(s.startMin)}–${fmtMin(s.endMin)}，可能错过 18:00 亮灯与 18:00–18:30 蓝调窗口！`
        });
      }
      if (s.id === 'd1-night' && s.endMin > 23 * 60 && state.nightStyle !== 'chaozong') {
        alerts.push({
          level: 'info',
          stopId: s.id,
          text: `周六夜生活预计 ${fmtMin(s.endMin)} 结束（晚于地铁1号线约23:00末班），回培元桥建议改骑共享单车或外围叫车。`
        });
      }
      if (s.id === 'd2-qingshuitang' && s.startMin > 16 * 60 + 10) {
        conflictStopIds.add(s.id);
        alerts.push({
          level: 'danger',
          stopId: s.id,
          text: `清水塘故居预计 ${fmtMin(s.startMin)} 到达，极可能错过 16:30 停止入馆！请提前出发或缩短前序停留。`
        });
      }
      if (s.id === 'd2-tianxin') {
        if (state.d2Order === 'tianxin-first' && s.startMin > 17 * 60 + 15) {
          conflictStopIds.add(s.id);
          alerts.push({
            level: 'danger',
            stopId: s.id,
            text: `天心阁日场 17:30 停止入场，当前预计 ${fmtMin(s.startMin)} 到达，建议切换「先茶馆→天心阁夜游」或压缩上午时间！`
          });
        }
        if (state.d2Order === 'tea-first' && s.startMin > 21 * 60) {
          conflictStopIds.add(s.id);
          alerts.push({
            level: 'danger',
            stopId: s.id,
            text: `天心阁夜场 21:30 停止入场，当前排期过晚！`
          });
        }
      }
      if (s.id === 'd2-tea' && s.endMin > 21 * 60) {
        conflictStopIds.add(s.id);
        alerts.push({
          level: 'warn',
          stopId: s.id,
          text: `东茅街茶馆 21:00 打烊，当前排至 ${fmtMin(s.endMin)}，建议提前结束。`
        });
      }
    });

    const d1Night = activeStops.find(s => s.id === 'd1-night');
    if (state.maoPlan === 'shaoshan' && d1Night && d1Night.endMin > 23 * 60 + 30) {
      alerts.push({
        level: 'warn',
        stopId: 'd2-shaoshan',
        text: `已选周日 07:15 高铁赴韶山，但周六夜生活排至 ${fmtMin(d1Night.endMin)}，睡眠不足 6 小时，建议提前回培元桥休息或改回市区版！`
      });
    }

    // ---- Total Route Distance & Steps ----
    let totalRouteKm = 0;
    let totalSteps = 0;
    let cityTransitPerPerson = 0;

    activeStops.forEach(s => {
      totalSteps += s.stepsEst;
      if (s.transitFromPrev) {
        totalRouteKm += s.transitFromPrev.distKm;
        cityTransitPerPerson += s.transitFromPrev.costPer;
      }
    });
    // Add hotel -> Day2 first stop leg distance & fare
    const firstD2 = activeStops.find(s => s.day === 2);
    if (firstD2) {
      totalRouteKm += firstD2.distHotelKm;
      cityTransitPerPerson += state.maoPlan === 'shaoshan' ? 4 : (n >= 2 ? Math.ceil(18 / n) : 3);
    }

    // ---- Linked Budget Engine ----
    const roomsNeeded = Math.ceil(n / 2);
    const hotelPerPerson = Math.round((state.hotelRoomPrice * roomsNeeded) / n);
    const airportRoundPerPerson = isMetroAir ? 12 : Math.round((75 * 2) / n);
    const shaoshanPerPerson = state.maoPlan === 'shaoshan' ? 80 : 0;

    const activeIds = new Set(activeStops.map(s => s.id));
    let ticketsPerPerson = 0;
    if (activeIds.has('d1-juzizhou')) ticketsPerPerson += state.juziTrain === 'round' ? 40 : 25;
    if (activeIds.has('d1-dufu') && state.optDufuIn) ticketsPerPerson += 18;
    if (activeIds.has('d2-yuelu')) {
      if (state.optShuyuan) ticketsPerPerson += 40;
      ticketsPerPerson += state.yueluDescent === 'east-cable' ? 40 : 20;
    }
    if (activeIds.has('d2-tianxin') && state.optTianxin) ticketsPerPerson += 32;

    const transitPerPerson = airportRoundPerPerson + cityTransitPerPerson + shaoshanPerPerson;
    const foodPerPerson = state.foodTier;
    const plannedPerPerson = hotelPerPerson + foodPerPerson + ticketsPerPerson + transitPerPerson;

    let actualTotalRecorded = 0;
    allStops.forEach(s => {
      const v = Number(state.actualCosts[s.id] || 0);
      if (v > 0) actualTotalRecorded += v;
    });

    // ---- Dynamic Checklist & Camera Gear Engine ----
    const chosenSpots = PHOTO_SPOTS.filter(p => state.selectedPhotos[p.id]);
    const gearSet = new Set();
    chosenSpots.forEach(p => p.gear.forEach(g => gearSet.add(g)));
    const gearSummary = gearSet.size ? Array.from(gearSet).join(' + ') : '轻装手机拍摄即可';

    const checklist = [
      {
        id: 'ck-juzi-yuelu',
        urgent: true,
        title: state.maoPlan === 'city'
          ? '预约「橘子洲(周六12-17点场)」+「岳麓山(周日上午)」'
          : '预约「橘子洲(周六12-17点场)」入园资格',
        desc: '微信公众号「岳麓山橘子洲旅游区」提前 3 天 00:00 放号；橘子洲严格绑定时段，无现场通道，必带身份证原件！'
      }
    ];

    if (state.maoPlan === 'city' && state.optShuyuan) {
      checklist.push({
        id: 'ck-shuyuan',
        urgent: true,
        title: '【单独预约】岳麓书院门票（¥40，与岳麓山系统不互通！）',
        desc: '微信公众号「岳麓书院」单独实名预约；周末极易售罄，切忌以为约了岳麓山就能进书院！'
      });
    }

    if (state.maoPlan === 'city' && activeIds.has('d1-yishi')) {
      checklist.push({
        id: 'ck-yishi',
        urgent: true,
        title: '预约「湖南第一师范（城南书院）」周六下午场',
        desc: '免费实名预约，注意 16:00 停止入场（已排在 15:00 抵达留足冗余）。'
      });
    }

    if (state.maoPlan === 'shaoshan') {
      checklist.push({
        id: 'ck-shaoshan',
        urgent: true,
        title: '预约「天下韶山」毛泽东故居 + 订 12306 早班往返高铁',
        desc: '长沙南 ↔ 韶山南高铁约 23–30 分钟（¥22起），故居在「天下韶山」小程序提前实名预约。'
      });
    }

    if (state.addQingshuitang) {
      checklist.push({
        id: 'ck-qingshuitang',
        urgent: true,
        title: '预约「清水塘 · 中国共产党长沙历史馆」（周日16:30停入）',
        desc: '免费预约，距培元桥酒店仅 1.8km，刷身份证入园。'
      });
    }

    checklist.push(
      {
        id: 'ck-hotel',
        urgent: false,
        title: '核对「培元桥地铁站 4 号口」酒店订单与行李寄存',
        desc: '周六 10:30 左右到店若未到入住时间可先免费寄存大件行李；周日退房后再寄存，傍晚取完直奔 1→6 号线去机场。'
      },
      {
        id: 'ck-metro',
        urgent: false,
        title: '开通长沙地铁乘车码（支付宝/微信/湘行一卡通）',
        desc: '机场 6 号线、酒店 1 号线、橘子洲 2 号线、碧沙湖/湖大 4 号线全网一码刷卡直通。'
      },
      {
        id: 'ck-gear',
        urgent: false,
        title: `摄影器材清单（已按你勾选的 ${chosenSpots.length} 个机位自动生成）`,
        desc: `必备装备：${gearSummary} + 相机备用电池（11月底江边风大低温耗电快）。`
      },
      {
        id: 'ck-queue',
        urgent: false,
        title: '设好 2 个手机取号闹钟：周六 10:35（午饭）& 20:30（夜宵）',
        desc: '10:35 笨萝卜/费大厨线上取号；若去冬瓜山，20:30 给盟重烧烤提前取号免排长龙。'
      }
    );

    const doneCount = activeStops.filter(s => state.doneStops[s.id]).length;
    const nextStop = activeStops.find(s => !state.doneStops[s.id]) || null;

    return {
      day1,
      day2,
      allStops,
      activeStops,
      alerts,
      conflictStopIds,
      totalRouteKm: Number(totalRouteKm.toFixed(1)),
      totalSteps,
      doneCount,
      nextStop,
      budget: {
        roomsNeeded,
        hotelPerPerson,
        foodPerPerson,
        ticketsPerPerson,
        transitPerPerson,
        plannedPerPerson,
        plannedTeam: plannedPerPerson * n,
        actualTotalRecorded
      },
      checklist,
      chosenSpotsCount: chosenSpots.length
    };
  }

  // ==================== 5. Dual-Mode Map Engine ====================
  function initLeafletMap() {
    if (leafletMap || typeof L === 'undefined') return;

    leafletMap = L.map('leaflet-map', {
      center: [28.191, 112.966],
      zoom: 13,
      zoomControl: true,
      attributionControl: true
    });

    // 高德高清标准中文矢量地图（GCJ-02，大陆/微信秒开）
    tileLayers.gaode = L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=8&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        minZoom: 11,
        attribution: '© 高德地图 GCJ-02'
      }
    );

    // 高德高清卫星影像 + 中文路网注记叠加
    tileLayers.satBase = L.tileLayer(
      'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        minZoom: 11,
        attribution: '© 高德卫星影像'
      }
    );
    tileLayers.satLabels = L.tileLayer(
      'https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        minZoom: 11
      }
    );

    tileLayers.gaode.addTo(leafletMap);

    mapGroups.radius = L.layerGroup().addTo(leafletMap);
    mapGroups.metro = L.layerGroup().addTo(leafletMap);
    mapGroups.routes = L.layerGroup().addTo(leafletMap);
    mapGroups.stops = L.layerGroup().addTo(leafletMap);
    mapGroups.photos = L.layerGroup().addTo(leafletMap);
    mapGroups.hotel = L.layerGroup().addTo(leafletMap);
    mapGroups.anim = L.layerGroup().addTo(leafletMap);
  }

  function applyMapMode() {
    const topoWrap = document.getElementById('topo-map-wrap');
    if (state.mapMode === 'topo') {
      topoWrap.classList.add('visible');
      renderTopoSvg();
    } else {
      topoWrap.classList.remove('visible');
      initLeafletMap();
      if (leafletMap) {
        [tileLayers.gaode, tileLayers.satBase, tileLayers.satLabels].forEach(l => {
          if (l && leafletMap.hasLayer(l)) leafletMap.removeLayer(l);
        });
        if (state.mapMode === 'satellite') {
          tileLayers.satBase.addTo(leafletMap);
          tileLayers.satLabels.addTo(leafletMap);
        } else {
          tileLayers.gaode.addTo(leafletMap);
        }
        setTimeout(() => leafletMap.invalidateSize(), 60);
      }
    }
  }

  function renderLeafletLayers() {
    if (!leafletMap) return;
    Object.values(mapGroups).forEach(g => g.clearLayers());
    markerRegistry = {};

    // 1. Hotel HQ 1km & 3km radius rings
    if (state.showRadius) {
      L.circle([HOTEL.lat, HOTEL.lng], {
        radius: 1000,
        color: '#1b7a4b',
        weight: 1.4,
        dashArray: '5 5',
        fillColor: '#1b7a4b',
        fillOpacity: 0.06
      }).addTo(mapGroups.radius);
      L.circle([HOTEL.lat, HOTEL.lng], {
        radius: 3000,
        color: '#1b7a4b',
        weight: 1.1,
        dashArray: '4 6',
        fillOpacity: 0.015
      }).addTo(mapGroups.radius);
    }

    // 2. Metro Lines 1 / 2 / 4 / 6
    if (state.showMetro) {
      METRO_LINES.forEach(line => {
        const latlngs = line.stations.map(st => [st.lat, st.lng]);
        L.polyline(latlngs, {
          color: line.color,
          weight: 3,
          opacity: 0.55,
          dashArray: line.id === 'line6' ? '6 4' : null
        }).addTo(mapGroups.metro);

        line.stations.forEach(st => {
          if (st.name.includes('方向')) return;
          L.circleMarker([st.lat, st.lng], {
            radius: st.transfer ? 5 : 3.5,
            color: line.color,
            weight: 2,
            fillColor: '#ffffff',
            fillOpacity: 1
          })
            .bindTooltip(`${st.name}${st.transfer ? ` (${st.transfer})` : ''}`, {
              direction: 'top',
              offset: [0, -5]
            })
            .addTo(mapGroups.metro);
        });
      });
    }

    // 3. Route Polylines (Day 1 & Day 2)
    [1, 2].forEach(day => {
      if (state.mapDay !== 'all' && Number(state.mapDay) !== day) return;
      const dayActive = model.activeStops.filter(s => s.day === day);
      if (dayActive.length < 2) return;

      const pts = dayActive.map(s => [s.lat, s.lng]);
      // For Day 2, visually show start line from Peiyuanqiao Hotel HQ to first Day 2 stop
      if (day === 2) pts.unshift([HOTEL.lat, HOTEL.lng]);

      L.polyline(pts, {
        color: day === 1 ? '#c84326' : '#0f766e',
        weight: 4,
        opacity: 0.88,
        dashArray: day === 2 ? '8 6' : null
      }).addTo(mapGroups.routes);
    });

    // 4. Hotel HQ Marker
    const hotelIcon = L.divIcon({
      className: '',
      html: `<div class="cs-marker hotel-pin" title="${HOTEL.name}">🏨</div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17]
    });
    const hMarker = L.marker([HOTEL.lat, HOTEL.lng], { icon: hotelIcon, zIndexOffset: 800 })
      .addTo(mapGroups.hotel)
      .bindPopup(`
        <div class="popup-box">
          <div class="popup-title">🏨 酒店大本营 · 培元桥地铁站 4号口</div>
          <div>${HOTEL.address}</div>
          <div style="color:var(--hotel); font-weight:600;">北1站文昌阁换6号线直达机场 · 南1站五一广场 · 步行4分潮宗街</div>
          <div class="popup-actions">
            <a class="btn btn-xs btn-primary" href="${buildAmapUrl(HOTEL.lat, HOTEL.lng, '培元桥地铁站4号口')}" target="_blank" rel="noopener">🧭 高德导航 ↗</a>
            <button type="button" class="btn btn-xs" onclick="window.__csAction('tab','hub')">查看枢纽辐射表</button>
          </div>
        </div>
      `);
    hMarker.on('click', () => updateInspectorForHotel());

    // 5. Stop Markers
    model.activeStops.forEach(stop => {
      if (state.mapDay !== 'all' && Number(state.mapDay) !== stop.day) return;
      const isDone = Boolean(state.doneStops[stop.id]);
      const isSel = state.selectedStopId === stop.id;

      // Offset slightly if stop sits directly on Hotel HQ so Hotel badge remains clickable
      const onHotel = stop.lat === HOTEL.lat && stop.lng === HOTEL.lng;
      const lat = onHotel ? stop.lat + (stop.day === 1 ? 0.0011 : -0.0011) : stop.lat;
      const lng = onHotel ? stop.lng + 0.0014 : stop.lng;

      const icon = L.divIcon({
        className: '',
        html: `<div class="cs-marker stop-d${stop.day}${isDone ? ' stop-done' : ''}${isSel ? ' selected' : ''}">${isDone ? '✓' : stop.order}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const m = L.marker([lat, lng], { icon, zIndexOffset: isSel ? 700 : 400 })
        .addTo(mapGroups.stops)
        .bindPopup(`
          <div class="popup-box">
            <div class="popup-title">D${stop.day}-${stop.order} ${stop.name}</div>
            <div class="tabular">⏱ ${fmtMin(stop.startMin)}–${fmtMin(stop.endMin)} · 距培元桥酒店 ${stop.distHotelKm} km</div>
            <div>${stop.steps[0] || ''}</div>
            <div class="popup-actions">
              <button type="button" class="btn btn-xs btn-guide" onclick="window.__csAction('guide','${stop.id}')">🎧 听本站导游讲解</button>
              <a class="btn btn-xs btn-primary" href="${buildAmapUrl(stop.lat, stop.lng, stop.shortName)}" target="_blank" rel="noopener">🧭 高德导航 ↗</a>
            </div>
          </div>
        `);

      m.on('click', () => selectStop(stop.id, { panMap: false, switchTab: true }));
      markerRegistry[stop.id] = m;
    });

    // 6. Photo Spot Markers
    if (state.showPhoto) {
      PHOTO_SPOTS.forEach(spot => {
        if (state.mapDay !== 'all' && Number(state.mapDay) !== spot.day) return;
        const isSel = state.selectedPhotoId === spot.id;
        const icon = L.divIcon({
          className: '',
          html: `<div class="cs-marker photo-pin${isSel ? ' selected' : ''}"><span>${spot.index}</span></div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11]
        });

        const m = L.marker([spot.lat + 0.0007, spot.lng - 0.0007], { icon, zIndexOffset: isSel ? 750 : 300 })
          .addTo(mapGroups.photos)
          .bindPopup(`
            <div class="popup-box">
              <div class="popup-title">📷 机位 ${spot.index} · ${spot.name}</div>
              <div><strong>焦段：</strong>${spot.focal} · ${spot.direction}</div>
              <div><strong>最佳时段：</strong>${spot.bestTime}</div>
              <div class="popup-actions">
                <a class="btn btn-xs btn-primary" href="${buildAmapUrl(spot.lat, spot.lng, spot.shortName)}" target="_blank" rel="noopener">🧭 高德导航 ↗</a>
                <button type="button" class="btn btn-xs" onclick="window.__csAction('photo','${spot.id}')">看机位构图</button>
              </div>
            </div>
          `);
        m.on('click', () => selectPhotoSpot(spot.id, { panMap: false, switchTab: true }));
      });
    }
  }

  // ---- True-Proportion SVG Metro Topology Map (Mode 3, works 100% offline!) ----
  const TOPO_BOUNDS = { minLat: 28.156, maxLat: 28.238, minLng: 112.922, maxLng: 113.005 };
  function geoToSvg(lat, lng) {
    const x = ((lng - TOPO_BOUNDS.minLng) / (TOPO_BOUNDS.maxLng - TOPO_BOUNDS.minLng)) * 580 + 30;
    const y = ((TOPO_BOUNDS.maxLat - lat) / (TOPO_BOUNDS.maxLat - TOPO_BOUNDS.minLat)) * 560 + 30;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  }

  function renderTopoSvg() {
    const svg = document.getElementById('topo-svg');
    if (!svg) return;

    // Real-coordinate Xiangjiang riverbanks & Orange Isle polygon
    const westBank = [[28.242, 112.963], [28.222, 112.963], [28.205, 112.962], [28.188, 112.956], [28.170, 112.954], [28.154, 112.952]];
    const eastBank = [[28.154, 112.964], [28.170, 112.965], [28.188, 112.967], [28.205, 112.970], [28.222, 112.972], [28.242, 112.973]];
    const riverPoly = [...westBank, ...eastBank].map(([a, b]) => geoToSvg(a, b).join(',')).join(' ');

    const orangeIsle = [
      [28.204, 112.9625], [28.195, 112.9635], [28.180, 112.9625], [28.1665, 112.9605],
      [28.167, 112.9585], [28.180, 112.9595], [28.195, 112.9605]
    ].map(([a, b]) => geoToSvg(a, b).join(',')).join(' ');

    const yueluShape = [
      [28.197, 112.944], [28.191, 112.927], [28.178, 112.924], [28.168, 112.936], [28.179, 112.947]
    ].map(([a, b]) => geoToSvg(a, b).join(',')).join(' ');

    const [hx, hy] = geoToSvg(HOTEL.lat, HOTEL.lng);

    let html = `
      <g id="topo-viewport" transform="translate(${topoView.tx}, ${topoView.ty}) scale(${topoView.scale})">
        <!-- Yuelu Mountain Terrain -->
        <polygon points="${yueluShape}" fill="var(--day2)" opacity="0.13" stroke="var(--day2)" stroke-opacity="0.35" stroke-width="1.2" />
        <text x="${geoToSvg(28.189, 112.932)[0]}" y="${geoToSvg(28.189, 112.932)[1]}" fill="var(--ink-muted)" font-size="11" font-weight="600" text-anchor="middle">岳麓山风景区</text>

        <!-- Xiangjiang River -->
        <polygon points="${riverPoly}" fill="var(--metro-2)" opacity="0.14" stroke="var(--metro-2)" stroke-opacity="0.32" stroke-width="1.2" />
        <text x="${geoToSvg(28.220, 112.967)[0]}" y="${geoToSvg(28.220, 112.967)[1]}" fill="var(--metro-2)" font-size="11" font-weight="700" text-anchor="middle" opacity="0.7">湘 江</text>

        <!-- Orange Isle -->
        <polygon points="${orangeIsle}" fill="var(--hotel)" opacity="0.26" stroke="var(--hotel)" stroke-width="1" />

        <!-- Key River Crossings -->
        <line x1="${geoToSvg(28.196, 112.952)[0]}" y1="${geoToSvg(28.196, 112.952)[1]}" x2="${geoToSvg(28.195, 112.976)[0]}" y2="${geoToSvg(28.195, 112.976)[1]}" stroke="var(--border)" stroke-width="5" />
        <text x="${geoToSvg(28.199, 112.964)[0]}" y="${geoToSvg(28.199, 112.964)[1]}" fill="var(--ink-muted)" font-size="10" text-anchor="middle">橘子洲大桥</text>
        <line x1="${geoToSvg(28.206, 112.955)[0]}" y1="${geoToSvg(28.206, 112.955)[1]}" x2="${hx}" y2="${hy}" stroke="var(--hotel)" stroke-width="2" stroke-dasharray="3 3" opacity="0.55" />
        <text x="${geoToSvg(28.209, 112.965)[0]}" y="${geoToSvg(28.209, 112.965)[1]}" fill="var(--hotel)" font-size="9.5" text-anchor="middle">营盘路过江隧道</text>
    `;

    // Hotel 1km & 3km rings
    if (state.showRadius) {
      html += `
        <circle cx="${hx}" cy="${hy}" r="56" fill="var(--hotel)" fill-opacity="0.06" stroke="var(--hotel)" stroke-dasharray="4 4" stroke-width="1" />
        <circle cx="${hx}" cy="${hy}" r="165" fill="none" stroke="var(--hotel)" stroke-dasharray="3 6" stroke-width="0.9" opacity="0.5" />
      `;
    }

    // Metro Lines
    if (state.showMetro) {
      METRO_LINES.forEach(line => {
        const visibleStations = line.stations.filter(st => st.lng <= TOPO_BOUNDS.maxLng + 0.008);
        const pts = visibleStations.map(st => geoToSvg(st.lat, st.lng).join(',')).join(' ');
        html += `<polyline points="${pts}" fill="none" stroke="${line.color}" stroke-width="2.6" opacity="0.45" ${line.id === 'line6' ? 'stroke-dasharray="5 3"' : ''} />`;
        visibleStations.forEach(st => {
          const [sx, sy] = geoToSvg(st.lat, st.lng);
          html += `
            <circle cx="${sx}" cy="${sy}" r="${st.transfer ? 4 : 2.8}" fill="var(--surface)" stroke="${line.color}" stroke-width="1.8" />
            <text x="${sx + 6}" y="${sy + 3}" fill="var(--ink-muted)" font-size="9.5">${st.name}</text>
          `;
        });
      });
    }

    // Route Polylines
    [1, 2].forEach(day => {
      if (state.mapDay !== 'all' && Number(state.mapDay) !== day) return;
      const list = model.activeStops.filter(s => s.day === day && s.lng <= TOPO_BOUNDS.maxLng + 0.01);
      if (list.length < 2) return;
      const pts = list.map(s => geoToSvg(s.lat, s.lng));
      if (day === 2) pts.unshift([hx, hy]);
      const pStr = pts.map(p => p.join(',')).join(' ');
      html += `<polyline points="${pStr}" fill="none" stroke="${day === 1 ? 'var(--day1)' : 'var(--day2)'}" stroke-width="3.2" ${day === 2 ? 'stroke-dasharray="7 5"' : ''} opacity="0.9" />`;
    });

    // Hotel HQ Pin
    html += `
      <g style="cursor:pointer;" onclick="window.__csAction('hotel')">
        <circle cx="${hx}" cy="${hy}" r="16" fill="var(--hotel)" opacity="0.2" />
        <rect x="${hx - 11}" y="${hy - 11}" width="22" height="22" rx="6" fill="var(--hotel)" stroke="#fff" stroke-width="2" />
        <text x="${hx}" y="${hy + 4}" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">宿</text>
        <text x="${hx + 15}" y="${hy - 4}" font-size="11" font-weight="700" fill="var(--hotel)">培元桥4口酒店</text>
      </g>
    `;

    // Stop Nodes
    model.activeStops.forEach(stop => {
      if (state.mapDay !== 'all' && Number(state.mapDay) !== stop.day) return;
      if (stop.lng > TOPO_BOUNDS.maxLng + 0.01) return;
      let [x, y] = geoToSvg(stop.lat, stop.lng);
      if (stop.lat === HOTEL.lat && stop.lng === HOTEL.lng) {
        x += 18;
        y += stop.day === 1 ? -14 : 16;
      }
      const isDone = Boolean(state.doneStops[stop.id]);
      const isSel = state.selectedStopId === stop.id;
      const col = isDone ? 'var(--success)' : (stop.day === 1 ? 'var(--day1)' : 'var(--day2)');
      html += `
        <g style="cursor:pointer;" onclick="window.__csAction('stop','${stop.id}')">
          ${isSel ? `<circle cx="${x}" cy="${y}" r="16" fill="${col}" opacity="0.25" />` : ''}
          <circle cx="${x}" cy="${y}" r="${isSel ? 12 : 10}" fill="${col}" stroke="#fff" stroke-width="2" />
          <text x="${x}" y="${y + 4}" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700">${isDone ? '✓' : stop.order}</text>
          <text x="${x + 13}" y="${y + 4}" fill="var(--ink)" font-size="10.5" font-weight="${isSel ? '700' : '600'}">${stop.shortName}</text>
        </g>
      `;
    });

    // Photo Spots with Sightline Cones
    if (state.showPhoto) {
      PHOTO_SPOTS.forEach(spot => {
        if (state.mapDay !== 'all' && Number(state.mapDay) !== spot.day) return;
        const [px, py] = geoToSvg(spot.lat, spot.lng);
        const isSel = state.selectedPhotoId === spot.id;
        const rad = ((spot.bearingDeg - 90) * Math.PI) / 180;
        const tx = px + Math.cos(rad) * 32;
        const ty = py + Math.sin(rad) * 32;
        html += `
          <g style="cursor:pointer;" onclick="window.__csAction('photo','${spot.id}')">
            <line x1="${px}" y1="${py}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="var(--photo)" stroke-width="1.6" stroke-dasharray="3 2" opacity="0.7" />
            <rect x="${px - 6}" y="${py - 6}" width="12" height="12" rx="2" transform="rotate(45 ${px} ${py})" fill="var(--photo)" stroke="#fff" stroke-width="${isSel ? 2.5 : 1.5}" />
          </g>
        `;
      });
    }

    html += `</g>`;
    svg.innerHTML = html;
  }

  function updateInspectorForStop(stop) {
    document.getElementById('insp-title').textContent = `D${stop.day}-${stop.order} · ${stop.name}`;
    document.getElementById('insp-meta').textContent = `⏱ ${fmtMin(stop.startMin)}–${fmtMin(stop.endMin)} · 距培元桥酒店 ${stop.distHotelKm} km`;
    document.getElementById('insp-desc').textContent = stop.transitFromPrev
      ? `【接驳】${stop.transitFromPrev.detail}`
      : (stop.startTransitFromHotel || stop.steps[0]);

    document.getElementById('insp-actions').innerHTML = `
      <a class="btn btn-xs btn-primary" href="${buildAmapUrl(stop.lat, stop.lng, stop.shortName)}" target="_blank" rel="noopener">🧭 高德地图导航 ↗</a>
      <button type="button" class="btn btn-xs btn-guide" onclick="window.__csAction('guide','${stop.id}')">🎧 听本站导游讲解</button>
      <button type="button" class="btn btn-xs" onclick="window.__csAction('done','${stop.id}')">${state.doneStops[stop.id] ? '✓ 已打卡（取消）' : '○ 标记打卡'}</button>
    `;
  }

  function updateInspectorForPhoto(spot) {
    const dist = haversineKm(HOTEL.lat, HOTEL.lng, spot.lat, spot.lng).toFixed(2);
    document.getElementById('insp-title').textContent = `📷 机位 ${spot.index} · ${spot.name}`;
    document.getElementById('insp-meta').textContent = `${spot.focal} · ${spot.direction} · 距酒店 ${dist} km`;
    document.getElementById('insp-desc').textContent = `【${spot.bestTime}】${spot.composition}`;
    document.getElementById('insp-actions').innerHTML = `
      <a class="btn btn-xs btn-primary" href="${buildAmapUrl(spot.lat, spot.lng, spot.shortName)}" target="_blank" rel="noopener">🧭 导航到机位 ↗</a>
      <button type="button" class="btn btn-xs" onclick="window.__csAction('stop','${spot.linkedStopId}')">查看关联行程站</button>
    `;
  }

  function updateInspectorForHotel() {
    document.getElementById('insp-title').textContent = `🏨 ${HOTEL.name}`;
    document.getElementById('insp-meta').textContent = '1号线培元桥4口 · 北1站文昌阁(6号线) · 南1站五一广场';
    document.getElementById('insp-desc').textContent = HOTEL.highlights[0] + ' ' + HOTEL.highlights[2];
    document.getElementById('insp-actions').innerHTML = `
      <a class="btn btn-xs btn-primary" href="${buildAmapUrl(HOTEL.lat, HOTEL.lng, '培元桥地铁站4号口')}" target="_blank" rel="noopener">🧭 高德导航回酒店 ↗</a>
      <button type="button" class="btn btn-xs btn-hotel" onclick="window.__csAction('tab','hub')">查看培元桥全城辐射表</button>
    `;
  }

  function fitMapToRoute() {
    if (state.mapMode === 'topo') {
      topoView.scale = 1; topoView.tx = 0; topoView.ty = 0;
      renderTopoSvg();
      return;
    }
    if (!leafletMap) return;
    const pts = [[HOTEL.lat, HOTEL.lng]];
    model.activeStops.forEach(s => {
      if (state.mapDay === 'all' || Number(state.mapDay) === s.day) {
        if (s.id !== 'd2-shaoshan') pts.push([s.lat, s.lng]);
      }
    });
    if (pts.length > 1) {
      leafletMap.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 });
    }
  }

  // ==================== 6. Interactive Selection & Linking ====================
  function selectStop(stopId, opts = {}) {
    const { panMap = true, switchTab = false, scrollCard = false } = opts;
    const stop = model.allStops.find(s => s.id === stopId);
    if (!stop) return;

    state.selectedStopId = stopId;
    state.selectedPhotoId = null;
    state.guideStopId = stopId;

    if (switchTab) {
      activateTab(stop.day === 1 ? 'day1' : 'day2');
    }

    updateInspectorForStop(stop);
    renderLeafletLayers();
    if (state.mapMode === 'topo') renderTopoSvg();
    renderDayTimeline(1);
    renderDayTimeline(2);
    renderGuidePanel();

    if (panMap && leafletMap && state.mapMode !== 'topo') {
      leafletMap.flyTo([stop.lat, stop.lng], Math.max(leafletMap.getZoom(), 14), { duration: 0.55 });
      if (markerRegistry[stopId]) {
        setTimeout(() => markerRegistry[stopId].openPopup(), 450);
      }
    }

    if (scrollCard) {
      const card = document.querySelector(`.stop-card[data-stop-id="${stopId}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function selectPhotoSpot(photoId, opts = {}) {
    const { panMap = true, switchTab = false } = opts;
    const spot = PHOTO_SPOTS.find(p => p.id === photoId);
    if (!spot) return;

    state.selectedPhotoId = photoId;
    state.selectedStopId = null;
    if (switchTab) activateTab('photo');

    updateInspectorForPhoto(spot);
    renderLeafletLayers();
    if (state.mapMode === 'topo') renderTopoSvg();
    renderPhotoPanel();

    if (panMap && leafletMap && state.mapMode !== 'topo') {
      leafletMap.flyTo([spot.lat, spot.lng], 15, { duration: 0.55 });
    }
  }

  // ==================== 7. Audio Tour Guide Engine (Web Speech API) ====================
  function getGuidePlaylist() {
    return model.activeStops.filter(s => NARRATIONS[s.id]);
  }

  function stopAudioGuide(hideDock = true) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    audioState.playing = false;
    audioState.paused = false;
    audioState.utterance = null;
    if (hideDock) {
      audioState.active = false;
      document.getElementById('audio-dock').classList.remove('active');
    }
    syncAudioDockUI();
  }

  function speakStopGuide(stopId, openGuideTab = false) {
    const stop = model.activeStops.find(s => s.id === stopId) || getGuidePlaylist()[0];
    if (!stop) return;
    const nar = NARRATIONS[stop.id];
    if (!nar) return;

    state.guideStopId = stop.id;
    selectStop(stop.id, { panMap: true, switchTab: false });
    if (openGuideTab) activateTab('guide');
    renderGuidePanel();

    audioState.active = true;
    audioState.stopId = stop.id;
    document.getElementById('audio-dock').classList.add('active');

    if (!('speechSynthesis' in window)) {
      audioState.playing = false;
      syncAudioDockUI('当前浏览器不支持语音合成，已为你打开完整图文导游精讲');
      showToast('已打开图文精讲（当前浏览器暂不支持自动朗读）');
      return;
    }

    window.speechSynthesis.cancel();
    const fullText = `第${stop.day}天第${stop.order}站，${nar.title}。沿途指引：${nar.enRoute}。深度讲解：${nar.story}。现场必看提示：${nar.details.join('；')}。`;
    const utter = new SpeechSynthesisUtterance(fullText);
    utter.lang = 'zh-CN';
    utter.rate = audioState.rate;

    const voices = window.speechSynthesis.getVoices() || [];
    const zhVoice = voices.find(v => /zh[-_]CN/i.test(v.lang)) || voices.find(v => /zh/i.test(v.lang));
    if (zhVoice) utter.voice = zhVoice;

    utter.onstart = () => {
      audioState.playing = true;
      audioState.paused = false;
      syncAudioDockUI();
    };
    utter.onend = () => {
      audioState.playing = false;
      audioState.paused = false;
      syncAudioDockUI();
      if (audioState.autoNext && audioState.active) {
        const list = getGuidePlaylist();
        const idx = list.findIndex(s => s.id === stop.id);
        if (idx >= 0 && idx < list.length - 1) {
          setTimeout(() => speakStopGuide(list[idx + 1].id, false), 900);
        } else {
          showToast('🎧 全程导游讲解已播报完毕！');
        }
      }
    };
    utter.onerror = () => {
      audioState.playing = false;
      syncAudioDockUI('语音播报被系统暂停，可点击「播报」重试或阅读下方图文精讲');
    };

    audioState.utterance = utter;
    audioState.playing = true;
    syncAudioDockUI();
    window.speechSynthesis.speak(utter);
  }

  function syncAudioDockUI(customSub) {
    const stop = model.activeStops.find(s => s.id === audioState.stopId);
    const nar = stop ? NARRATIONS[stop.id] : null;
    document.getElementById('audio-now-title').textContent = nar
      ? `🎧 D${stop.day}-${stop.order} ${nar.title}`
      : '随身导游待命';
    document.getElementById('audio-now-sub').textContent = customSub || (
      audioState.playing
        ? `正在语音精讲（${audioState.rate}x）· 地图已同步定位至本站`
        : audioState.paused
          ? '已暂停播报 · 点击继续'
          : '点击播报按钮即可收听本站沿途与历史深度讲解'
    );
    document.getElementById('audio-wave').classList.toggle('playing', audioState.playing);
    document.getElementById('btn-audio-toggle').textContent = audioState.playing ? '⏸ 暂停' : '▶ 播报';
    const mDot = document.getElementById('mnav-audio-dot');
    if (mDot) mDot.classList.toggle('live', audioState.active);
  }

  // ==================== 8. Render All Linked Views ====================
  function renderControls() {
    const map = {
      travelers: String(state.travelers),
      airportMode: state.airportMode,
      maoPlan: state.maoPlan,
      nightStyle: state.nightStyle,
      d2StartShift: String(state.d2StartShift),
      yueluDescent: state.yueluDescent,
      d2Order: state.d2Order,
      juziTrain: state.juziTrain
    };
    document.querySelectorAll('[data-ctrl]').forEach(btn => {
      btn.setAttribute('aria-pressed', map[btn.dataset.ctrl] === btn.dataset.val ? 'true' : 'false');
    });
    document.getElementById('chk-qingshuitang').checked = state.addQingshuitang;
    document.getElementById('chk-chaozong').checked = state.addChaozong;

    document.getElementById('ctrl-airport-hint').textContent = state.airportMode === 'metro'
      ? `6转1号线 52分 · ¥6/人`
      : `直达 40分 · 人均约 ¥${Math.ceil(75 / state.travelers)}`;
    document.getElementById('ctrl-mao-hint').textContent = state.maoPlan === 'city'
      ? (state.addQingshuitang ? '第一师范 + 清水塘' : '市区第一师范零折返')
      : '周日早 07:15 高铁往返';

    const nightHints = {
      bar: '骑行 8 分 / 1号线1站回培元桥',
      chaozong: '就在培元桥酒店步行 3 分钟！',
      food: '1号线南门口 3 站直回培元桥',
      river: '过银盆岭大桥 10 分直回培元桥'
    };
    document.getElementById('ctrl-night-hint').textContent = nightHints[state.nightStyle];
    document.getElementById('ctrl-yuelu-hint').textContent = state.maoPlan === 'shaoshan'
      ? '韶山版已置换岳麓山'
      : (state.yueluDescent === 'east-cable' ? '新索道下行¥40(滑道停运)' : '南线车¥20回南门干饭');

    // Sync Mobile 1-Line Active Scheme Summary Bar
    const mScheme = document.getElementById('mobile-scheme-text');
    if (mScheme) {
      const nightNames = { bar: '解放西/清吧', chaozong: '潮宗街微醺', food: '冬瓜山宵夜', river: '渔人码头' };
      const parts = [
        `${state.travelers}人`,
        state.airportMode === 'metro' ? '6转1号线' : '机场打车',
        state.maoPlan === 'city' ? '第一师范' : '高铁韶山',
        nightNames[state.nightStyle],
        `¥${model.budget.plannedPerPerson}/人`
      ];
      mScheme.textContent = parts.join(' · ');
    }
  }

  function renderTelemetryAndAlerts() {
    const total = model.activeStops.length;
    const done = model.doneCount;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const circ = 119.38;

    document.getElementById('kpi-ring-arc').setAttribute('stroke-dashoffset', String(circ * (1 - pct / 100)));
    document.getElementById('kpi-ring-pct').textContent = `${pct}%`;
    document.getElementById('kpi-progress-val').textContent = `${done} / ${total} 站`;
    document.getElementById('kpi-next-stop').textContent = model.nextStop
      ? `下一站：${model.nextStop.shortName} (${fmtMin(model.nextStop.startMin)})`
      : '🎉 全部站点打卡完成！';

    document.getElementById('kpi-distance-val').textContent = `${model.totalRouteKm} km`;
    document.getElementById('kpi-steps-val').textContent = `两日预估步行约 ${(model.totalSteps / 1000).toFixed(1)}k 步`;

    const isTeam = state.budgetView === 'team';
    document.getElementById('kpi-budget-label').textContent = isTeam
      ? `预估团队总预算（${state.travelers}人）`
      : `预估人均总预算（${state.travelers}人摊销）`;
    document.getElementById('kpi-budget-val').textContent = `¥ ${isTeam ? model.budget.plannedTeam : model.budget.plannedPerPerson}`;
    document.getElementById('kpi-actual-val').textContent = `已记实花 ¥${model.budget.actualTotalRecorded} · ${isTeam ? '人均' : '团队'} ¥${isTeam ? model.budget.plannedPerPerson : model.budget.plannedTeam}`;

    const checkDone = model.checklist.filter(c => state.doneChecks[c.id]).length;
    document.getElementById('kpi-photo-val').textContent = `${model.chosenSpotsCount} / ${PHOTO_SPOTS.length} 机位`;
    document.getElementById('kpi-prep-val').textContent = `预约清单完成 ${checkDone} / ${model.checklist.length}`;

    // Map summary count
    const visibleStops = state.mapDay === 'all'
      ? model.activeStops.length
      : model.activeStops.filter(s => s.day === Number(state.mapDay)).length;
    document.getElementById('map-summary-count').textContent = `当前显示 ${visibleStops} 站 + ${state.showPhoto ? PHOTO_SPOTS.length : 0} 机位`;

    // Feasibility banner
    const banner = document.getElementById('feasibility-banner');
    const msgHost = document.getElementById('feasibility-messages');
    const actHost = document.getElementById('feasibility-actions');
    const hasDanger = model.alerts.some(a => a.level === 'danger');
    const hasWarn = model.alerts.some(a => a.level === 'warn');

    banner.className = `alert-strip ${hasDanger ? 'danger' : hasWarn ? 'warn' : 'ok'}`;
    if (!hasDanger && !hasWarn) {
      const infos = model.alerts.filter(a => a.level === 'info').map(a => `<span>💡 ${a.text}</span>`).join('');
      msgHost.innerHTML = `<strong>✅ 2026 实况可行性校验通过：</strong>第一师范(16:00前)、17:32 湘江日落与 18:00 杜甫江阁亮灯精准命中！${infos}`;
      actHost.innerHTML = '';
    } else {
      msgHost.innerHTML = model.alerts.map(a => `<span>${a.level === 'danger' ? '🚨' : a.level === 'warn' ? '⚠️' : '💡'} ${a.text}</span>`).join('');
      const firstConflict = model.alerts.find(a => a.level !== 'info');
      actHost.innerHTML = firstConflict
        ? `<button type="button" class="btn btn-xs" onclick="window.__csAction('stop','${firstConflict.stopId}',true)">定位冲突站</button>`
        : '';
    }
  }

  function renderDayTimeline(day) {
    const stops = day === 1 ? model.day1 : model.day2;
    const root = document.getElementById(`day${day}-timeline`);
    if (!root) return;

    if (day === 1) {
      document.getElementById('day1-title').textContent =
        `周六 11/28 · 培元桥落地 → 橘子洲 → ${state.maoPlan === 'city' ? '第一师范 → ' : ''}恰同学日落 → 杜甫江阁 → ${stops[stops.length - 1].shortName}`;
    } else {
      document.getElementById('day2-title').textContent = state.maoPlan === 'shaoshan'
        ? `周日 11/29 · 高铁韶山故居 → ${state.d2Order === 'tea-first' ? '东茅街茶馆 → 天心阁夜游' : '天心阁 → 东茅街茶馆'} → 培元桥取行李`
        : `周日 11/29 · 岳麓山红枫 → 河西江滩 → ${state.addQingshuitang ? '清水塘 → ' : ''}${state.d2Order === 'tea-first' ? '东茅街 → 天心阁夜游' : '天心阁 → 东茅街'} → 培元桥返程`;
    }

    let html = '';
    stops.forEach((stop) => {
      // A->B Transit Connector
      if (stop.transitFromPrev && !stop.isSkipped) {
        const t = stop.transitFromPrev;
        const metroHtml = (t.lines || []).map(l => `<span class="metro-tag" style="background:${l.color};">${l.name}</span>`).join('');
        html += `
          <div class="transit-connector">
            <div class="transit-pill">
              <div class="transit-main">
                <span class="mode-badge">${t.mode}</span>
                ${metroHtml}
                <span class="tabular" style="font-weight:600;">约 ${t.durMin} 分钟 · ${t.distKm} km · ${t.costPer > 0 ? `约 ¥${t.costPer}/人` : '免费'}</span>
              </div>
              <div style="width:100%; font-size:11.5px; color:var(--ink-muted);">${t.detail}</div>
            </div>
          </div>
        `;
      } else if (stop.startTransitFromHotel && !stop.isSkipped) {
        html += `
          <div class="transit-connector" style="border-left-color:var(--hotel);">
            <div class="transit-pill" style="background:var(--hotel-soft); border-color:color-mix(in srgb, var(--hotel) 30%, transparent);">
              <div style="font-size:12px; color:var(--ink);">${stop.startTransitFromHotel}</div>
            </div>
          </div>
        `;
      }

      const isDone = Boolean(state.doneStops[stop.id]);
      const isSel = state.selectedStopId === stop.id;
      const isCollapsed = Boolean(state.collapsedCards[stop.id]);
      const hasConflict = model.conflictStopIds.has(stop.id);
      const actualCost = state.actualCosts[stop.id] || '';
      const userNote = state.notes[stop.id] || '';

      const photoBadges = (stop.photoIds || []).map(pid => {
        const p = PHOTO_SPOTS.find(x => x.id === pid);
        return p ? `<button type="button" class="tag-pill photo" onclick="event.stopPropagation(); window.__csAction('photo','${p.id}')">📷 ${p.shortName} (${p.focal})</button>` : '';
      }).join('');

      html += `
        <article class="stop-card${isSel ? ' selected' : ''}${isDone ? ' done' : ''}${stop.isSkipped ? ' skipped' : ''}${hasConflict ? ' has-conflict' : ''}" data-stop-id="${stop.id}">
          <div class="stop-head" onclick="window.__csAction('toggleCard','${stop.id}')">
            <div class="stop-head-top">
              <div class="stop-id-group">
                <span class="stop-badge d${stop.day}${isDone ? ' done' : ''}">${stop.isSkipped ? '跳' : (isDone ? '✓' : `D${stop.day}-${stop.order}`)}</span>
                <div class="stop-name-wrap">
                  <div class="stop-name">${stop.name}</div>
                  <div class="stop-subline">
                    <span>📍 ${stop.area}</span>
                    <span class="tabular">🏨 距培元桥 ${stop.distHotelKm} km</span>
                    <span class="tabular">⏱ 停留 ${stop.durMin} 分${stop.delta !== 0 ? ` (${stop.delta > 0 ? '+' : ''}${stop.delta}m)` : ''}</span>
                  </div>
                </div>
              </div>
              <div class="stop-time-cluster" onclick="event.stopPropagation()">
                ${!stop.isSkipped ? `
                  <button type="button" class="dur-btn" title="缩短停留 15 分钟（顺延联动）" onclick="window.__csAction('delta','${stop.id}',-15)">−</button>
                  <span class="time-pill tabular">${fmtMin(stop.startMin)}–${fmtMin(stop.endMin)}</span>
                  <button type="button" class="dur-btn" title="延长停留 15 分钟（顺延联动）" onclick="window.__csAction('delta','${stop.id}',15)">＋</button>
                ` : '<span class="tag-pill">已跳过</span>'}
              </div>
            </div>

            <div class="stop-tags-row">
              <span class="tag-pill">${stop.catLabel}</span>
              ${hasConflict ? '<span class="tag-pill danger">⚠️ 时间冲突 · 请调整前序时长</span>' : ''}
              ${photoBadges}
              <span class="tag-pill tabular">👟 约 ${stop.stepsEst} 步</span>
            </div>
          </div>

          <div class="stop-details${isCollapsed || stop.isSkipped ? ' collapsed' : ''}">
            <div class="micro-steps">
              ${stop.steps.map((st, idx) => `
                <div class="micro-step">
                  <span class="micro-dot">${idx + 1}</span>
                  <span>${st}</span>
                </div>
              `).join('')}
            </div>

            <div class="callout-box rule">
              <strong>2026 实测规则与提醒：</strong>${stop.ruleText}
            </div>

            ${stop.returnHotel ? `<div class="callout-box return-hotel">${stop.returnHotel}</div>` : ''}

            <div class="stop-interactive-bar">
              <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                <label class="switch-pill">
                  <input type="checkbox" ${isDone ? 'checked' : ''} onchange="window.__csAction('done','${stop.id}')" />
                  <span>标记已打卡</span>
                </label>
                ${stop.optional ? `
                  <button type="button" class="btn btn-xs" onclick="window.__csAction('skip','${stop.id}')">
                    ${stop.isSkipped ? '↺ 恢复此站' : '✕ 跳过此站'}
                  </button>
                ` : ''}
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:6px;">
                <button type="button" class="btn btn-xs btn-guide" onclick="window.__csAction('guide','${stop.id}')">🎧 导游精讲</button>
                <button type="button" class="btn btn-xs" onclick="window.__csAction('locate','${stop.id}')">📍 地图定位</button>
                <a class="btn btn-xs btn-primary" href="${buildAmapUrl(stop.lat, stop.lng, stop.shortName)}" target="_blank" rel="noopener">🧭 高德导航 ↗</a>
              </div>
            </div>

            <div class="stop-ledger-row">
              <input type="number" min="0" step="1" class="inline-input tabular" placeholder="本站实花 ¥" value="${actualCost}"
                onchange="window.__csAction('cost','${stop.id}', this.value)" aria-label="记录本站实际花费" />
              <input type="text" class="inline-input" placeholder="添加个人备忘（如：预约码、取号桌号、必拍角度）..." value="${String(userNote).replace(/"/g, '&quot;')}"
                onchange="window.__csAction('note','${stop.id}', this.value)" aria-label="添加本站备注" />
            </div>
          </div>
        </article>
      `;
    });

    root.innerHTML = html;
  }

  function renderGuidePanel() {
    const root = document.getElementById('guide-workspace');
    if (!root) return;
    const playlist = getGuidePlaylist();
    let cur = playlist.find(s => s.id === state.guideStopId) || playlist[0];
    if (!cur) return;
    state.guideStopId = cur.id;

    const nar = NARRATIONS[cur.id];
    const curIdx = playlist.findIndex(s => s.id === cur.id);
    const prevStop = curIdx > 0 ? playlist[curIdx - 1] : null;
    const nextStop = curIdx < playlist.length - 1 ? playlist[curIdx + 1] : null;

    root.innerHTML = `
      <div class="guide-hero">
        <div class="guide-player-row">
          <div>
            <div style="font-size:15px; font-weight:700; color:var(--ink);">D${cur.day}-${cur.order} · ${nar.title}</div>
            <div style="font-size:12px; color:var(--ink-muted);" class="tabular">
              预计播报 ${nar.readMin} · 第 ${curIdx + 1} / ${playlist.length} 站 · ${fmtMin(cur.startMin)}–${fmtMin(cur.endMin)}
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${prevStop ? `<button type="button" class="btn btn-xs" onclick="window.__csAction('guideSelect','${prevStop.id}')">⏮ 上一站</button>` : ''}
            <button type="button" class="btn btn-sm btn-primary" onclick="window.__csAction('guideSpeak','${cur.id}')">
              ${audioState.playing && audioState.stopId === cur.id ? '⏸ 正在播报中（重播）' : '▶ 语音播报本站讲解'}
            </button>
            ${nextStop ? `<button type="button" class="btn btn-xs" onclick="window.__csAction('guideSelect','${nextStop.id}')">⏭ 下一站</button>` : ''}
          </div>
        </div>
        <div class="guide-chapter-strip" role="list" aria-label="路线导游章节">
          ${playlist.map(s => `
            <button type="button" class="guide-chapter-btn${s.id === cur.id ? ' active' : ''}" onclick="window.__csAction('guideSelect','${s.id}')">
              D${s.day}-${s.order} ${s.shortName}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="guide-script-card">
        <div>
          <div class="guide-section-title">🚶 一路上怎么走 &amp; 沿途看什么（在途导览）</div>
          <p class="guide-prose" style="font-size:13.5px; color:var(--ink-secondary);">${nar.enRoute}</p>
        </div>

        <div style="padding-top:10px; border-top:1px solid var(--border-subtle);">
          <div class="guide-section-title">🎙 金牌导游深度讲解（历史 · 建筑 · 人文）</div>
          <p class="guide-prose">${nar.story}</p>
        </div>

        <div style="padding-top:10px; border-top:1px solid var(--border-subtle);">
          <div class="guide-section-title">🔍 现场必看 3 个隐藏细节</div>
          <ul class="guide-detail-list">
            ${nar.details.map((d, i) => `<li><strong>细节 ${i + 1}：</strong>${d}</li>`).join('')}
          </ul>
        </div>

        <div class="callout-box return-hotel">
          <strong>💡 本地人私藏贴士：</strong>${nar.localTip}
        </div>

        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px;">
          <button type="button" class="btn btn-sm" onclick="window.__csAction('stop','${cur.id}',true)">查看本站行程与记账卡</button>
          <a class="btn btn-sm btn-primary" href="${buildAmapUrl(cur.lat, cur.lng, cur.shortName)}" target="_blank" rel="noopener">🧭 高德导航前往本站 ↗</a>
        </div>
      </div>
    `;
  }

  function renderPhotoPanel() {
    // 1. SVG Daylight & Golden/Blue Hour Sun Arc
    const arcBox = document.getElementById('sun-arc-container');
    const minT = 7 * 60;
    const maxT = 22 * 60;
    const toX = m => 30 + ((m - minT) / (maxT - minT)) * 540;
    const sunsetX = toX(17 * 60 + 32);
    const blueEndX = toX(18 * 60 + 25);
    const lightsX = toX(18 * 60);
    const showX = toX(19 * 60 + 30);

    const spotDots = PHOTO_SPOTS.map(p => {
      const cx = toX(p.lightMin);
      const isGolden = p.lightMin >= 16 * 60 + 45 && p.lightMin <= 18 * 60 + 35;
      const cy = p.lightMin <= 17 * 60 + 32
        ? 98 - Math.sin(((p.lightMin - 420) / (1052 - 420)) * Math.PI) * 66
        : 98;
      return `
        <g style="cursor:pointer;" onclick="window.__csAction('photo','${p.id}')">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="${isGolden ? 'var(--photo)' : 'var(--day2)'}" stroke="#fff" stroke-width="2" />
          <text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="9.5" font-weight="700">${p.index}</text>
        </g>
      `;
    }).join('');

    arcBox.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px; align-items:center;">
        <strong style="font-size:13px;">☀️ 2026.11.28–29 长沙光影时间作战弧线（点击圆点定位机位）</strong>
        <span style="font-size:11.5px; color:var(--ink-muted);" class="tabular">日出 07:01 · 黄金时刻 16:45–17:32 · 蓝调 17:45–18:25</span>
      </div>
      <svg viewBox="0 0 600 132" style="width:100%; height:auto; display:block;" role="img" aria-label="长沙11月底日照与蓝调时刻图">
        <!-- Night / Blue hour / Golden hour bands -->
        <rect x="${toX(16 * 60 + 45).toFixed(1)}" y="16" width="${(sunsetX - toX(16 * 60 + 45)).toFixed(1)}" height="86" fill="var(--photo)" opacity="0.16" />
        <rect x="${sunsetX.toFixed(1)}" y="16" width="${(blueEndX - sunsetX).toFixed(1)}" height="86" fill="#2563eb" opacity="0.18" />
        <!-- Horizon -->
        <line x1="25" y1="98" x2="575" y2="98" stroke="var(--border)" stroke-width="1.5" />
        <!-- Sun Elevation Curve (07:01 to 17:32) -->
        <path d="M ${toX(421).toFixed(1)} 98 Q ${toX(736).toFixed(1)} -32 ${sunsetX.toFixed(1)} 98" fill="none" stroke="var(--photo)" stroke-width="2.6" />
        <!-- Key Vertical Markers -->
        <line x1="${sunsetX.toFixed(1)}" y1="16" x2="${sunsetX.toFixed(1)}" y2="108" stroke="var(--photo)" stroke-dasharray="3 3" stroke-width="1.4" />
        <text x="${sunsetX.toFixed(1)}" y="13" text-anchor="middle" font-size="10" font-weight="700" fill="var(--photo)">17:32 日落</text>
        <line x1="${lightsX.toFixed(1)}" y1="28" x2="${lightsX.toFixed(1)}" y2="108" stroke="var(--primary)" stroke-dasharray="3 3" stroke-width="1.4" />
        <text x="${(lightsX + 4).toFixed(1)}" y="34" font-size="9.5" font-weight="700" fill="var(--primary)">18:00 江阁亮灯</text>
        <line x1="${showX.toFixed(1)}" y1="44" x2="${showX.toFixed(1)}" y2="108" stroke="var(--guide)" stroke-dasharray="3 3" stroke-width="1.4" />
        <text x="${(showX + 4).toFixed(1)}" y="52" font-size="9.5" font-weight="700" fill="var(--guide)">19:30 灯光秀</text>
        <!-- Hour labels -->
        ${[8, 10, 12, 14, 16, 18, 20, 22].map(h => `<text x="${toX(h * 60).toFixed(1)}" y="122" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${String(h).padStart(2, '0')}:00</text>`).join('')}
        ${spotDots}
      </svg>
    `;

    // 2. Photo Spot Cards with Focal Range Bar
    const list = document.getElementById('photo-list');
    const filtered = state.photoTagFilter === 'all'
      ? PHOTO_SPOTS
      : PHOTO_SPOTS.filter(p => p.tags.includes(state.photoTagFilter));

    const logPct = mm => ((Math.log(mm) - Math.log(14)) / (Math.log(400) - Math.log(14))) * 100;

    list.innerHTML = filtered.map(spot => {
      const isSel = state.selectedPhotoId === spot.id;
      const isChecked = Boolean(state.selectedPhotos[spot.id]);
      const leftPct = logPct(spot.minFocal);
      const widthPct = Math.max(8, logPct(spot.maxFocal) - leftPct);

      return `
        <article class="photo-card${isSel ? ' selected' : ''}">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; align-items:flex-start;">
            <div>
              <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                <span class="stop-badge" style="background:var(--photo); width:auto; padding:0 8px;">机位 ${spot.index}</span>
                <strong style="font-size:14px;">${spot.name}</strong>
              </div>
              <div style="font-size:12px; color:var(--ink-muted); margin-top:3px;">
                ⏰ ${spot.bestTime} · 🧭 ${spot.direction} · ${spot.inRoute}
              </div>
            </div>
            <label class="switch-pill">
              <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="window.__csAction('togglePhotoPlan','${spot.id}')" />
              <span>纳入拍摄计划</span>
            </label>
          </div>

          <div class="focal-ruler">
            <div style="display:flex; justify-content:space-between; font-size:11.5px;">
              <strong>推荐焦段：${spot.focal}</strong>
              <span style="color:var(--ink-muted);">建议器材：${spot.gear.join(' / ')}</span>
            </div>
            <div class="focal-track">
              <div class="focal-fill" style="left:${leftPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%;"></div>
            </div>
            <div class="focal-ticks tabular">
              <span>16mm 超广</span><span>35mm</span><span>70mm</span><span>200mm 长焦</span><span>400mm</span>
            </div>
          </div>

          <div style="font-size:12.5px; color:var(--ink-secondary);">
            <div><strong>精准站位：</strong>${spot.standPoint}</div>
            <div style="margin-top:4px;"><strong>构图心法：</strong>${spot.composition}</div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end;">
            <button type="button" class="btn btn-xs" onclick="window.__csAction('photo','${spot.id}')">📍 地图定位</button>
            <button type="button" class="btn btn-xs" onclick="window.__csAction('stop','${spot.linkedStopId}',true)">关联行程站</button>
            <a class="btn btn-xs btn-primary" href="${buildAmapUrl(spot.lat, spot.lng, spot.shortName)}" target="_blank" rel="noopener">🧭 高德导航 ↗</a>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderGanttAndPace() {
    const ganttRoot = document.getElementById('gantt-root');
    const minM = 7 * 60;
    const maxM = 25 * 60;
    const span = maxM - minM;
    const pctOf = m => ((m - minM) / span) * 100;

    const catColor = {
      transit: '#475569',
      sight: 'var(--day1)',
      food: '#1b7a4b',
      night: '#6d28d9',
      walk: 'var(--day2)'
    };

    const refLines = [
      { m: 16 * 60, col: 'var(--danger)', lbl: '16:00一师停入', d: 1 },
      { m: 17 * 60 + 32, col: 'var(--photo)', lbl: '17:32日落', d: 0 },
      { m: 18 * 60, col: 'var(--primary)', lbl: '18:00江阁', d: 1 },
      { m: 19 * 60 + 30, col: 'var(--guide)', lbl: '19:30灯光秀', d: 1 }
    ];

    let html = `
      <div class="gantt-axis tabular">
        ${[7, 9, 11, 13, 15, 17, 19, 21, 23, 24].map(h => `
          <span style="position:absolute; left:${pctOf(h * 60).toFixed(2)}%; transform:translateX(-50%);">${h === 24 ? '00:00' : `${String(h).padStart(2, '0')}:00`}</span>
        `).join('')}
      </div>
    `;

    [1, 2].forEach(day => {
      const list = model.activeStops.filter(s => s.day === day);
      if (!list.length) return;
      html += `
        <div style="display:flex; flex-direction:column; gap:6px;">
          <div style="display:flex; justify-content:space-between; font-size:12.5px;">
            <strong>${day === 1 ? 'Day 1 · 周六 11/28' : 'Day 2 · 周日 11/29'}（${list.length} 站）</strong>
            <span class="tabular" style="color:var(--ink-muted);">${fmtMin(list[0].startMin)} – ${fmtMin(list[list.length - 1].endMin)}</span>
          </div>
          <div class="gantt-track">
            ${refLines.filter(r => r.d === 0 || r.d === day).map(r => `
              <div title="${r.lbl}" style="position:absolute; left:${pctOf(r.m).toFixed(2)}%; top:0; bottom:0; border-left:1.5px dashed ${r.col}; z-index:4; pointer-events:none;"></div>
            `).join('')}
            ${list.map(s => {
              const sClamped = Math.max(minM, s.startMin);
              const eClamped = Math.min(maxM, s.endMin);
              const l = pctOf(sClamped);
              const w = Math.max(4.5, pctOf(eClamped) - l);
              const isDone = Boolean(state.doneStops[s.id]);
              return `
                <button type="button" class="gantt-block"
                  style="left:${l.toFixed(2)}%; width:${w.toFixed(2)}%; background:${isDone ? 'var(--success)' : (catColor[s.cat] || 'var(--day2)')};"
                  title="D${s.day}-${s.order} ${s.name} (${fmtMin(s.startMin)}–${fmtMin(s.endMin)})"
                  onclick="window.__csAction('stop','${s.id}',true)">
                  <div style="font-size:11px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${isDone ? '✓ ' : ''}${s.shortName}</div>
                  <div class="tabular" style="font-size:10px; opacity:0.9;">${fmtMin(s.startMin)}</div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    });

    ganttRoot.innerHTML = html;

    // Pace / Walking Energy Bar Visualization
    const paceRoot = document.getElementById('pace-root');
    const maxSteps = Math.max(...model.activeStops.map(s => s.stepsEst), 5000);
    paceRoot.innerHTML = `
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
        <strong style="font-size:13px;">👟 分站点步行强度可视化（点击柱子可调整该站时长）</strong>
        <span class="tabular" style="font-size:12px; color:var(--ink-muted);">两日合计约 ${(model.totalSteps / 1000).toFixed(1)}k 步</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(${model.activeStops.length}, minmax(0, 1fr)); gap:6px; align-items:end; height:110px; padding-top:16px;">
        ${model.activeStops.map(s => {
          const hPct = Math.max(14, Math.round((s.stepsEst / maxSteps) * 100));
          const col = s.energy >= 4 ? 'var(--danger)' : s.energy >= 2 ? 'var(--photo)' : 'var(--day2)';
          return `
            <button type="button" title="${s.shortName}：预估 ${s.stepsEst} 步"
              onclick="window.__csAction('stop','${s.id}',true)"
              style="border:0; background:transparent; padding:0; display:flex; flex-direction:column; align-items:center; gap:4px; height:100%; justify-content:flex-end; cursor:pointer;">
              <span class="tabular" style="font-size:10px; color:var(--ink-muted);">${(s.stepsEst / 1000).toFixed(1)}k</span>
              <span style="width:100%; max-width:34px; height:${hPct}%; border-radius:5px 5px 2px 2px; background:${col}; opacity:0.86;"></span>
              <span style="font-size:10px; color:var(--ink-secondary); width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:center;">${s.shortName}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderHubAndFood() {
    const n = state.travelers;
    document.getElementById('hotel-hub-root').innerHTML = HOTEL_HUB_ROUTES.map(r => {
      const taxiPer = r.taxiFare > 0 ? Math.ceil(r.taxiFare / n) : 0;
      const taxiBetter = r.taxiFare > 0 && n >= 2 && r.target.includes('岳麓山');
      return `
        <div class="hub-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong style="font-size:13.5px;">${r.target}</strong>
            <span class="tag-pill hotel tabular">${r.distanceKm} km</span>
          </div>
          <div style="color:var(--ink-secondary);"><strong>🚇 地铁/步行：</strong>${r.metro}（${r.metroTime}${r.metroFare ? ` · ¥${r.metroFare}/人` : ''}）</div>
          ${r.taxiFare > 0 ? `
            <div style="color:${taxiBetter ? 'var(--primary)' : 'var(--ink-secondary)'};">
              <strong>🚕 打车（${n}人摊销）：</strong>${r.taxiTime} · <strong>人均约 ¥${taxiPer}</strong>（整车 ¥${r.taxiFare}）
            </div>
          ` : ''}
          <div style="font-size:12px; color:var(--ink-muted); padding-top:4px; border-top:1px solid var(--border-subtle);">${r.tip}</div>
        </div>
      `;
    }).join('');

    const foodList = state.foodCatFilter === 'all'
      ? FOOD_SPOTS
      : FOOD_SPOTS.filter(f => f.type === state.foodCatFilter);

    document.getElementById('food-radar-root').innerHTML = foodList.map(f => `
      <div class="hub-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:13.5px;">${f.name}</strong>
          <span class="tag-pill">${f.typeLabel}</span>
        </div>
        <div style="font-size:12px; color:var(--ink-muted);">📍 ${f.distFromHotel} · ${f.price}</div>
        <div style="display:flex; flex-wrap:wrap; gap:4px;">
          ${f.mustOrder.map(m => `<span class="tag-pill" style="background:var(--surface-subtle);">${m}</span>`).join('')}
        </div>
        <div style="font-size:12px; color:var(--ink-secondary);">${f.queueTip}</div>
        <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:auto;">
          <button type="button" class="btn btn-xs" onclick="window.__csAction('flyTo',${f.lat},${f.lng})">📍 地图查看</button>
          <a class="btn btn-xs btn-primary" href="${buildAmapUrl(f.lat, f.lng, f.name)}" target="_blank" rel="noopener">🧭 导航 ↗</a>
        </div>
      </div>
    `).join('');
  }

  function renderPrepAndBudget() {
    const checkDone = model.checklist.filter(c => state.doneChecks[c.id]).length;
    document.getElementById('prep-count-sub').textContent = `${checkDone} / ${model.checklist.length} 已完成（随上方路线和机位实时增减）`;

    document.getElementById('checklist-root').innerHTML = model.checklist.map(c => {
      const checked = Boolean(state.doneChecks[c.id]);
      return `
        <label class="checklist-item">
          <input type="checkbox" ${checked ? 'checked' : ''} style="margin-top:3px;" onchange="window.__csAction('check','${c.id}')" />
          <div style="flex:1; display:flex; flex-direction:column; gap:3px;">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
              <strong style="${checked ? 'text-decoration:line-through; opacity:0.65;' : ''}">${c.title}</strong>
              ${c.urgent ? '<span class="tag-pill danger">必办优先</span>' : ''}
            </div>
            <span style="font-size:12px; color:var(--ink-muted);">${c.desc}</span>
          </div>
        </label>
      `;
    }).join('');

    // Budget Donut & Breakdown
    const n = state.travelers;
    const mul = state.budgetView === 'team' ? n : 1;
    const b = model.budget;
    document.getElementById('sel-hotel-room').value = String(state.hotelRoomPrice);
    document.getElementById('sel-food-tier').value = String(state.foodTier);
    document.getElementById('opt-shuyuan').checked = state.optShuyuan;
    document.getElementById('opt-tianxin').checked = state.optTianxin;
    document.getElementById('opt-dufu-in').checked = state.optDufuIn;
    document.getElementById('hotel-split-hint').textContent = `${n} 人住 ${b.roomsNeeded} 间 · 折合 ¥${b.hotelPerPerson}/人`;

    const cats = [
      { label: '培元桥住宿', val: b.hotelPerPerson * mul, color: '#0f766e' },
      { label: '美食 & 夜生活', val: b.foodPerPerson * mul, color: '#c84326' },
      { label: '景区门票/索道/小火车', val: b.ticketsPerPerson * mul, color: '#c4730a' },
      { label: '机场/城际/市内交通', val: b.transitPerPerson * mul, color: '#475569' }
    ];
    const total = cats.reduce((s, x) => s + x.val, 0) || 1;
    const R = 64;
    const C = 2 * Math.PI * R;
    let offset = 0;

    const slices = cats.map(cat => {
      const len = (cat.val / total) * C;
      const seg = `<circle cx="85" cy="85" r="${R}" fill="none" stroke="${cat.color}" stroke-width="22"
        stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 85 85)" />`;
      offset += len;
      return seg;
    }).join('');

    document.getElementById('budget-viz-root').innerHTML = `
      <div class="donut-wrap">
        <svg width="170" height="170" viewBox="0 0 170 170">
          <circle cx="85" cy="85" r="${R}" fill="none" stroke="var(--border)" stroke-width="22" />
          ${slices}
        </svg>
        <div class="donut-center">
          <span style="font-size:11px; color:var(--ink-muted);">${state.budgetView === 'team' ? `${n}人总预算` : '人均总预算'}</span>
          <strong class="tabular" style="font-size:21px;">¥${total}</strong>
        </div>
      </div>

      <div style="display:flex; flex-direction:column; gap:10px;">
        ${cats.map(cat => {
          const pct = Math.round((cat.val / total) * 100);
          return `
            <div style="display:flex; flex-direction:column; gap:4px;">
              <div style="display:flex; justify-content:space-between; font-size:12.5px;">
                <span style="display:inline-flex; align-items:center; gap:6px;">
                  <span class="dot-swatch" style="background:${cat.color};"></span>${cat.label}
                </span>
                <strong class="tabular">¥${cat.val} (${pct}%)</strong>
              </div>
              <div style="height:7px; border-radius:999px; background:var(--surface-subtle); overflow:hidden;">
                <div style="height:100%; width:${pct}%; background:${cat.color}; border-radius:999px;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    // Synced Actual Spending Ledger
    const recordedStops = model.allStops.filter(s => Number(state.actualCosts[s.id] || 0) > 0);
    const ledgerEl = document.getElementById('actual-ledger-root');
    if (recordedStops.length === 0) {
      ledgerEl.innerHTML = `<div class="callout-box">📒 <strong>逐站实花记账已联动：</strong>在 Day 1 / Day 2 任意行程卡底部的「本站实花 ¥」输入框记账后，这里会自动汇总你的真实开支并与预算对比。</div>`;
    } else {
      const pctUsed = Math.min(100, Math.round((b.actualTotalRecorded / b.plannedTeam) * 100));
      ledgerEl.innerHTML = `
        <div class="callout-box" style="display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>📒 已记录实花明细（合计 ¥${b.actualTotalRecorded} / 团队计划 ¥${b.plannedTeam}）</strong>
            <span class="tabular" style="font-weight:700; color:${b.actualTotalRecorded > b.plannedTeam ? 'var(--danger)' : 'var(--success)'};">占预算 ${pctUsed}%</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${recordedStops.map(s => `<span class="tag-pill tabular">${s.shortName}：¥${state.actualCosts[s.id]}</span>`).join('')}
          </div>
        </div>
      `;
    }
  }

  // ==================== 9. Master Reactive Re-Render Pipeline ====================
  function updateAll() {
    model = buildModel();
    persistState();
    syncUrl();

    renderControls();
    renderTelemetryAndAlerts();
    applyMapMode();
    renderLeafletLayers();
    if (state.mapMode === 'topo') renderTopoSvg();

    renderDayTimeline(1);
    renderDayTimeline(2);
    renderGuidePanel();
    renderPhotoPanel();
    renderGanttAndPace();
    renderHubAndFood();
    renderPrepAndBudget();

    const curStop = model.allStops.find(s => s.id === state.selectedStopId);
    if (curStop) updateInspectorForStop(curStop);
    else if (state.selectedPhotoId) {
      const p = PHOTO_SPOTS.find(x => x.id === state.selectedPhotoId);
      if (p) updateInspectorForPhoto(p);
    } else {
      updateInspectorForHotel();
    }
  }

  // ==================== 10. Tabs, Mobile View Router, Animation & Brief ====================
  const isMobileViewport = () => window.innerWidth < 1080;
  let currentMobileView = 'trip';
  let prevMobileView = 'trip';
  let mapOpenedOnceOnMobile = false;

  const TAB_TO_MOBILE_VIEW = {
    day1: 'trip',
    day2: 'trip',
    guide: 'guide',
    photo: 'visual',
    gantt: 'visual',
    hub: 'hub',
    prep: 'hub'
  };

  function renderMobileSubbar(view) {
    const host = document.getElementById('mobile-subbar');
    if (!host) return;
    const GROUPS = {
      trip: [
        { tab: 'day1', label: 'Day 1 · 周六' },
        { tab: 'day2', label: 'Day 2 · 周日' }
      ],
      visual: [
        { tab: 'photo', label: '📷 光影 & 机位' },
        { tab: 'gantt', label: '⏱ 时间轴 & 体力' }
      ],
      hub: [
        { tab: 'hub', label: '🏨 培元桥 & 美食' },
        { tab: 'prep', label: '✅ 清单 & 账本' }
      ]
    };
    const items = GROUPS[view];
    if (!items) {
      host.classList.remove('visible');
      host.innerHTML = '';
      return;
    }
    host.classList.add('visible');
    host.innerHTML = `
      <div class="seg-bar">
        ${items.map(it => `
          <button type="button" class="seg-opt" aria-pressed="${state.activeTab === it.tab ? 'true' : 'false'}"
            onclick="window.__csAction('tab','${it.tab}')">${it.label}</button>
        `).join('')}
      </div>
    `;
  }

  function setMobileView(view, opts = {}) {
    const { showBack = false, skipScrollTop = false } = opts;
    if (view === 'map' && currentMobileView !== 'map') {
      prevMobileView = currentMobileView;
    }
    currentMobileView = view;
    document.body.dataset.mobileView = view;

    document.querySelectorAll('.mnav-btn[data-mview]').forEach(btn => {
      if (btn.dataset.mview === view) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    const backBtn = document.getElementById('btn-map-back');
    if (backBtn) backBtn.classList.toggle('visible', view === 'map' && showBack);

    if (view === 'map') {
      if (state.mapMode === 'topo') {
        renderTopoSvg();
      } else if (leafletMap) {
        setTimeout(() => {
          leafletMap.invalidateSize();
          if (!mapOpenedOnceOnMobile) {
            mapOpenedOnceOnMobile = true;
            fitMapToRoute();
          }
        }, 70);
      }
    } else {
      if (view === 'trip' && !['day1', 'day2'].includes(state.activeTab)) activateTab('day1', { skipMobileSync: true });
      else if (view === 'guide' && state.activeTab !== 'guide') activateTab('guide', { skipMobileSync: true });
      else if (view === 'visual' && !['photo', 'gantt'].includes(state.activeTab)) activateTab('photo', { skipMobileSync: true });
      else if (view === 'hub' && !['hub', 'prep'].includes(state.activeTab)) activateTab('hub', { skipMobileSync: true });
      renderMobileSubbar(view);
    }

    if (!skipScrollTop && isMobileViewport()) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function activateTab(tabKey, opts = {}) {
    state.activeTab = tabKey;
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.setAttribute('aria-selected', btn.dataset.tab === tabKey ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(panel => {
      panel.hidden = panel.id !== `panel-${tabKey}`;
    });
    if (!opts.skipMobileSync) {
      const mv = TAB_TO_MOBILE_VIEW[tabKey] || 'trip';
      if (isMobileViewport() || currentMobileView !== 'map') {
        setMobileView(mv, { skipScrollTop: true });
      } else {
        renderMobileSubbar(mv);
      }
    } else {
      renderMobileSubbar(TAB_TO_MOBILE_VIEW[tabKey] || 'trip');
    }
    syncUrl();
  }

  function stopRouteAnimation() {
    if (routeAnimTimer) clearInterval(routeAnimTimer);
    routeAnimTimer = null;
    isAnimatingRoute = false;
    if (mapGroups.anim) mapGroups.anim.clearLayers();
    routeAnimMarker = null;
    document.getElementById('btn-play-route').textContent = '▶ 演示路线';
  }

  function toggleRouteAnimation() {
    if (isAnimatingRoute) {
      stopRouteAnimation();
      return;
    }
    const list = model.activeStops.filter(s =>
      (state.mapDay === 'all' || Number(state.mapDay) === s.day) && s.id !== 'd2-shaoshan'
    );
    if (!list.length) return;

    isAnimatingRoute = true;
    document.getElementById('btn-play-route').textContent = '■ 停止演示';
    let idx = 0;

    const step = () => {
      const cur = list[idx];
      selectStop(cur.id, { panMap: true, switchTab: false });
      if (leafletMap && state.mapMode !== 'topo') {
        mapGroups.anim.clearLayers();
        const dot = L.divIcon({
          className: '',
          html: '<div class="cs-marker traveler-dot"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });
        routeAnimMarker = L.marker([cur.lat, cur.lng], { icon: dot, zIndexOffset: 950 }).addTo(mapGroups.anim);
      }
      idx++;
      if (idx >= list.length) {
        setTimeout(stopRouteAnimation, 1200);
      }
    };

    step();
    routeAnimTimer = setInterval(() => {
      if (idx < list.length) step();
    }, 1500);
  }

  function generateWeChatBrief() {
    const lines = [
      `【长沙 2 天周末游 · 实时定制行程单 (2026.11.28–11.29)】`,
      `🏨 酒店大本营：培元桥地铁站 4 号口（1号线 · 潮宗街旁）`,
      `👥 同行人数：${state.travelers} 人 | 机场：${state.airportMode === 'metro' ? '地铁6转1号线(文昌阁换乘)' : '网约车直达'}`,
      `💰 预估预算：人均 ¥${model.budget.plannedPerPerson}（${state.travelers}人总计 ¥${model.budget.plannedTeam}）`,
      ``
    ];

    [1, 2].forEach(day => {
      lines.push(day === 1 ? `━━━ Day 1 · 周六 11/28 ━━━` : `━━━ Day 2 · 周日 11/29 ━━━`);
      model.activeStops.filter(s => s.day === day).forEach(s => {
        if (s.transitFromPrev) {
          lines.push(`   ↳ ${s.transitFromPrev.mode}（约${s.transitFromPrev.durMin}分，${s.transitFromPrev.distKm}km）`);
        }
        const doneMark = state.doneStops[s.id] ? '✅ ' : '';
        lines.push(`${doneMark}${fmtMin(s.startMin)}–${fmtMin(s.endMin)} ${s.name}`);
        if (state.notes[s.id]) lines.push(`   📝 备注：${state.notes[s.id]}`);
      });
      lines.push('');
    });

    lines.push(`📌 2026 关键预约提醒：`);
    model.checklist.filter(c => c.urgent).forEach(c => lines.push(`• ${c.title}`));
    lines.push(`🔗 在线交互地图与语音导游：${window.location.href}`);
    return lines.join('\n');
  }

  // ==================== 11. Global Action Bridge & Event Wiring ====================
  window.__csAction = function (action, arg1, arg2) {
    if (action === 'stop') {
      selectStop(arg1, { panMap: true, switchTab: Boolean(arg2), scrollCard: Boolean(arg2) });
    } else if (action === 'locate') {
      if (isMobileViewport()) {
        setMobileView('map', { showBack: true, skipScrollTop: false });
        setTimeout(() => selectStop(arg1, { panMap: true, switchTab: false }), 120);
      } else {
        selectStop(arg1, { panMap: true, switchTab: false });
        document.getElementById('map-viewport').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else if (action === 'photo') {
      if (isMobileViewport() && currentMobileView !== 'map' && state.activeTab === 'photo') {
        setMobileView('map', { showBack: true });
        setTimeout(() => selectPhotoSpot(arg1, { panMap: true, switchTab: false }), 120);
      } else {
        selectPhotoSpot(arg1, { panMap: true, switchTab: true });
      }
    } else if (action === 'hotel') {
      updateInspectorForHotel();
      if (isMobileViewport()) {
        setMobileView('map', { showBack: true });
        setTimeout(() => {
          if (leafletMap && state.mapMode !== 'topo') leafletMap.flyTo([HOTEL.lat, HOTEL.lng], 15, { duration: 0.55 });
        }, 120);
      } else if (leafletMap && state.mapMode !== 'topo') {
        leafletMap.flyTo([HOTEL.lat, HOTEL.lng], 15, { duration: 0.55 });
      }
    } else if (action === 'tab') {
      activateTab(arg1);
    } else if (action === 'toggleCard') {
      state.collapsedCards[arg1] = !state.collapsedCards[arg1];
      selectStop(arg1, { panMap: false, switchTab: false });
    } else if (action === 'done') {
      state.doneStops[arg1] = !state.doneStops[arg1];
      updateAll();
      showToast(state.doneStops[arg1] ? '✓ 已标记打卡完成' : '已取消打卡');
    } else if (action === 'skip') {
      state.skippedStops[arg1] = !state.skippedStops[arg1];
      updateAll();
      showToast(state.skippedStops[arg1] ? '已跳过该站并自动顺延重算后续交通' : '已恢复该站');
    } else if (action === 'delta') {
      state.durationDeltas[arg1] = (state.durationDeltas[arg1] || 0) + Number(arg2);
      updateAll();
    } else if (action === 'cost') {
      const val = Number(arg2);
      if (val > 0) state.actualCosts[arg1] = val;
      else delete state.actualCosts[arg1];
      updateAll();
    } else if (action === 'note') {
      state.notes[arg1] = String(arg2 || '').trim();
      persistState();
    } else if (action === 'check') {
      state.doneChecks[arg1] = !state.doneChecks[arg1];
      updateAll();
    } else if (action === 'togglePhotoPlan') {
      state.selectedPhotos[arg1] = !state.selectedPhotos[arg1];
      updateAll();
    } else if (action === 'guide') {
      speakStopGuide(arg1, true);
    } else if (action === 'guideSelect') {
      state.guideStopId = arg1;
      selectStop(arg1, { panMap: true, switchTab: false });
      renderGuidePanel();
    } else if (action === 'guideSpeak') {
      speakStopGuide(arg1, false);
    } else if (action === 'flyTo') {
      if (state.mapMode === 'topo') {
        state.mapMode = 'gaode';
        document.querySelectorAll('[data-map-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mapMode === 'gaode' ? 'true' : 'false'));
        applyMapMode();
      }
      if (isMobileViewport()) {
        setMobileView('map', { showBack: true });
        setTimeout(() => {
          if (leafletMap) leafletMap.flyTo([Number(arg1), Number(arg2)], 16, { duration: 0.6 });
        }, 120);
      } else if (leafletMap) {
        leafletMap.flyTo([Number(arg1), Number(arg2)], 16, { duration: 0.6 });
        document.getElementById('map-viewport').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  function bindEvents() {
    // Segmented controls in Control Deck
    document.querySelectorAll('[data-ctrl]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.ctrl;
        const val = btn.dataset.val;
        if (key === 'travelers' || key === 'd2StartShift') state[key] = Number(val);
        else state[key] = val;

        // Auto-link photo spot p7 when choosing river nightlife
        if (key === 'nightStyle') {
          state.selectedPhotos.p7 = val === 'river';
        }
        updateAll();
      });
    });

    document.getElementById('chk-qingshuitang').addEventListener('change', e => {
      state.addQingshuitang = e.target.checked;
      updateAll();
    });
    document.getElementById('chk-chaozong').addEventListener('change', e => {
      state.addChaozong = e.target.checked;
      updateAll();
    });

    // Reset buttons
    document.getElementById('btn-reset-times').addEventListener('click', () => {
      state.durationDeltas = {};
      state.skippedStops = {};
      updateAll();
      showToast('↺ 已恢复全部默认时长与站点');
    });
    document.getElementById('btn-reset-all').addEventListener('click', () => {
      if (!confirm('确认清空所有本地打卡、记账、备注与自定义配置？')) return;
      localStorage.removeItem(STORAGE_KEY);
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      stopAudioGuide(true);
      updateAll();
      showToast('已重置为默认核验方案');
    });

    // Map toolbar
    document.querySelectorAll('[data-map-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mapMode = btn.dataset.mapMode;
        document.querySelectorAll('[data-map-mode]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        applyMapMode();
        if (state.mapMode !== 'topo') renderLeafletLayers();
      });
    });

    document.querySelectorAll('[data-map-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mapDay = btn.dataset.mapDay;
        document.querySelectorAll('[data-map-day]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        renderLeafletLayers();
        if (state.mapMode === 'topo') renderTopoSvg();
        renderTelemetryAndAlerts();
      });
    });

    document.getElementById('chk-layer-metro').addEventListener('change', e => {
      state.showMetro = e.target.checked;
      renderLeafletLayers();
      if (state.mapMode === 'topo') renderTopoSvg();
    });
    document.getElementById('chk-layer-photo').addEventListener('change', e => {
      state.showPhoto = e.target.checked;
      renderLeafletLayers();
      if (state.mapMode === 'topo') renderTopoSvg();
      renderTelemetryAndAlerts();
    });
    document.getElementById('chk-layer-radius').addEventListener('change', e => {
      state.showRadius = e.target.checked;
      renderLeafletLayers();
      if (state.mapMode === 'topo') renderTopoSvg();
    });

    document.getElementById('btn-focus-hotel').addEventListener('click', () => window.__csAction('hotel'));
    document.getElementById('btn-jump-hotel').addEventListener('click', () => {
      activateTab('hub');
      window.__csAction('hotel');
    });
    document.getElementById('btn-fit-route').addEventListener('click', fitMapToRoute);
    document.getElementById('btn-play-route').addEventListener('click', toggleRouteAnimation);
    document.getElementById('btn-expand-map').addEventListener('click', () => {
      document.getElementById('map-viewport').classList.toggle('expanded');
      setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 100);
    });

    // Topo Pan/Zoom
    document.getElementById('topo-zoom-in').addEventListener('click', () => { topoView.scale = Math.min(2.6, topoView.scale * 1.2); renderTopoSvg(); });
    document.getElementById('topo-zoom-out').addEventListener('click', () => { topoView.scale = Math.max(0.7, topoView.scale / 1.2); renderTopoSvg(); });
    document.getElementById('topo-zoom-reset').addEventListener('click', () => { topoView.scale = 1; topoView.tx = 0; topoView.ty = 0; renderTopoSvg(); });

    const topoSvg = document.getElementById('topo-svg');
    topoSvg.addEventListener('pointerdown', e => {
      if (e.target.closest('g[onclick]')) return;
      topoView.dragging = true;
      topoView.sx = e.clientX - topoView.tx;
      topoView.sy = e.clientY - topoView.ty;
    });
    window.addEventListener('pointermove', e => {
      if (!topoView.dragging) return;
      topoView.tx = e.clientX - topoView.sx;
      topoView.ty = e.clientY - topoView.sy;
      renderTopoSvg();
    });
    window.addEventListener('pointerup', () => { topoView.dragging = false; });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => activateTab(btn.dataset.tab));
    });

    // Collapse/Expand All Day cards
    [1, 2].forEach(day => {
      document.getElementById(`btn-expand-d${day}`).addEventListener('click', () => {
        const list = day === 1 ? model.day1 : model.day2;
        const anyOpen = list.some(s => !state.collapsedCards[s.id]);
        list.forEach(s => { state.collapsedCards[s.id] = anyOpen; });
        renderDayTimeline(day);
      });
    });

    // Photo & Food filters
    document.querySelectorAll('[data-photo-tag]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.photoTagFilter = btn.dataset.photoTag;
        document.querySelectorAll('[data-photo-tag]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        renderPhotoPanel();
      });
    });
    document.querySelectorAll('[data-food-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.foodCatFilter = btn.dataset.foodCat;
        document.querySelectorAll('[data-food-cat]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        renderHubAndFood();
      });
    });

    // Budget controls
    document.querySelectorAll('[data-budget-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.budgetView = btn.dataset.budgetView;
        document.querySelectorAll('[data-budget-view]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        renderTelemetryAndAlerts();
        renderPrepAndBudget();
      });
    });
    document.getElementById('sel-hotel-room').addEventListener('change', e => { state.hotelRoomPrice = Number(e.target.value); updateAll(); });
    document.getElementById('sel-food-tier').addEventListener('change', e => { state.foodTier = Number(e.target.value); updateAll(); });
    document.getElementById('opt-shuyuan').addEventListener('change', e => { state.optShuyuan = e.target.checked; updateAll(); });
    document.getElementById('opt-tianxin').addEventListener('change', e => { state.optTianxin = e.target.checked; updateAll(); });
    document.getElementById('opt-dufu-in').addEventListener('change', e => { state.optDufuIn = e.target.checked; updateAll(); });

    // Audio Guide Dock Controls
    document.getElementById('btn-start-tour').addEventListener('click', () => {
      const startId = state.guideStopId || model.activeStops[0]?.id;
      speakStopGuide(startId, true);
    });
    document.getElementById('btn-audio-toggle').addEventListener('click', () => {
      if (!('speechSynthesis' in window)) return;
      if (audioState.playing) {
        window.speechSynthesis.pause();
        audioState.playing = false;
        audioState.paused = true;
        syncAudioDockUI();
      } else if (audioState.paused) {
        window.speechSynthesis.resume();
        audioState.playing = true;
        audioState.paused = false;
        syncAudioDockUI();
      } else {
        speakStopGuide(audioState.stopId || state.guideStopId, false);
      }
    });
    document.getElementById('btn-audio-prev').addEventListener('click', () => {
      const list = getGuidePlaylist();
      const idx = list.findIndex(s => s.id === (audioState.stopId || state.guideStopId));
      if (idx > 0) speakStopGuide(list[idx - 1].id, false);
    });
    document.getElementById('btn-audio-next').addEventListener('click', () => {
      const list = getGuidePlaylist();
      const idx = list.findIndex(s => s.id === (audioState.stopId || state.guideStopId));
      if (idx >= 0 && idx < list.length - 1) speakStopGuide(list[idx + 1].id, false);
    });
    document.getElementById('sel-audio-rate').addEventListener('change', e => {
      audioState.rate = Number(e.target.value);
      if (audioState.playing && audioState.stopId) speakStopGuide(audioState.stopId, false);
    });
    document.getElementById('chk-audio-auto').addEventListener('change', e => {
      audioState.autoNext = e.target.checked;
    });
    document.getElementById('btn-audio-close').addEventListener('click', () => stopAudioGuide(true));

    // Share Link & WeChat Brief Modal
    document.getElementById('btn-share-link').addEventListener('click', async () => {
      syncUrl();
      const url = window.location.href;
      try {
        await navigator.clipboard.writeText(url);
        showToast('🔗 已复制当前联动方案链接，发给好友直接同步！');
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = url; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); showToast('🔗 已复制当前联动方案链接'); } catch (__) { showToast('请从浏览器地址栏复制链接'); }
        document.body.removeChild(ta);
      }
    });

    const modal = document.getElementById('brief-modal');
    document.getElementById('btn-open-brief').addEventListener('click', () => {
      document.getElementById('brief-textarea').value = generateWeChatBrief();
      modal.classList.add('open');
    });
    document.getElementById('btn-close-brief').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
    document.getElementById('btn-copy-brief').addEventListener('click', async () => {
      const txt = document.getElementById('brief-textarea').value;
      try { await navigator.clipboard.writeText(txt); } catch (_) {
        document.getElementById('brief-textarea').select(); document.execCommand('copy');
      }
      showToast('📋 已复制微信文字版行程单！');
    });
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'changsha-trip-20261128-backup.json';
      a.click();
      showToast('⬇ 已导出本地配置备份 JSON');
    });

    // Collapsible Control Deck (Desktop)
    const deckEl = document.getElementById('control-deck');
    const deckBtn = document.getElementById('btn-toggle-deck');
    deckBtn.addEventListener('click', () => {
      const hidden = deckEl.style.display === 'none';
      deckEl.style.display = hidden ? '' : 'none';
      deckBtn.textContent = hidden ? '⚙️ 收起设置' : '⚙️ 展开设置';
    });

    // Mobile Bottom Sheet Drawer for 6-Module Control Deck
    const drawer = document.getElementById('control-deck-drawer');
    const openSheet = () => {
      drawer.classList.add('open');
      document.body.style.overflow = 'hidden';
    };
    const closeSheet = () => {
      drawer.classList.remove('open');
      document.body.style.overflow = '';
    };
    document.getElementById('btn-mobile-scheme').addEventListener('click', openSheet);
    document.getElementById('btn-close-sheet').addEventListener('click', closeSheet);
    drawer.addEventListener('click', e => { if (e.target === drawer) closeSheet(); });

    // Mobile Fixed 5-Tab Bottom Navigation
    document.querySelectorAll('.mnav-btn[data-mview]').forEach(btn => {
      btn.addEventListener('click', () => setMobileView(btn.dataset.mview, { showBack: false }));
    });

    // Mobile Map Back Pill
    document.getElementById('btn-map-back').addEventListener('click', () => {
      setMobileView(prevMobileView || 'trip', { showBack: false });
    });

    // Re-fit Leaflet map on orientation/viewport changes
    window.addEventListener('resize', () => {
      if (leafletMap && (!isMobileViewport() || currentMobileView === 'map')) {
        setTimeout(() => leafletMap.invalidateSize(), 100);
      }
    });

    // Theme Toggle (auto -> light -> dark)
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      const order = ['auto', 'light', 'dark'];
      state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
      document.documentElement.setAttribute('data-theme', state.theme);
      persistState();
      showToast(`主题已切换：${state.theme === 'auto' ? '跟随系统' : state.theme === 'light' ? '浅色日间' : '深色护眼'}`);
    });
  }

  // ==================== 12. Boot Sequence ====================
  restoreState();
  document.documentElement.setAttribute('data-theme', state.theme || 'auto');
  bindEvents();
  initLeafletMap();
  updateAll();
  activateTab(state.activeTab);
  setTimeout(fitMapToRoute, 180);
})();
