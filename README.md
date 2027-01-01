# Orca Web Assistant · Orca 网页助手

非官方的 macOS 工具。在浏览器里使用这台 Mac 上 Orca 桌面的助手：聊天、答复待办、收发附件、预览交付文件。电脑和手机布局都支持。

与 Orca 厂商没有隶属关系。仓库不含 Orca 的代码、客户端或图标，需要你自己安装 Orca 桌面。

![办公室视图](docs/images/office.png)

| 答复事项 | 手机布局 |
| --- | --- |
| ![答复事项](docs/images/answer.png) | <img src="docs/images/phone.png" alt="手机布局" width="280"> |

截图来自自动测试，内容全部是合成数据。

## 组成

- **本机服务**：Node.js，只监听 `127.0.0.1`。通过 Orca 自带的命令行客户端读写会话。
- **Orca 插件**：打开 Orca 后自动启动本机服务，在状态栏和面板里显示状态。
- **菜单栏应用**：装着服务和网页的签名包，也可以不用插件，由它单独启动本机服务。两者同时只能有一个在管理。
- **外网入口**：可选，默认关闭。见 [外网入口说明](docs/external.md)。

## 需要准备

- Apple 芯片的 Mac，macOS 13 或更新版本，Xcode 命令行工具。
- Orca 桌面 **1.4.329**，装在 `/Applications`。同一主次版本内更新的小版本，通过只读自检后可以继续用，并标明未完整验证。其他版本会拒绝连接。
- `brew install node@22`，Python 3.11 或更新版本。
- 一个 [Casdoor](https://github.com/casdoor/casdoor) 统一登录服务。**本机网页也要通过它登录**，目前没有免登录或本地密码方式。

## 安装

```sh
git clone https://github.com/QiRanChenk/orca-web-assistant.git
cd orca-web-assistant
npm ci --prefix office

mkdir -p -m 700 ~/.config/orca-web-assistant
install -m 600 config/example.json ~/.config/orca-web-assistant/config.json
```

1. 编辑 `~/.config/orca-web-assistant/config.json`。至少填写登录服务、组织，以及六个助手在 Orca 里的准确名称。各项含义见 [配置说明](docs/configuration.md)。
2. 在 Casdoor 建一个专用应用，按 [配置说明](docs/configuration.md#统一登录) 设置，再建立本人绑定。
3. 构建、检查、安装：

```sh
python3 tools/build.py
python3 tools/deploy.py check --release dist/6.3.0
python3 tools/deploy.py install --release dist/6.3.0
```

`check` 只读取，不改动任何东西。`install` 会把应用放进 `~/Applications`，再通过 Orca 官方命令安装插件，并按插件清单批准它申请的权限。插件以当前用户权限运行，安装前请先看 [插件说明](plugin/README.md)。

装好后打开 Orca，在「网页助手」面板点「打开本机」，登录后勾选要在网页里使用的助手。

## 更新和回退

更新前先保存网页里的草稿和附件，然后拉取新代码、重新构建并 `install`。更新会短暂停止服务，之后需要重新登录。

安装前会备份上一版应用、插件和回执。启动或核对失败时自动换回上一版。需要手动回退时：

```sh
ls ~/Library/Application\ Support/*升级备份
python3 tools/deploy.py rollback --slot 20270101-120000-6.2.11
```

回退只换程序，不会用旧备份覆盖更新后新增的回执和附件。

## 测试

```sh
python3 -m venv .venv
.venv/bin/pip install -r tests/requirements.txt
.venv/bin/python -m playwright install webkit
.venv/bin/python tests/run.py service        # 只跑相关的一组
.venv/bin/python tests/run.py all            # 发布前跑一次全部
```

测试需要本机装有 Orca 1.4.329 和 Google Chrome，因为要用 Orca 自带的解析模块核对格式。全部使用临时目录、合成会话和本机端口，不登录，不连接正在运行的 Orca，也不会发出消息。

## 安全

- 登录后的网页能读取所选助手的对话，也能给助手发消息，等于能让它在你的电脑上做事。只在自己信任的设备上登录。
- 每次登录最长 8 小时。会话只在内存里，服务停止就失效。
- 本机路径在发给浏览器之前会被遮住，敏感文件名、隐藏文件和密钥会被拦截。这是规则匹配，不能保证识别所有敏感内容。文件名、隐藏文件、疑似密码和大小这几类可以在 Orca 的「网页助手」面板里调整，见 [插件说明](plugin/README.md#文件拦截规则)。
- 不要用反向代理、端口转发或内网穿透把本机端口放到网上。需要外网使用时，请按 [外网入口说明](docs/external.md) 配置。
- 发现安全问题请用 GitHub 的私密漏洞报告，不要在公开 issue 里贴日志或截图。

## 已知限制

- 完整验证过的只有 Orca 1.4.329。小版本更新后靠自检维持运行，仍应尽快核对接口，再更新 `version.json`。自检只能说明接口定义和返回字段一致，不能证明内部行为没有变化。
- 只支持 Casdoor。登录地址和令牌检查都按它的格式写定。
- 固定六个助手角色，名称要与 Orca 里的完全一致。
- 只支持一位使用者，界面只有中文。
- 使用本机临时签名，没有 Apple 公证，也不提供安装包。
- 系统权限和原生审批只能在 Orca 里处理，网页不能代为批准。

## 许可

自有代码和图形使用 [MIT 许可证](LICENSE)。Orca、Casdoor、Node.js 等由你另行安装，适用各自的条款。修改本项目前请先看 [AGENTS.md](AGENTS.md)，版本变化见 [CHANGELOG](CHANGELOG.md)。
