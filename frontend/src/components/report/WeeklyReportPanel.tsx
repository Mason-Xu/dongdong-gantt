import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { DOMAIN_STYLE } from '../../theme/m3Theme';
import { ProjectInfo } from '../../types/models';
import { copyTextReliable } from '../../utils/date';

interface ReportItem {
  id: string;
  projectName: string;
  kind: 'TASK' | 'BUG';
  severity?: string | null;
  domain: string;
  domainLabel: string;
  requirementCode?: string | null;
  title: string;
  statusLabel: string;
  progress: number;
  assigneeName: string;
  endDate?: string | null;
  estimatedHours: number;
  actualHours: number;
  weekLogs: string[];
}

interface WeeklyReportData {
  range: { startDate: string; endDate: string; nextWeekStart: string; nextWeekEnd: string };
  scope: 'me' | 'project';
  author: { id: string; displayName: string };
  stats: {
    completedCount: number;
    inProgressCount: number;
    blockedCount: number;
    bugsFixedCount: number;
    commentsCount: number;
    totalEstimatedHours: number;
    totalActualHours: number;
    projectCount: number;
  };
  completed: ReportItem[];
  inProgress: ReportItem[];
  blockedOrOverdue: ReportItem[];
  nextWeekPlan: ReportItem[];
  markdown: string;
}

interface Props {
  projects: ProjectInfo[];
  onNotify: (msg: string) => void;
}

function getWeekBounds(offsetWeeks = 0) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diffToMon + offsetWeeks * 7);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: fmt(mon), end: fmt(sun) };
}

function getMonthBounds() {
  const now = new Date();
  const s = new Date(now.getFullYear(), now.getMonth(), 1);
  const e = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: fmt(s), end: fmt(e) };
}

