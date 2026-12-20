# knowbench-admin-frontend

SunmoonAI Knowbench 的 Next.js Admin 实例。它完整继承模板通用能力，并与统一 FastAPI
`knowbench-backend` 组成不可拆分的
发布和验收单元，提供 App Router、public/authenticated 渲染边界、next-intl、
Tailwind/shadcn UI、同源 `/api` 接入和 Node standalone 构建。

运行岗从首页或 `/runtime-issues` 查看本人可办与可领取的问题。接入审核岗从
`/mcp-requests` 按岗位受理服务接入申请、移交经办或核对部署。切换岗位后按新岗位重新核对可见范围。

首页和 `/program-environments` 共用程序环境页。经办人可领取申请、核对版本与依赖、登记准备请求或说明无法提供的条件。业务管理员只能改派已领取的未结事项。获准的运维人员按镜像摘要启动隔离自检，不能查看申请人和程序。回包丢失时，在原岗位查原回执。自检通过后，经办人按原申请逐份核验。申请就绪后，维护者仍需核对资格、选用环境并试跑。

## 本地开发

运行问题的执行摘要、审批时间线和程序回执由 KnowBench 用户端统一维护。
`components/issue-evidence` 是生成目录，在 `../../knowbench-web-frontend/app` 运行
`node scripts/export-issue-evidence.mjs ../../knowbench-admin-frontend/app --check` 可核对内容。
管理端专用的当前资格核查在 `components/admin/program-recheck.tsx`。

```bash
nvm use 24.18.0
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

发布基线为 Node `24.18.0` LTS 与 pnpm `10.24.x`；版本冻结服务于单次发布可复现，
模板按季度检查 LTS 生命周期并在 EOL 前至少六个月启动下一次受控升级。

首次使用时，从 `.env.example` 生成未提交的 `.env.local`。浏览器 API 固定为同源
`/api`；`DEPLOYMENT_ENV`、`AUTH_APP`、`APP_ORIGIN`、
`BACKEND_INTERNAL_URL`、`DEPLOYMENT_ID` 属于 server-only 运行时契约。
Casdoor、Redis、服务 token 或其他凭据不得进入 `NEXT_PUBLIC_*` 或前端仓库。

## 质量门禁

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm check:i18n
corepack pnpm test
corepack pnpm build
corepack pnpm test:e2e
```

生产镜像只运行 Next standalone Node 产物。发布前必须记录模板 commit、依赖锁、
镜像 digest、前后端配对版本、环境契约和回滚版本。

## 架构边界

- `proxy.ts` 只负责 locale negotiation 等请求前路由工作，不是授权边界。
- `env/client.ts` 只允许同源 API path；`instrumentation.ts` 在生产 Node server
  启动时验证 server-only 环境。
- 公共首页可预渲染；管理工作区明确 dynamic/no-store/noindex。
- 受保护页面只通过 `lib/server/auth-session.ts` 的 server-only DAL 将请求 cookie
  和 correlation ID 转给统一 FastAPI Backend 的 Admin 表面，并严格解析 Browser Session
  DTO v1。401 服务端跳转登录，其他上游或契约错误 fail closed。
- 浏览器 logout 只使用同源 POST + CSRF，不保存第二份认证状态。
- Admin 使用独立 `surface=admin`、audience、cookie 和 session namespace，不能复用
  Web 的身份边界。
- 本仓库的受控 fixture 只验证前端契约和渲染；真实 Casdoor、FastAPI、双 Pod、
  滚动升级和回滚资格由 P0-007E 集成门禁验收。
- 后续模板同步必须保留全部通用能力与 Knowbench 领域扩展；不允许以“只复制安全壳”
  替代受控同步。

## 参考

- Next.js App Router 与自托管文档：<https://nextjs.org/docs>
- 当前架构与契约入口：`k8s/docs/project-guide/`
- 旧设计与迁移证据：按 `k8s/sunmoonai/docs/legacy-backlog/verification-index.md` 的固定 Git 版本查询，不作为当前实施基线。
