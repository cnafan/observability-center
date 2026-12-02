# Linux 查询服务部署与排查

本文面向 Linux 单节点 K3s 主机，说明如何更新查询服务，并从 Win-WSL 开发环境验证。脚本和示例按环境类别组织，不依赖某台主机的地址、用户名或目录。实际端口、存储地址、Kubernetes 资源名和 release 路径可通过参数覆盖。

## 请求路径

```mermaid
flowchart LR
    Portal[可观测 Portal / 客户端] -->|HTTPS| Proxy[反向代理或负载均衡]
    Proxy -->|主机查询端口| Public[Linux 主机查询服务<br/>systemd]
    K8s[Kubernetes 内部调用方] -->|ClusterIP| Service[observability-query-service]
    Public --> Artifacts[当前 release 的 Demo artifacts]
    Service --> Artifacts
    Public --> Stores[Prometheus / Jaeger / OpenSearch]
    Service --> Stores
```

主机查询服务和 Kubernetes Service 是两个独立进程。部署时要确认两者都使用同一份查询服务源码、Demo 报告目录和本轮存储数据。反向代理或负载均衡只负责转发请求，不会自动更新后端进程。

部署脚本按单节点 K3s 编写。脚本默认主机查询端口为 `18787`、Kubernetes Service 端口为 `8787`，并按本地 Demo 存储端口 `19090`、`16687`、`19200` 探测 Prometheus、Jaeger 和 OpenSearch。若目标环境使用其他端口或地址，应在运行脚本时覆盖相应变量。

## Linux 部署

先完成 Demo 构建和运行，确认本轮报告已写入对应 release 的 `complaint-observability-demo/artifacts`。然后在 Linux 主机上执行：

```bash
sudo bash ./observability-query-service/scripts/deploy-linux-query-service.sh \
  /opt/openan/releases/<release>/observability-center \
  <本轮-runId>
```

可按环境覆盖端口、存储地址和 Kubernetes 资源名，例如：

```bash
sudo env \
  PUBLIC_PORT=18787 \
  K8S_SERVICE_PORT=8787 \
  QUERY_HOST_PROMETHEUS_URL=http://127.0.0.1:19090 \
  QUERY_HOST_JAEGER_URL=http://127.0.0.1:16687 \
  QUERY_HOST_OPENSEARCH_URL=http://127.0.0.1:19200 \
  K8S_NAMESPACE=monitoring \
  bash ./observability-query-service/scripts/deploy-linux-query-service.sh \
  /opt/openan/releases/<release>/observability-center \
  <本轮-runId>
```

Pod 访问存储使用 `QUERY_POD_PROMETHEUS_URL`、`QUERY_POD_JAEGER_URL`、`QUERY_POD_OPENSEARCH_URL` 覆盖；默认值使用 K3s 节点内网 IP 和上述存储端口。单节点 K3s 的节点地址无法自动识别时设置 `K3S_NODE_IP`。索引名可通过 `OBS_OPENSEARCH_INDEX` 设置。

脚本会检查 release 文件、`HOST` 监听地址支持、K3s 节点数、Kubernetes Deployment / Service 和两条网络路径上的存储连通性；更新 Deployment 挂载当前源码和 artifacts；用 systemd 管理主机查询进程；最后通过主机端口和 Kubernetes ClusterIP 分别查询 workflow 列表，确认指定 runId 出现在两个入口且列表一致。脚本只会停止已识别为查询服务的旧进程；如果目标端口被其他程序占用，会停止并报告，不会强行结束该进程。

## Win-WSL 验证公网接口

在 Windows PowerShell 7 或 WSL PowerShell 7 中执行：

```powershell
pwsh -File .\observability-query-service\scripts\verify-win-wsl-query-service.ps1 `
  -BaseUrl https://query.example.net `
  -ExpectedRunId <本轮-runId>
```

若测试环境使用未加入信任库的证书，可临时加 `-SkipCertificateCheck`。校验器会查询 Workflow 列表，并检查指定 run 的日志、指标和 Trace 接口及其数据源状态。

## 快速排查

### 公网 API 返回旧 runId

先分别查询主机端口和 Kubernetes Service，比较两边返回的 runId：

```bash
curl -sS -X POST -H 'Content-Type: application/json' --data '{}' \
  http://127.0.0.1:18787/api/v1/observability/workflows

SERVICE_IP="$(sudo k3s kubectl -n monitoring get service observability-query-service \
  -o jsonpath='{.spec.clusterIP}')"
curl -sS -X POST -H 'Content-Type: application/json' --data '{}' \
  "http://${SERVICE_IP}:8787/api/v1/observability/workflows"
```

如果 Kubernetes Service 返回新 runId，主机端口却返回旧 runId，反向代理仍会把请求转给旧主机进程。检查 systemd 配置、工作目录和 artifacts：

```bash
sudo systemctl status observability-query-service-public.service --no-pager
sudo systemctl show observability-query-service-public.service \
  -p MainPID -p WorkingDirectory -p ExecStart
sudo journalctl -u observability-query-service-public.service -n 100 --no-pager
sudo ss -ltnp 'sport = :18787'
```

如果工作目录指向旧 release，应使用当前 release 和最新 runId 重新执行部署脚本。只重启 Kubernetes Deployment 不会更新代理所连接的主机进程。

### Jaeger 查询到旧服务或旧 Trace

先确认实际运行的 Jaeger 版本、查询端口和后端存储，再检查查询服务的 `OBS_JAEGER_URL`。不同 Jaeger 实例可能分别使用不同端口或存储后端；仅凭 UI 可访问或端口号不能确认查询的是 Demo 数据。可用 `/api/v3/services` 检查目标实例的服务列表，再用报告中的 Trace ID 查询 Trace。

### Pod 内访问 Service 返回 connection refused

查询服务必须监听 Pod 网卡。源码默认绑定 `127.0.0.1`，部署环境需设置 `HOST=0.0.0.0`；部署脚本会写入该环境变量并等待 Pod readiness。若 Pod 内 `127.0.0.1:8787` 可用而 Pod IP 或 ClusterIP 拒绝连接，优先检查 Pod 是否运行了当前源码，以及 `HOST` 是否生效。

## 部署旧数据问题的经验

2026-12-01 的一次部署中，Kubernetes 查询服务已经读取新一轮数据，但公网 API 仍返回上一轮报告。原因是公网代理转发到主机查询端口，而该端口仍由一个脱离终端会话运行的 Python 进程占用；进程工作目录和 artifacts 指向旧 release，Jaeger 地址也指向另一套查询实例。因此浏览器公网入口和 Kubernetes ClusterIP 返回了不同数据。

修复后，主机进程改由 systemd 管理，主机服务和 Pod 服务统一到当前源码、报告目录及存储地址，并以本轮 runId 验证两个入口。排查类似问题时，依次核对“反向代理 → 主机端口 → Kubernetes Service → release/artifacts → Jaeger、Prometheus、OpenSearch 地址”，用同一个真实 runId 验证数据；仅凭进程存活、HTTP 200 或 `/healthz` 返回正常，无法确认查询结果属于本轮运行。
