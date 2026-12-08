# 修复 Dependabot #54：glob 忽略规则缺少展开上限

## 目标与根因

修复 [Dependabot #54](https://github.com/Liao-Ke/everyday/security/dependabot/54)，对应
[GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c)。

`vitepress-sidebar` 在生成侧边栏时调用 `glob`，将目录排除规则传给 `ignore`。
原锁文件固定使用 `glob@14.0.4`；该版本的忽略规则没有继承普通匹配规则的展开数量上限，
会接受本应被拒绝的复杂规则，造成过量计算。上游首次修复版本为 `14.0.6`。

## 修改范围与实现

- `package.json`：将已有的 `overrides.glob` 从 `^14.0.4` 提高到 `^14.0.6`，确保重新解析依赖时不会回到受影响版本。
- `package-lock.json`：仅将 `glob` 固定到 `14.0.6`，同步官方 npm 下载地址和完整性校验值。

## 影响与取舍

这是同一主版本内的补丁升级，仅影响站点构建依赖。其他锁定依赖、故事生成逻辑和页面配置不变。
沿用已有版本覆盖机制，优点是改动小、安装结果可复现；限制是仍需维护对上游间接依赖的版本覆盖。

## 验证结果

2026-12-08，在 Node.js `24.18.0`、npm `11.16.0` 下完成：

| 验证 | 结果 |
| --- | --- |
| 升级前最小复现 | `glob@14.0.4` 配合锁文件中的 `minimatch@11.0.10`，仍接受包含 14 组 `**/..` 的超限忽略规则，确认仅升级 minimatch 不足以修复 |
| `npm ci --ignore-scripts --no-audit --no-fund` | 升级前后均安装成功，清单和锁文件一致；未执行安装脚本 |
| `npm ls glob minimatch --all` | `vitepress-sidebar@1.33.1 → glob@14.0.6 → minimatch@11.0.10` |
| 升级后漏洞回归 | 普通匹配、Ignore、同步及异步 glob 入口均拒绝超限规则；默认及自定义上限生效；正常排除规则和含花括号的根路径行为正确 |
| 实际站点侧边栏快照对比 | 升级前后的结构、文本、顺序和链接完全一致 |
| 锁文件结构对比 | 仅 `node_modules/glob` 变化，没有新增、删除或升级其他依赖 |
| `npm audit --registry https://registry.npmjs.org` | 0 个漏洞；升级前为 1 个存在漏洞的依赖 |
| `npm run docs:build` | 成功，完成打包、页面渲染和站点地图生成，耗时 28.75 秒 |
| `git diff --check` | 通过 |

漏洞回归和侧边栏对比使用一次性断言脚本完成；未为第三方依赖增加新的测试框架。

## 已知限制

本地验证不代表 GitHub 告警已经关闭；远端状态需在默认分支接收修复提交后，通过 Dependabot 告警接口确认。
