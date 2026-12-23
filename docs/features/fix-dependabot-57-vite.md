# 修复 Dependabot #57：Vite 开发服务器模块注入

## 目标与根因

修复 [Dependabot #57](https://github.com/Liao-Ke/everyday/security/dependabot/57)，对应
[GHSA-p4f5-76q4-ffq7 / CVE-2026-140097](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7)。

原锁文件使用 `vite@6.4.5`，处于告警的受影响范围 `>=4.0.0 <6.4.6`。
Vite 的解析插件将外部模块和可选同级依赖的模块名称直接插入生成的 JavaScript 模板字符串，
名称中的表达式因此会被执行。上游通过转义模块名称修复，6.x 的首次修复版本为 `6.4.6`。
实现依据见 [6.x 修复提交](https://github.com/vitejs/vite/commit/4b4291018a34d1591a6a18ab5c406d5b6a7a4ea1)。

上游说明，该漏洞影响通过 `--host` 或 `server.host` 显式开放到网络的开发服务器。
当前项目的开发脚本和 VitePress 配置没有显式开放服务器；本次仍升级依赖，避免后续使用方式改变时暴露漏洞。

## 修改范围与实现

- `package.json`：将已有 `overrides.vite` 从 `^6.4.4` 提高到 `^6.4.6`，防止重新解析时回到受影响版本。
- `package-lock.json`：将 Vite 从 `6.4.5` 固定到 `6.4.6`，同步官方 npm 下载地址和完整性校验值。

## 影响与取舍

这是同一主版本内的补丁升级，影响 VitePress 的开发和构建依赖。
沿用既有版本覆盖，改动小，锁定结果可复现；Vite 的其余依赖要求与原版本一致。
限制是仍需维护对间接依赖的版本覆盖，后续更新 VitePress 时应重新核对兼容性。

## 验证结果

2026-12-23，在 Node.js `24.18.0`、npm `11.16.0` 下完成：

| 验证 | 结果 |
| --- | --- |
| 升级前最小复现 | `6.4.5` 的外部模块与可选同级依赖两处均执行模块名称中的标记表达式；表达式只抛出标记错误，不执行系统命令 |
| `npm ci --ignore-scripts --no-audit --no-fund` | 指定官方 registry、优先使用缓存并降低下载并发后安装成功，清单与锁文件一致；未执行安装脚本 |
| `npm ls vite --all` | VitePress、Vue 插件和压缩插件均使用同一个 `vite@6.4.6` |
| 升级后漏洞回归 | 两处生成模块均将普通名称、标记表达式及含引号、反斜杠、换行和 Unicode 行分隔符的名称作为文本处理，6 项断言通过 |
| 清单与锁文件结构对比 | 清单仅改变 `overrides.vite`；锁文件仅改变 Vite 的版本、下载地址和校验值，其他依赖完全一致 |
| `npm audit --registry https://registry.npmjs.org` | 0 个漏洞；升级前为 Vite 漏洞及其对 VitePress 的连带影响，共 2 个受影响依赖 |
| `npm run docs:build` | 成功完成客户端与服务端打包、页面渲染和站点地图生成，耗时 22.43 秒 |
| `git diff --check` | 通过 |

漏洞复现和回归使用临时目录中的一次性断言脚本完成，未新增测试框架。

## 已知限制

本地修复和验证不代表远端告警已经关闭；默认分支接收提交后，仍需通过 Dependabot 接口核实状态。
本次 Git 同步连接没有响应，已停止重试；GitHub API 核对的远端 `package.json` 与修改前的本地内容一致。
