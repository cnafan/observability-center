import React from 'react';
import './index.css';
import './i18n/menu-labels';
import { useState } from 'react';
import { useCollabTasks } from './hooks/useCollabTasks';
import { IconRefresh } from './ui/icons';
import { BusinessObservationView } from './views/business-view';
import { TaskDetailView } from './views/task-detail';
import { TaskListView } from './views/task-list';
import { ThirdPartyObservability } from './ui/third-party';

export default function ObservationCenterPlugin() {
    const tasks = useCollabTasks();
    // 用实际加载列表时走的数据源来判断，而不是配置的瞬时值：
    // 列表加载完成后 source 即确定，之后打开详情必须与列表同源，避免串到另一条路径。
    const usingApi = tasks.source === 'api';
    // view: null = 列表；'raw' = 原始观测信号（Metric/Trace/Log）；'business' = 业务观测
    const [selected, setSelected] = useState(null);
    const [view, setView] = useState(null);
    const backToList = () => { setSelected(null); setView(null); };

    // 选中一个任务：API 模式下按需拉取详情（trace/logs/metrics）。
    // 路由键唯一使用 traceId（每次执行的 trace 唯一）；workflowId 是工作流定义标识不做路由，
    // runId 仅作为展示/兼容字段。无 traceId 的运行（存储瞬态）详情呈空态，不做兜底。
    const openTask = (task, nextView) => {
        setSelected(task);
        setView(nextView);
        if (usingApi) tasks.loadDetail(task.traceId);
    };

    // 详情就绪前先用列表摘要占位，避免空白；就绪后换成完整 task（按请求的 traceId 比对）
    const selectedId = selected?.traceId;
    const detailTask = usingApi && tasks.detail.task && tasks.detail.id === selectedId ? tasks.detail.task : selected;
    const detailLoading = usingApi && selected && tasks.detail.loading && tasks.detail.id === selectedId;
    const detailError = usingApi && selected && !tasks.detail.loading && tasks.detail.error && tasks.detail.id === selectedId
        ? tasks.detail.error : null;
    // 数据源标识：列表未加载完时按配置显示（配置文件已加载后才渲染列表，此处不会误导）
    const sourceLabel = tasks.source || (tasks.loading ? null : 'mock');

    return (
        <div className="obs-plugin-root">
            <div className="obs-toolbar">
                <div className="obs-toolbar-left">
                    <div className="obs-heading">
                        <span className="obs-title">观测中心</span>
                        <span className="obs-subtitle">Collaboration Task Traces · Observation Center</span>
                    </div>
                </div>
                <div className="obs-toolbar-actions">
                    <span
                        className={`obs-source-badge ${usingApi ? 'obs-source-badge-api' : ''} ${usingApi && tasks.error ? 'obs-source-badge-err' : ''}`}
                        title={usingApi
                            ? (tasks.error ? `查询服务连接失败：${tasks.error}` : '数据来自 Observability Workflow Query Service（实时查询）')
                            : '内置模拟数据（SDK 存储形态）'}
                    >
                        {!sourceLabel ? '正在连接数据源…'
                            : usingApi ? (tasks.error ? '查询服务 · 连接失败' : '查询服务 · 实时')
                            : '模拟数据 · SDK 存储形态'}
                    </span>
                    <button type="button" className="obs-btn" onClick={tasks.reload} title="重新拉取协作任务数据">
                        <IconRefresh />
                        <span>刷新数据</span>
                    </button>
                </div>
            </div>

            {selected && view === 'business' ? (
                <BusinessObservationView task={detailTask} dataset={tasks.dataset} onBack={backToList} loading={detailLoading} error={detailError} />
            ) : selected ? (
                <TaskDetailView
                    task={detailTask}
                    dataset={tasks.dataset}
                    onBack={backToList}
                    loading={detailLoading}
                    error={detailError}
                    charts={tasks.detail.charts}
                />
            ) : (
                <TaskListView
                    loading={tasks.loading}
                    error={tasks.error}
                    dataset={tasks.dataset}
                    onOpen={(task) => openTask(task, 'raw')}
                    onOpenBusiness={(task) => openTask(task, 'business')}
                    onReload={tasks.reload}
                />
            )}
        </div>
    );
}

/* ==========================================================================
 * Route 2 — /observation/third-party 三方可观测
 *
 * 三张组件大卡片（开源组件名称）。菜单点击为门户内正常跳转；**点击卡片在
 * 新标签页打开对应组件页面**：
 *   · Langfuse     — 已接入：新页面打开门户自部署 Langfuse 站点（9012）。
 *   · Grafana      — 待接入：先前往 grafana.com 官网；部署完成后把 target
 *                    换成控制台地址即可。
 *   · Prometheus   — 待接入：先前往 prometheus.io 官网；同上。
 * ======================================================================== */

/** Langfuse 卡片图标：火焰轮廓（Lucide "flame" 路径，ISC License），渐变描边。 */

export { ThirdPartyObservability };
