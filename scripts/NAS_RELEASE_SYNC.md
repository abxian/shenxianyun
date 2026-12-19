# NAS 拉取 GitHub Release 并发布到 Dufs

GitHub Actions 只负责编译、签名并上传 GitHub Release/updater Release。
NAS 使用 `nas-sync-release-to-dufs.py` 主动拉取正式资产，不再由 Actions
向 Dufs 上传大文件。

## 发布前提

1. `Release Build` 已全部成功，正式 Release 是 published、非 prerelease。
2. `Updater` 工作流已成功，`updater` Release 的 `update.json` 与正式 tag
   版本一致，并包含 Windows、macOS Apple Silicon 和 macOS Intel。
3. 只允许同步公开仓库 `abxian/shenxianyun`；吾爱云仓库不得写入这里。

## NAS 安装位置

脚本部署到：

```text
/vol1/1000/docker-projects/shenxianyun-release-sync/nas-sync-release-to-dufs.py
```

脚本不保存 GitHub、Dufs 或 NAS 凭据。公开仓库通常不需要
`GITHUB_TOKEN`；如果 GitHub API 提示限流，可以仅在当前命令环境临时设置
只读 token，不得写进脚本、Git 或日志。

脚本默认使用 GitHub 官方 Release 直连并支持 Range 断点续传；连接中断后
会从已有 `.part` 字节继续。只有排障时才显式传
`--download-mirror https://gh-proxy.com`。无论下载来源如何，每个文件都必须
通过 GitHub API 原始大小和 SHA-256 digest 校验，否则不会发布。GitHub API
瞬时 TLS/网络错误会自动重试；401/403/404/422 会立即失败，避免掩盖认证、
限流或版本错误。

## 使用

先只检查 GitHub 元数据、版本和资产完整性，不下载大文件、不修改 Dufs：

```bash
sudo python3 /vol1/1000/docker-projects/shenxianyun-release-sync/nas-sync-release-to-dufs.py \
  --dry-run
```

dry-run 成功后正式同步：

```bash
sudo python3 /vol1/1000/docker-projects/shenxianyun-release-sync/nas-sync-release-to-dufs.py
```

省略 `--tag` 时，脚本只选择 GitHub `latest` 指向的最新正式稳定版，不会
选择 draft 或 prerelease。排障或明确回退时仍可显式传入 `--tag vX.Y.Z`。

脚本会完成：

- 校验 GitHub Release tag、published 状态、资产大小和 SHA-256；
- 拒绝缺少 Intel updater、错误仓库、预览版和默认版本回退；
- 使用
  `/vol1/1000/docker-projects/shenxianyun-release-sync/work` 私有目录暂存和加锁，
  临时文件不会出现在 Dufs 公网目录；
- 将 updater 资产改为带 tag 的版本化文件名，避免覆盖当前签名对应文件；
- 备份旧文件到
  `/vol1/1000/docker-projects/backups/shenxianyun-release-sync-<tag>-<时间>`；
- 使用文件锁和原子替换，最后才切换 `update.json`；
- API 瞬时错误自动重试，大文件中断后断点续传；
- 中途失败自动恢复已经替换的文件。

脚本**不会**合并分支、修改客户端版本、创建 tag 或生成 GitHub Release；
这些动作必须先在 Git 完成并等待 `Release Build` 成功。脚本的唯一发布职责是：
自动发现已经存在的最新正式 Release，校验资产，然后备份并替换 Dufs。

只有明确需要回退时才可使用 `--allow-downgrade`，并应先在 NAS 笔记记录原因。

## 验收

同步成功不等于客户端已验收。仍需分别确认：

1. Dufs 根目录安装包、`updater/` 版本化资产和 `update.json` 可访问；
2. `update.json.version` 等于 tag，URL 均指向
   `https://sxy.sxnn.de:5443/sxy/updater/`；
3. Windows、macOS Apple Silicon、macOS Intel 的 URL 与签名均非空；
4. 公网文件大小/SHA-256 与 GitHub Release 一致；
5. 客户端检查更新和安装包下载正常；
6. 把备份路径、脚本输出和客户端验收结果回写 Trilium。

## Windows 内置 WebView2 必验项（#627，2026-12-19）

正式版和同版本补发均要求 x64、ARM64 两个 fixed_webview2 安装包与对应 .sig。
发版前读 Trilium 客户端 08、11 和最近变更，运行 python3 scripts/test-nas-webview.py。
对照正式 tag、GitHub Latest、正文两条链接及附件。NAS 必须有 libsodium，
同步器会核对大小、SHA-256、Tauri 公钥及签名。密钥轮换须同步核对客户端公钥。
缺包、缺签名、验签失败或正文缺链接都要中止。普通版和自动更新保留原路径。

| 原包架构 | Dufs /sxy/ 文件名 |
| --- | --- |
| x64 | 神仙云-WebView2.exe |
| ARM64 | 神仙云-ARM64-WebView2.exe |

上线后在 vpn-web 仓库运行 python3 ops/verify-webview.py vX.Y.Z。
必须从官网当前下载区取得两链接并全文核对 GitHub 摘要。再次确认普通版、
更新清单和版本 API 一致。失败即保持待处理，按 manifest.json 恢复旧文件，
仅撤回本次新增别名，必要时回退模板并重新加载。仅 NAS 成功日志、CI、
HEAD、首尾 Range 或历史版本目录均不构成验收。Windows 真机安装另记。

## v2.6.0 起的双通道发布（#628）

- 固定运行时由 src-tauri/webview2.{x64,arm64}.json 选定。build.rs 依据实际 Windows 打包配置启用 fixed_webview2。两个运行时均用神仙云公钥，架构与通道必须匹配，缓存分开并在启动安装前再次验签。v2.5.63 旧内置版首次升级需手动覆盖。
- Release 所有构建和签名完成、Latest 指向目标 tag 后再运行 Updater CI。核对 update.json、update-proxy.json、update-fixed-webview2.json 和 update-fixed-webview2-proxy.json。两个正式清单版本、URL、签名和原 .sig 均需核对。
- 同步器先发布普通包与内置版、带 tag 的 updater/ 包与签名，最后依次切换 update-fixed-webview2.json 和 update.json。回退两个清单和别名时保留已被客户端引用的版本化文件。架构、签名或通道异常就停止。
- 先验证新清单及其中所有 URL，再更新官网版本数据。验证固定版 x64/ARM64 的手动、静默、缓存、断网恢复、换架构和错签拒绝路径。无对应设备时单独记录未覆盖项。
