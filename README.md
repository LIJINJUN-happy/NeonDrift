# 霓虹夜航 · NEON DRIFT

## 本机与局域网

双击 **Start.cmd**，或在项目根目录运行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\Start.ps1 -NoBrowser`。浏览器打开 [本机航站](http://127.0.0.1:17860/)。服务运行期间再次启动会复用当前进程。Go 代码有改动时，先双击 **Stop.cmd** 再启动。Stop 只关闭这个项目的游戏进程，正在进行的房间会丢失，MongoDB 继续运行。

同一局域网的设备访问 `http://主机的IPv4地址:17860/`。电脑用 ipconfig 查看以太网或 Wi-Fi 的地址。仅在可信专用网络放行游戏端口。启动脚本不修改防火墙。当前使用 HTTP 和 WS 明文传输，不应直接开放到公网。推荐新版 Edge、Chrome 或 Safari，需启用 WebGL 2。客户端依赖、字体和贴图均在本地。

- 首次登录填昵称。游客凭据由浏览器生成并保存在本地，清除站点数据会失去原身份。切换昵称保留成绩。已有同一游客在线时，第二个标签页自动创建临时独立身份。
- 在大厅点击「选择角色」，点选流火、霜隼、绯兔、玄甲或星冕。点选时自动播放专属动作，可点「重播动作」再次观看。开启系统的减少动态效果选项后，需手动重播。拖动模型或点击左右箭头旋转，点击「使用」确认。角色巡航速度相同，普通喷射速度和技能各有差异，进入房间后锁定。浏览器按游客身份记住上次选择，服务端同步给同场玩家并写入 MongoDB 玩家档案。
- 好友赛由一人创建房间，其他人输入六位房间号，全部访客准备后房主开赛。空位立即由 AI 补齐。结算后选择再来一局会进入新的好友房，同场好友可以继续加入。
- 快速匹配满四人立即开始，否则从第一人进入起计时 10 秒补齐。练习为单人独飞，不写排行榜。
- 键盘 WASD 或方向键，空格蓄力喷射，Shift 释放角色技能，鼠标右键环视。手机横屏滑动转向，另一只手按住 »，点独立技能按钮施放。松开方向会快速刹住横移，反向输入会立即改变横移方向。顶部箭头指向下一组青环和金环，◎ 和亮起的外缘表示当前航线对准。飞行员可相互穿过。
- 三圈共 7200 米，每 200 米一组环，终点按过线时间排序。青环回 0.5 格，金环回 1.5 格，漏环降速 40% 持续 0.8 秒。最多 3 格，蓄力约 0.47 秒后每秒耗一格，松手保留余量。剩余能量不足 0.65 格时，推力逐渐下降。主动松手后最多 0.4 秒恢复巡航速度。点火位置的蓝色尾流存在 0.8 秒，其他飞行员各可获益一次，星冕回复 0.8 格，其他人回复 0.5 格。

## 赛道

- 好友房默认「经典环线」。房主在等待界面点选赛道，所有玩家同步预览。换图会取消访客的准备状态，倒计时开始后锁定。房主离开后由下一名玩家接任。好友房再来一局会沿用上一场赛道。
- 快速匹配由服务端为每个新房间从五张图中等概率抽取一次，同房共享，连续两场可能重复。单人练习可以逐张预览和选图。
- 所有赛道均为 3 圈、每圈 2400 米，每 200 米一组双环。山壁、建筑、海面和岩浆是环境装饰，不额外判定碰撞。历史记录显示赛道，更新前的成绩归为经典环线。排行榜继续按跨赛道个人最快成绩统计。

| ID | 赛道 | 航线特点 |
|---|---|---|
| 0 | 经典环线 | 保留原有城市天际线、航线和穿环顺序 |
| 1 | 霓光楼阵 | 密集摩天楼、全息招牌、高架连廊和连续 S 弯 |
| 2 | 极光雪脊 | 极光、风雪、冰川与大幅高低落差 |
| 3 | 熔核裂谷 | 熔岩、火星、玄武岩峭壁与快速折返 |
| 4 | 潮汐礁海 | 低空起伏、动态海面、发光珊瑚与礁石群 |

