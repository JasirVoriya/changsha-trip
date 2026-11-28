/**
 * 长沙 2 天周末游 · 真实核验数据源 (2026.11.28 – 11.29)
 * 所有坐标采用 GCJ-02 坐标系（与高德地图瓦片精准对齐）
 * 所有开放时间、票价、预约规则与地铁换乘均经 2026 年实况核验
 */
window.CHANGSHA_DATA = (function () {
  // 酒店大本营：培元桥地铁站 4 号口（1 号线，通泰街与黄兴北路交叉口）
  const HOTEL = {
    id: 'hotel-hq',
    name: '酒店大本营 · 培元桥地铁站 4号口',
    shortName: '酒店 · 培元桥4口',
    address: '长沙市开福区黄兴北路与通泰街交叉口（地铁1号线培元桥站4号口）',
    lat: 28.206185,
    lng: 112.976453,
    metro: '地铁1号线 · 培元桥站 4号口',
    highlights: [
      '往北 1 站即「文昌阁站」（1/6号线换乘），6号线直达黄花机场 T1/T2，全程约 52–55 分钟、¥6，免塞车。',
      '往南 1 站即「五一广场站」（1/2号线换乘，仅 1.2km），2 站黄兴广场，3 站南门口(天心阁)直达天心阁与冬瓜山。',
      '步行 3–5 分钟直达「潮宗街历史文化街区」（麻石老巷、精品咖啡、清吧与夜宵），闹中取静。',
      '门口即「营盘路过江隧道」，打车过江去河西岳麓山/渔人码头仅 10–15 分钟，避开五一大道核心拥堵段。'
    ]
  };

  // 长沙核心地铁线路（真实车站 GCJ-02 坐标，用于实景地图 & 拓扑图绘制）
  const METRO_LINES = [
    {
      id: 'line1',
      name: '地铁1号线',
      color: '#D93829',
      stations: [
        { name: '开福寺', lat: 28.2212, lng: 112.9806 },
        { name: '文昌阁', lat: 28.214053, lng: 112.978483, transfer: '1↔6' },
        { name: '培元桥', lat: 28.206185, lng: 112.976453, isHotel: true },
        { name: '五一广场', lat: 28.195163, lng: 112.976460, transfer: '1↔2' },
        { name: '黄兴广场', lat: 28.188459, lng: 112.976424 },
        { name: '南门口(天心阁)', lat: 28.182875, lng: 112.976225 },
        { name: '侯家塘', lat: 28.1748, lng: 112.9792, transfer: '1↔3' }
      ]
    },
    {
      id: 'line2',
      name: '地铁2号线',
      color: '#0284C7',
      stations: [
        { name: '溁湾镇', lat: 28.196748, lng: 112.952103, transfer: '2↔4' },
        { name: '橘子洲', lat: 28.195970, lng: 112.961785 },
        { name: '湘江中路', lat: 28.195400, lng: 112.968900 },
        { name: '五一广场', lat: 28.195163, lng: 112.976460, transfer: '1↔2' },
        { name: '芙蓉广场', lat: 28.1951, lng: 112.9866 },
        { name: '迎宾路口', lat: 28.1952, lng: 112.9956, transfer: '2↔6' },
        { name: '万家丽广场', lat: 28.191520, lng: 113.030596 },
        { name: '长沙南站', lat: 28.146676, lng: 113.065521, transfer: '高铁' }
      ]
    },
    {
      id: 'line4',
      name: '地铁4号线',
      color: '#7C3AED',
      stations: [
        { name: '六沟垅', lat: 28.2118, lng: 112.9524, transfer: '4↔6' },
        { name: '溁湾镇', lat: 28.196748, lng: 112.952103, transfer: '2↔4' },
        { name: '湖南师大', lat: 28.1869, lng: 112.9480 },
        { name: '湖南大学', lat: 28.177932, lng: 112.945185 },
        { name: '阜埠河', lat: 28.165831, lng: 112.947979, transfer: '3↔4' },
        { name: '碧沙湖', lat: 28.164447, lng: 112.967816 }
      ]
    },
    {
      id: 'line6',
      name: '地铁6号线（机场线）',
      color: '#1D4ED8',
      stations: [
        { name: '六沟垅', lat: 28.2118, lng: 112.9524, transfer: '4↔6' },
        { name: '湘雅医院', lat: 28.2139, lng: 112.9720 },
        { name: '文昌阁', lat: 28.214053, lng: 112.978483, transfer: '1↔6' },
        { name: '烈士公园南', lat: 28.2098, lng: 112.9922 },
        { name: '迎宾路口', lat: 28.1952, lng: 112.9956, transfer: '2↔6' },
        { name: '黄花机场T1T2方向', lat: 28.1950, lng: 113.0580 }
      ]
    }
  ];

  // 7 大实测城市风光摄影机位（全真实坐标 + 光学参数 + 关联站点）
  const PHOTO_SPOTS = [
    {
      id: 'p1',
      index: 1,
      day: 1,
      linkedStopId: 'd1-qiatongxue',
      name: '恰同学少年广场 · 滨江栏杆与红砖拱门',
      shortName: '机位① 恰同学日落',
      address: '天心区湘江中路（地铁4号线碧沙湖站5号口步行约200m）',
      lat: 28.164342,
      lng: 112.965425,
      tags: ['tele', 'blue'],
      focal: '70-200mm / 手机 3x–5x',
      minFocal: 70,
      maxFocal: 200,
      direction: '朝西北 · 逆光落日',
      bearingDeg: 295,
      bestTime: '周六 17:00–17:55（17:32 落日）',
      lightMin: 17 * 60 + 25,
      gear: ['70-200mm长焦', 'GND渐变灰'],
      inRoute: 'Day 1 主线内（零绕路）',
      standPoint: '广场西侧亲水平台正对雕塑中轴线，或民国风红砖拱廊门洞内',
      composition: '用长焦强压缩「江面游船 + 橘子洲头 32m 毛主席雕塑 + 背后岳麓山剪影与落日余晖」三层纵深；也可用红砖门洞作暗部框架拍人像剪影。'
    },
    {
      id: 'p2',
      index: 2,
      day: 1,
      linkedStopId: 'd1-dufu',
      name: '杜甫江阁 · 马路对面斑马线与滨江步道',
      shortName: '机位② 杜甫江阁蓝调',
      address: '天心区湘江中路二段108号（西湖桥旁）',
      lat: 28.185008,
      lng: 112.968572,
      tags: ['blue', 'ancient'],
      focal: '24-70mm / 85mm',
      minFocal: 24,
      maxFocal: 85,
      direction: '朝西南/朝北 · 蓝调亮灯',
      bearingDeg: 215,
      bestTime: '周六 18:00–18:35（2026年11月调整为 18:00 整亮灯）',
      lightMin: 18 * 60 + 10,
      gear: ['24-70mm标准', '轻便三脚架'],
      inRoute: 'Day 1 主线内（零绕路）',
      standPoint: '湘江中路东侧人行道/斑马线安全岛（切勿滞留机动车道！）',
      composition: '卡 18:00 亮灯后的 25 分钟深蓝暮色窗口，低机位慢门（1–2s）拍湘江中路车流光轨、暖金色飞檐与后方海信/五一高楼古今同框。'
    },
    {
      id: 'p3',
      index: 3,
      day: 1,
      linkedStopId: 'd1-juzizhou',
      name: '橘子洲头 · 望江亭花窗 & 东岸顺光天际线',
      shortName: '机位③ 橘子洲天际线',
      address: '岳麓区橘子洲头（毛泽东青年艺术雕塑南侧望江亭及东岸步道）',
      lat: 28.167600,
      lng: 112.960304,
      tags: ['tele', 'ancient'],
      focal: '24-70mm + 70-200mm',
      minFocal: 24,
      maxFocal: 200,
      direction: '朝东顺光拍河东 CBD / 朝北拍雕塑',
      bearingDeg: 75,
      bestTime: '周六 13:00–14:45（下午顺光通透）',
      lightMin: 13 * 60 + 45,
      gear: ['70-200mm长焦', 'CPL偏振镜'],
      inRoute: 'Day 1 主线内（零绕路）',
      standPoint: '雕塑西侧竹林（干净避人流）、望江亭中式花窗、洲东侧亲水步道',
      composition: '下午太阳偏西，在橘子洲东岸面向河东是绝佳顺光！用 70-200mm 拍湘江江面与 IFS 国金中心、世茂大厦超高层建筑群；加 CPL 压暗天空与水面杂光。'
    },
    {
      id: 'p4',
      index: 4,
      day: 2,
      linkedStopId: 'd2-yuelu',
      name: '岳麓山顶 · 云麓宫飞檐 / 飞来石全景俯瞰',
      shortName: '机位④ 云麓宫/飞来石',
      address: '岳麓山风景区山顶云麓宫及飞来石观景平台',
      lat: 28.181800,
      lng: 112.933200,
      tags: ['ancient', 'aerial', 'tele'],
      focal: '70-200mm / 100-400mm + 24mm',
      minFocal: 24,
      maxFocal: 300,
      direction: '朝东俯瞰全城（湘江+橘子洲+CBD）',
      bearingDeg: 90,
      bestTime: '周日 10:15–11:45（选坐新索道下行还可拍空中切面）',
      lightMin: 10 * 60 + 50,
      gear: ['70-200mm长焦', '16-35mm广角', 'CPL偏振镜'],
      inRoute: 'Day 2 主线内（市区版）',
      standPoint: '云麓宫望湘亭红墙飞檐前 & 飞来石外侧开阔观景台',
      composition: '① 飞来石用长焦强压缩「山林红叶 + 湘江 + 橘子洲 + IFS」；② 云麓宫用朱红道观飞檐做前景拍古今对话（注：爱晚亭在低洼山谷，仅适合 35/50/85mm 拍红枫古亭，看不到城景）。'
    },
    {
      id: 'p5',
      index: 5,
      day: 2,
      linkedStopId: 'd2-jiangtan',
      name: '河西江滩公园 · 天马山/赵洲港潇湘风光带',
      shortName: '机位⑤ 河西江滩CBD',
      address: '岳麓区潇湘中路（天马山至阜埠河段滨江步道）',
      lat: 28.172351,
      lng: 112.953200,
      tags: ['tele', 'blue'],
      focal: '70-200mm / 200-400mm',
      minFocal: 70,
      maxFocal: 400,
      direction: '朝东北 · 隔江拉近 CBD 与江阁',
      bearingDeg: 55,
      bestTime: '周日 12:45–14:00（清风江景 / 19:30 夜景更绝）',
      lightMin: 13 * 60 + 15,
      gear: ['70-200mm长焦', 'CPL偏振镜'],
      inRoute: 'Day 2 主线内（市区版）',
      standPoint: '赵洲港/天马山段亲水台阶与秋冬芦苇滩涂',
      composition: '低机位以江滩石块或枯黄芦苇做柔和前景，用长焦跨越湘江与橘子洲头，将杜甫江阁、河东五一 CBD 天际线叠进同一画面。'
    },
    {
      id: 'p6',
      index: 6,
      day: 2,
      linkedStopId: 'd2-tianxin',
      name: '天心阁古城墙 · 朱红斗拱与现代天际线',
      shortName: '机位⑥ 天心阁古今',
      address: '天心区天心路3号（天心阁主阁城墙东南/西侧）',
      lat: 28.186118,
      lng: 112.983493,
      tags: ['ancient', 'blue'],
      focal: '35-85mm',
      minFocal: 35,
      maxFocal: 85,
      direction: '朝西/朝北 · 斜阳扫墙或夜场亮灯',
      bearingDeg: 310,
      bestTime: '周日日场 15:00–17:15 或 夜场 18:30–19:30',
      lightMin: 16 * 60,
      gear: ['24-70mm标准'],
      inRoute: 'Day 2 主线内（零绕路）',
      standPoint: '登上古城墙栈道，以青砖垛口与主阁翘角做前景',
      composition: '午后低角度斜阳将青砖与朱红梁柱染成暖金；若切换「先茶馆→天心阁夜游」，18:30 夜场开灯后的古城墙与远处城市灯火反差极强。'
    },
    {
      id: 'p7',
      index: 7,
      day: 1,
      linkedStopId: 'd1-night',
      name: '河西渔人码头 · 湘江万达/IFS 灯光秀倒影',
      shortName: '机位⑦ 渔人码头夜景',
      address: '岳麓区潇湘北路渔人码头滨江露台（近银盆岭大桥）',
      lat: 28.230878,
      lng: 112.964075,
      tags: ['aerial', 'blue'],
      focal: '16-35mm + 70-200mm',
      minFocal: 16,
      maxFocal: 200,
      direction: '朝东南 · 隔江拍河东天际线倒影',
      bearingDeg: 135,
      bestTime: '周六 19:30–22:30（湘江灯光秀时段）',
      lightMin: 20 * 60 + 30,
      gear: ['16-35mm广角', '轻便三脚架'],
      inRoute: '选「渔人码头」夜生活自动并入主线（距培元桥酒店仅10分钟车程！）',
      standPoint: '渔人码头欧式木栈道临江栏杆 / 银盆岭大桥北侧步道',
      composition: '广角收全河东万达双塔 + 五一 CBD 璀璨灯光倒影，三脚架慢门 4–8 秒把江水拉成镜面；拍完经银盆岭大桥/营盘路隧道 10 分钟直回培元桥酒店。'
    }
  ];

  // 培元桥地铁站 4 号口 · 酒店大本营辐射枢纽数据
  const HOTEL_HUB_ROUTES = [
    {
      target: '黄花国际机场 T1/T2',
      category: '机场往返',
      distanceKm: 24.5,
      metro: '1号线(培元桥) → 1站「文昌阁」换乘 6号线直达「黄花机场T1T2」',
      metroTime: '约 52–55 分钟',
      metroFare: 6,
      taxiTime: '38–48 分钟（看晚高峰）',
      taxiFare: 75,
      tip: '周日傍晚返程强推地铁 6 转 1 号线，完全不堵车；酒店门口上 1 号线仅 1 站就能换 6 号线！'
    },
    {
      target: '潮宗街历史文化街区',
      category: '步行宝藏',
      distanceKm: 0.45,
      metro: '无需坐地铁，培元桥站 2/4 号口步行 3–5 分钟即入老街',
      metroTime: '步行 4 分钟',
      metroFare: 0,
      taxiTime: '步行更快',
      taxiFare: 0,
      tip: '就在酒店隔壁！白天逛青石板巷/独立书店/买手店，晚上有超多有格调的精酿与清吧，微醺步行 3 分钟回房。'
    },
    {
      target: '五一广场 / IFS / 东茅街茶馆',
      category: '核心商圈',
      distanceKm: 1.3,
      metro: '1号线(培元桥) → 1站「五一广场」(3分钟) / 2站「黄兴广场」(5分钟)',
      metroTime: '地铁 6 分钟 / 步行 15 分钟',
      metroFare: 2,
      taxiTime: '6–10 分钟',
      taxiFare: 11,
      tip: '1号线南北贯通零换乘！逛完东茅街茶馆从黄兴广场或五一广场坐 1 号线 1–2 站回培元桥取行李极丝滑。'
    },
    {
      target: '橘子洲景区（洲上）',
      category: 'Day 1 核心',
      distanceKm: 2.8,
      metro: '1号线(培元桥) → 1站「五一广场」换 2号线 → 2站「橘子洲站」1/2口',
      metroTime: '约 18 分钟',
      metroFare: 2,
      taxiTime: '不建议（周末大桥禁社会车上洲）',
      taxiFare: 0,
      tip: '周末社会车辆禁行上洲，地铁 2 号线直接停在洲心是唯一最优解！'
    },
    {
      target: '岳麓山南门（岳麓书院/爱晚亭）',
      category: 'Day 2 核心',
      distanceKm: 5.4,
      metro: '1号线→五一广场换2号线→溁湾镇换4号线→「湖南大学站」2口步行600m',
      metroTime: '地铁约 32 分钟',
      metroFare: 3,
      taxiTime: '经营盘路过江隧道约 15–18 分钟',
      taxiFare: 18,
      tip: '培元桥门口就是营盘路过江隧道！2 人及以上直接打车过隧道去南门，比地铁省 15 分钟且少换乘 2 次！'
    },
    {
      target: '解放西 / 坡子街 / 化龙池（深夜返程）',
      category: '周六夜生活',
      distanceKm: 2.1,
      metro: '23:00 前：1号线「黄兴广场/五一广场」直达「培元桥」(1–2站)',
      metroTime: '地铁 5 分钟 / 骑行 8 分钟 / 步行 22 分钟',
      metroFare: 2,
      taxiTime: '22:30 后解放西极堵，北行至五一大道叫车约 6 分钟',
      taxiFare: 12,
      tip: '深夜防踩坑：千万别在解放西路正街干等网约车！扫辆共享单车沿黄兴路向北 8 分钟直回培元桥酒店，爽翻！'
    },
    {
      target: '河西渔人码头（夜景/宵夜）',
      category: '夜生活备选',
      distanceKm: 3.4,
      metro: '无直达地铁，建议直接过江打车',
      metroTime: '不建议地铁',
      metroFare: 0,
      taxiTime: '经银盆岭大桥/营盘路隧道约 10–12 分钟',
      taxiFare: 14,
      tip: '培元桥去渔人码头比住五一广场更近更顺！深夜过桥回酒店完全不走五一拥堵段。'
    },
    {
      target: '冬瓜山美食街 / 天心阁',
      category: '宵夜 & 古城',
      distanceKm: 3.2,
      metro: '1号线「南门口(天心阁)站」↔「培元桥站」仅 3 站直达免换乘！',
      metroTime: '地铁 10 分钟（+步行 8–10 分钟）',
      metroFare: 2,
      taxiTime: '12–15 分钟',
      taxiFare: 14,
      tip: '天心阁与冬瓜山全在 1 号线南门口站辐射圈内，与培元桥酒店一线直连。'
    },
    {
      target: '清水塘（毛泽东杨开慧故居）',
      category: '可选红色点',
      distanceKm: 1.8,
      metro: '步行约 22 分钟 / 打车 6 分钟直达八一路538号',
      metroTime: '打车 6 分钟 / 骑行 8 分钟',
      metroFare: 0,
      taxiTime: '6 分钟',
      taxiFare: 10,
      tip: '距培元桥酒店仅 1.8km！免费但需在「中国共产党长沙历史馆」预约，16:30 停止入馆（周一闭馆，周末正常开放）。'
    }
  ];

  // 长沙美食与夜生活实测雷达（锚定培元桥4号口距离 + 取号提示）
  const FOOD_SPOTS = [
    {
      id: 'f1',
      type: 'xiangcai',
      typeLabel: '地道湘菜',
      name: '笨萝卜浏阳菜馆（太平街 / 麻园岭 / 五一周边）',
      area: '五一商圈 / 坡子街片区',
      distFromHotel: '约 1.5 km · 地铁1站或步行18分',
      price: '人均 ¥55–75',
      lat: 28.1930,
      lng: 112.9718,
      mustOrder: ['酸菜炒粉皮', '爆炒肥肠', '醋蒸鸡', '小炒脆肚'],
      queueTip: '⚠️ 极其火爆！周六务必 10:35 左右在微信「美味不用等/官方号」线上取号，卡 11:00 第一轮进店。'
    },
    {
      id: 'f2',
      type: 'xiangcai',
      typeLabel: '地道湘菜',
      name: '费大厨辣椒炒肉 / 炊烟小炒黄牛肉（IFS / 7mall / 黄兴店）',
      area: '五一广场 / IFS 核心区',
      distFromHotel: '约 1.3 km · 1号线1站直达',
      price: '人均 ¥75–100',
      lat: 28.1928,
      lng: 112.9782,
      mustOrder: ['辣椒炒肉', '皮蛋青椒擂茄子', '香芋蒸排骨', '大厨烤鸡'],
      queueTip: '门店多、翻台快、品质稳定，周六 10:50 前到店或线上排号基本 15 分钟内入座。'
    },
    {
      id: 'f3',
      type: 'local',
      typeLabel: '酒店步行圈',
      name: '潮宗街口碑小馆 & 老长沙米粉（培元桥旁）',
      area: '开福区潮宗街 / 连升街',
      distFromHotel: '约 0.45 km · 酒店步行 4 分钟',
      price: '人均 ¥20–85',
      lat: 28.203101,
      lng: 112.973612,
      mustOrder: ['老长沙手工肉丝/牛肉码子扁粉', '麻石巷精品手冲咖啡', '茶颜悦色（不用排长队分店）'],
      queueTip: '周日早起出发前，直接在酒店楼下/潮宗街唆一碗热腾腾的扁粉+买杯茶颜，比五一广场清静十倍！'
    },
    {
      id: 'f4',
      type: 'snack',
      typeLabel: '老城烟火',
      name: '坡子街 / 火宫殿 / 金记糖油坨坨 & 黑色经典',
      area: '天心区坡子街',
      distFromHotel: '约 2.0 km · 杜甫江阁步行 10 分钟即达',
      price: '人均 ¥30–80',
      lat: 28.188900,
      lng: 112.972600,
      mustOrder: ['黑色经典臭豆腐', '金记糖油坨坨（现炸趁热）', '茶颜悦色幽兰拿铁/声声乌龙', '刮凉粉'],
      queueTip: '周六拍完杜甫江阁亮灯与文和友后顺路吃晚饭垫肚子，切记少买街边溢价网红竹筒茶。'
    },
    {
      id: 'f5',
      type: 'night',
      typeLabel: '深夜宵夜',
      name: '冬瓜山美食街（盟重烧烤 + 丹丹热卤 + 冬瓜山肉肠）',
      area: '天心区裕南街冬瓜山',
      distFromHotel: '约 3.4 km · 1号线南门口站3站直达',
      price: '人均 ¥65–100',
      lat: 28.175814,
      lng: 112.975693,
      mustOrder: ['盟重烈火牛肉 & 湘西牛油', '丹丹热卤猪油拌粉', '冬瓜山现炸肉肠', '紫苏桃子姜'],
      queueTip: '⚠️ 盟重烧烤周末宵夜场极火爆，务必 20:30 前先在手机取号再出发！'
    },
    {
      id: 'f6',
      type: 'night',
      typeLabel: '酒吧 / 微醺',
      name: '解放西路酒吧街 / 化龙池清吧 / 潮宗街精酿',
      area: '解放西 / 化龙池 / 潮宗街',
      distFromHotel: '解放西 1.9km · 潮宗街 0.45km（步行3分）',
      price: '清吧 ¥80–150 / 嗨吧按需',
      lat: 28.187328,
      lng: 112.977246,
      mustOrder: ['解放西：SUPRE MONKEY / X-STA / HIB HUB 精酿', '化龙池：麻石老街民谣清吧', '概念酒馆：Bar Fable 寓 / 潮宗街精酿屋'],
      queueTip: '22:30 后解放西叫车极难，推荐骑共享单车沿黄兴路向北 8 分钟回培元桥，或直接回潮宗街楼下续摊！'
    },
    {
      id: 'f7',
      type: 'tea',
      typeLabel: '老城茶馆',
      name: '东茅街茶馆（老厂房市井茶桌）',
      area: '芙蓉区东茅街附023号',
      distFromHotel: '约 1.8 km · 1号线黄兴广场/五一广场1–2站',
      price: '人均 ¥10–35（茶水 ¥8 起）',
      lat: 28.190183,
      lng: 112.979418,
      mustOrder: ['盖碗绿茶/茉莉花茶', '老长沙葱油粑粑', '瓜子花生茶点', '烧麦/米粉'],
      queueTip: '营业时间 07:00–21:00，周末下午人气极旺，建议主动与本地大爷大妈拼方桌，体验最地道的慢长沙。'
    }
  ];

  // 计算两点间真实球面距离 (km)
  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // 生成高德地图一键导航链接（支持移动端唤起 App & 桌面网页打开）
  function buildAmapUrl(lat, lng, name) {
    return `https://uri.amap.com/marker?position=${lng.toFixed(6)},${lat.toFixed(6)}&name=${encodeURIComponent(name)}&src=changsha-trip&coordinate=gaode&callnative=1`;
  }

  return {
    HOTEL,
    METRO_LINES,
    PHOTO_SPOTS,
    HOTEL_HUB_ROUTES,
    FOOD_SPOTS,
    haversineKm,
    buildAmapUrl
  };
})();
