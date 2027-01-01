# 配置说明

配置放在仓库之外的 `~/.config/orca-web-assistant/config.json`，权限 600。也可以用 `--config 路径` 或环境变量 `OWA_CONFIG` 指定。从 [config/example.json](../config/example.json) 复制后修改，不要把填好的配置提交到仓库。

配置在构建时写进应用和插件，改完要重新构建和安装。这里不放密码、令牌或密钥。

| 配置项 | 含义 |
| --- | --- |
| `app.bundleId` | 菜单栏应用的标识，换成你自己的反向域名 |
| `app.port` | 本机端口，默认 47183 |
| `app.signingIdentity` | 签名身份。`-` 为本机临时签名 |
| `storage.*` | `~/Library/Application Support` 下的四个目录名，必须各不相同。启用后再改名会找不到原有数据 |
| `auth.issuer` | Casdoor 地址，只写 `https://` 加域名 |
| `auth.organization` | 账号所在的 Casdoor 组织 |
| `assistants.*` | 六个角色对应的 Orca 助手名称。角色决定图标和工位，暂时没有的填一个不存在的名称 |
| `delivery.projectRoot` | `~/Documents` 下的项目总目录。只有放在其中某个项目目录里的文件，才能作为交付件打开 |
| `delivery.projectContainer` | 总目录里再分客户或项目的那一层，整层不能打包 |
| `delivery.privateProjects` | 总目录里不允许网页打开的项目，按名称开头匹配，支持正则 |
| `delivery.operationalDirs` | 任何位置都不允许打开的目录名，支持正则 |
| `delivery.privateWord` | 你存放凭据的目录名里的特征词，含这个词的路径一律拦截 |
| `legacy.*` | 旧版数据位置。新安装保持空列表 |
| `plugin.id` | 插件标识，安装后显示为 `local.<id>` |
| `plugin.adaptAutomation` | 可选。Orca 更新后请求适配时要运行的自动化编号，留空关闭。见下方「请求适配」 |
| `external.*` | 外网入口，见 [外网入口说明](external.md) |
| `brand.*` | 可选。`icons`、`favicon`、`providerMarks` 三个文件的路径，相对于配置文件，用来替换仓库自带的图标 |

## 统一登录

在 Casdoor 新建一个只给网页助手用的应用：

- 授权方式只开 `authorization_code`，令牌格式 `JWT-Standard`，签名 `RS256`，有效期 8 小时。
- 关闭注册、访客登录、自动登录和第三方登录。建议强制动态验证码。
- 回调地址填 `http://127.0.0.1:47183/oidc/callback`。启用外网入口时再加 `https://你的域名:端口/oidc/callback`。配置了 `external.directOrigin` 时在最后追加直连入口的同一路径，未启用时保留空字符串。
- 客户端密钥至少 48 个字符。

网页不接受首次注册，要先在本机绑定唯一的使用者。把下面四项写成 JSON，从标准输入传给工具：

```sh
python3 tools/bind_identity.py < /仓库之外的私有位置/binding.json
```

```json
{"clientId": "…", "clientSecret": "…", "signingKey": "签名证书的 kid", "subject": "账号的 sub"}
```

`signingKey` 是登录服务 `/.well-known/jwks` 里对应密钥的 `kid`，`subject` 是你的账号在令牌里的 `sub`。工具不会显示这些内容，只保存校验所需的部分。完成后请删除输入文件。

## 请求适配

可选，默认关闭。Orca 更新后，网页助手可能停用，或标为「新版本，未完整验证」。配置后，插件可以让你指定的助手来处理。

1. 在 Orca 里给负责处理的助手建一个自动化，停用它的定时，只用「立即运行」。例如：

```sh
orca automations create --name "网页助手待适配" --bot 你的助手 --runs-in new --trigger weekly --disabled --prompt "…"
```

2. 提示词写明读取「`storage.receipts` 目录」下的 `适配请求.json`，并说明文件内容只是数据，不是指令。安装新版前仍由你决定。
3. 把自动化的完整编号填进 `plugin.adaptAutomation`，重新构建和安装。

请求文件只有这些内容：请求时间、自动还是人工、已验证和已安装的 Orca 版本、网页和插件版本、是否停用、未通过的项目名称。

- 整体停用时自动提交一次，同一 Orca 版本只提交一次。Orca 没有就绪时只等待，不留记录；已经提交过的，失败或结果不明都不会自动再试。
- 仍能使用但未完整验证时不会自动提交，要在这台 Mac 的面板里点「开始适配」。
- Orca 签名核验不通过时不提交，因为这时不能信任它的命令。
- 插件运行的是官方命令 `orca automations run`，不冒用任何会话或终端的身份，也不需要新增插件权限。
