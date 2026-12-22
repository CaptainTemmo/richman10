# 潮汐大亨 · 晴湾群岛

## 客户端接口

默认端口 3000。GET /api/health 返回 `{"ok":true}`。以下均为 POST，Content-Type 为 application/json。

| 地址 | 请求正文 |
| --- | --- |
| /api/create | `{name,avatar}` |
| /api/join | `{code,name,avatar}` |
| /api/state | `{code,token,since?}`，省略 since 立即返回。传当前版本号则至多等 15 秒，收到后立即重发。 |
| /api/action | `{code,token,type,...参数}`，游戏动作额外带 `turn: state.turn`。 |

成功均为 200，返回 `{token,me,state}`。me 是自己的玩家 id 字符串，token 只属于自己，用 code 和 token 恢复会话。leave 成功仅返回 `{ok:true}`。失败为非 2xx 和 `{error:"中文说明"}`，401 表示令牌失效，404 表示房间已失效。每次只挂一个轮询，按 code 和 version 丢弃过时响应。时间均为毫秒时间戳。

35 秒未联系的真人玩家显示为离线，若有其他在线真人，房主权限自动移交。重新请求 state 可恢复自己的座位并接手后续操作。主动离开或被移出后原令牌失效。最后一名真人主动离开或全房 2 小时无请求时销毁房间。服务重启后所有房间失效。

## state

```js
{
  code: "123456", version: 1, now: 1730000000000,
  phase: "lobby", // lobby | playing | finished
  hostId: "p1", map: "晴湾群岛", maxRounds: 20, // 10、20、30 为固定轮数，0 为无限模式
  players: [{
    id: "p1", name: "船长", avatar: 0, team: 1, bot: false, ready: true, online: true,
    money: 12000, assets: 12000, pos: 0, out: false,
    cards: [], cardCount: 0, shield: false, anchored: false
  }],
  board: [{
    id: 0, name: "晴湾港", type: "start", // start | land | chance | shop | bank | park
    price: 0, ownerId: null, level: 0, rent: 0, upgrade: 0,
    size: null, building: null, district: null, chain: 0, bonus: 0,
    rents: [], nextRent: 0, rebuild: 0, plans: [], barrierTeam: null
  }], // 共 28 格，沿 0..27 递增
  round: 0, turn: 0, activeId: null, step: null, // 开局后 round/turn 从 1 起，step 为 roll | buy | upgrade | end
  deadline: 0, dice: null, diceFaces: [], usedCard: false, playedCard: null, playedTarget: null,
  catalog: {}, buildings: {}, // 按 id 索引的卡片及大地产建筑资料
  buyCost: 0, upgradeCost: 0, canRebuild: false, shopOpen: false, settled: false,
  lastMove: null, // 最近移动 {turn,playerId,from,steps,to}，用于动画。dice 为当前回合移动格数
  logs: [], // 字符串数组，旧在前
  scores: [], // [{team,assets}] 资产排名，降序
  winnerTeams: [] // 获胜队号数组，允许并列
}
```

name 取 1–10 个字符。avatar 是整数 0..5，依次为海鸥、橘猫、海獭、柴犬、企鹅、兔子。同一房间角色不重复，加入时冲突自动分配空闲角色，可在大厅修改。team 是整数 1..6，新加入默认各自一队。房主与机器人始终准备。

## 动作 type

| type | 参数 | 用途 |
| --- | --- | --- |
| avatar | avatar | 大厅换自己的角色，已占用会报错 |
| team | team，playerId 可省略 | 大厅选队。默认本人，房主可调整任意玩家 |
| ready | ready 布尔值 | 大厅非房主准备或取消 |
| addBot | 无 | 房主增加一个机器人 |
| kick | playerId | 房主移除一个人或机器人 |
| rounds | maxRounds | 房主在大厅设定 10、20、30 轮或 0（无限模式） |
| start | 无 | 房主开局。2–6 人、至少两队，全员在线且准备 |
| card | turn, card, target? | 掷骰前使用一张手牌，带目标的卡须提交选项原值 |
| roll | turn | 掷骰，结算落点 |
| buy | turn, building? | step=buy 时购买当前位置。大地产可选 hotel、market 或 yard，省略时默认 hotel |
| upgrade | turn | step=upgrade 时升级当前位置 |
| rebuild | turn, building | canRebuild 为真时，业主改建自有大地产，不能重复选择当前项目 |
| shop | turn, card | shopOpen 为真时购买一张卡片，需留有手牌空位 |
| end | turn | step=buy/upgrade/end 均可结束，本回合放弃未执行的购买或升级 |
| rematch | 无 | 结算时房主重开，回到大厅并清空局内进度 |
| leave | 无 | 离开房间，游戏中永久交给机器人，房主自动移交 |

## 规则

新房间默认 20 轮。房主可以在大厅发送 `{"type":"rounds","maxRounds":0}`（同时带上 code 和 token）开启无限模式。`round` 仍从 1 递增，每轮仍发放集市分红，每步仍限时 30 秒。刷新、断线恢复和原房重开时保留 `maxRounds`。

