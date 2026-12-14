import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { apiFetch } from '../../api/client';
import { ProjectInfo, TaskCategoryInfo, TaskInfo } from '../../types/models';
import {
  aggregateCategorySubtree,
  CATEGORY_COLOR_SWATCHES,
  formatIndentedCategoryLabel,
  getAvailableParentOptions,
} from '../../utils/categoryTree';

interface Props {
  open: boolean;
  project: ProjectInfo;
  tasks: TaskInfo[];
  canManage: boolean;
  canCreateTask: boolean;
  canDeleteCategory: (cat: TaskCategoryInfo) => boolean;
  onClose: () => void;
  onChanged: () => void;
  onCreateTaskInCategory: (catId: string) => void;
  onNotify: (msg: string) => void;
}

export const CategoryManagerDialog: React.FC<Props> = ({
  open,
  project,
  tasks,
  canManage,
  canCreateTask,
  canDeleteCategory,
  onClose,
  onChanged,
  onCreateTaskInCategory,
  onNotify,
}) => {
  const [editing, setEditing] = useState<TaskCategoryInfo | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [sortOrder, setSortOrder] = useState(0);
  const [saving, setSaving] = useState(false);

  const categories = project.categories || [];
  const uncategorizedCount = tasks.filter((t) => !t.categoryId).length;

  const startCreate = (presetParentId = '') => {
    setEditing(null);
    setName('');
    setParentId(presetParentId);
    const parent = categories.find((c) => c.id === presetParentId);
    setColor(parent?.color || CATEGORY_COLOR_SWATCHES[categories.length % CATEGORY_COLOR_SWATCHES.length]);
    setSortOrder(categories.filter((c) => (c.parentId || '') === presetParentId).length + 1);
    setFormOpen(true);
  };

  const startEdit = (cat: TaskCategoryInfo) => {
    setEditing(cat);
    setName(cat.name);
    setParentId(cat.parentId || '');
    setColor(cat.color || CATEGORY_COLOR_SWATCHES[0]);
    setSortOrder(cat.sortOrder);
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        parentId: parentId || null,
        color,
        sortOrder,
      };
      if (editing) {
        await apiFetch(`/projects/${project.id}/categories/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotify(`分类「${payload.name}」已更新`);
      } else {
        await apiFetch(`/projects/${project.id}/categories`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`分类「${payload.name}」已创建`);
      }
      setFormOpen(false);
      onChanged();
    } catch (e: any) {
      onNotify(e.message || '保存分类失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: TaskCategoryInfo) => {
    if (
      !window.confirm(
        `确定删除分类「${cat.fullPath}」吗？\n• 子分类将自动上提至上一级\n• 原归属任务不会丢失，会自动转为「未分类任务」`,
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/projects/${project.id}/categories/${cat.id}`, { method: 'DELETE' });
      if (editing?.id === cat.id) setFormOpen(false);
      onNotify(`分类「${cat.name}」已删除`);
      onChanged();
    } catch (e: any) {
      onNotify(e.message || '删除分类失败');
    }
  };

  const parentCandidates = getAvailableParentOptions(categories, editing?.id);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <span>🗂 任务父子分类树管理 · {project.name}</span>
        {canManage && (
          <Button size="small" variant="contained" onClick={() => startCreate('')}>
            + 新建一级父分类
          </Button>
        )}
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.8 }}>
        <Alert severity="info" sx={{ py: 0.4, fontSize: 12.5 }}>
          支持最多 <b>3 级父子分类</b>（例如：<code>业务模块 → 前端页面 / 后端接口 → 细分子项</code>）。配置后，甘特图会<b>默认优先显示分类名与汇总条</b>，大幅减轻前后端海量任务的视觉负担。
        </Alert>

        {/* Inline Create / Edit Form */}
        {formOpen && canManage && (
          <Paper sx={{ p: 1.8, bgcolor: '#f4f8ff', border: '1px solid #a8c7fa', display: 'flex', flexDirection: 'column', gap: 1.4 }}>
            <Typography variant="subtitle2" fontWeight={700} color="primary.dark">
              {editing ? `编辑分类 · ${editing.fullPath}` : parentId ? '新建子分类' : '新建一级父分类'}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.2fr 1fr 90px' }, gap: 1.2 }}>
              <TextField
                label="分类名称"
                placeholder="例如：访客通行模块 / 前端页面 / 后端接口"
                size="small"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                sx={{ bgcolor: '#fff' }}
              />
              <TextField
                select
                label="上级父分类（选填）"
                size="small"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                sx={{ bgcolor: '#fff' }}
              >
                <MenuItem value="">（作为一级父分类）</MenuItem>
                {parentCandidates.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {formatIndentedCategoryLabel(c)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="排序"
                type="number"
                size="small"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                sx={{ bgcolor: '#fff' }}
              />
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                <Typography variant="caption" color="text.secondary">
                  分类色标：
                </Typography>
                {CATEGORY_COLOR_SWATCHES.map((hex) => (
                  <Box
                    key={hex}
                    onClick={() => setColor(hex)}
                    sx={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      bgcolor: hex,
                      cursor: 'pointer',
                      border: color === hex ? '2.5px solid #041e49' : '2px solid transparent',
                      boxSizing: 'border-box',
                    }}
                  />
                ))}
              </Box>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button size="small" onClick={() => setFormOpen(false)}>
                  取消
                </Button>
                <Button size="small" variant="contained" disabled={saving || !name.trim()} onClick={handleSave}>
                  {saving ? '保存中...' : '保存分类'}
                </Button>
              </Box>
            </Box>
          </Paper>
        )}

        {/* Tree List */}
        {categories.length === 0 ? (
          <Paper sx={{ p: 4, textAlign: 'center', border: '1px dashed', borderColor: 'divider' }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              当前项目尚未建立任务父子分类
            </Typography>
            {canManage && (
              <Button variant="outlined" size="small" onClick={() => startCreate('')}>
                + 创建第一个父分类（如「核心业务模块」或「前端开发 / 后端接口」）
              </Button>
            )}
          </Paper>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.8 }}>
            {categories.map((cat) => {
              const agg = aggregateCategorySubtree(categories, tasks, cat.id);
              const indentPx = (cat.depth - 1) * 24;
              return (
                <Box
                  key={cat.id}
                  sx={{
                    pl: `${12 + indentPx}px`,
                    pr: 1.5,
                    py: 1,
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: cat.depth === 1 ? '#c8daf8' : 'divider',
                    bgcolor: cat.depth === 1 ? '#f5f9ff' : '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 180, flex: 1 }}>
                    <Box
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        bgcolor: cat.color || '#1a73e8',
                        flexShrink: 0,
                      }}
                    />
                    <Typography variant="body2" fontWeight={cat.depth === 1 ? 700 : 500}>
                      {cat.depth > 1 ? '└─ ' : ''}
                      {cat.name}
                    </Typography>
                    <Chip
                      size="small"
                      label={`${cat.depth}级`}
                      sx={{ height: 18, fontSize: 10, bgcolor: cat.depth === 1 ? '#d3e3fd' : '#f0f4f9' }}
                    />
                    <Typography variant="caption" color="text.secondary" className="tnum">
                      共 {agg.subtreeTasks.length} 项 · {agg.avgProg}% · 估{agg.est}h/实{agg.act}h
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                    {canManage && cat.depth < 3 && (
                      <Button size="small" sx={{ fontSize: 11.5, minWidth: 0 }} onClick={() => startCreate(cat.id)}>
                        + 子分类
                      </Button>
                    )}
                    {canCreateTask && (
                      <Button
                        size="small"
                        sx={{ fontSize: 11.5, minWidth: 0 }}
                        onClick={() => {
                          onClose();
                          onCreateTaskInCategory(cat.id);
                        }}
                      >
                        + 任务
                      </Button>
                    )}
                    {canManage && (
                      <Button size="small" sx={{ fontSize: 11.5, minWidth: 0 }} onClick={() => startEdit(cat)}>
                        编辑
                      </Button>
                    )}
                    {canDeleteCategory(cat) && (
                      <Button size="small" color="error" sx={{ fontSize: 11.5, minWidth: 0 }} onClick={() => handleDelete(cat)}>
                        删除
                      </Button>
                    )}
                  </Box>
                </Box>
              );
            })}
            {uncategorizedCount > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ pl: 1, pt: 0.5 }}>
                另有 {uncategorizedCount} 项尚未分配分类的任务（在甘特图和清单底部显示为「未分类任务」）。
              </Typography>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>完成关闭</Button>
      </DialogActions>
    </Dialog>
  );
};
