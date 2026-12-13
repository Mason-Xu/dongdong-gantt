import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import { DOMAIN_STYLE, ROLE_LABELS } from '../../theme/m3Theme';
import { HoursSummary, TaskInfo } from '../../types/models';

interface Props {
  summary: HoursSummary | null;
  tasks: TaskInfo[];
  currentUserId: string;
}

export const ProjectStatsPanel: React.FC<Props> = ({ summary, tasks, currentUserId }) => {
  if (!summary) return null;
  const { total, mine, byMember, byDomain } = summary;
  const bugs = tasks.filter((t) => t.kind === 'BUG');
  const closedBugs = bugs.filter((t) => t.status === 'DONE');

  const maxVal = Math.max(
    10,
    ...byMember.map((m) => Math.max(m.estimatedHours, m.actualHours)),
    ...byDomain.map((d) => Math.max(d.estimatedHours, d.actualHours)),
  );

  return (
    <Box className="tnum" sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
          gap: 1.5,
        }}
      >
        <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            范围总预计 / 实际工时
          </Typography>
          <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
            {total.actualHours}h / {total.estimatedHours}h
          </Typography>
          <Typography
            variant="caption"
            sx={{ color: total.varianceHours > 0 ? 'error.main' : 'success.main', fontWeight: 600 }}
          >
            总偏差：{total.varianceHours >= 0 ? '+' : ''}
            {total.varianceHours}h（共 {total.taskCount} 项）
          </Typography>
        </Paper>

        <Paper sx={{ p: 2, border: '1px solid #8ab4f8', bgcolor: '#f4f8ff' }}>
          <Typography variant="caption" sx={{ color: 'primary.dark', fontWeight: 700 }}>
            我在此项目用时 ({mine.displayName})
          </Typography>
          <Typography variant="h5" fontWeight={700} sx={{ color: 'primary.dark', mt: 0.5 }}>
            {mine.actualHours}h / {mine.estimatedHours}h
          </Typography>
          <Typography variant="caption" color="text.secondary">
            负责 {mine.taskCount} 项 · 占项目总估时 {mine.sharePercent}%
          </Typography>
        </Paper>

        <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            逾期未完成预警
          </Typography>
          <Typography
            variant="h5"
            fontWeight={700}
            sx={{ mt: 0.5, color: total.overdueCount > 0 ? 'error.main' : 'success.main' }}
          >
            {total.overdueCount} 项
          </Typography>
          <Typography variant="caption" color="text.secondary">
            超过计划截止日且未完成
          </Typography>
        </Paper>

        <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            联调测试 Bug 闭环率
          </Typography>
          <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
            {closedBugs.length} / {bugs.length}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            解决率 {bugs.length ? Math.round((closedBugs.length / bugs.length) * 100) : 100}%
          </Typography>
        </Paper>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
        <Paper sx={{ p: 2.2, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.8 }}>
            各分工人员工时负载对比（浅蓝 = 预计 / 深蓝或红 = 实际）
          </Typography>
          {byMember.map((m) => {
            const over = m.varianceHours > 0;
            const isMe = m.userId === currentUserId;
            return (
              <Box key={m.userId} sx={{ mb: 1.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, mb: 0.5 }}>
                  <span>
                    <b>
                      {m.displayName}
                      {isMe ? ' (我)' : ''}
                    </b>{' '}
                    <span style={{ color: '#666', fontSize: 11 }}>
                      [{m.roles.map((r) => ROLE_LABELS[r]).join('/')}]
                    </span>
                  </span>
                  <span>
                    估 {m.estimatedHours}h / 实{' '}
                    <b style={{ color: over ? '#b3261e' : 'inherit' }}>{m.actualHours}h</b> (
                    {m.varianceHours >= 0 ? '+' : ''}
                    {m.varianceHours}h)
                  </span>
                </Box>
                <Box sx={{ height: 8, bgcolor: '#eef2f6', borderRadius: 99, mb: 0.4, overflow: 'hidden' }}>
                  <Box sx={{ width: `${(m.estimatedHours / maxVal) * 100}%`, height: '100%', bgcolor: '#a8c7fa' }} />
                </Box>
                <Box sx={{ height: 8, bgcolor: '#eef2f6', borderRadius: 99, overflow: 'hidden' }}>
                  <Box
                    sx={{
                      width: `${(m.actualHours / maxVal) * 100}%`,
                      height: '100%',
                      bgcolor: over ? 'error.main' : 'primary.main',
                    }}
                  />
                </Box>
              </Box>
            );
          })}
        </Paper>

        <Paper sx={{ p: 2.2, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.8 }}>
            各职能领域工时分布对比
          </Typography>
          {byDomain.map((d) => {
            const over = d.varianceHours > 0;
            const st = DOMAIN_STYLE[d.domain] || DOMAIN_STYLE.GENERAL;
            return (
              <Box key={d.domain} sx={{ mb: 1.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, mb: 0.5 }}>
                  <b>{st.label}</b>
                  <span>
                    估 {d.estimatedHours}h / 实{' '}
                    <b style={{ color: over ? '#b3261e' : 'inherit' }}>{d.actualHours}h</b> (
                    {d.varianceHours >= 0 ? '+' : ''}
                    {d.varianceHours}h)
                  </span>
                </Box>
                <Box sx={{ height: 8, bgcolor: '#eef2f6', borderRadius: 99, mb: 0.4, overflow: 'hidden' }}>
                  <Box sx={{ width: `${(d.estimatedHours / maxVal) * 100}%`, height: '100%', bgcolor: '#a8c7fa' }} />
                </Box>
                <Box sx={{ height: 8, bgcolor: '#eef2f6', borderRadius: 99, overflow: 'hidden' }}>
                  <Box
                    sx={{
                      width: `${(d.actualHours / maxVal) * 100}%`,
                      height: '100%',
                      bgcolor: over ? 'error.main' : 'primary.main',
                    }}
                  />
                </Box>
              </Box>
            );
          })}
        </Paper>
      </Box>
    </Box>
  );
};
