import { createTheme } from '@mui/material/styles';

export const m3Theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#1a73e8',
      light: '#d3e3fd',
      dark: '#0b57d0',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#00639b',
      light: '#c2e7ff',
      dark: '#001d35',
    },
    error: {
      main: '#b3261e',
      light: '#f9dedc',
    },
    success: {
      main: '#137333',
      light: '#e6f4ea',
    },
    warning: {
      main: '#b06000',
      light: '#fef7e0',
    },
    background: {
      default: '#f8fafd',
      paper: '#ffffff',
    },
    text: {
      primary: '#1f1f1f',
      secondary: '#444746',
    },
    divider: '#d3dbe5',
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: '"Roboto", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 9999,
          boxShadow: 'none',
          '&:hover': { boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
  },
});

export const DOMAIN_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  PRODUCT: { label: '产品', bg: '#f3e8fd', fg: '#6b21a8' },
  UI: { label: 'UI设计', bg: '#fce7f3', fg: '#9d174d' },
  FRONTEND: { label: '前端', bg: '#e0f2fe', fg: '#0369a1' },
  BACKEND: { label: '后端', bg: '#dcfce7', fg: '#15803d' },
  INTEGRATION: { label: '联调', bg: '#ffedd5', fg: '#c2410c' },
  GENERAL: { label: '通用', bg: '#eef2f6', fg: '#475569' },
};

export const ROLE_LABELS: Record<string, string> = {
  PM: '项目经理',
  PRODUCT: '产品经理',
  UI: 'UI设计',
  BACKEND: '后端负责人',
  FRONTEND: '前端负责人',
  MEMBER: '小组员',
};

export const STATUS_LABELS: Record<string, string> = {
  TODO: '待开始',
  IN_PROGRESS: '进行中',
  PENDING_VERIFY: '待回归验证',
  DONE: '已完成',
  BLOCKED: '已阻塞',
};

export const BUG_STATUS_LABELS: Record<string, string> = {
  TODO: '待修复',
  IN_PROGRESS: '修复中',
  PENDING_VERIFY: '待回归验证',
  DONE: '已关闭',
  BLOCKED: '已挂起',
};

export const REQ_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿/待评审',
  APPROVED: '已评审待排期',
  IN_DEV: '研发联调中',
  ACCEPTANCE: '待验收',
  DONE: '已上线完成',
  REJECTED: '已关闭',
};

export const SEVERITY_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  P0: { label: 'P0 致命', bg: '#b3261e', fg: '#ffffff' },
  P1: { label: 'P1 严重', bg: '#f9dedc', fg: '#b3261e' },
  P2: { label: 'P2 一般', bg: '#fef7e0', fg: '#b06000' },
  P3: { label: 'P3 建议', bg: '#e0f2fe', fg: '#0369a1' },
};
