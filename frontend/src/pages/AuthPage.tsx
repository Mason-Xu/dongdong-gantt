import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { UserInfo } from '../types/models';

export const AuthPage: React.FC = () => {
  const { loginWithToken } = useAuth();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [account, setAccount] = useState('admin');
  const [password, setPassword] = useState('Admin@123456');

  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingMsg, setPendingMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ accessToken: string; user: UserInfo }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ account, password }),
      });
      loginWithToken(res.accessToken, res.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        pendingApproval: boolean;
        message?: string;
        accessToken?: string;
        user: UserInfo;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: regEmail,
          username: regUsername,
          displayName: regDisplayName,
          password: regPassword,
          inviteCode: inviteCode || undefined,
        }),
      });
      if (res.pendingApproval) {
        setPendingMsg(res.message || '注册申请已提交，等待系统管理员审核通过后即可登录。');
      } else if (res.accessToken) {
        loginWithToken(res.accessToken, res.user);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
      }}
    >
      <Card
        sx={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 4,
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: '0 8px 32px rgba(26,115,232,0.08)',
        }}
      >
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 2.5,
                bgcolor: 'primary.main',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 700,
                fontSize: 20,
              }}
            >
              咚
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={700}>
                咚咚清单
              </Typography>
              <Typography variant="caption" color="text.secondary">
                任务清单 · 多迭代需求 · 长周期甘特管理
              </Typography>
            </Box>
          </Box>

          <Tabs
            value={tab}
            onChange={(_, v) => {
              setTab(v);
              setError(null);
              setPendingMsg(null);
            }}
            variant="fullWidth"
            sx={{ mb: 2.5 }}
          >
            <Tab value="login" label="账号登录" />
            <Tab value="register" label="申请注册" />
          </Tabs>

          {error && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
              {error}
            </Alert>
          )}
          {pendingMsg && (
            <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
              {pendingMsg}
            </Alert>
          )}

          {tab === 'login' ? (
            <Box component="form" onSubmit={handleLogin} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="用户名或邮箱"
                size="small"
                fullWidth
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              />
              <TextField
                label="密码"
                type="password"
                size="small"
                fullWidth
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" variant="contained" size="large" disabled={submitting} sx={{ mt: 0.5 }}>
                {submitting ? '正在登录...' : '登录工作台'}
              </Button>
              <Divider sx={{ my: 0.5 }} />
              <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                演示体验账号（全角色可切换测试）：<br />
                • 管理员/项目经理+前端：<b>admin</b> / <b>Admin@123456</b><br />
                • 产品经理：<b>linxiao</b> · UI设计：<b>suqing</b> · 后端负责人：<b>zhouhao</b> · 组员：<b>zhaoyang</b>（密码同上）
              </Typography>
            </Box>
          ) : (
            <Box component="form" onSubmit={handleRegister} sx={{ display: 'flex', flexDirection: 'column', gap: 1.8 }}>
              <TextField
                label="姓名 / 显示昵称"
                placeholder="例如：张伟"
                size="small"
                required
                fullWidth
                value={regDisplayName}
                onChange={(e) => setRegDisplayName(e.target.value)}
              />
              <TextField
                label="登录用户名"
                placeholder="例如：zhangwei"
                size="small"
                required
                fullWidth
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
              />
              <TextField
                label="工作邮箱"
                type="email"
                placeholder="zhangwei@company.com"
                size="small"
                required
                fullWidth
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
              />
              <TextField
                label="登录密码（至少 6 位）"
                type="password"
                size="small"
                required
                fullWidth
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
              />
              <TextField
                label="邀请码（选填，填写有效邀请码可免审核直接开通）"
                placeholder="无邀请码则提交由管理员审核"
                size="small"
                fullWidth
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
              />
              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? '正在提交...' : '提交注册'}
              </Button>
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
