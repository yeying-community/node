# YeYing Node

YeYing Node 是社区控制面，面向社区应用、钱包与 Agent Runtime 提供身份、授权、应用目录和治理能力。它不是 Project 的业务后端，也不负责 Agent Runtime 的安装、升级、回滚、任务调度或运行状态。

## 提供什么

- 身份与登录：SIWE、JWT、钱包身份 DID、身份 Passkey、TOTP、应用授权码和 PKCE 登录交换。
- 授权控制：应用授权策略、中心化 UCAN 签发、Scoped Grant、撤销与审计。
- 应用中心：应用登记、发布审核、release artifact 与开发者目录。
- 社区能力：通知、Webhook 投递、MPC 协调、钱包加密快照控制面。

前端位于 `web/`，采用 Vue 3 + Vite；后端位于 `src/`，采用 Express + TypeScript + TypeORM。生产环境使用 PostgreSQL migration；MySQL 仅使用实体同步模式。

Node 发布 `node-service` 和 `node-web`。密码管理器后端由 [YeYing Vault](https://github.com/yeying-community/vault) 独立构建和发布。客户端通过 Node 的 `POST /api/v1/public/auth/vault/token` 获取短期访问令牌，再直接调用 Vault 服务。

## 本地开发

### 前置条件

- Node.js 24。
- npm。
- PostgreSQL 16+，本地建议使用 Docker。

Node 依赖 PostgreSQL 或 MySQL，开发环境推荐 PostgreSQL。以下示例使用本地 PostgreSQL 和默认端口：后端 `8100`，前端 `8991`。

### 1. 启动数据库

使用一个可访问的 PostgreSQL 数据库，并创建 `node` 数据库和对应用户。若使用社区 deployer：

```bash
git clone git@github.com:yeying-community/deployer.git
cd deployer/middleware/postgresql
docker compose up -d
./database.sh create-db -d node -u node_user
```

### 2. 启动后端

在项目根目录执行：

```bash
cp config.js.template config.js
npm install
```

编辑 `config.js` 的 `database`，填入本地数据库连接信息；开发环境至少需要设置：

```js
database: {
  type: 'postgres',
  host: '127.0.0.1',
  port: 5432,
  database: 'node',
  schema: 'node',
  synchronize: false
}
```

初始化本地密钥仓后启动热更新服务：

```bash
./cmd secrets init
npm run dev:secure
```

后端地址：<http://localhost:8100>。健康检查：<http://localhost:8100/api/v1/public/health>。

使用 `./cmd secrets set DATABASE_USERNAME`、`./cmd secrets set DATABASE_PASSWORD` 写入本地数据库凭据。首次管理员 bootstrap 不使用环境变量，改用加密密钥仓中的 `ADMIN_DIDS`：

```bash
./cmd admin allow add 0x你的钱包地址
./cmd admin allow list
```

`admin:allow` 会要求输入密钥仓密码并重写 `secrets.enc.json`。Node 启动后只有命中 vault `ADMIN_DIDS` 的地址，或数据库 `user_state.role=USER_ROLE_OWNER` 的账号，才会被视为管理员。
运行中的 Node 会在启动时加载 vault；修改 `ADMIN_DIDS` 后需要执行 `./cmd service restart`，然后重新登录或刷新页面。登录后可通过 `/api/v1/public/profile/me` 响应里的 `data.address` 和 `data.isAdmin` 确认后端实际识别到的主体和管理员状态。

### 统一运维入口

源码目录和生产发布包根目录都提供 `./cmd`。它只是运维薄封装，调用 `scripts/starter.sh`、`scripts/health-check.sh`、密钥仓和管理员工具。Pusher 凭据在应用界面创建或轮换。

```bash
./cmd service start|stop|restart|status|logs
./cmd health --level readiness
./cmd secrets set MAIL_SMTP_PASSWORD
./cmd secrets passwd
./cmd admin allow add 0x你的钱包地址
./cmd audit show
./cmd audit set --approvers 0x1111111111111111111111111111111111111111 --required-approvals 1
```

审核策略属于非敏感运行配置，但会直接决定默认审核人以及需要多少人同意，因此统一通过 `./cmd audit` 校验并更新：

```bash
./cmd audit show
./cmd audit set --approvers 0x1111111111111111111111111111111111111111,0x2222222222222222222222222222222222222222 --required-approvals 2
./cmd audit approver add 0x3333333333333333333333333333333333333333
./cmd audit approver remove 0x3333333333333333333333333333333333333333
./cmd audit threshold set 1
```

命令会规范化钱包地址、去重，并拒绝大于审核人数的阈值。JavaScript 配置会保留原内容，在文件末尾维护一个带标记的 audit 覆盖块；修改后执行 `./cmd service restart` 才会生效。审核策略会在创建审核单时写入该审核单，因此新配置只影响之后创建的审核，已经存在的待审核单继续使用其原策略。完整策略调整优先使用一次性的 `audit set`，避免分步变更产生不一致的中间状态。

### 邮箱身份重新注册

邮箱身份注册异常或测试账号需要重置时，先执行预览。预览只读取数据库，不修改数据：

```bash
./cmd identity email reset 13815438109@126.com
```

确认预览中的 DID、用户名和钱包地址确实属于目标账号后，停止所有连接同一数据库的 Node 实例，再执行。正式执行会校验本机 Node PID 文件和配置端口均未运行；如手动启动服务，也必须确保其监听端口已经释放：

```bash
./cmd service stop
./cmd identity email reset 13815438109@126.com \
  --execute \
  --confirm-email 13815438109@126.com
./cmd service start
```

重置在单个数据库事务中完成，并在提交前确认邮箱、用户名、DID 注册、Passkey、钱包绑定、托管密文和身份会话等阻塞项已经清零。旧 UCAN、授权会话和 scoped grant 会被失效。命令不会删除 `users` / `user_state`、用户创建的应用、审核单或安全审计日志，因此它是“允许重新注册”的身份重置工具，不是 GDPR 意义上的全量数据抹除工具。正式执行要求本机 Node PID 已停止；多实例部署必须先停止所有连接同一数据库的实例。已经签发的短期 access JWT 是无状态令牌，数据库重置无法单独撤回，只能等待 `auth.accessTtlMs` 到期。

本地开发、测试、构建和打包继续使用 `npm run dev:secure`、`npm test`、`npm run build:all`、`npm run package:release -- <tag>`；这些源码态能力不放进 `./cmd`。

### 密钥仓运维

后端只有两类配置来源：`config.js` 保存非敏感运行参数，`secrets.enc.json` 保存全部敏感凭据。密钥仓使用 `AES-256-GCM + PBKDF2` 加密，文件权限固定为 `0600`；任何运维脚本均通过交互终端读取口令，不接收环境变量、命令行参数或标准输出中的明文密钥。

`config.js` 需要明确密钥仓位置和启动时一次性口令文件位置：

```js
secrets: {
  file: 'run/secrets.enc.json',
  // 生产环境使用版本目录之外的共享绝对路径；升级脚本不会复制密码文件。
  passwordFile: 'run/.secrets-password'
}
```

初始化只应执行一次。它生成统一 Issuer 私钥 `ISSUER_PRIVATE_KEY` 和内部派生根 `NODE_KEY_DERIVATION_SECRET`，不会擅自生成数据库、Redis 或 SMTP 的外部凭据：

```bash
./cmd secrets init
```

将外部凭据逐项交互写入或轮换。每次更新都会先解密、以新的随机 salt/iv 重新加密，然后原子替换密钥仓文件：

```bash
./cmd secrets set DATABASE_USERNAME
./cmd secrets set DATABASE_PASSWORD
./cmd secrets set ISSUER_PRIVATE_KEY
./cmd secrets set NODE_KEY_DERIVATION_SECRET
./cmd admin allow add 0x你的钱包地址
./cmd secrets set REDIS_USERNAME
./cmd secrets set REDIS_PASSWORD
./cmd secrets set MAIL_SMTP_USER
./cmd secrets set MAIL_SMTP_PASSWORD
./cmd secrets remove LEGACY_KEY
```

修改 vault 解密密码时使用 `passwd`。该命令会用旧密码解密现有 `secrets.enc.json`，再用新密码重新加密同一份密钥，不修改任何密钥值：

```bash
./cmd secrets passwd
```

启动前执行安全检查。该命令只显示密钥名和校验结果，绝不显示密钥值：

```bash
./cmd secrets verify
./cmd secrets unlock
```

`secrets:verify` 会按当前 `config.js` 检查数据库、统一 Issuer 和派生根，以及已启用功能所需的外部凭据。`secrets:unlock` 仅用于确认 vault 可解密并列出键名。不要使用重定向、截图或日志记录这些命令的交互过程。

清理旧密钥前先备份 `secrets.enc.json`，确认新版本已使用 `ISSUER_PRIVATE_KEY` 和 `NODE_KEY_DERIVATION_SECRET` 正常运行，再逐项执行 `./cmd secrets remove KEY`。命令会要求再次输入键名确认，并且不会显示密钥值。不要删除仍用于历史数据解密或历史凭证验证的密钥，除非已经完成数据迁移或确认全部过期。

新配置下，JWT、TOTP 存储和 Webhook 加密密钥都从 `NODE_KEY_DERIVATION_SECRET` 按用途派生。`ISSUER_PRIVATE_KEY` 的公钥自动生成 Issuer `kid`，Issuer DID 从 `issuer.baseUrl` 派生。

中心化 UCAN 启用后，`ISSUER_PRIVATE_KEY` 是 active 签发密钥；`ISSUER_PRIVATE_KEY_NEXT` 和 `ISSUER_PRIVATE_KEY_PREVIOUS` 是可选轮换窗口密钥。轮换顺序是先发布 next，再把旧 active 放入 previous 并提升 next 为 active，最后等待旧 token、JWKS 缓存和时钟偏差窗口结束后删除 previous。三类 UCAN session、token 撤销和审计记录由 PostgreSQL migration 持久化，多实例必须共享同一数据库。`issuer.ucan.allowedAudiences` 与 `allowedCapabilitiesByAudience` 可作为中心化 session 的全局硬上限，`/central/issue` 不能超出 session 策略或 session 剩余有效期。

生产更新顺序：备份现有 `secrets.enc.json` 到受保护的主机级备份系统，停止服务或在维护窗口中执行 `./cmd secrets set` / `./cmd secrets remove` / `./cmd secrets passwd`，执行 `./cmd secrets verify`，然后通过 `./cmd service restart` 重启。不得重新执行 `secrets:init --force` 覆盖生产 vault。

### 3. 启动前端

另开一个终端：

```bash
cd web
npm install
npm run dev -- --port 8991
```

前端默认代理到 `http://localhost:8100`。只有需要覆盖 Vite 的公开构建参数时，才在 `web/.env` 设置：

```dotenv
VITE_NODE_API_ENDPOINT=http://localhost:8100
```

访问 <http://localhost:8991>。Vite 会将 `/api` 请求代理至后端，常规前后端开发不需要额外配置 Nginx。

## 常用命令

```bash
npm test                         # 后端测试
npm run build                    # 编译后端到 dist/
npm run build:web                # 构建前端到 web/dist/
npm run build:all                # 构建前后端
npm run openapi:check            # 校验 OpenAPI 生成文件
npm audit --omit=dev --audit-level=high
```

`dist/` 是后端 TypeScript 编译产物，使用 `node dist/server.js` 运行；`web/dist/` 是 Vite 生成的浏览器静态资源。它们分别发布为 `node` service 和 `node-web` static，可独立升级与回滚。

## 文档

- [文档索引](./docs/README.md)
- [核心概念](docs/architecture/核心概念.md)
- [生产环境部署手册](docs/operations/生产环境部署手册.md)
- [配置模板](./config.js.template)
- [系统架构](docs/architecture/系统架构.md)
- [Node 使用指南](docs/operations/Node使用指南.md)
- [OpenAPI 3.1](./docs/openapi/node.openapi.yaml)

## 生产发布

生产部署不要直接执行开发模式。使用发布包、`scripts/starter.sh`、加密密钥文件和反向代理；完整步骤、Nginx 配置、升级与回滚说明见[生产环境部署手册](docs/operations/生产环境部署手册.md)。
