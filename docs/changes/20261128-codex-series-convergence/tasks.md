# Codex 全系列终态收敛｜SDD 实施计划

> **2026-12-01 产品决策补充（现行）**：独立 Codex Diagnose Safe 同步退役，Family 收敛为 Core + Review/Commit/Change/Review Service 四个正式消费者。现有 Service Flow Tracking 保留零模型 Pipeline/Job 失败通知；本地深入调查交给原生 Codex/ADK；Core 保留已发布纯诊断原语及不可信证据边界。不在没有真实需求/预算证据时新增 L2 自动模型诊断。原 T04/T10 的独立产品后续工作取消，不冒充已验证；历史安全修复和发行保留。退役候选与真实主机调用清查、实际迁移、最终归档分开；尚未验证的生产依赖不得宣称关闭。

> **2026-12-01 产品决策更新（现行）**：独立 Codex Debug Safe 全面退役，不再晋级、配置模型凭证或发行。下方有关 Debug 的历史基线、试验与已发生修复仅作可追溯记录；原 R10/R11、T05/T21–T24、V05/V12 的独立产品门禁取消，替换为现有 ADK 系统化调试／离线证据方法的复用与退役验证。其他产品验收条件不变，G4 改为退役与资产收敛；不将未跑的现场或模型评测计为通过。

状态：IN PROGRESS。G0/G1 有已合并实现，G2 外部语料仅形成 development 快照，G3 模型竞争尚未执行，G4–G6 仍需真实现场与生产证据。任务号长期稳定；每条交付需要需求、代码/删除、测试和结果引用；已有实现先验证、禁止重复建设。详见 [需求](requirements.md)、[设计](design.md)、[验收](verification.md)。

## 执行顺序与依赖

主链：G0 冻结与关键风险 → G1 公共/产品精简 → G2 审查质量 → G3 模型竞争 → G4 Debug 退役 → G5 TUI/资产收敛 → G6 生产联合验收。非共享的 TUI/codex 只读基线、Debug 历史语料、Service 环境准备可提前并行；共享 Core API/策略/schema/锁文件、生产发布、同一数据库迁移必须串行。并行保持 2–4 个互不写相同资产的任务；各仓使用自身 Git/PR 与 CI，不新建编排系统。G0 先锁定用于后续比较的基线，不先删除参照。每个阶段按真实证据退出，不按日历、PR 数量或代码行数宣布完成。

## G0 — 冻结基线、关键风险（P0）

