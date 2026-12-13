import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { IterationStatus, ProjectIterationInfo } from '../../types/models';

interface Props {
  projectId: string;
  iterations: ProjectIterationInfo[];
  selectedIterationId: string; // 'ALL' | iteration.id | 'UNASSIGNED'
  canManage: boolean;
  onSelect: (id: string) => void;
  onChanged: () => void;
}

const ITER_STATUS_MAP: Record<IterationStatus, { label: string; color: 'default' | 'primary' | 'success' }> = {
  PLANNING: { label: '规划中', color: 'default' },
  ACTIVE: { label: '进行中', color: 'primary' },
  COMPLETED: { label: '已完成(历史)', color: 'success' },
};

export const IterationSelector: React.FC<Props> = ({
  projectId,
  iterations,
  selectedIterationId,
  canManage,
  onSelect,
  onChanged,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectIterationInfo | null>(null);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('2026-08-01');
  const [endDate, setEndDate] = useState('2026-10-31');
  const [status, setStatus] = useState<IterationStatus>('ACTIVE');

  const openCreate = () => {
    setEditing(null);
    const nextNo = iterations.length + 1;
    setName(`第 ${nextNo} 次迭代 (V1.${nextNo - 1})`);
    setGoal('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setStatus('PLANNING');
    setDialogOpen(true);
  };

  const openEdit = (it: ProjectIterationInfo) => {
    setEditing(it);
    setName(it.name);
    setGoal(it.goal || '');
    setStartDate(it.startDate);
    setEndDate(it.endDate);
    setStatus(it.status);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const body = { name, goal, startDate, endDate, status };
    if (editing) {
      await apiFetch(`/projects/${projectId}/iterations/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
    } else {
      await apiFetch(`/projects/${projectId}/iterations`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    }
    setDialogOpen(false);
    onChanged();
  };

  const currentIter = iterations.find((i) => i.id === selectedIterationId);

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.8,
        flexWrap: 'wrap',
      }}
    >
      <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ mr: 0.5 }}>
        项目迭代：
      </Typography>
      <Chip
        size="small"
        label="全部迭代 (项目全貌)"
        color={selectedIterationId === 'ALL' ? 'primary' : 'default'}
        variant={selectedIterationId === 'ALL' ? 'filled' : 'outlined'}
        onClick={() => onSelect('ALL')}
      />
      {iterations.map((it) => {
        const active = selectedIterationId === it.id;
        const st = ITER_STATUS_MAP[it.status];
        return (
          <Tooltip
            key={it.id}
            title={`${it.startDate} ~ ${it.endDate}${it.goal ? ` · 目标：${it.goal}` : ''}`}
          >
            <Chip
              size="small"
              className="tnum"
              label={`${it.name} · ${st.label}${it.avgProgress !== undefined ? ` (${it.avgProgress}%)` : ''}`}
              color={active ? 'primary' : st.color}
              variant={active ? 'filled' : 'outlined'}
              onClick={() => onSelect(it.id)}
              onDelete={canManage && active ? () => openEdit(it) : undefined}
              deleteIcon={canManage && active ? <span style={{ fontSize: 11, padding: '0 4px' }}>✎</span> : undefined}
            />
          </Tooltip>
        );
      })}

      {canManage && (
        <Button size="small" variant="text" sx={{ fontSize: 12, py: 0.2 }} onClick={openCreate}>
          + 新建迭代
        </Button>
      )}
      {canManage && currentIter && (
        <Button size="small" variant="text" sx={{ fontSize: 12, py: 0.2 }} onClick={() => openEdit(currentIter)}>
          编辑当前迭代
        </Button>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {editing ? `编辑迭代 · ${editing.name}` : '新建项目迭代'}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          <TextField label="迭代名称" size="small" fullWidth value={name} onChange={(e) => setName(e.target.value)} />
          <TextField
            label="本轮迭代目标说明"
            size="small"
            fullWidth
            multiline
            minRows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <TextField
              label="开始日期"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <TextField
              label="结束日期"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Box>
          <TextField
            select
            label="迭代状态"
            size="small"
            value={status}
            onChange={(e) => setStatus(e.target.value as IterationStatus)}
          >
            <MenuItem value="PLANNING">规划中</MenuItem>
            <MenuItem value="ACTIVE">进行中</MenuItem>
            <MenuItem value="COMPLETED">已完成（沉淀为历史迭代档案）</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>取消</Button>
          <Button variant="contained" onClick={handleSave}>
            保存迭代
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
