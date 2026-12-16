(function (root) {
  var PRINCIPLES = [
    "先打准，再求快。瞄不稳就别加速。",
    "一轮少打几发，打清楚。不要贪多扫。",
    "不要无意义晃身。听脚步才用小碎步。",
    "探头前想好准星放哪、怎么收回，再出去。",
  ];

  var PREP_GLOBAL = [
    "3、4、5 号靶可以切成固定或移动。压枪定位用固定，跟枪走射用移动。",
    "压枪定位、跟枪走射、闪身身位、综合都关掉辅助瞄准。实战（红薯窝）再打开。",
    "靶的血量设成 100，护甲选六套。",
    "用自己平时用的近距枪，打金弹。",
    "30 米和 50 米只看弹孔和头线，不要看靶倒没倒。",
    "血条大小按自己屏幕来，能看清左右有没有露出掩体就行，不规定 115%。",
    "操控里把探头打开。",
    "压不住把开火垂直调高一点，压过头就调低。一次只改一点，用打墙弹孔判断。",
    "转向建议用固定速度，手感更好记。",
    "这套练的是烽火地带近战。不要用红狼的滑走。",
  ];

  var ARSENAL = [
    { name: "小碎步听信息", use: "自己不出声，听清再决定过不过", skip: "要快速切点时改大跳" },
    { name: "进门先停", use: "门口先听完再选招", skip: "探头进门" },
    { name: "连续探头回拉探点", use: "同窗口快速吃信息", skip: "同节奏连探三次" },
    { name: "小跳回拉探点", use: "骗枪、拿信息，出立刻回", skip: "拿小跳去过点" },
    { name: "露肩骗枪", use: "只露肩立刻回，骗对面开枪", skip: "看见自己全身还继续探" },
    { name: "闪身枪", use: "看清后红线短点 2～3 发即回", skip: "探出去站着对喷" },
    { name: "分段闪身枪", use: "先探锁定再出打，破直架", skip: "第一段就贪枪" },
    { name: "不同角度出掩体闪身枪", use: "换左右、换蹲站、换掩体另一沿", skip: "刚被打过还从同一窗口出" },
    { name: "站探再蹲打", use: "站着看清头线，蹲下改头高出枪", skip: "蹲着慢慢蹭出去" },
    { name: "左右横拉停顿开火", use: "小幅换向，开火卡在停顿", skip: "拉太大准星自己飞" },
    { name: "游龙步过点", use: "无掩体过点规避枪线", skip: "有掩体仍用红线" },
    { name: "近距离大跳规避枪线", use: "出掩体瞬间跳到下一红线位", skip: "先走出去再跳" },
    { name: "袋鼠跳", use: "脱离枪线，大跳的进阶", skip: "大跳还不会" },
    { name: "近距离大跳爆闪探点", use: "切点过程对准再开爆闪", skip: "没瞄到人当致盲" },
    { name: "跳拉爆闪落地趴", use: "空中致盲，落地趴躲扫射", skip: "超过 15 米或背对" },
    { name: "先开爆闪再探", use: "换点、吃信息，只糊轮廓", skip: "当成致盲" },
  ];

  var LOOP = [
    "静步接近 → 停下来听 → 红线吃信息",
    "没人：过点占下一个掩体，再听",
    "他在架：不要对探。小跳骗枪或大跳切点；要对准则空中开爆闪",
    "他要贴脸：直接大跳切点 + 对准爆闪 + 落地收身",
    "你要守口：红线直架留缝，打两下换点",
    "打完立刻换掩体，扫侧翼。禁止原地站着",
  ];

  function s(id, moduleId, kind, hasShots, fields) {
    fields.id = id;
    fields.moduleId = moduleId;
    fields.kind = kind;
    fields.hasShots = hasShots;
    return fields;
  }

  var STEPS = [
    s("prep-global", "prep", "intro", false, {
      name: "靶场准备",
      purpose: "先把靶场设好，再开始压枪。",
      prep: "这一步不用开枪。进靶场把下面几项改好。",
      procedure: "进靶场 → 按「靶场怎么设」改靶、枪、子弹和辅助瞄准 → 改完点下一关开始压枪。",
      phoneOps: "这一步不用开枪，也不用改键位。设好点下一关。",
      standard: "靶、枪、子弹、辅助瞄准都按这页改好了。",
      notes: "先打准，再求快。一轮少打几发，打清楚。别无意义晃身。探头前想好准星和收回。血量 100，护甲六套。综合之前关掉辅瞄，红薯窝再开。",
      errors: [],
      threshold: "这一关不打分。",
      evalHints: [],
      warmup: { standard: "先把靶场设好再练。", notes: "探头前想好准星放哪、怎么收回。", errors: "" },
    }),

    s("recoil-ads", "recoil", "base", true, {
      name: "瞄头短点压枪",
      purpose: "把前几发压在头线上，打几发就松手，不要按死扫。",
      prep: "关掉辅助瞄准。3、4、5 号靶可以切固定或移动。这一关把 4 号切成固定，距离 30 米。用自己平时用的近距枪，打金弹。准星对准头。",
      procedure: "贴头 → 开火同时往回抵 → 6～8 发松手 → 看墙上弹孔再来。弹孔往上飘就加大下拉；左右散成一条，下拉时加很小的左右修。松手立刻扫其他靶、掩体边缘、血条、自身状态，再贴头。",
      phoneOps: "开火指按住开火的同时，右拇指往回滑抵后坐；下拉是主线，左右只是很小的修，不要大幅乱晃。6～8 发松开开火，不要按死。",
      standard: "瞄的是头；第 1–4 发在头线内；6～8 发已经松手。不是准星被拽到肚子。",
      notes: "眼睛盯靶头，弹孔用余光；开火和压同时起。直架时准星离掩体外沿留大约半个身位，让人撞进准星。松手要扫四样，不要钉死准星。",
      errors: ["上漂", "按死扫", "只盯准星"],
      threshold: "前 8 发里头颈大约 6 发以上。",
      evalFocus: {
        both: "命中和爆头都低，眼睛盯头，开火同时往回压，6～8 发就松手。",
        body: "打中了但不是头，眼睛盯着头，把前几发压在头线上。",
        miss: "命中不够稳，先贴头再开火，不要边滑边打。",
        mid: "命中和爆头都一般，贴头、开火即压、短点松手。",
      },
      evalHints: [
        { kind: "freq", error: "上漂", band: "many", text: "开火的同时往回压。" },
        { kind: "freq", error: "按死扫", band: "many", text: "打到 6～8 发就松手，不要按住不放。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "松手或换弹立刻扫其他靶、掩体边缘、血条和状态。" },
      ],
      warmup: {
        standard: "准星对准头。开火同时往回压。打 6～8 发就松手。",
        notes: "眼睛盯头，开火和压枪同时开始。松手扫四样。",
        errors: "准星往上飘、按住不放、只盯准星。",
      },
    }),

    s("recoil-hold", "recoil", "advanced", true, {
      name: "持续开镜瞄头",
      purpose: "不收镜，把准星送到下一个头，开镜瞬间就要压。",
      prep: "关掉辅助瞄准。把 4 号切成固定，可再开一个 5 号。30 米。打金弹。",
      procedure: "开镜打 3 发 → 不收镜滑到下一个头 → 到位立刻压 3 发。每 3 发视线离开准星约 1 秒，扫边缘和血条，再压。",
      phoneOps: "开镜后右拇指把准星滑到下一个头，到位再按开火；不要滑着就开火。",
      standard: "送到头再打；开镜后第一发已在压；每 3 发扫过一眼。",
      notes: "持续开镜是另一套手上动作。滑到位再打。直架留半个身位的缝。",
      errors: ["上漂", "滑着就开火", "只盯准星"],
      threshold: "10 次里约 7 次送到头再打。",
      evalFocus: {
        both: "命中和爆头都低，滑到位再打，开镜瞬间往回压。",
        body: "打中了但不是头，眼睛盯着下一个头再压。",
        miss: "命中不够稳，不要滑着就开火。",
        mid: "命中和爆头都一般，持续开镜、到位再压。",
      },
      evalHints: [
        { kind: "freq", error: "上漂", band: "many", text: "开镜瞬间就要压。" },
        { kind: "freq", error: "滑着就开火", band: "many", text: "准星到头再开火。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "每 3 发抬眼扫掩体边缘和血条。" },
      ],
      warmup: {
        standard: "不收镜滑到下一个头，到位再压 3 发。",
        notes: "每 3 发扫一眼边缘。",
        errors: "上漂、滑着就开火、只盯准星。",
      },
    }),

    s("track-fire", "track", "base", true, {
      name: "贴住再短点",
      purpose: "靶动或自己动时，准星仍贴头；贴住急停再短点，跟不住就停火。",
      prep: "关掉辅助瞄准。4 号切移动，10～30 米。打金弹。",
      procedure: "先贴头跟几秒，可小幅左右走 → 贴住急停打 3～4 发 → 跟不住立刻停火，贴回去再开。开火卡在左右换向的那一下停顿。丢了就停下重贴。",
      phoneOps: "左摇杆急停回中；右拇指跟头。小幅左右拉，开火点在换向停顿，不要拉太大。",
      standard: "开火时准星已经在头上；跟不住已经停火；横拉幅度刚好躲预瞄。",
      notes: "眼睛在头上，准星用余光跟上。靶变向或自己变向时扫一次边缘和血条，再贴回去。",
      errors: ["没贴住就打", "跟不住还打", "只盯准星"],
      threshold: "10 轮里约 7 轮是贴住才打、跟不住已停。",
      evalFocus: {
        both: "命中和爆头都低，先贴头，贴住急停再短点。",
        body: "打中了但不是头，眼睛盯着头跟着走。",
        miss: "命中不够稳，没贴住不要开火。",
        mid: "命中和爆头都一般，贴住才打、跟不住停火。",
      },
      evalHints: [
        { kind: "freq", error: "没贴住就打", band: "many", text: "准星贴到头再按开火。" },
        { kind: "freq", error: "跟不住还打", band: "many", text: "跟丢立刻停火，贴回去再开。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "变向时扫一眼边缘和血条再贴回去。" },
      ],
      warmup: {
        standard: "贴住急停短点。跟不住停火。开火卡在换向停顿。",
        notes: "变向扫一眼再贴。",
        errors: "没贴住就打、跟不住还打、只盯准星。",
      },
    }),

    s("track-wall", "track", "advanced", true, {
      name: "对墙三图",
      purpose: "左右走着开火，用弹孔检查你停没停、压没压。",
      prep: "关掉辅助瞄准。对着墙，10 米内。打金弹。",
      procedure: "左右走动开火，分别打出三种图。打完一种扫边缘和血条，再打下一种。点：开火瞬间急停，弹孔收成一团。横线：不急停，高度锁死，弹孔拉成水平线。斜线：走的同时匀速下压，弹孔拉成斜线。",
      phoneOps: "点：开火瞬间摇杆回中。横线：边走边打，右拇指锁高度。斜线：走的同时右拇指向下匀速滑。",
      standard: "点是一团，横线是平的，斜线是匀斜。不是波浪，也不是该停没停。",
      notes: "三种图是检查走射手。打完一种必须扫一眼，不要钉死墙点。",
      errors: ["该停没停", "高度漂", "只盯准星"],
      threshold: "三种图各打出 2 次像样的。",
      evalFocus: {
        both: "命中和爆头都低，先把点打成一团，再练横线和斜线。",
        body: "打中墙但弹孔乱，把高度锁在头线再走。",
        miss: "命中不够稳，该急停的时候摇杆回中。",
        mid: "命中和爆头都一般，三种图分开打清楚。",
      },
      evalHints: [
        { kind: "freq", error: "该停没停", band: "many", text: "打点的时候开火瞬间急停。" },
        { kind: "freq", error: "高度漂", band: "many", text: "横线把准星高度锁死，不要上下晃。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "打完一种图扫边缘和血条，再打下一种。" },
      ],
      warmup: {
        standard: "对墙打出点、横线、斜线。",
        notes: "一种图扫一眼再换。",
        errors: "该停没停、高度漂、只盯准星。",
      },
    }),

    s("peek-drill", "peek", "base", true, {
      name: "红线探打",
      purpose: "先沿红线看清，需要时小跳骗枪，确认后再短点。不要蓝线探出去对枪。",
      prep: "关掉辅助瞄准。掩体 + 固定靶当对面在架。探头打开。金弹。",
      procedure: "血条收到掩体里，人离墙约 1 米（红线）。准星放橙线头线上。连续探头回拉探点：探一点点立刻收回，只吃信息。小跳回拉探点：出掩体立刻走回，骗第一枪，不是过点。确认有人、骗到枪或窗口是空的，才闪身枪 2～3 发立刻收回。同一窗口不要同节奏连探三次。",
      phoneOps: "探头键点一下就松。小跳：跳键点一下，落地走回掩体，不要滑走。开火仍是短点。",
      standard: "出的是红线不是蓝线；小跳是出立刻回；真探才 2～3 发即回。",
      notes: "橙线：预瞄点、掩体边缘、干员身体三点一线。红线：离掩体约 1 米，卡住极限身位，血条不露。蓝线：贴墙往外探，露出更大身位，禁止。探前看自己是不是蓝线；收回后扫反方向、其他靶、血条。",
      errors: ["蓝线探出", "没看清就打", "只盯准星"],
      threshold: "10 轮里约 7 轮是红线探、看清再打、立刻收回。",
      evalFocus: {
        both: "命中和爆头都低，先红线探清再短点，不要蓝线探出去对喷。",
        body: "打中了但不是头，橙线准星先放在头线上再探。",
        miss: "命中不够稳，没看清不要开火。",
        mid: "命中和爆头都一般，红线探、看清、2～3 发即回。",
      },
      evalHints: [
        { kind: "freq", error: "蓝线探出", band: "many", text: "人离墙约 1 米，不要贴墙往外探。" },
        { kind: "freq", error: "没看清就打", band: "many", text: "先连续探头或小跳回拉看清，再闪身枪。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "探前看是不是蓝线，收回后扫反方向和血条。" },
      ],
      warmup: {
        standard: "红线连续探头回拉，小跳出立刻回，看清再闪身枪 2～3 发。",
        notes: "橙线放准星。蓝线禁止。",
        errors: "蓝线探出、没看清就打、只盯准星。",
      },
      viz: { clip: "peek-mix", lines: true },
    }),

    s("peek-angle", "peek", "advanced", true, {
      name: "换角换高",
      purpose: "不要从刚才那个窗口再出。换角度、换蹲站再闪身。",
      prep: "关掉辅助瞄准。掩体可左右探。固定靶。金弹。",
      procedure: "探一次收回 → 换到掩体另一沿或换蹲/站 → 再预瞄再探。站着探点看清头线后，蹲下改头高再闪身枪 2～3 发即回。蹲着暴露更久，打完立刻回。",
      phoneOps: "左右探头键换沿。站探看清后点蹲，再短点开火，立刻收回。",
      standard: "第二次不是同一窗口同一高度；蹲打是改头高，不是慢慢蹭出去。",
      notes: "对面会预瞄你刚出来的那个点。换角才是不同角度出掩体闪身枪。扇形要从新的墙角偏出去。",
      errors: ["同窗口再出", "蹲着慢蹭", "只盯准星"],
      threshold: "10 次里约 7 次第二次换了边或换了蹲站。",
      evalFocus: {
        both: "命中和爆头都低，换角再出，蹲下是改头高不是慢蹭。",
        body: "打中了但不是头，换角后橙线重新放到头上。",
        miss: "命中不够稳，看清再打，蹲打立刻收回。",
        mid: "命中和爆头都一般，换角换高再短点。",
      },
      evalHints: [
        { kind: "freq", error: "同窗口再出", band: "many", text: "打完换左右或换蹲站，不要从刚才那个口再探。" },
        { kind: "freq", error: "蹲着慢蹭", band: "many", text: "站着看清，蹲下瞬间出枪，不要慢慢蹭。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "换角前扫反方向，收回再扫血条。" },
      ],
      warmup: {
        standard: "换沿或换蹲站再出。站探看清，蹲打即回。",
        notes: "扇形从新的墙角偏出。",
        errors: "同窗口再出、蹲着慢蹭、只盯准星。",
      },
      viz: { clip: "stand-crouch", lines: true },
    }),

    s("peek-move", "peek", "advanced", false, {
      name: "切点身法",
      purpose: "把大跳、袋鼠跳、游龙、小碎步的动作走对，给综合供零件。",
      prep: "关掉辅助瞄准。至少两面掩体。靶场没有真子弹和真脚步，这一关只练手。不要滑走。",
      procedure: "大跳：已知信息，人贴掩体边缘，出掩体瞬间按跳，落到下一个能藏的红线位。袋鼠跳：大跳的进阶，落地瞬间接下跳，节奏均匀，到点收成红线。游龙步：无掩体时点趴下，瞬间接小碎步（点轮盘）取消趴下，继续过。小碎步：连续点轮盘，一下疾跑一下停，不点探头不开镜。",
      phoneOps: "大跳：出掩体瞬间点跳。袋鼠：落地瞬间再点跳。游龙：点趴下立刻点轮盘。小碎步：只点轮盘。",
      standard: "大跳是出掩体瞬间起跳；游龙是趴下接点轮盘；小碎步不点探头不开镜。",
      notes: "目的不是按键花样。大跳和袋鼠是脱离枪线；游龙是无掩体规避枪线；小碎步是自己不出声。有掩体仍用红线，不用游龙。",
      errors: ["走出再跳", "没接小碎步", "按住轮盘"],
      threshold: "每种身法连续做对 5 次。",
      evalHints: [
        { kind: "freq", error: "走出再跳", band: "many", text: "人还贴在掩体边缘时就按跳。" },
        { kind: "freq", error: "没接小碎步", band: "many", text: "点趴下要瞬间接点轮盘，把趴下取消掉。" },
        { kind: "freq", error: "按住轮盘", band: "many", text: "小碎步是连续点，一下疾跑一下停。" },
      ],
      warmup: {
        standard: "出掩体瞬间大跳。游龙趴下接点轮盘。小碎步只点轮盘。",
        notes: "有掩体用红线。无掩体才游龙。",
        errors: "走出再跳、没接小碎步、按住轮盘。",
      },
      viz: { clip: "move-kit", lines: false },
    }),

    s("combo-loop", "combo", "base", true, {
      name: "靶场整套循环",
      purpose: "从接近走到打完换点，中途不许跳过停听和红线。",
      prep: "关掉辅助瞄准。至少两面掩体。固定靶当架人，移动靶当贴脸。金弹。爆闪带上，靶场只练开灯时机。",
      procedure: "每一波都从小碎步摸到掩体后开始，停一秒代替听，红线探一点点收回。然后按本局前提抽一把：口空则连续探头确认空，过点占下一个掩体，有掩体走红线，无掩体才游龙；他架则小跳回拉骗枪，再分段闪身枪或换角度出；贴脸则近距离大跳规避枪线，落到红线再闪身枪；要破直架近身则近距离大跳爆闪探点，跳拉过程对准再开，落地可趴。出枪用短点 2～3 发。打完立刻到下一个掩体站成红线，准星放到新橙线，扫其他靶、侧翼、血条。",
      phoneOps: "接近只点轮盘。探头点一下就松。切点出掩体瞬间跳。要对准则空中点爆闪。开火短点。",
      standard: "每一波都能说出走的是哪条分支；没听就进、和直架对探、打完不换点，都不算过。",
      notes: "还没瞄到人就开爆闪只糊轮廓，达不到致盲。对准、15 米内、正面才致盲。接近和停听时盯环境和掩体边缘；出枪那一下才盯头；打完立刻回到侧翼。",
      errors: ["没停就进", "打完不换点", "只盯准星"],
      threshold: "4 种前提各走顺 2 波。",
      evalFocus: {
        both: "命中和爆头都低，先按循环走完，出枪仍是贴头短点。",
        body: "打中了但不是头，换点后橙线重新放到头上再打。",
        miss: "命中不够稳，看清再打，不要和直架对探。",
        mid: "命中和爆头都一般，循环别断，短点即换点。",
      },
      evalHints: [
        { kind: "freq", error: "没停就进", band: "many", text: "摸到掩体先停一秒、红线探一下，再决定出哪招。" },
        { kind: "freq", error: "打完不换点", band: "many", text: "打完立刻到下一个掩体，不要原地站着。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "接近盯环境，打完扫侧翼和血条。" },
      ],
      warmup: {
        standard: "小碎步接近，停，红线探，按前提出招，打完换点。",
        notes: "口空过点。他架骗枪或切。贴脸大跳。破架跳拉对准爆闪。",
        errors: "没停就进、打完不换点、只盯准星。",
      },
      viz: { clip: "combo-loop", lines: true },
    }),

    s("combo-entry", "combo", "advanced", true, {
      name: "换入口走循环",
      purpose: "还是这一套循环，只换从哪进：进门先停清近角，或从侧面第二掩体接上。",
      prep: "关掉辅助瞄准。室内多死角或两面能绕的掩体。金弹。",
      procedure: "进门先停，近角先清，打完换洞，不原地舔。或从侧面第二掩体接上循环，不要从正面对架。后面仍是红线探 → 按信息出招 → 打完换点。",
      phoneOps: "门口先停。近角用连续探头回拉。侧面接上用小碎步摸过去再探。",
      standard: "入口换了，循环没断。不是正面对架硬刚。",
      notes: "绕后、清房不是新打法，是同一循环换入口。",
      errors: ["进门就探", "原地舔", "只盯准星"],
      threshold: "进门清近角和侧面接上各走顺 3 波。",
      evalFocus: {
        both: "命中和爆头都低，进门先停，近角看清再打。",
        body: "打中了但不是头，每个角橙线重新放头。",
        miss: "命中不够稳，不要进门就探。",
        mid: "命中和爆头都一般，换入口仍把循环走完。",
      },
      evalHints: [
        { kind: "freq", error: "进门就探", band: "many", text: "门口先停，听完再红线探。" },
        { kind: "freq", error: "原地舔", band: "many", text: "打完换洞或换掩体，不要站在击杀位置。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "清完一个角扫另一个角和血条。" },
      ],
      warmup: {
        standard: "进门先停清近角，或侧面接上，打完换洞。",
        notes: "不是新打法，是换入口。",
        errors: "进门就探、原地舔、只盯准星。",
      },
      viz: { clip: "combo-entry", lines: true },
    }),

    s("live-nest", "live", "base", false, {
      name: "红薯窝走循环",
      purpose: "听清楚再出手。走靶场同一套循环。打完换点，防第三队。",
      prep: "红薯窝 3v3v3。打开辅助瞄准。近距枪金弹。爆闪带上。",
      procedure: "出生先听，不要出门就跑。急促脚步=在跑或贴脸，走大跳或大跳爆闪。缓慢断续=在架，走小跳回拉再分段闪身或换角度。突然停=在等你，不要从刚才那个窗口出。没声=小碎步再探。每一波仍是接近 → 停听 → 红线 → 抽招 → 打完换点扫侧翼和队残。",
      phoneOps: "接近点轮盘。探头点一下。切点出掩体瞬间跳。对准再点爆闪。",
      standard: "能说出这一波为什么选这招；打完换点了；没有全程只盯准星。",
      notes: "接近时大部分注意力在环境和声音上；出枪那一下才回到准星；打完马上回到侧翼。漏听、漏第三队，先查是不是只盯准星。",
      errors: ["没听就进", "打完不换点", "只盯准星"],
      threshold: "一局里每一波都能说出选招理由。",
      evalHints: [
        { kind: "freq", error: "没听就进", band: "many", text: "出门先听。急促是跑，缓慢是架，突然停是在等你。" },
        { kind: "freq", error: "打完不换点", band: "many", text: "打完立刻换掩体，红薯窝一定有第三队。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "接近盯环境和声音，打完扫侧翼。" },
      ],
      warmup: {
        standard: "听脚步选招，打完换点防第三队。",
        notes: "急促大跳。缓慢骗枪再打。突然停换窗口。",
        errors: "没听就进、打完不换点、只盯准星。",
      },
      viz: { clip: "live-nest", lines: true },
    }),

    s("live-role", "live", "advanced", false, {
      name: "主守或主切",
      purpose: "这一局默认主守或主切，听到反例必须换招。仍是同一套循环。",
      prep: "红薯窝。打开辅助瞄准。出生前先定这一局主守还是主切。",
      procedure: "主守：默认拉到红线直架留缝，打两下换点。主切：默认大跳切点，需要对准则爆闪。听到反例必须改：他贴脸了还在架，或他在架你还对探，都不算过。",
      phoneOps: "和基础实战相同。默认招听反了立刻换。",
      standard: "有默认，但不死守默认。反例出现能换招。",
      notes: "默认只是起手。信息变了，武器库里换一把。",
      errors: ["死守默认", "打完不换点", "只盯准星"],
      threshold: "一局里至少一次按反例换招。",
      evalHints: [
        { kind: "freq", error: "死守默认", band: "many", text: "听到反例就换招，主守也能切，主切也能收。" },
        { kind: "freq", error: "打完不换点", band: "many", text: "打完立刻换掩体。" },
        { kind: "freq", error: "只盯准星", band: "many", text: "听脚步和侧翼比盯准星更重要。" },
      ],
      warmup: {
        standard: "这一局主守或主切，反例必须换招。",
        notes: "默认不是死命令。",
        errors: "死守默认、打完不换点、只盯准星。",
      },
      viz: { clip: "live-nest", lines: true },
    }),
  ];

  var MODULES = [
    { id: "recoil", name: "压枪定位", duration: "大约 2 分钟", assist: "关掉辅助瞄准" },
    { id: "track", name: "跟枪走射", duration: "大约 2 分钟", assist: "关掉辅助瞄准" },
    { id: "peek", name: "闪身身位", duration: "大约 2 分钟", assist: "关掉辅助瞄准" },
    { id: "combo", name: "综合", duration: "大约 3 分钟", assist: "关掉辅助瞄准" },
    { id: "live", name: "实战", duration: "大约 3 分钟", assist: "打开辅助瞄准，去红薯窝" },
  ];

  var BEGINNER_ROUTE = ["prep-global", "recoil-ads", "track-fire", "peek-drill", "combo-loop", "live-nest"];

  var STEP_ALIAS = {
    "flick-pre-ads": "recoil-ads",
    "flick-toggle": "recoil-ads",
    "flick-hold": "recoil-hold",
    "recoil-ads-open": "recoil-hold",
    "recoil-stop": "recoil-ads",
    "recoil-50": "recoil-ads",
    "flick-far": "recoil-hold",
    "flick-edge": "recoil-hold",
    "track-no-fire": "track-fire",
    "track-30-nofire": "track-fire",
    "track-30-fire": "track-fire",
    "track-change": "track-fire",
    "track-pull": "track-fire",
    "move-nofire": "track-fire",
    "move-fire": "track-fire",
    "move-arc": "track-wall",
    "peek-crouch": "peek-drill",
    "peek-stand": "peek-drill",
    "peek-jump": "peek-drill",
    "peek-swap": "peek-angle",
    "peek-flash": "combo-loop",
    "peek-flash-on": "combo-loop",
    "preaim-cover": "peek-drill",
    "preaim-slide": "peek-drill",
    "preaim-shoulder": "peek-angle",
    "preaim-switch": "peek-angle",
    "preaim-chain": "combo-loop",
    "attack-peek": "combo-loop",
    "attack-combo": "combo-entry",
    "attack-jump": "peek-move",
    "attack-wide": "peek-move",
    "attack-roo": "peek-move",
    "attack-dragon": "peek-move",
    "attack-quiet": "peek-move",
  };

  var byId = {};
  for (var i = 0; i < STEPS.length; i++) byId[STEPS[i].id] = STEPS[i];

  function stepsOf(moduleId) {
    var out = [];
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].moduleId === moduleId) out.push(STEPS[i]);
    var rank = { intro: 0, base: 1, advanced: 2 };
    out.sort(function (a, b) {
      return (rank[a.kind] || 9) - (rank[b.kind] || 9);
    });
    return out;
  }

  function advancedOf(moduleId) {
    return stepsOf(moduleId).filter(function (st) {
      return st.kind === "advanced";
    });
  }

  function uniqueJoin(parts) {
    var seen = {};
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var t = (parts[i] || "").trim();
      if (!t || seen[t]) continue;
      seen[t] = true;
      out.push(t);
    }
    return out;
  }

  function warmupBlock(moduleId) {
    var list = stepsOf(moduleId);
    var standard = [];
    var notes = [];
    var errors = [];
    var threshold = [];
    var adv = [];
    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      if (st.kind === "advanced") {
        var bits = [st.warmup.standard, st.warmup.notes, st.warmup.errors].filter(Boolean);
        adv.push(st.name + "：" + bits.join(" "));
      } else {
        if (st.warmup.standard) standard.push(st.warmup.standard);
        if (st.warmup.notes) notes.push(st.warmup.notes);
        if (st.warmup.errors) errors.push(st.warmup.errors);
        if (st.threshold) threshold.push(st.threshold);
      }
    }
    return {
      standard: uniqueJoin(standard),
      notes: uniqueJoin(notes),
      errors: uniqueJoin(errors),
      threshold: uniqueJoin(threshold),
      advanced: uniqueJoin(adv),
    };
  }

  var api = {
    PRINCIPLES: PRINCIPLES,
    PREP_GLOBAL: PREP_GLOBAL,
    ARSENAL: ARSENAL,
    LOOP: LOOP,
    STEPS: STEPS,
    MODULES: MODULES,
    BEGINNER_ROUTE: BEGINNER_ROUTE,
    STEP_ALIAS: STEP_ALIAS,
    ATTACK_WHEN: ARSENAL,
    byId: byId,
    stepsOf: stepsOf,
    advancedOf: advancedOf,
    warmupBlock: warmupBlock,
  };

  root.CURRICULUM = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