[赛道配置](Server/settings/tracks.json) 由 Go 进程启动时读取，通过 /tracks.json 让客户端和服务器共享赛道名称与环位。数组位置即赛道 ID，请勿重排。gates 决定每组小环位于左侧（-1）还是右侧（1），heights 决定大环高度（-1、0、1），每圈各 12 项。修改后重启并刷新页面。Client/route.js 定义周期航线，district.js 生成城市，terrain.js 负责自然赛道。房主使用 track 操作设置赛道，单人练习在 practice 请求中携带 track 字段。

## 角色技能和调参

开赛时技能可用。按一次 Shift 或点一次技能图标触发一次。环形进度和数字显示冷却，霜隼同时显示剩余次数。技能持续期计入冷却。AI 与真人遵循同一规则。客户端通过 C2SRace 的 skill 操作提交方向，Rider 快照返回 charges、cooldownMs、activeMs、casts、shockMs、passive、combo 和 perfectCount。

| 角色 | 主动技能 | 被动技能 |
|---|---|---|
| 流火 Ember | 超载燃烧，立即以 134 m/s 喷射 2 秒，免耗能，冷却 18 秒 | 炽热引擎，连续普通喷射超过 1.5 秒，加速 8% 持续 1.2 秒。再次点火可重新触发，超载期间不叠加 |
| 霜隼 Kestrel | 瞬翼闪移，0.2 秒内额外前进 35 米，依操作方向最多侧移 5 米。储存 2 次，每 10 秒依次恢复 1 次 | 风之翼，横移速度提升 15%，横向惯性降低 20% |
| 绯兔 Pulse | 脉冲狂欢，立即回复 1 格，5 秒内喷射消耗降低 40%，冷却 20 秒 | 活力充能，每连续通过 3 组环额外回 0.5 格，漏环重计 |
| 玄甲 Bastion | 震荡冲击，0.3 秒内额外前进 25 米，起点周围 40 米内的对手减速 15% 持续 1.2 秒，冷却 18 秒 | 重装核心，漏环减速幅度减半 |
| 星冕 Nova | 星界跃迁，1.5 秒内额外前进 65 米，清除并免疫减速，冷却 22 秒 | 星轨共鸣，尾流回复提高到 0.8 格 |

掠过能量环外缘也算普通穿环，外缘比发光主环宽 0.55 米。穿过主环中心 32% 半径内为 PERFECT。青环回 0.75 格、冷却减少 0.3 秒，金环回 1.75 格、冷却减少 0.8 秒。普通穿环打断 PERFECT 连击，绯兔的过环计数继续。能量上限仍为 3 格。突进按轨迹判定穿环。星冕免疫漏环减速时仍会断连击。多次震荡刷新持续时间，同类减速不叠加。

### 配置文件

