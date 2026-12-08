# Muse Talk

Muse Talk 是一款中文 AI 沟通练习 Web 应用。内置 30 个角色扮演场景、6 组表达对比和 24 个专项练习。练习数据存入服务端 SQLite，默认以当前浏览器的访客身份访问。

## 本地运行

需要 Node.js 24 或更新版本。项目使用 Node 内置模块，无需安装 npm 依赖。

```powershell
cd 'E:\orca place\日常对话\muse talk'
Copy-Item .env.example .env
notepad .env
```

在 `.env` 中填写 `AI_API_KEY`，并按模型供应商设置 `AI_BASE_URL` 和 `AI_MODEL`。然后运行以下命令，打开 `http://localhost:3000`。

```powershell
npm.cmd start
```

在 macOS 或 Linux 上用 `cp .env.example .env` 和 `npm start`。想先试用页面和训练流程，可以将 `MUSE_DEMO=1`，启动后页面会显示「演示模式」。切换到真实模型时设为 `MUSE_DEMO=0`，填写密钥并重启进程。

| 环境变量 | 用途 |
| --- | --- |
| `AI_BASE_URL` | OpenAI 兼容接口的基础地址，例如 `https://api.openai.com/v1`。服务端追加 `/chat/completions`。 |
| `AI_MODEL`、`AI_API_KEY` | 供应商提供的模型标识和密钥。密钥只写入服务端配置。 |
| `AI_REASONING_EFFORT` | 按模型供应商支持的值设置思考强度，例如 `low`。留空时使用供应商默认值。 |
| `AI_JSON_MODE` | 支持 JSON 模式的供应商可设 `1`，默认 `0` 以兼容更多接口。 |
| `AI_TIMEOUT_MS` | 单次模型请求超时，默认 45000 毫秒。 |
| `MUSE_DEMO` | 值为 `1` 时使用本地演示回复，不连接模型供应商。 |
| `HOST`、`PORT`、`DATA_DIR` | 默认 `127.0.0.1`、`3000`、`./data`。 |
| `MUSE_TIME_ZONE` | 成长统计时区，默认 `Asia/Shanghai`。 |
| `MUSE_SECURE_COOKIE`、`MUSE_PUBLIC_ORIGIN` | HTTPS 部署时设 `1` 和正式站点地址，例如 `https://muse.example.com`。 |

## 通过网址部署

在具备 Docker Compose 的服务器中，将项目文件复制到同一个目录，根据上表创建 `.env`，然后启动单实例服务。

```sh
docker compose up -d --build
docker compose logs -f muse
```

在域名管理处将域名解析到该服务器。以下 Caddy 配置适用于在宿主机上运行的 Caddy，域名应改为实际值并让服务器对外提供 HTTPS。

```caddyfile
muse.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

先访问 `https://muse.example.com/healthz` 检查服务，再通过站点「设置」查看模型配置状态，并完成一次对话和复盘。`muse-data` 卷保存 SQLite。升级时重新构建镜像并保留该卷。备份时停止服务再复制卷数据，或用 SQLite 支持的一致性备份工具。使用其他支持 Docker 的平台时，将 `/app/data` 挂载到持久卷，按平台提供的 HTTPS 地址设置 `MUSE_PUBLIC_ORIGIN`。

匿名访客使用浏览器会话标识。清除网站数据或切换浏览器会失去该身份的访问权限，设置页可在此之前导出练习数据。部署为公开共享服务时，应在托管入口配置访问范围和请求配额，并给模型供应商账号配置预算。模型会收到用于当前功能的场景、对话或训练内容。

## iPhone Safari

1. 在 Safari 打开部署后的 HTTPS 站点。`localhost` 仅指当前设备。
2. 点分享按钮，选择「添加到主屏幕」，确认添加。如果面板提供「作为网页 App 打开」，保持开启。
3. 从主屏幕图标打开 Muse Talk。Safari 标签页与主屏幕 Web App 的存储身份可能因系统版本而异。
4. 对话与数据同步需要联网。PWA 可缓存页面资源，训练消息和报告不进入离线缓存。

## 内容扩展和验证

- 编辑 `content/scenes.json` 增加全站场景。每个场景有稳定的 `id`、分类、人物资料、目标、任务、难度及开场白。用户也可以在「情景库」中直接创建自己的场景和人物。
- 编辑 `content/exercises.json` 添加表达练习或为同一能力增加不同场景的专项练习。更新内置内容后重启服务，已开始的对话使用当时保存的场景。
- 使用 `npm.cmd test` 或 `npm test` 验证模型协议、数据持久化、访客隔离和训练状态。

项目结构和数据流见 [技术方案](docs/architecture.md)，数据表定义见 [SQLite schema](server/schema.sql)，角色扮演和各项训练的提示词见 [提示词](server/prompts.mjs)。
