# 晴湾群岛第二版接口

## 节选示例

```js
// 对手 p2 未被抛锚，且我持有抛锚卡时的示例
state.catalog.anchor = {
  id: 'anchor', name: '抛锚卡', description: '令对手下回合只能前进一步。', price: 650,
  available: true, reason: '', target: 'player', options: [{value:'p2', label:'乙 · 第 2 队'}]
}
// {type:'card', card:'anchor', target:'p2'} 或 {type:'card',card:'pilot',target:4}
// 补给站遍历 Object.values(state.catalog)，用 price 检查现金。available 仅用于使用当前手牌。
// {type:'shop',card:'anchor'}
state.board[4] = {
  id:4,name:'珊瑚湾',type:'land',size:'large',building:'hotel',level:1,
  price:3200,upgrade:1600,rebuild:800,ownerId:'p1',district:null,chain:0,bonus:0,
  rent:1600,nextRent:2560,rents:[1600,2560,4000],barrierTeam:null,
  plans:[{id:'hotel',name:'海景旅馆',description:'收取高额租金。',rents:[1600,2560,4000]}, /* yard, market */]
}
// 抛锚状态仍可用除 pilot、slow、boost 之外的卡。shopOpen 表示可进入商店，满手也可浏览。
```

沿用 protocol.md 的接口、数字 id、地图顺序、旧动作和 step 枚举。客户端只需展示服务端选项。除了手牌、卡片可用性，所有玩家收到同样的数据。所有新动作都和 roll 一样需要传 turn。

## 地产

- t.type 仍为 land。t.size 为 small、large 或 null。大地产是第 4、11、18、25 格。t.building 为 hotel、yard、market 或 null。t.district 是小地产街区中文名，其他格为 null。t.chain 是该小地产同队相邻连锁数（含自身，未购为 0），t.bonus 是租金加成百分比（25 表示 25%）。t.rent 为当前租金，t.nextRent 为购买或升级后租金，满级为 0。t.rents 为 1–3 级各级预计租金数组（已含连锁，空地按当前玩家预估，未建大地产默认 hotel）。小地产三级分别为「小屋、别墅、公寓」，同队连通两块时各加租 25%。
- state.buildings 是按 id 索引的对象，每项含 id、name、description。大地产项目有 hotel 海景旅馆（来客付高租），yard 快艇船厂（每经过起点抽额外卡），market 滨海集市（每轮开始按级分红）。t.plans 是大地产可建项目数组，每项为 {id,name,description,rents:[数字,数字,数字]}，可用于展示买地/改建方案。各项目地价相同。
- step=buy 时发送 {type:'buy', building:'hotel'}，小地产省略 building。大地产未指定则默认为 hotel。step=upgrade 时发送 {type:'upgrade'}。手动升级仍花 t.upgrade。state.canRebuild 为真时，当前玩家可改建自有大地产，与升级二选一，满级时 step=end 也可能改建。发送 {type:'rebuild',building:'yard'}，花费 t.rebuild，保留等级。放弃均发送 end。
- 补给站或晴湾港到访免费抽 1 张，随后 state.shopOpen 为真（step=end）时可发送 {type:'shop',card:'pilot'} 购买任一张卡，每次到访限购一张。卡价见 catalog，手牌上限 5 张，满手时不可购买。其余 end 等动作不变。

## 手牌

- 每人开局四张 shield、boost、pilot、barrier。每回合掷骰前可用 1 张。state.catalog 为按卡 id 索引的对象，每项含 id、name、description、price（购卡价）、target（'none'、'dice'、'player' 或 'tile'）、options（数组，每项为 {value,label}，值为 p.id 字符串或地块 id/骰点数字）、available（当前查看者此时可用）、reason（不可用原因，空串表示可用）。
- 发送 {type:'card',card:'pilot',target:4}。target 填所选 options 项原值，保持原始类型，none 时省略。使用后 state.playedCard 为卡 id，state.playedTarget 为目标值或 null。所有金额和可用性由服务端计算。
- 共 14 种。shield 护航卡、boost 快艇卡、slow 靠岸卡、bonus 补给卡、pilot 领航卡（选 1–6 点）、barrier 浮标卡（前方 1–6 格放路障，拦截下一名路过的对手）、upgrade 工程卡（己方地块免费升一级）、storm 风暴卡（对方二级及以上地块降一级）、toll 征费卡（从对手收取至多 800）、anchor 抛锚卡（对手下次只走一步）、clean 清障卡（清敌方路障及自身抛锚）、trade 换位卡（和对手交换位置再掷骰）、draw 渔获卡（抽两张）、coupon 地契卡（本回合购地或升级半价）。
- p.anchored 表示抛锚限制。t.barrierTeam 为路障所属队号或 null。路障截停时 state.dice、diceFaces 仍为掷骰值，lastMove.steps 为实际步数。换位立即更新双方 pos，无经过奖励。state.buyCost、state.upgradeCost 为当前脚下地块实际费用，已含折扣，地块的 price、upgrade 不变。
