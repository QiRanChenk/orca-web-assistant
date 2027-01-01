# 给维护者和编码助手的说明

这里是网页助手唯一的开发源头。应用、服务、网页、插件和外网入口都在这个仓库修改、测试和构建。

## 目录

| 位置 | 内容 |
| --- | --- |
| `app/` | 菜单栏应用（Swift）。外网相关代码在 `#if EXTERNAL_ENTRY` 内 |
| `service/` | 本机服务。`start.cjs` 是唯一入口，`menu` 和 `connector` 两种身份在启动时固定 |
| `service/lib/` | `core` 会话与操作，`orca` 桌面接口，`replies` 答复，`identity` 登录，`delivery`/`files`/`folders` 文件，`gate` 文件规则判断，`rules` 规则默认值和格式（构建时复制进插件），`masks` 路径遮盖，`compat` Orca 更新后的自检 |
| `service/web/` | 网页，无框架，无外部资源 |
| `service/{supervise,connector,wire,policy_check}.py` | 外网入口在 Mac 上的部分 |
| `office/` | 办公室视图的源码，构建为 `web/office.js` |
| `plugin/` | Orca 插件 |
| `external/` | 中转和 nginx 模板 |
| `brand/` | 自绘图标，可由私有配置替换 |
| `config/example.json` | 示例配置，只用 example.org 和文档专用地址 |
| `tools/` | `build` 构建，`deploy` 安装和回退，`bind_identity` 本人绑定，`make_certs` 证书，`audit` 发布前检查 |
| `tests/` | `service` 服务，`browser` 网页，`external` 中转，`tools` 工具，入口是 `run.py` |
| `version.json` | 网页版本、修订号、插件版本、适配的 Orca 版本 |

源码里的 `__OWA_名称__` 是占位符，由 `tools/site_config.py` 在构建时填入，所以 `service/` 和 `plugin/` 不能直接运行，要先构建或通过测试运行。新增占位符时，同时改 `site_config.py`、`config/example.json` 和 `docs/configuration.md`。`dist/`、`web/office.js`、`release.json` 和插件的 `.orca/` 都是生成的，不要手改或提交。

## 改动流程

1. 从 `main` 建分支。先读相关代码和对应测试，只改需要改的部分。
2. 同时补测试。测试数据全部自己编，不要从真实对话、事项或文件名改写。
3. 只跑相关测试：

| 改动 | 命令 |
| --- | --- |
| 服务 | `.venv/bin/python tests/run.py service`，可加 `-k 名称` |
| 网页 | `.venv/bin/python tests/run.py browser -k 名称`，`--list` 查看全部 |
| 办公室 | `tests/run.py browser -k office` |
| 插件 | `tests/run.py plugin` |
| 中转、连接器、证书 | `tests/run.py external` |
| 构建、配置、安装工具 | `tests/run.py tools build` |

`--keep` 保留截图。并行数默认 4，机器忙时调低，否则计时用例可能误报。

4. 提交前运行 `python3 tools/audit.py --worktree`，`git add` 后再运行 `--index`。

## 发布

1. 更新 `version.json` 和 `CHANGELOG.md`。网页或服务有改动就升 `version`，插件有改动就升 `plugin`。任何改动都会换新的应用摘要，所以应用和插件总是成对构建和安装。
2. 运行一次 `tests/run.py all`。
3. `tools/audit.py --worktree`、`--index`、`--history` 全部通过，再逐个文件人工看一遍改动。确认提交邮箱是 GitHub noreply。
4. 推送、合并，再从匿名克隆构建和测试一次。
5. 安装到自己的机器：`build.py`，`deploy.py check`，确认没有收发在进行，再 `deploy.py install`。失败会自动换回上一版，手动回退用 `rollback --slot`。

个人环境的上线步骤写在私有配置目录里，不写进仓库。

## 适配新版 Orca

`service/lib/orca.cjs` 使用 Orca 自带的客户端和内部接口，每个版本都可能变化。先核对方法、权限和回执的含义，再改 `version.json` 的 `orca`，然后跑全部测试。`service/lib/compat.cjs` 里的摘要须与新版一致，`orca-compat` 测试会列出变化，先看懂变化的含义再更新。

小版本更新后的自检也在这个文件里。它只许读取，不能用写入方法试探；签名核验失败、主次版本变化或字段对不上都要停止，写入方法定义对不上就停用该操作。不要为了绕过不兼容去放宽这些判断。

## 不能碰的边界

- 不提交真实的域名、地址、账号、用户名、本机路径、密钥、聊天、事项、客户名、日志和截图。Orca 的代码、类型文件和图标，以及来源不清的素材，也不提交。拿不准就先不放。
- 浏览器不能指定磁盘路径、角色、命令或接口方法。文件只通过服务端签发的编号访问，每次读取都重新核对登录和授权。
- 文件规则只能由插件面板写入（`plugin/src/rulebook.mjs`），服务和网页只读。`gate.cjs` 里的固定保护不能做成开关，规则文件读不出时必须回到默认。
- 送达不明时只查询，不自动重发。一次点击最多送达一次。
- 不代替使用者批准原生请求。不延长 8 小时登录上限。
- 本机服务只监听 `127.0.0.1`，外网服务只监听私有套接字。外网入口默认关闭，策略检查失败必须拒绝登录。
- 测试不连接正在运行的 Orca、真实登录服务或已安装的数据目录。
- 没有得到明确同意，不安装、停止或重启正在使用的服务，不改写已推送的历史。