- [Server/settings/skills.json](Server/settings/skills.json) 控制实际比赛。修改后用 Stop.cmd 和 Start.cmd 重启，再刷新浏览器。查看 [运行中的数值](http://127.0.0.1:17860/balance.json) 可确认生效。重启会关闭现有房间。
- [Client/skills.json](Client/skills.json) 包含同名的界面默认值和本地 Display 选项。浏览器从 /balance.json 获取服务端数值覆盖默认值。建议同步两份默认值。Display 单独控制音量 Volume（0 关闭）、光效 Glow、提示时长 CueSeconds 和连击音高 PerfectToneHz，刷新页面生效。
- BoostSpeed 按流火、霜隼、绯兔、玄甲、星冕顺序设置普通满推力速度，单位米/秒。巡航统一为 86 米/秒。Cooldown、Duration、SustainAfter、BonusSeconds、SlowSeconds 和 Refund 单位为秒，服务端按 30 Hz 取整。Forward、Side、Radius 单位为米。Bonus、Saving、Slow、Resistance、Agility 和 InertiaCut 用小数表示比例，例如 0.15 表示 15%。
- Gates 的 Wide 和 Small 分别代表青环和金环。Energy 是普通奖励，Perfect 是完美穿环的总奖励，Refund 是完美穿环减少的冷却时间。PerfectRadiusRatio 影响客户端内环标记与服务端判定。
- 在 Server 下执行 `go test ./src/actor_server/race -run "TestBalance|TestGridBalance" -v -count=1` 可按当前配置复测。TestGridBalance 使用 200 组选线、每组 5 个阵容，轮换起跑位和缺席角色。模拟使用固定策略，未覆盖所有真人操作方式。其他单元测试含首版默认数值的断言，调参后可按需更新预期。

## 运行环境

需 Go 1.23 或更新版本，首次编译需能拉取 go.mod 依赖。现有机器已将 MongoDB Community 的 mongod.exe 放在 `%LOCALAPPDATA%\NeonDrift`。迁移电脑时可将 mongod.exe 加入 PATH，或指定已有 MongoDB。启动脚本默认将本地数据库绑定到 127.0.0.1:27018，数据保存在同目录 data 下，日志为 mongo.log。数据库只接受本机连接，默认未启用认证。游戏日志在 Server/log。

| 环境变量 | 默认值 | 用途 |
|---|---|---|
| NEON_ADDR | :17860 | HTTP 与 WebSocket 合用监听地址，指定 127.0.0.1:17860 可限制本机 |
| NEON_MONGO | mongodb://127.0.0.1:27018 | 设置后启动脚本跳过本地 MongoDB 启动 |
| NEON_DB | neon_drift_live | players 保存昵称和个人最快纪录，history 保存每场真人完赛成绩和名次 |

MongoDB 写入经独立队列执行。数据库故障时比赛仍可继续，写入失败会记日志，未持久化的成绩不会自动补写。排行榜显示每人最快时间的前十名，历史页展示本人最近十场。房间和重连状态保存在游戏进程内。测试服请用独立 NEON_DB。

## 工程与协议

- Client/index.html、flight.js、pilot.js、burst.js、district.js、route.js 保留原版飞行与渲染。race.js 负责网络、操作、界面，course.js 负责赛道门、尾流和其他玩家。无需 npm 打包。
- 在 Server 下运行 `go run . race_server 1` 可直接启动游戏，需自行准备数据库。该局域网入口采用单进程部署，复用 Mixture 的 gateway_server、连接池、Session、分包、协议表和 server_common 模块队列。网关通过本地回调把消息交给 actor_server/race，跳过进程间 TCP。此入口固定 WebSocket、Protobuf、长度包头，使用内存封禁表，不依赖 SQLite、Memcache 或原来的多进程拓扑。原分布式入口仍保留，未配置跨进程竞赛分片。
- 浏览器同源连接 /ws。每个二进制帧包含两字节大端包体长度、两字节大端协议号、Protobuf 负载。长度包含协议号。SessionID 由网关在内部追加。C2SRace 编号 4，S2CRace 编号 5。源协议在 Server/proto/mutual_pb/pb_src/race.proto，浏览器从 /race.proto 加载，服务端使用已生成的 Go 文件。
- 上行 op 支持 login、select、track、skill、quick、create、join、ready、start、practice、input、leave、again、board、history、ping。login 和 select 的 character 取值为 0～4，顺序与 Client/characters.js 一致。input 只提交方向、喷射和序号。下行 phase 为 lobby、matching、waiting、countdown、race、result、board 或 history。finish 和 ms 单位为毫秒。
- 服务端每秒计算 30 次，比赛时每秒发 15 次快照，包含排名、能量、位置、尾流和已处理的输入序号。客户端逐帧预测本机操作，按快照校正，并平滑显示其他飞行员。断线自动重连，服务端保留席位 30 秒，比赛继续。短时间未收到操作时回到巡航。

## 开发验证

在 Server 目录执行以下命令。

```powershell
go test ./src/actor_server/race ./test/server_common
go vet ./src/actor_server/race
# 原网关的 SQLite 测试需要启用 CGO 并提供 C 编译器
go test ./test/gateway_server
# 使用 Node 22 及以上，在运行中的测试服完成双人好友房、断线重连、结算和查榜，约 90 秒
node test/neon/live.cjs
# 修改协议后使用 protoc 和 protoc-gen-go 重新生成
protoc --go_out=. --go_opt=module=mixture proto/mutual_pb/pb_src/race.proto
```