export const WeeklyReportPanel: React.FC<Props> = ({ projects, onNotify }) => {
  const initWeek = getWeekBounds(0);
  const [scope, setScope] = useState<'me' | 'project'>('me');
  const [projectId, setProjectId] = useState<string>('ALL');
  const [startDate, setStartDate] = useState(initWeek.start);
  const [endDate, setEndDate] = useState(initWeek.end);
  const [report, setReport] = useState<WeeklyReportData | null>(null);
  const [editableMd, setEditableMd] = useState('');
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(async () => {
    if (scope === 'project' && (!projectId || projectId === 'ALL')) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        startDate,
        endDate,
        scope,
        ...(projectId !== 'ALL' ? { projectId } : {}),
      });
      const data = await apiFetch<WeeklyReportData>(`/reports/weekly?${qs.toString()}`);
      setReport(data);
      setEditableMd(data.markdown);
    } catch (e: any) {
      onNotify(e.message);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, scope, projectId, onNotify]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const applyPreset = (preset: 'thisWeek' | 'lastWeek' | 'thisMonth') => {
    const b =
      preset === 'thisWeek'
        ? getWeekBounds(0)
        : preset === 'lastWeek'
          ? getWeekBounds(-1)
          : getMonthBounds();
    setStartDate(b.start);
    setEndDate(b.end);
  };

  const handleCopy = async () => {
    const ok = await copyTextReliable(editableMd);
    if (ok) {
      onNotify('周报 Markdown 已复制到剪贴板，可直接粘贴至钉钉 / 飞书 / 企微');
    } else {
      onNotify('当前浏览器环境受限，请手动全选文本框复制');
    }
  };

  const handleDownloadMd = () => {
    const blob = new Blob([editableMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `工作周报_${startDate}_${endDate}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify('周报 .md 文件已导出');
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const renderSection = (title: string, items: ReportItem[], color: string) => (
    <Paper sx={{ border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ px: 2, py: 1, bgcolor: '#f0f4f9', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle2" fontWeight={700} sx={{ color }}>
          {title} ({items.length})
        </Typography>
      </Box>
      {items.length === 0 ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1.8 }}>
          该时间段内暂无记录
        </Typography>
      ) : (
        items.map((it) => {
          const dom = DOMAIN_STYLE[it.domain] || DOMAIN_STYLE.GENERAL;
          return (
            <Box
              key={it.id}
              sx={{
                px: 2,
                py: 1,
                borderBottom: '1px solid #f1f4f8',
                display: 'flex',
                flexDirection: 'column',
                gap: 0.4,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                  <Chip size="small" label={it.projectName} variant="outlined" sx={{ height: 20, fontSize: 10.5 }} />
                  <Box
                    component="span"
                    sx={{ px: 0.8, py: 0.1, borderRadius: 1, bgcolor: dom.bg, color: dom.fg, fontSize: 10.5, fontWeight: 700 }}
                  >
                    {it.kind === 'BUG' ? `🐞 ${it.severity || 'BUG'}` : dom.label}
                  </Box>
                  {it.requirementCode && (
                    <Chip size="small" label={it.requirementCode} sx={{ height: 19, fontSize: 10, bgcolor: '#e8def8' }} />
                  )}
                  <Typography variant="body2" fontWeight={600}>
                    {it.title}
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" className="tnum">
                  {scope === 'project' ? `${it.assigneeName} · ` : ''}
                  {it.statusLabel} ({it.progress}%) · 估{it.estimatedHours}h / 实{it.actualHours}h
                </Typography>
              </Box>
              {it.weekLogs.length > 0 && (
                <Typography variant="caption" color="primary.dark" sx={{ pl: 1 }}>
                  ↳ 本周动态：{it.weekLogs[0]}
                </Typography>
              )}
            </Box>
          );
        })
      )}
    </Paper>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Filter Controls */}
      <Paper sx={{ p: 1.8, border: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 1.2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={scope}
              onChange={(_, v) => {
                if (!v) return;
                if (v === 'project' && projects.length === 0) {
                  onNotify('暂无可统计的项目，请先新建项目');
                  return;
                }
                setScope(v);
                if (v === 'project' && projectId === 'ALL' && projects[0]) {
                  setProjectId(projects[0].id);
                }
              }}
              sx={{ bgcolor: '#fff' }}
            >
              <ToggleButton value="me">我的个人周报</ToggleButton>
              <ToggleButton value="project" disabled={projects.length === 0}>
                项目团队周报
              </ToggleButton>
            </ToggleButtonGroup>

            <TextField
              select
              size="small"
              label="项目范围"
              value={scope === 'project' && projectId === 'ALL' ? '' : projectId}
              onChange={(e) => setProjectId(e.target.value)}
              sx={{ minWidth: 200 }}
            >
              {scope === 'me' && <MenuItem value="ALL">全部参与项目</MenuItem>}
              {projects.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Button size="small" variant="outlined" onClick={() => applyPreset('thisWeek')}>
              本周
            </Button>
            <Button size="small" variant="outlined" onClick={() => applyPreset('lastWeek')}>
              上周
            </Button>
            <Button size="small" variant="outlined" onClick={() => applyPreset('thisMonth')}>
              本月
            </Button>
            <TextField
              type="date"
              size="small"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              sx={{ width: 138 }}
            />
            <span>~</span>
            <TextField
              type="date"
              size="small"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              sx={{ width: 138 }}
            />
          </Box>
        </Box>
      </Paper>

      {/* KPI Summary */}
      {report && (
        <>
          <Box
            className="tnum"
            sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.2 }}
          >
            <Paper sx={{ p: 1.6, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary">
                本周已完成
              </Typography>
              <Typography variant="h5" fontWeight={700} color="success.main">
                {report.stats.completedCount} 项
              </Typography>
            </Paper>
            <Paper sx={{ p: 1.6, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary">
                本周推进中
              </Typography>
              <Typography variant="h5" fontWeight={700} color="primary.main">
                {report.stats.inProgressCount} 项
              </Typography>
            </Paper>
            <Paper sx={{ p: 1.6, border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary">
                本周解决/提验 Bug
              </Typography>
              <Typography variant="h5" fontWeight={700} color="warning.main">
                {report.stats.bugsFixedCount} 项
              </Typography>
            </Paper>
            <Paper sx={{ p: 1.6, border: '1px solid #8ab4f8', bgcolor: '#f4f8ff' }}>
              <Typography variant="caption" color="primary.dark" fontWeight={700}>
                涉及任务累计实耗 / 预计
              </Typography>
              <Typography variant="h5" fontWeight={700} color="primary.dark">
                {report.stats.totalActualHours}h / {report.stats.totalEstimatedHours}h
              </Typography>
            </Paper>
          </Box>

          {/* Editable Copyable Markdown Report */}
          <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                📝 一键周报正文（可直接微调后复制发钉钉 / 飞书 / 企微）
              </Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button size="small" variant="outlined" onClick={handleDownloadMd}>
                  导出 .md
                </Button>
                <Button size="small" variant="contained" onClick={handleCopy} disabled={loading}>
                  一键复制周报
                </Button>
              </Box>
            </Box>
            <TextField
              multiline
              fullWidth
              minRows={10}
              maxRows={20}
              value={editableMd}
              onChange={(e) => setEditableMd(e.target.value)}
              InputProps={{
                sx: {
                  fontFamily: 'ui-monospace, Consolas, monospace',
                  fontSize: 12.5,
                  bgcolor: '#f8fafd',
                },
              }}
            />
          </Paper>

          {renderSection('一、本周已完成工作', report.completed, '#137333')}
          {renderSection('二、本周推进中工作（自动关联本周变更轨迹）', report.inProgress, '#1a73e8')}
          {report.blockedOrOverdue.length > 0 &&
            renderSection('三、风险 / 阻塞与逾期预警', report.blockedOrOverdue, '#b3261e')}
          {renderSection(
            `下周工作计划（${report.range.nextWeekStart} ~ ${report.range.nextWeekEnd}）`,
            report.nextWeekPlan,
            '#444746',
          )}
        </>
      )}
    </Box>
  );
};
