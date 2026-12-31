# 外网入口

默认关闭。启用后，任何人都能访问到登录页，登录成功的人可以读取对话，并让助手在你的 Mac 上做事。没有把握维护服务器、证书和登录服务时，请不要启用。

## 结构

```text
手机浏览器 ──TLS──> nginx ──双向 TLS──> relay.py <──双向 TLS── Mac 上的 connector ──> 本机套接字
```

使用中转时，Mac 主动连接中转，自己不对网络监听任何端口。中转只接受一个固定来源地址，两段连接都要求客户端证书。中转和 nginx 应放在你自己控制的主机上。

## 必须具备的保护

- 登录服务强制动态验证码，关闭注册、自动登录和第三方登录，会话最长 8 小时。
- 外网登录每次都会运行 `policy_check.py`，核对登录服务上的实际设置。读不到或有一项不符就拒绝登录。不要跳过或改成固定通过。
- nginx 只放行固定的几个地址，拒绝转发头，并限制频率。请保留模板里的这些规则。
- 证书私钥只放在各自的主机上，权限 600，到期前更换。

## 配置

在私有配置里填写 `external`，把 `enabled` 改为 `true`：

| 配置项 | 含义 |
| --- | --- |
| `directOrigin` | 可选直连入口。留空关闭。须使用独立的 HTTPS 域名和高端口，例如 `https://notebook.example.org:5013` |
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


## 可选的 Mac 直连

需要同时保留中转时，可以在已启用外网的配置中另填 `directOrigin`。直连绕过中转，但仍需在线核验同一个登录服务和本人策略。外出前应核实策略检查的远程模块能在家庭网络之外工作。缺少网络、证书或策略证明时不能承诺可用。

1. 按本机、中转、直连的顺序给专用登录应用配置三个精确的 `/oidc/callback` 地址。和新构建一起切换。多出、少了或调换顺序都会阻止外网登录。关闭直连时同步恢复两个回调。
2. 应用只增加一个受限的 `direct.sock`，位于 `storage.external` 指定的私有目录中，权限 600。两个外网套接字绑定各自的来源、登录流程和会话。中转断开时直连继续服务，中转重新连接时重新做双向认证。
3. 单独运行非特权 nginx，用 `external/direct.py` 的 `current()` 选择物理接口上的稳定全局 IPv6，再用 `render()` 填充生成的 `nginx-direct.conf.in`。使用独立的私有目录、`tmp/`、`keys/fullchain.pem` 和 `keys/privkey.pem`。配置文件应放在该目录下。用 `nginx -p 目录/ -c nginx.conf -t` 核验后，以相同参数去掉 `-t` 启动。不要启动默认站点。模板只绑定所选 IPv6 和一个 HTTPS 端口，沿用中转的请求限制，减小发送缓冲以控制突发量。有些宽带会把 TLS 上行限制在每秒几兆比特，超出的数据直接丢弃，表现为脚本和图标收不完整。判断方法是在同一时刻对比 TLS 与明文、局域网与外网的传输。
4. 由私有部署脚本轮询网络变化、切换监听、维护 AAAA 记录。启动监听后，先用 `check_tls()` 在本机核对证书和资源摘要，通过就发布。再从独立的 IPv6 主机做可选核验，核验点连不上时只记“未核验”，不要停止监听或撤下记录：在外网络可能连不到核验点，但仍能接受访问。本机核对不能证明外网能连入。`update_record()` 只接受单条带专属标记的 AAAA，要求供应商适配器提供 `records/create/replace/remove`。标记须随机生成，并在首次写入前私下保存。保留返回的记录编号和地址，撤下时传入空地址。换地址时直接更新原记录，不要先删后建，否则解析服务器会缓存“无记录”，恢复要多等几分钟。短暂没有可用地址时，立即停止监听，但先保留记录，超过宽限时间再撤下；重启维护任务也不要撤下。失败原因写入状态和日志，不含凭据，重试间隔设上限。完全断网时无法撤下记录，必须标明状态失效，恢复后重查。短 TTL 只限制缓存时间。有的供应商需要一到两分钟才能同步到全部权威服务器，签发证书前应逐台确认验证记录。nginx 主进程被强制结束时，工作进程会继续监听，撤下或重启前要确认端口已经释放。
5. 用 `validate_chain()`（依赖 cryptography）核对可信链、单域名、有效期和私钥，再原子切换整对文件并平滑重载。取不到新证书时提醒维护者，在旧证书仍有效时继续使用。过期后撤下监听和记录。不要把通配私钥复制到移动设备。
6. 停用时先停维护任务和专用 nginx，撤下专属 AAAA，按第 1 步还原回调和应用。保留旧中转的入口、配置和证书。

### 在外网实时核对策略

已有可用的安全远程模块时继续使用。若该模块只能在内网访问，可选用构建出的 `decision.py`。它只交换一次性认证请求与对应的布尔检查结果，不发送命令、数据库路径或登录凭据。客户端和服务器都使用单独生成的相同 32 字节 `decision.key`，由各自运行用户持有，权限 600。

- Mac 将该文件作为独立的 `policy.module`，类为 `Decision`，重新核对模块摘要。密钥与模块放在专用私有目录。
- 登录服务器在私有目录中放同一构建的 `decision.py` 和 `policy_check.py`，由受限的套接字激活服务按连接运行 `python3 -I -B decision.py`，标准输入输出接收一个 HTTP 请求。只监听回环或私有套接字。固定查询需要读取策略数据库并验证正在运行的容器，禁止让请求指定查询。配置并发上限、运行超时和只读文件系统。
- 在已有签发方 HTTPS 入口只将 `POST /.well-known/assistant-policy` 反代为 `POST /`，使用 HTTP/1.1，丢弃原请求头，关闭日志、缓存、重试和重定向，限制频率、请求大小和超时。不要直接开放后端端口。请求认证、时间、固定程序摘要、响应认证或实际策略任何一项不符，均拒绝登录。
