# 个人维护的 CI 与发布

五个活跃仓库通过 GitHub 的 `CI Gate` 汇总 PR 必需检查。保护规则及失败拦截继续由 GitHub 执行。Core 在 CI 中保留共享运行时兼容性验证，三个扩展的日常 Extension Host 使用 Linux。Windows 和 macOS 在正式发布的矩阵中执行。Review 保留最低版 VS Code、简体中文和 Workspace Trust 验证。Change 的完整 GitLab 矩阵在手动 CI 或发布中执行。Review Service 保留已有的恢复与双架构镜像门禁，真实 GitLab 系统与故障注入可按需派发。

## 手动正式发布

| 产品 | 在 GitHub Actions 中运行 |
| --- | --- |
| Core | 在 main 手动运行 Release Validation。同一提交的主线 CI 通过后，Trusted Release 接续验收和发布 |
| Commit、Review | 版本 PR 合并后，在 main 手动运行 Release |
| Change | 版本 PR 合并后，在 main 手动运行 Release v5 |
| Review Service | 版本 PR 合并且 main 同提交 CI 通过后，手动运行 Release。已经固定旧 Tag 的恢复由 owner 执行 `/release-retry vMAJOR.MINOR.PATCH` |

Family Upgrade 汇报已合并的消费者。维护者在受影响的仓库执行正式发布，再运行 Family Freshness 检查确切版本和分发状态。Marketplace 是独立的手动入口，上传已验证的 GitHub Release VSIX。

消费者使用 Actions 内置令牌读取公开的 Core，并核对产品契约和 gitlink 指定的不可变发布 SHA。常规 CI 与发布无需单独配置 Core 读取 Secret。GitHub Release 继续验证确切源码、校验和和签名，Review Service 进一步绑定双架构 GHCR digest 和各架构 SBOM。低频性能趋势、真实 GitLab 实例和故障注入可从各自工作流按需运行。

## 本地候选制品

在 Linux 上，使用干净的产品 checkout 和已初始化的固定 Core gitlink。输出父目录需存在并位于 checkout 外。

```sh
node /trusted/core/scripts/stage-release-artifacts.js /checkout/product /artifacts
```

输出包括扩展 VSIX 或 npm 压缩包、SPDX SBOM 和 SHA-256 清单。Core 还会输出 Core 摘要。命令标准输出中的源码和 Core SHA 可用于对应每批候选制品。正式发布回执、签名和服务镜像由相应 Release 工作流生成。
