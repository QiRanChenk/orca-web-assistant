# 外网入口

默认关闭。启用后，任何人都能访问到登录页，登录成功的人可以读取对话，并让助手在你的 Mac 上做事。没有把握维护服务器、证书和登录服务时，请不要启用。

## 结构

```text
手机浏览器 ──TLS──> nginx ──双向 TLS──> relay.py <──双向 TLS── Mac 上的 connector ──> 本机套接字
```

Mac 主动连接中转，自己不对网络监听任何端口。中转只接受一个固定来源地址，两段连接都要求客户端证书。中转和 nginx 应放在你自己控制的主机上。

## 必须具备的保护

- 登录服务强制动态验证码，关闭注册、自动登录和第三方登录，会话最长 8 小时。
- 外网登录每次都会运行 `policy_check.py`，核对登录服务上的实际设置。读不到或有一项不符就拒绝登录。不要跳过或改成固定通过。
- nginx 只放行固定的几个地址，拒绝转发头，并限制频率。请保留模板里的这些规则。
- 证书私钥只放在各自的主机上，权限 600，到期前更换。

## 配置

在私有配置里填写 `external`，把 `enabled` 改为 `true`：

| 配置项 | 含义 |
| --- | --- |
| `origin` | 外网地址，例如 `https://assistant.example.org:5002` |
| `launchLabel` | 后台启动项的名称 |
| `relay.name` | 中转的显示名称 |
| `relay.host` / `relay.macAddress` | 中转监听的内网 IPv4，以及允许连接的 Mac 的内网 IPv4 |
| `relay.port` / `relay.edgePort` | 给 Mac 用的端口，以及只在中转本机给 nginx 用的端口 |
| `relay.edgeCertificates` | nginx 读取证书的目录 |
| `policy.python` / `policy.tools` | 运行策略检查的 Python 和辅助模块目录，相对于主目录 |
| `policy.module` / `policy.className` / `policy.moduleSha256` | 你自己的只读远程执行模块，以及它的摘要 |
| `policy.container` / `imageDigest` / `database` / `application` | Casdoor 容器名、镜像摘要、数据库路径和应用名 |

远程执行模块由你提供，因为各人的服务器登录方式不同。它是一个上下文管理器，只需要一个方法：

```python
class Remote:
    def __enter__(self): ...
    def __exit__(self, *exc): ...
    def run(self, command: str, inp: bytes = b'', timeout: int = 20) -> bytes: ...
```

`run` 在 Casdoor 所在主机上执行命令，并返回标准输出。目前的策略检查只支持用 SQLite 的 Casdoor 容器。

## 部署

1. 生成证书：`.venv/bin/python tools/make_certs.py ~/owa-certs --days 90`。
2. 把 `mac/` 里的文件放到 `~/Library/Application Support/<storage.external>/transport/`。在同级建立 `state/` 目录和 `env/` 虚拟环境（Python 3.11 以上，不需要安装依赖）。目录权限 700，文件 600。
3. 运行 `tools/build.py`。输出的 `external/` 里有填好的 `relay.py` 和 `nginx-site.conf`。
4. 把 `relay.py` 和证书 `relay/` 里的文件放在中转主机的同一目录，用非特权账号以 `python3 -I -B relay.py` 常驻运行。
5. 把证书 `edge/` 里的文件放到 `relay.edgeCertificates`，把 `nginx-site.conf` 放进 nginx 的 `http` 块，并配置好域名证书。模板只监听 IPv6，需要 IPv4 时自行添加。
6. 运行 `tools/deploy.py check`，通过后再 `install`。

要停用时，先停止启动项和中转，再把 `enabled` 改回 `false`，重新构建和安装。