只有所有成员均已破产的队伍才会被淘汰。剩下最后一队时立即结束，该队独胜。无限模式没有其他获胜条件，资产排名仅供参考。固定轮数模式到达上限时按未淘汰队伍的合计资产决胜，允许并列。

每人初始现金 12000，开局赠送护航、快艇、领航和浮标各一张。掷骰后顺时针走格，经过或停在 0 晴湾港收入 2000 并抽一张卡。途经敌方浮标立即停下并移除该浮标，按实际落点结算。原始点数在 `dice` 和 `diceFaces`，实际移动格数在 `lastMove.steps`。同队玩家不受本队浮标影响。

7 号补给站免费抽一张卡。精确停在 0 或 7 时，免费抽卡后还可从商店购买一张卡。`shopOpen` 表示可以浏览商店，购卡需要有手牌空位及足够现金。14 号银行发放 1500，21 号公园提供护盾。3、10、17、24 号漂流瓶触发九种等概率事件之一，包含收入、支出、抽卡、护盾、按地产数量结算夜市收入与潮水清除全部浮标。

### 地产

停在空地可买入并建成一级建筑。己方地块可升级至三级，队友互免租金、可代付升级费。业主保留产权。升级原价为地价一半，`buyCost`、`upgradeCost` 为当前玩家落点计入地契卡后的实际费用。`rent` 是实际租金，`rents` 是各级租金数组，`nextRent` 为买入或升级后租金，满级为 0。

| 地产 | 在棋盘上的位置 | 一至三级租金占地价的比例 | 特性 |
| --- | --- | --- | --- |
| 小地产 small | 1、2、5、6 格及每隔 7 格的同类位置 | 50%、100%、200% | 小屋、别墅、公寓。同一街区相邻两块同队持有时，双方租金各增加 25% |
| 海景旅馆 hotel | 大地产 4、11、18、25 格任选建筑 | 50%、80%、125% | 重视租金收入 |
| 快艇船厂 yard | 同上 | 25%、45%、75% | 业主每次经过起点按等级额外抽 1–3 张卡 |
| 滨海集市 market | 同上 | 20%、40%、60% | 每轮开始时业主每级获得 200 现金 |

大地产 `size=large`，买入前 `building=null`。每块大地产 `plans` 提供三套方案和对应三级租金。业主再次停留时可以选择改建其他类型，费用为地价的 25%，等级不变，改建费不计入资产。一次落点最多交易一次。`step=upgrade` 时升级和改建二选一，满级或现金不足以升级时也可能在 `step=end` 收到 `canRebuild=true`。交易完成后 `settled=true`。无论是否交易都要发送 end 结束回合。

### 手牌

`catalog[card]` 给出 `name`、`description`、`price`、`target`、`available`、`reason` 和 `options`。`available` 与 `reason` 表示查看者能否使用自己的卡，不代表能否购买。`target=none` 时省略目标，其余值从 `options` 中选择，显示 `label`、提交 `value`。例如开局主动玩家可发送 `{"type":"card","turn":1,"card":"pilot","target":4}`，再掷骰即可直达珊瑚湾，除非途中被拦停。更多示例见 [第二版字段说明](v2-interface.md)。

| 手牌 id | 名称 | 价格 | target 原值 | 效果 |
| --- | --- | --- | --- | --- |
| shield | 护航卡 | 900 | 无 | 免下一次租金，已有护盾时不可用 |
| boost | 快艇卡 | 650 | 无 | 本回合掷两枚骰子 |
| slow | 靠岸卡 | 350 | 无 | 本回合固定走 1 格 |
| bonus | 补给卡 | 1100 | 无 | 立即领取 1500 |
| pilot | 领航卡 | 900 | 1–6 整数 | 本回合指定骰点 |
| barrier | 浮标卡 | 650 | 地块编号 | 在前方 1–6 格尚无浮标处放置一道浮标 |
| upgrade | 工程卡 | 1100 | 地块编号 | 免费升级一处未满级己方地产 |
| storm | 风暴卡 | 900 | 地块编号 | 一处二级或三级敌方地产降一级 |
| toll | 征费卡 | 650 | 对手 id | 收取最多 800，现金不足时收取余额，不会直接导致破产 |
| anchor | 抛锚卡 | 650 | 对手 id | 对手下次只能前进 1 格，不能使用领航、靠岸或快艇 |
| clean | 清障卡 | 350 | 无 | 解除自身抛锚并清除地图上所有敌方浮标 |
| trade | 换位卡 | 650 | 对手 id | 与不同位置的对手交换位置，再正常掷骰。换位本身不触发任何落点或起点奖励 |
| draw | 渔获卡 | 650 | 无 | 免费抽两张卡，仍受手牌上限约束 |
| coupon | 地契卡 | 900 | 无 | 本回合买入或升级半价，不含改建 |

每回合最多用一张，手牌上限五张。仅自己可见 cards 字符串数组，其他玩家用 cardCount 显示牌数。每步操作限时 30 秒。超时、离线、机器人均自动行动。现金不足以支付租金或事件费用时破产，释放地产、清空手牌和状态。全队破产时移除该队全部浮标。资产按现金加名下原价地价和当前等级的原价升级费用计算。房间保存在内存中。
