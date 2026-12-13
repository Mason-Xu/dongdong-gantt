import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { ROLE_LABELS } from '../../theme/m3Theme';
import { ProjectInfo, ProjectRole, UserInfo } from '../../types/models';

const ALL_ROLES: ProjectRole[] = ['PM', 'PRODUCT', 'UI', 'BACKEND', 'FRONTEND', 'MEMBER'];

interface Props {
  open: boolean;
  project: ProjectInfo;
  allUsers: UserInfo[];
  canManage: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const ProjectMembersDialog: React.FC<Props> = ({
  open,
  project,
  allUsers,
  canManage,
  onClose,
  onUpdated,
}) => {
  const [rows, setRows] = useState<Array<{ userId: string; roles: ProjectRole[] }>>([]);
  const [addUserId, setAddUserId] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setRows(project.members.map((m) => ({ userId: m.userId, roles: [...m.roles] })));
      setErr(null);
    }
  }, [open, project]);

  const toggleRole = (userId: string, role: ProjectRole) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.userId !== userId) return r;
        const has = r.roles.includes(role);
        const next = has ? r.roles.filter((x) => x !== role) : [...r.roles, role];
        return { ...r, roles: next.length ? next : ['MEMBER'] };
      }),
    );
  };

  const handleAddMember = () => {
    if (!addUserId || rows.some((r) => r.userId === addUserId)) return;
    setRows((prev) => [...prev, { userId: addUserId, roles: ['MEMBER'] }]);
    setAddUserId('');
  };

  const handleSaveMembers = async () => {
    setErr(null);
    try {
      await apiFetch(`/projects/${project.id}/members`, {
        method: 'PUT',
        body: JSON.stringify({ members: rows }),
      });
      onUpdated();
      onClose();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleToggleArchive = async () => {
    const nextStatus = project.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await apiFetch(`/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onUpdated();
      onClose();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const availableUsers = allUsers.filter((u) => !rows.some((r) => r.userId === u.id));

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>
        项目成员多角色权限 & 历史归档设置 · {project.name}
      </DialogTitle>
      <DialogContent dividers>
        {err && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {err}
          </Alert>
        )}
        <Alert severity="info" sx={{ mb: 2 }}>
          全员拥有一致的项目查看权限；同一成员在本项目中可勾选<b>多个角色</b>（如「前端负责人 + 小组员」），系统自动按角色<b>并集</b>授予编辑权限。
        </Alert>

        {canManage && project.status !== 'ARCHIVED' && availableUsers.length > 0 && (
          <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
            <TextField
              select
              size="small"
              label="添加团队成员到本项目"
              sx={{ minWidth: 260 }}
              value={addUserId}
              onChange={(e) => setAddUserId(e.target.value)}
            >
              {availableUsers.map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.displayName} (@{u.username})
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" onClick={handleAddMember}>
              + 加入项目
            </Button>
          </Box>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.2 }}>
          {rows.map((row) => {
            const u =
              allUsers.find((x) => x.id === row.userId) ||
              project.members.find((m) => m.userId === row.userId)?.user;
            return (
              <Box
                key={row.userId}
                sx={{
                  p: 1.5,
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Box sx={{ minWidth: 150 }}>
                  <Typography fontWeight={700} variant="body2">
                    {u?.displayName || row.userId}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    @{u?.username}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {ALL_ROLES.map((role) => (
                    <FormControlLabel
                      key={role}
                      control={
                        <Checkbox
                          size="small"
                          checked={row.roles.includes(role)}
                          disabled={!canManage || project.status === 'ARCHIVED'}
                          onChange={() => toggleRole(row.userId, role)}
                        />
                      }
                      label={<Typography variant="caption">{ROLE_LABELS[role]}</Typography>}
                    />
                  ))}
                  {canManage && project.status !== 'ARCHIVED' && rows.length > 1 && (
                    <Button
                      size="small"
                      color="error"
                      onClick={() => setRows((prev) => prev.filter((x) => x.userId !== row.userId))}
                    >
                      移出
                    </Button>
                  )}
                </Box>
              </Box>
            );
          })}
        </Box>

        {canManage && (
          <>
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>
                  项目结项与历史数据只读归档
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  归档后项目移入「历史归档库」并开启只读保护，所有历史迭代、需求、任务、甘特图与工时永久可查。
                </Typography>
              </Box>
              <Button
                variant="outlined"
                color={project.status === 'ARCHIVED' ? 'primary' : 'warning'}
                onClick={handleToggleArchive}
              >
                {project.status === 'ARCHIVED' ? '解封恢复为进行中' : '结项并归档锁定'}
              </Button>
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>关闭</Button>
        {canManage && project.status !== 'ARCHIVED' && (
          <Button variant="contained" onClick={handleSaveMembers}>
            保存角色配置
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