- [ ] T01 | 全系列 | R16 | V01 | 无依赖：读取九仓最新 main、open PR/issue、contracts/gitlinks、CI、发布渠道和已知现场版本；冻结实际测试/成本基线及适用范围，已完成项记录证据，避免重复。产出一份在现有任务/PR 中的基线引用和差距，不新增巡检。
  进度（2026-11-30 live readback）：Safe Family 七仓均 `main protected=true`，每仓一个 active ruleset；完整投影见 [Safe Family #139](https://github.com/jiying2007/codex-safe-core/issues/139)：统一 `~DEFAULT_BRANCH`、严格 CI Gate（15368）、PR、删除/非快进保护、0 人工审批、stale-review dismissal=false；六仓 owner PR-only bypass，Debug 无 bypass。仅记录，不修改规则集。Codex main `f3a559f2c688af51dd7cc5459cba25b9a6f92ad3` 仍 `protected=false` / rulesets `[]`（[Codex #24](https://github.com/jiying2007/codex/issues/24)），需要 owner/admin。TUI main `af0f6669be2462a42ea56ff1d9af81f17d826b62` `protected=true` / rulesets `[]`，classic details 403（[TUI #459](https://github.com/jiying2007/codex-tui/issues/459)）。TUI #458 仍 Draft：7 个 hosted workflows success，但真实主机 G1–G4、迁移恢复、UX 比较与 Stable 资格均 NOT_RUN；不合并。
- [ ] T02 | Change | R07 | V02 | T01：用正常/缺失/不一致 HEAD、写前/写后 mock/真实 provider replay 复现 workflow.js 条件边界；修复必要的 head 断言及未知状态；测试并发 push、fork/target、陈旧 pipeline/native merge；不自动重放写请求。交付源码、正负例与 CI。
  进度：Change Safe #81 已合并，main SHA `5169e2e32f597db6be3aaf272b3ea5af698b0d15`。新增 post-write target SHA readback：在 PR/MR create/update 后、labels/final readback 后各重新读取目标分支；目标移动、消失或 API 读取失败时 fail-closed 返回 `ESTALEAFTERMUTATION`，包含 expected/actual SHA、URL 和 `remoteMutationPossible`。测试覆盖 stale confirmation no-write、create/update 竞态、labels 后目标移动、缺失/超时 readback；已有 confirmed-preflight 测试覆盖 source/target repo、branch、HEAD、target SHA、merge base 的身份变化。PR CI `46129966564` 全 Node 22/24 × Ubuntu/macOS/Windows、CodeQL、extension-host、Family guard、GitLab CE 14.6.1/17.11.7/19.3.0 E2E 成功；main CI `46130935130` 六平台测试、CodeQL、CI Gate 成功。此改动只补本地 post-write 竞态检测，不是 GitLab/GitHub 服务端原子 CAS、不授权 merge；最终 readback 后仍存在并发窗口。T02 还需完成 stale pipeline/native merge 行为验证，Service #114 原子 final-ref fence 继续独立阻塞，T02 不关闭。
  补充实证（2026-11-28）：[Change #82](https://github.com/jiying2007/codex-pr/pull/82) 修复 head_pipeline 缺失/空历史期间的 MR 身份漂移及 merged-results source 回读绑定；head `3a0a18ce569e5cdb54378a2efe78ae2de5403f71` 的 CI `46135229875` 19 项检查成功（含三个 GitLab CE 版本集成）；squash main `fefffc1ac82463d49cd975214bba4b0589edb73b`，main CI `46152661573` success。Release `46152661175` 的 publish job skipped；不宣称新版本或真实 native merge/final-ref fence 已验收。T02 保持开放。
  2026-11-29：Change v5.4.23 已实际不可变发行并通过 Release Integrity（T11）；包含 #81/#82 的真实 GitLab CE 版本矩阵通过，不将服务端原子最终 ref fence 或现场并发验收标为完成。
- [ ] T03 | Core、Commit、Review、Service | R01/R02 | V03 | T01：复核已合并 binary metadata 修复；用真实 Git 仓生成大 BIN、无扩展、rename/delete、quoted paths、LFS、attributes、混合巨大 hunk、无匹配 inventory；仅修复真实缺口并保证 bounded acquisition/fingerprint；不重新发送二进制。交付跨消费者契约回归。
  实际交付：Core #151 / 4.18.16 保留 rename/copy 两端二进制分类、属性强制文本和 quoted path 回归；Commit #160、Review #149 的 native staged Git 及零模型/受控输入回归；Service #179 同时封闭 provider diff、supplementary impact/context、classic raw-file fallback 的二进制旁路。Core #153 保留上述边界并消除重复解析分配；所有修复进入 T11 的 4.18.17 正式消费者版本，PR 和 main CI 成功。仍需以完整 V03 证据核对 acquisition/fingerprint 的全部边界及真实安装链，不因当前几个回归通过而关闭 T03。
- **取消（独立产品退役）** T04 | Diagnose | R01/R09 | V04 | T01：复现 Artifact redirect 目的地策略；在有界 HTTP 客户端增加必要 allowlist/连接校验和合法内网正控；测试跨域凭据、代理、DNS、循环及限额，不新增通用下载服务。
  补充实证（2026-11-28）：[Diagnose #51](https://github.com/jiying2007/codex-diagnose/pull/51) 关闭响应读取预算/取消资源缺口：非法预算在网络前拒绝、声明长度及流式超限取消、移除无界 arrayBuffer fallback；head `5a1d17297956a205f9456cbbc17171832d9bb800` 的 CI `46135136676` 13 项检查成功；squash main `ca4e749d4ad4207cf3dbfc3d912c11a8ce3ad7b0`，main CI `46152654273` success。Release `46152653922` 的 publish job skipped。保留 exact-origin 白名单；DNS/代理连接约束及授权内网 smoke 未完成，T04 保持开放。
  2026-11-29：[Diagnose #52](https://github.com/jiying2007/codex-diagnose/pull/52) 分页完整性修复已合并，main `6f56b385d1d4cede3a50a029c7285b8653031874`；PR CI `46162977735` success，main `46163516592` success，v1.5.14 正式发行包含 #51/#52。通知响应 reader 的重复无界 fallback 尚未修复；仍需 DNS/代理实际边界、授权内网验证。
  2026-11-30：[Diagnose #55](https://github.com/jiying2007/codex-diagnose/pull/55) 修复通知响应 reader 的无界 `response.text()` fallback，复用 GitLab 已有 bounded stream reader；声明/流式超限取消，无法流式读取时 fail-closed。PR exact HEAD `bbbb3bd9eb53a9158ba69afdcc7d1bfd64b9e769` CI `46333517287` 全矩阵成功；merge main `efc67a48755e9976297b07b413f292c12685a772` CI `46333729776` success；immutable Diagnose v1.5.15 四资产 release 与独立 Integrity `46333939388` success。T04 仍需 DNS/proxy 连接边界及授权内网 smoke。
- **取消（独立产品退役）** T05 | Debug | R10 | V05 | T01：复现 verification 状态与前后 workspace identity、测试自改源文件/环境/产物；有问题先修复或保守拒绝，覆盖恢复与回滚；不扩大 shell/历史执行权限。
  已合并（2026-11-28）：[Debug #65](https://github.com/jiying2007/codex-debug/pull/65) 在临时 Git 仓复现可创建 symlink 的文本补丁与普通文件快照契约冲突；提前拒绝非普通文件模式，并添加普通可执行文件 apply/rollback 正控。首轮 head `185e9474ef85dbc86840553ee1d31c6e27e1c03d` CI `46152762723` 在 Windows 因 CRLF 字节断言失败；已固定夹具 Git 行尾配置，head `5cebc6648719c7a897a59b20920bdeb314fce6f3` CI `46152934034` success；squash main `83d689e5ce69cd42618d66f6d792d14f3dddcca6`，main CI `46154115122` 11/11 success。实际补丁模式及回滚正控已验收；真实工作区并发原子性和 Remote SSH 现场仍未验证，不宣称 Debug 晋级。
- [ ] T06 | Service | R08 | V06 | T01：现有双实例配置、数据库、凭据、入口、健康及事件模拟核查；针对实际发现修复错位/重入/未知或资源泄漏，补独立实例和故障注入 fixture；不声称现场部署完成。
  已合并（2026-11-28）：[Service #178](https://github.com/jiying2007/codex-review-service/pull/178) 为多租户网关代理和 health probe 增加端到端总时限，响应中断/客户端断开主动释放 Worker 连接；保留原有请求上限、路由及鉴权。head `69e3d613a8b54eed5575c3e342e79b866a688af3` CI `46152896967` success；真实本地 HTTP 回归包含持续输出、截断与断开；squash main `4c186e67972251f0da219ee7652c8bd5a425f154`，main CI `46154123592` 21 success / 1 expected skipped。正式发布包含此修复见 T11/T31；未触碰内网部署或模型。

退出 G0：T01–T06 的已确认关键风险已修复或证明不可复现（保留精确证据），所有新安全负例 fail-closed 且正常用例通过。未解决 P0 不进入相关产品生产发布。

## G1 — 公共核心和确定性产品收敛（P1）

- [ ] T07 | Core | R01/R14 | V07 | G0：生成一次真实调用方/导出/契约/脚本引用清单，区分 runtime vs governance；对无用字段/符号/重复 wrapper 做小批删除，不搬进 Core 任何 provider、DB、UI、通知；保留 exact pin 和现有运行安全。
- [ ] T08 | Commit | R02/R03 | V08 | T03/T07：binary/generated-only 保守零模型、明确可判定简单变更；复杂 staged diff 一次模型，上下文预算、重入、HEAD/index 校验；保持 SCM-only 与 provenance。使用真实 Git fixture 验证零/一调用及信息不捏造。
- [ ] T09 | Review、Service、Core | R04/R14 | V09 | T03/T07：对比本地/service 已有 review planner、evidence validation、risk routing/coverage 重复实现，只抽取真实重复的纯函数和数据约束；保留 snapshot 获取/发布归属；用同一 immutable fixture 比较两端语义，不强求异种快照身份相等。
- **取消（独立产品退役）** T10 | Diagnose | R09/R14 | V04/V07 | T04/T07：已知可机械判断基础设施错误零模型、复杂情况有界一次调用；复用公共 parser/预算；删除多余 wrapper 只在无消费者且有真实回归时。
- [x] T11 | Safe 族 | R14/R16 | V07/V15 | T07–T10：沿用 Core runtimeDigest/governanceDigest 和既有 Family release admission；runtime 有语义变化才按当前契约正式发布并 repin，文档/治理等价不强迫相同 runtime 重发。消费者分别 CI、exact SHA 和发布校验，不创建新版本家族。
  证据：六个消费者均已绑定同一 Safe Core 4.18.15 exact SHA `779afbd6982d6271942301e6f59656b50ff7e3cb`，runtime digest `9331f48aa1e943293a5d89371df68bb3d688937cf62c5b90442bdca5c128e39d`、governance digest `1c0b66ac5fba925888bcec52210f8d000ad78ea026bef26afe97234453151dd8` 一致；当前产品版本分别 Commit 4.6.15、Review 4.8.19、PR 5.4.21、Diagnose 1.5.12、Service 8.0.4、Debug 0.1.18。Commit #158、Review #146、Diagnose #50、Service #172、Change #80、Debug #64 均已合并，六个对应 CI Gate 成功；Commit/Review/PR/Diagnose/Service 的 immutable Release Integrity 也成功。Service main CI run `46102380101` 已验证 GitLab CE 14.6.1/17.11.7/19.3.0 provider E2E、Ubuntu/Windows fault injection、migration portability 与 recovery gate 全部成功；v8.0.4 immutable release + independent integrity 成功。随后 Core #141、Commit #159、Review #147、Service #177 进一步将 CodeQL action family 统一到 v4.39.5、Dependency Review 更新到 v5.0.1、Scorecard 更新到 v2.6.0，并将 CodeQL action Dependabot 更新分组；四仓精确 PR CI 均通过。合并后 Core main CI `46122489225`、Commit main CI `46122701411`、Review main CI `46122706664`、Service main CI `46123107314` 全部成功；Service 最新主线再次通过三版本 GitLab CE E2E、双平台 fault injection、Linux/macOS/Windows × Node 22/24 migration portability、recovery、Docker、CodeQL 与 CI Gate。Service 此次仅 workflow/依赖变化，无新产品版本发布。Debug 0.1.18 仍是 development，不宣称发布或 promotion。
  最新交付证据（2026-11-30，替代上段历史当前版本）：
  Core 4.18.17 exact SHA `d5912e79a972406125d5f8b7196b2f25bcfca4b4`，runtime digest `5e460dce9164dd1d54e9cdcfdbab5d911dfd788d0633539a0b70900f3553e3d7`，governance digest `27742e6b30d15aea065b182e1e113b9fef9b12bb7634b744d1f80c81fdb73d57`；Trusted Release `46205807026` 成功。Commit #161 / 4.6.17 / main `11c6b662bada6346061283020d4ac0de369270e6` / CI `46219306445` / Integrity `46219676603`；Review #150 / 4.8.21 / `b1e1ef7815fe0c19a15255fce8cfe390943efa6f` / CI `46219312477` / Integrity `46219626494`；Change #84 / 5.4.23 / `c52b266444668fd3431dd5f85f2d2125791562ef` / CI `46219319824` / Integrity `46219605807`；Diagnose #55 / 1.5.15 / `efc67a48755e9976297b07b413f292c12685a772` / CI `46333729776` / Integrity `46333939388`；Service #180 / 8.0.6 / `41bc866e388725ca98a822bd424078581891f147` / CI `46219332192` / Integrity `46220255678`；Debug #67 / 0.1.18 development / `0b5311696a1e11a56374a2f44b038edf55447d6a` / CI `46219339100`。五个正式产品均有不可变 tag 精确指向主线 SHA，独立 Release Integrity 成功。
  Core main 在 T12 #155 与 SDD #156 后为 `e33cc5abac70d70d8ed72d0e7ffcb7f42b725b7b`，CI `46332624588` 与 Family Freshness `46332624655` 均成功；runtime 仍是已发行 4.18.17，无需 repin。Diagnose v1.5.15 后，scheduled Family Freshness `46334323921` 成功发现新 consumer receipt 并通过现有 `GITHUB_TOKEN` 自动 dispatch Family Compatibility `46334356337`；snapshot、runtime-equivalent consumer checkout、Core ownership、Golden Corpus replay、attestation、upload 和 immutable Release verification 三个 job 全部 success。最新 manifest [family-manifest-v4.18.17-905f29ee4566](https://github.com/jiying2007/codex-safe-core/releases/tag/family-manifest-v4.18.17-905f29ee4566) SHA-256 `1716259d1b54d9956b417698296f5a344b76eb35a229c4df31bcb95093157b8e`，冻结 Diagnose 1.5.15 exact SHA `efc67a48755e9976297b07b413f292c12685a772` 与其他五消费者。Family snapshot freshness 当前已闭环；独立 `Family Upgrade` coordinator 的 `FAMILY_BOT_TOKEN` 401 仍跟踪于 #116，仅影响未来自动创建消费者升级 PR，不影响当前 Family Compatibility refresh。Core main 在本次文档更新后为 `ea051bd574f68aeeb7c9b0f3a7e6d29dfdca6e3a`，CI `46334816704` 与 Family Freshness `46334816867` 均 success。

退出 G1：功能/安全基线保持；实际重复或无用代码减少，有调用方证明及 CI；Commit 零/一调用，服务与本地共享真实公共逻辑；不存在新兼容架构。

## G2 — 专业代码审查能力（P1）

- [ ] T12 | Review、Service | R05/R06 | V10 | T01/G1：核实外部 benchmark 许可和下载快照，建立独立标注、根因 group、repo/语言/严重度分层、正负例、保留 holdout；收集至少两类真实嵌入式项目缺陷来源，未授权私有内容只在允许的本地环境。冻结 evaluator、dataset digest 和去重规则；不复制所有 benchmark。
  进度：Core #133、#145、#146 已合并，ReviewBench 25 PR/25 仓库、CloudAEye C/C++ 16 PR/13 仓库及嵌入式 ReviewBench 2 PR/2 仓库的 development 快照与来源/许可/Base/Head/blob 绑定进入 `npm run quality`；既有集合共 43 PR、40 仓库、33 个候选分组单元、18 个高危候选组。AACR-Bench v1 两个不可变 Git blob 已通过 GitHub Blob API 实际取得并解析：positive 196 PR/50 仓库/1,506 条参考评论（1,114 AI 生成、392 人工讨论），633 个路径、1,505 个有效锚点、1 个反向行范围；negative 155 PR/49 仓库/639 条参考评论（483 AI、156 人工），375 个路径、639 个有效锚点。两个评论集合在 PR 层面有 151 个重叠 PR，union=200（positive-only 45、negative-only 4），证明 negative 是评论级反例集合而非 clean-negative PR 集；与 ReviewBench 219 PR manifest 无 URL 重叠。负向数据中的路径/行号位于嵌套 comments 中。正向资产目前仅完成元数据/结构审计，未将评论文本或上游代码复制进 Core，未导入 evaluator、未用于模型评测；AI/人工评论必须分层，反向行范围需单独裁定，第三方源仓库许可证仍需逐仓审核。T12 仍缺独立根因组裁定、clean negatives、盲测 holdout、fresh model execution 与真实 token/cost 证据；Core #135 七样本性能 artifact 仍只是单候选诊断，不是配对模型/性能晋级证据。
  补充实证（2026-11-29）：实际取得两条 embedded PR 和 CloudAEye 所有 High/Critical 参考对应的七条 C/C++ PR 的 Base/Head 根许可证 blob（18/18），含 Dragonfly BUSL-1.1，不能按 MIT 处理。`quality/upstream-review-anchor-observations-v1.json` 记录 9 个 PR、21 条选定参考的精确 compare 观察：3 个 Base=merge-base 的 exact pair；6 个 three-dot merge-base 不同；12 条存在变更行交集、2 条无交集、7 条 pair 未验证。参考侧别未声明，交集不是独立缺陷裁定；不得将无交集记为 clean negative，亦不得将三点比较替代精确 Base→Head。已把元数据绑定到现有验证器，未复制源代码/评论、未执行模型；文件级许可、独立裁定和盲测仍未完成。
  直接端点补充实证：对 6 个 merge-base mismatch 中的 5 个许可头部已核对的文件取得 exact Base/Head 原始字节，10/10 Git blob SHA-1 重算匹配；有界 LCS 两种 tie-break 观测 4 条参考均有变更行交集，Valkey 1 条均无交集。OpenCV 目标文件头部声明 BSD 而仓库根为 Apache-2.0；Dragonfly BUSL-1.1 两条参考未取得源码，保留许可待审。证据仍为元数据，保留原始三点比较结果；行对齐不是独立标签裁定、canonical Git diff、完整许可审查或盲测。
  #155 的 exact HEAD `4d2ebff175b0ad7a2c4281f0a5020d96306295c2` CI `46219473991` 14 success / 2 expected skipped，已合并 main `ab1feb0d903b72f3af3854e7fe55d7d9ebff5244`；随后 Core #156 SDD 更新 PR 合并为 `e33cc5abac70d70d8ed72d0e7ffcb7f42b725b7b`，其 main CI `46332624588` success。
  两项研究证据 PR #154（CI `46206750610`，main `b25cb769839a7cf8e1d89f819def4da831ab013e`，main CI `46219029056`）和 #155（CI `46219473991`，main `ab1feb0d903b72f3af3854e7fe55d7d9ebff5244`，main CI `46222787329`）均已合并并完成主线 CI。保留 T12 非晋级状态。
- [ ] T13 | Review、Service、Core | R04/R05 | V09/V10 | T09/T12：确定性分析接入实际可用的 compiler/lint/SARIF 等输出；工具白名单、时间/输出上限、未受信 PR 脚本不运行；按嵌入式语言/风险选择规则，工具缺失与不适用分别标记。
  已合并 [Service #180](https://github.com/jiying2007/codex-review-service/pull/180)，进入 v8.0.6：直接 MR head pipeline 不再用预期项目/SHA 填补缺失证据，完整 scoped listing 仅在身份可证实时恢复；拒绝矛盾、非法或重复 job identity 后才允许读取 analyzer artifact；可选缺失报告 needs_attention 但不阻断，必需报告 fail-closed。PR `46206254814` 成功、main `46219332192` 成功、Integrity `46220255678` 实际 verify 成功。尚需完整的本地 compiler/lint 实际工具矩阵及独立审查质量证据。
- [ ] T14 | Review、Service、Core | R04/R05 | V09/V10 | T13：证据按调用、声明、资源/错误路径、配置、测试关联进行有界检索；记录已规划/读取/推理/缺口；支持 deleted/cross-file 根因及精确主锚点，禁止虚构 changed-line。
- [ ] T15 | Review、Service | R04/R05 | V09/V10 | T14：比较高危低置信候选的待核实语义、证据反例及独立发现；可选 fresh blind，不将 replay 算 fresh；用真实误报、漏报、缺口样本确认风险阈值。
- [ ] T16 | Review、Service | R04/R06 | V10 | T12–T15：冻结候选实现、离线固定样本安全/功能与覆盖门禁、负例误报率、成本采集字段；保留基线模型结果独立；禁止 fixture 分数冒充在线评测。

退出 G2：有可执行真实语料、可核查标注和一致输入；高危及覆盖负例通过；候选可以正式参加配对实验。无真实语料/权限则 BLOCKED，其他独立任务可继续。

## G3 — 模型竞争与 Token/延迟实测（P1）

- [ ] T17 | Core/Review/Service | R06 | V11 | T12/T16：冻结同一 Base/Head、源码/上下文限制、模型版本/配置、预算、盲测计划、重复次数、计费口径、失败处理。原生 Codex 同可见输入与权限；不支持相同约束时独立记录不可直接比较。授权预算、独立计费身份确认后才调用模型。
- [ ] T18 | Review、Service | R06 | V11 | T17：真实运行当前 Safe、原生 Codex、单次低成本候选、风险路由候选、独立发现/验证候选；先小规模开发集淘汰明显劣势，再固定候选跑未看标签 holdout。每个调用真实 usage/latency/失败/重试/缓存/结果引用，不循环试到通过。
- [ ] T19 | Core/Review/Service | R06/R14 | V11 | T18：按严重度、仓库/根因分组输出 precision/recall/F1、关键漏报、时间/Token/费用、置信区间与逐案例差异；采用安全约束内 Pareto 候选或保留 baseline。现有 benchmark comparator 只做研究，证据未到生产不晋级。
  进度：Core #132 已合并高危逐标签召回及真实 Usage/P95 比较器；Core #135 已合并 PR performance diagnostic 原始七样本 artifact 保留（精确 CI run `46109089478` 的上传 artifact `15249016090` 已验证）。历史 #135 为单候选诊断；2026-11-29 实际配对证据如下。
  Core #152 实施不同已验证 runtimeDigest 的同 Runner 配对，main `d9f37cd1f7d46efaaa5e0a7a29b7e86abd584cbf`；Performance Trend `46204797190` 原始 artifact `15286528903`，224.955→249.290 ms（+10.82%）未通过 10% gate，保留失败。Core #153 减少 diff endpoint 分配并在既有 CI Gate 加入 latest/previous distinct runtime 双配对；精确 PR `46205500927` raw artifact `15286649599`，165.087→151.556 ms（-8.20%），149.002→152.161 ms（+2.12%），均通过；main `d5912e79a972406125d5f8b7196b2f25bcfca4b4` 的 Performance Trend `46205680170` 七组配对实测 248.055→223.469 ms（-9.91%）、RSS 47185920→39813120 bytes（-15.63%）、sample P95 275.169→233.522 ms；raw `15287069189`、immutable `codex-safe-performance-v4.18.17-d5912e79a972` release verification success。原 10% 阈值未放宽；Core #86 live issue 已 closed。此结论仅针对 4 MiB 确定性微基准；无真实模型竞争、计费、独立 holdout 或模型质量/成本结论，T19 保持开放。
- [ ] T20 | Review、Service、Core | R04/R06 | V11/V15 | T19：将唯一获证据支持的行为接入现有路由/预算契约，保留必要安全 fallback 而非多套永久实验实现；回归、exact Core repin、正式发布资格检查；无实质收益候选明确停止。

退出 G3：独立对比证据达到 verification.md 的晋级规则。若候选未获收益，保留 baseline、记录失败结论；不把预算不足或未运行写作优化成功。

## G4 — Debug 退役（原独立产品任务取消）

- **取消（独立产品退役）** T21 | Debug/Core | R10/R14 | V05/V12 | T05/T11：更新到经资格确认的最新 Core runtime、重跑 CI 与实际 patch/rollback 负例；检查安全调用约束，不恢复旧 fallback。
  进度：Debug #64 已合并 Core 4.18.15 精确绑定；当前 main `bb21da19a58f0f1ecabf49cba9af29ea35a13701` 的 CI run `46104118043` 全部 11 项成功。Product `0.1.18` 仍为 `development`；corpus 为 22 条历史候选、4 repo、7 failure kinds、3 insufficient-evidence variants、20 RCA groups，全部 `reviewed-retrospective`，没有 blind holdout，`promotionEligible=false`。Admission Policy 与 Governance Lock 均 `reviewed=false`；live ruleset `27347666` 有 strict CI Gate、删除/非快进保护、无 bypass，但 target 为 `~DEFAULT_BRANCH` 且 stale-review dismissal false，不满足 exact-main promotion lock。三次 2026-09-08 Model Evaluation 均未产生 live model request：两次在历史 exact reproduction 阶段分别失败于 `codex-change-scm-stream-limit-20260903` 和 `safe-core-change-product-contract-20260831`；第三次在 live stage 因缺少 `CODEX_DEBUG_CANARY_PROVIDER_API_KEY` / `OPENAI_API_KEY` fail-closed。成功模型评测=0；这两类失败都不是模型质量结果。详细阻塞跟踪于 [Debug #26](https://github.com/jiying2007/codex-debug/issues/26)。实际 patch/rollback 负例及 Remote SSH/现场 smoke 尚未提供。
  2026-11-30：#65 的 native patch mode/rollback 负例已通过
  #67 exact Core 4.18.17 main `0b5311696a1e11a56374a2f44b038edf55447d6a` CI `46219339100` success；0.1.18 remains development. TUI #458 Draft / real-host matrix remains NOT_RUN; Codex #24 server protection remains absent. Owner/admin action is not substituted by CI.
- **取消（独立产品退役）** T22 | Debug | R11/R06 | V12 | T21：已有 22 历史转移只用于回归与资格复现；获取新增独立未泄漏样本（许可、准确坏/好版本、相同命令、独立 root-cause group、正控），涵盖 native、嵌入式 MCU/Linux/RTOS 中可安全复现类型和不足证据，必要时隔离 HIL。
- **取消（独立产品退役）** T23 | Debug | R10/R11/R06 | V12 | T22/T17：在授权执行历史代码的隔离环境中复现 exact bad-fails/good-passes；实际模型根因竞争/因果验证/patch 可用性/拒绝指标，记录证据与费用；独立 model holdout 不以历史公开标签冒充盲测。
- **取消（独立产品退役）** T24 | Debug | R11 | V12/V15 | T23：Linux/Remote SSH、符号解析/回滚/故障样例现场 smoke；按现有 Product Contract 和 promotion policy 决定 development→active；不因结构性门槛、fixture 或发布文档自动晋级。

退出 G4：真实根因、验证和受控修复通过，假 verified 负例零逃逸，真实工具环境及发布证据合格。缺模型/硬件/外部授权则维持 development 并记录缺口。

## G5 — TUI / codex 资产与退役收敛

- [ ] T25 | TUI | R12 | V13 | T01：真实安装版本原生 agents/review/resume/search/queue/doctor 对照，冻结 Lite 五项高频使用故事、跨主机/source/account/parent/fork 能力与时延；未验证来源标 partial。优先复用官方能力。
- [ ] T26 | TUI | R12 | V13 | T25：先完成五能力的真实行为，精确目标、子线程待处理、不可达和分页异常；native resume 或准确定位，不使用 --last 猜测、不接管个人会话；业务 link 仅引用原平台。
- [ ] T27 | TUI | R12/R14 | V13 | T26：按调用关系删除旧 Board/WorkCard、Composer/Queue、重复 Git 写、嵌入终端等不再消费路径及相关配置/help/test；不是直接删除关键回归门禁；保留历史 release 和用户必要数据的离线保全，不维护第二套 runtime。
  进度：TUI #450–#457 已按依赖顺序合并到 main（main SHA `af0f6669be2462a42ea56ff1d9af81f17d826b62`）；八个 PR head CI 均成功。该 SHA 的 main push workflow：ci/security/terminal-regression/retained-soak/scale-evidence/performance-diagnostics/development-qualification 七项均成功；release run `46108371767` 也成功完成 release-gate、Linux/macOS/Windows packages 与 release-bundle，实际 artifact `15251066719`、`15251042308`、`15250519141`、`15250138342`、`15250892309` 已保留。`publish-github-release` 与 Stable checks 明确 skipped，因此这是可下载的构建候选，不是已发布 Stable。main `protected=true` 但 rulesets `[]`，classic details 对当前集成不可读。#458 仍为 Draft（Head `0bb06f4a0ced36f231c8eb156fc4c2d538c06b54`），七个 hosted workflow、12 个 Actions check-run 全部成功，但其自身明确要求真实主机 G1–G3、迁移/恢复、G4 对比 UX 和 Stable 资格；这些尚未完成，不合并。旧 Board/Planning 投影和未使用代码的最终物理删除、无作用域偏好迁移仍受现场数据核验约束，T27 不关闭。
- [ ] T28 | codex、ADK | R13 | V14 | T01：测当前 default 与团队 profile 常驻上下文、安装成本、实际命中；最小化默认配置与长尾按需加载；只从 exact ADK source 导入，排除系统/凭据/用户会话。验证 source→build→plan→apply→doctor→rollback 与不同 host。
- [ ] T29 | codex | R13 | V14 | T28：复用现有 Feishu Engineering Agent SDD，仅补真实远程需求/缺陷交付、项目身份、独立授权/计费、可恢复 UNKNOWN 和受控发布；缺企业 API 走明确用户提供上下文，不造新 Gateway/卡片体系。已有实现不得重写。
- [ ] T30 | engineering-platform、digital-worker（边界） | R15 | V16 | T26/T29：核实实际主机服务/依赖、未完成事项、历史证据、备份恢复与方法吸收映射；不重新产品化；实际停用/归档/删除只有确认无活跃依赖且责任人授权时实施，禁止删除未知数据。

退出 G5：Lite 及资产真实使用场景通过、冗余运行路径实际删除、合法用户数据不丢失。历史证据与未知部署保全。远程执行不具备外部权限/预算时准确记录现场阻塞。

## G6 — 真实生产联合验收与完成归档

- [ ] T31 | Service | R08 | V06/V15 | T06/T20：用实际获授权的两个 GitLab 信任域、多个仓库，执行命名 ingress、重启/断网/乱序/429/状态发布中断、独立预算及恢复；统一入口只读展示；保留真实实例结果（公开记录脱敏）。
  最新 Service v8.0.6（DB12/Config8，Core 4.18.17）已完成 T11 的真实 hosted qualification、immutable release 及 integrity。Family Snapshot V3 记录 OCI index `sha256:3ca2264bff7a93f68b621477d6e8d22cb1de00d3a014701be48ef878aa36aa73`，GHCR distribution ready。真实双 GitLab 主机、独立 credentials/webhooks、数据库备份迁移回滚及原子 final-ref fence 仍未完成。
  进度：Service 当前 product `8.0.4` / DB12 / Config8，绑定 Core 4.18.15。合并 main `32258bcbd8f1adff88321cbd9f036bdb28be1a79` 的 push CI run `46102380101` 已通过 GitLab CE 14.6.1/17.11.7/19.3.0 provider E2E、Ubuntu/Windows fault-injection、recovery、Linux/macOS/Windows × Node 22/24 migration portability、双架构 Docker smoke、CodeQL、dependency audit 与 Family Release Guard。v8.0.4 immutable release run `46102379849` 发布成功，OCI index digest `sha256:a8230d73a7ab146ac504e852486a2374ebbf7b56576b218d2828735634233a6e`；独立 Release Integrity run `46103397500` 验证所有资产成功。后续 Service #177 将 CodeQL 三组件统一到 v4.39.5，合并 main `0ac13fb7103d3081502c89115cdd0d69ef54c5a4`；新 main CI `46123107314` 再次完整通过三版本 GitLab CE E2E、双平台 fault injection、跨 OS/Node migration portability、recovery、Docker、CodeQL 与 CI Gate。上述关闭 hosted matrix/fault-injection/migration CI 缺口，但两个真实 GitLab trust domains、真实 credentials/webhooks、管理主机的 SQLite 备份/迁移/回滚现场仍未验证。独立最终-ref 原子 fence 仍未实现或证实，跟踪于 Service #114；在该保证缺失前必须保持 `mergeAuthorized=false`、`refTransactionBound=false`，bot 不得 Required 或拥有 Merge/Approve 权限。
- [ ] T32 | Safe 族 | R01–R11/R14/R16 | V03/V08/V09/V12/V15 | T20/T31/Debug退役验收：本地 staged→Review→Commit→用户实际提交→Change→MR/CI→Service 的 Flow Tracking；交互调试走原生 Codex/ADK 的适用真实工作流验证；覆盖 Windows/Linux/Remote SSH、固件 BIN、源码及嵌入式故障。按产品现有发布渠道核对真实产物、签名和 installed smoke，现场不可用不报通过。
  注：G6 仍须真实安装/现场联合执行；Family Manifest 的发布资产资格不替代此验收。
- [ ] T33 | TUI/codex | R12/R13/R16 | V13/V14/V15 | T27/T29：在真实跨主机、业务事项多仓联调中验证会话定位、原生续接、资产升级/回滚、飞书控制与实际证据回写；只在真实授权范围内执行。
- [ ] T34 | 全系列 | R01–R16 | V01–V16 | T31–T33/T30：独立只读收敛审查，按需求逐条验收，记录 exact main/产物/CI/模型/现场证据、剩余风险/未验证；无不明/失败的必选项才声明全系列完成，非必选项明确由责任人接受。结束后提交完成/归档记录，停止重复巡检和计划重写。

## 任务记录与阻塞

每个实现 PR 简明记录：T/R/V ID、基线/候选 SHA、实际修改或删除、执行命令/用例、原始证据链接、通过/失败/跳过/未知、外部授权、回退方法、未验证范围。若复核证实既有功能已满足，链接 exact 证据即可，不重做。如果工作涉及现场主机、真实计费、发布权限、企业 API 或设备，由真实授权与可达性决定，不能伪造、绕过或长期轮询。阶段门槛不能用 checkbox 数量替代。用户请求明确批准计划之外的高风险动作前，禁止执行。


### G4 退役退出条件（现行）
- [ ] 核验 Core 注册、治理、活跃产品校验、发版和 CI 只包含 Core + 四个正式产品；确认 runtimeDigest 不变。
- [ ] 将仍有收益的确定性符号身份及故障复现约束吸收到已有 ADK Skill，保留独立正反例与历史来源；不创建第二个调试引擎。
- [ ] 停止独立 Debug 运行、打包、模型评测、晋级和发行入口；历史 Git 数据保留为只读档案，不进入 Family 任务。
- [ ] 核验无运行中的 Debug 模型/发布任务、无正式产品依赖；实际归档后再关闭该退出项。用户现场调试、TUI 与 Service 实机资格保持单独验收。

### Diagnose 独立产品退役退出条件
- [ ] 四个活跃消费者的 registry、workspace、边界扫描、版本与发行治理统一；拒绝 Debug/Diagnose 活跃身份。
- [ ] 复用 Service 既有零模型 Flow Tracking 和 ADK，不新增独立服务；如果确有生产语义归因依赖，先迁移或明确停止该依赖。
- [ ] 清查本地 CLI、systemd/cron、私有 CI、远端主机调用；历史发行保留，不自动删除用户数据或配置。
- [ ] 退役树无 CLI/模型/发行入口，CI 通过，确认生产切换及仓库归档；TUI、Service 现场门禁不变。
