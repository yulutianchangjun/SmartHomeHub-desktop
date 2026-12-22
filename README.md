# SmartHomeHub 智能家居桌面控制台（Phase 6）

Tauri 2 + Rust + Vue 3 + TypeScript + Pinia + Naive UI + ECharts 桌面客户端。
只调用后端 REST `/api/v1` 与 STOMP WebSocket `/ws/v1`，不直连 MQTT/GPIO。
默认服务器 `http://127.0.0.1:8080`（可用 `VITE_SMARTHOMEHUB_SERVER_URL` 覆盖，登录页
与设置页也可修改）。

实际验证范围与未验边界见
[PHASE6_VERIFICATION.md](https://github.com/yulutianchangjun/SmartHomeHub-docs/blob/main/development/PHASE6_VERIFICATION.md)。

## 环境

- Windows 10/11；WebView2 Runtime（本机 159.0.4402.72）。
- Node `>=20.19`、pnpm `11.10.0`（`packageManager` 已固定）；本轮实测 Node v25.7.0。
- Rust >= 1.92（实测 rustc/cargo 1.99.1；本机使用 `stable-x86_64-pc-windows-gnu`，
  也可使用已配置好的 MSVC 工具链）。
- 锁定依赖：`pnpm-lock.yaml`、`src-tauri/Cargo.lock`。

## 开发

```powershell
cd E:\Demo\school_demo\graduation_thesis\desktop_code
pnpm install --frozen-lockfile
pnpm dev                 # 仅 Vite 前端预览 127.0.0.1:5173（Tauri API 不可用）
pnpm tauri dev           # Tauri 窗口 + Vite dev server
```

首次运行需要本机已安装后端并启动其 8080 端口（见
`../docs/development/PHASE2_VERIFICATION.md`）；未启动时登录页会显示网络错误。
登录/会话恢复逻辑在 `src/stores/auth.ts`；Tauri 环境使用 Rust DPAPI 命令
`save_session` / `load_session` / `clear_session`（`src-tauri/src/session_vault.rs`）
保存加密 token，浏览器预览退回内存存储，不把 token 写入 localStorage。

## 页面与能力

- 运行总览 `/dashboard`；环境监测 `/environment`；设备控制 `/control`；
  历史数据 `/history`；自动化 `/automation`、`/automation/new`、
  `/automation/:ruleId/edit`；设置 `/settings`；ADMIN 操作日志 `/operations`。
- 登录后 realtime store 连接 `/ws/v1`（STOMP 1.2 over WebSocket，CONNECT
  Bearer，订阅 `/topic/events`）；显示在线/重连状态；重连后重新拉设备/状态/规则并
  按 epoch/sequence 去重。无 WS 时用 REST 快照/轮询兜底。
- 命令 202 只表示已接受；UI 按返回的 command 状态查询/WS 更新显示
  pending → SUCCEEDED/FAILED/TIMEOUT，不把 PUBACK 当成功。控制页按 capability
  展示风扇、氛围灯（0–100 亮度、RGB）、蜂鸣器、OLED、模式。
- 自动化仅 ADMIN 写；六种动作 `fan.setPower`、`ambient_light.setPower`、
  `ambient_light.setBrightness`、`ambient_light.setColor`、`buzzer.setPower`、
  `display.setPower`，不包含 `device.setMode`；带 `version` 乐观锁与服务端最终校验。
- 设置页包含后端地址、服务器端设备配置（telemetry 2000–3600000ms，
  heartbeat 5000–600000ms）、用户/角色、浅色/深色/跟随系统主题和 ADMIN 审计入口。
- 历史页 ECharts 支持 raw/1m/1h、指标和时间范围；前端按像素宽度降采样。

## 检查与构建

```powershell
pnpm typecheck                          # vue-tsc -b
pnpm test                               # vitest run (50 tests)
pnpm build                              # vue-tsc -b && vite build -> dist/
cargo test --manifest-path src-tauri/Cargo.toml --color never  # 2 tests
pnpm exec tauri build --no-bundle      # src-tauri/target/release/app.exe
```

已知边界：

- `pnpm test` 是 7 个纯逻辑/契约/工具模块测试文件，不含真实后端/EMQX 的 UI E2E。
- 本轮 `pnpm exec tauri build --no-bundle` 成功（`app.exe` SHA-256 见
  `docs/development/evidence/phase6/artifact_info.txt`）；完整 `tauri build`
  为生成 MSI 时卡在下载 WiX（GitHub）>10 分钟，已停止，**安装包未产出**。
  后续在网络可用时重试或配置本地 WiX，不要把 no-bundle 当作安装包验证。
- Windows-only `[lib] crate-type = ["rlib"]`：默认模板 cdylib 在 MinGW ld 下
  出现 `export ordinal too large: 90418`，桌面端只保留 rlib；若要移动端构建需另评。
- `tauri.conf.json` 的 `csp` 仍为 `null`（模板默认），发布前应补 CSP；本轮只做了
  进程级启动烟测，没有实机点击/无障碍/真实后端 UI 验收。
- 无 MSI/NSIS、无签名/升级/安装验证；历史 ECharts 大历史性能未测，
  `pnpm build` 仍报告 HistoryView/index chunk >500kB 的体积警告。
