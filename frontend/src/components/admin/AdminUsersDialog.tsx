import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Switch,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { UserInfo } from '../../types/models';
import { copyTextReliable } from '../../utils/date';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const AdminUsersDialog: React.FC<Props> = ({ open, onClose }) => {
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [invites, setInvites] = useState<Array<{ id: string; code: string; maxUses: number; usedCount: number }>>([]);
  const [msg, setMsg] = useState<{ severity: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [u, inv] = await Promise.all([
      apiFetch<UserInfo[]>('/admin/users'),
      apiFetch<any[]>('/admin/invites'),
    ]);
    setUsers(u);
    setInvites(inv);
  };

  useEffect(() => {
    if (open) {
      setMsg(null);
      load().catch((e) => setMsg({ severity: 'error', text: e.message }));
    }
  }, [open]);

  const patchUser = async (id: string, body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      await load();
      setMsg({ severity: 'success', text: '用户权限/状态已更新' });
    } catch (e: any) {
      setMsg({ severity: 'error', text: e.message || '更新失败' });
    } finally {
      setBusy(false);
    }
  };

  const genInvite = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const created = await apiFetch<{ code: string }>('/admin/invites', {
        method: 'POST',
        body: JSON.stringify({ maxUses: 10, expiresInDays: 30 }),
      });
      setMsg({ severity: 'success', text: `已生成高强度随机邀请码：${created.code}（10次有效，30天过期）` });
      await load();
    } catch (e: any) {
      setMsg({ severity: 'error', text: e.message || '生成邀请码失败' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>系统用户注册审核与建项资格管理</DialogTitle>
      <DialogContent dividers>
        {msg && (
          <Alert severity={msg.severity} sx={{ mb: 2 }} onClose={() => setMsg(null)}>
            {msg.text}
          </Alert>
        )}

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
          <Typography variant="subtitle2" fontWeight={700}>
            快捷免审邀请码
          </Typography>
          <Button variant="outlined" size="small" disabled={busy} onClick={genInvite}>
            + 生成新邀请码
          </Button>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
          {invites.map((inv) => (
            <Chip
              key={inv.id}
              label={`${inv.code} (已用 ${inv.usedCount}/${inv.maxUses})`}
              color="primary"
              variant="outlined"
              size="small"
              onClick={async () => {
                const ok = await copyTextReliable(inv.code);
                setMsg({
                  severity: ok ? 'info' : 'error',
                  text: ok ? `已复制邀请码 ${inv.code}` : `请手动复制邀请码：${inv.code}`,
                });
              }}
            />
          ))}
        </Box>

        <Divider sx={{ my: 1.5 }} />
        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
          全部用户列表 ({users.length})
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {users.map((u) => (
            <Box
              key={u.id}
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
                bgcolor: u.status === 'PENDING' ? '#fff8e1' : 'background.paper',
              }}
            >
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography fontWeight={700} variant="body2">
                    {u.displayName} (@{u.username})
                  </Typography>
                  <Chip
                    size="small"
                    label={
                      u.status === 'PENDING' ? '待审核' : u.status === 'APPROVED' ? '正常' : '已停用'
                    }
                    color={
                      u.status === 'PENDING' ? 'warning' : u.status === 'APPROVED' ? 'success' : 'error'
                    }
                  />
                  {u.isSystemAdmin && <Chip size="small" label="系统管理员" color="primary" />}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {u.email}
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={u.canCreateProject || u.isSystemAdmin}
                      disabled={u.isSystemAdmin || busy}
                      onChange={(e) => patchUser(u.id, { canCreateProject: e.target.checked })}
                    />
                  }
                  label={<Typography variant="caption">可新建项目(PM资格)</Typography>}
                />
                {u.status === 'PENDING' && (
                  <Button
                    variant="contained"
                    size="small"
                    color="success"
                    disabled={busy}
                    onClick={() => patchUser(u.id, { status: 'APPROVED' })}
                  >
                    审核通过
                  </Button>
                )}
                {u.status === 'APPROVED' && !u.isSystemAdmin && (
                  <Button
                    variant="outlined"
                    size="small"
                    color="error"
                    disabled={busy}
                    onClick={() => patchUser(u.id, { status: 'DISABLED' })}
                  >
                    停用
                  </Button>
                )}
                {u.status === 'DISABLED' && (
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={busy}
                    onClick={() => patchUser(u.id, { status: 'APPROVED' })}
                  >
                    恢复启用
                  </Button>
                )}
              </Box>
            </Box>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>关闭</Button>
      </DialogActions>
    </Dialog>
  );
};
