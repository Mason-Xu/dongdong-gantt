import React, { useState } from 'react';
import { Avatar, Box, Button, Chip, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { DOMAIN_STYLE, ROLE_LABELS } from '../../theme/m3Theme';
import { HoursSummary, TaskDomain } from '../../types/models';

interface Props {
  summary: HoursSummary | null;
  currentUserId: string;
  selectedAssigneeId: string;
  selectedDomain: string;
  onToggleAssignee: (userId: string) => void;
  onToggleDomain: (domain: TaskDomain | 'ALL') => void;
}

export const HoursSummaryStrip: React.FC<Props> = ({
  summary,
  currentUserId,
  selectedAssigneeId,
  selectedDomain,
  onToggleAssignee,
  onToggleDomain,
}) => {
  const [mode, setMode] = useState<'member' | 'domain'>('member');
  const [expanded, setExpanded] = useState(false);

  if (!summary) return null;
  const { total, mine, byMember, byDomain } = summary;
  const totalOver = total.varianceHours > 0;
  const mineOver = mine.varianceHours > 0;

  return (
    <Box
      className="tnum"
      sx={{
        bgcolor: '#f0f4f9',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2.5,
        p: 1.2,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {/* Whole Project / Selected Iteration Total Hours */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              px: 1.4,
              py: 0.6,
              borderRadius: 2,
              bgcolor: '#fff',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              范围总用时
            </Typography>
            <Typography variant="body2" fontWeight={700}>
              预计 {total.estimatedHours}h / 实际{' '}
              <Box component="span" sx={{ color: totalOver ? 'error.main' : 'text.primary' }}>
                {total.actualHours}h
              </Box>
            </Typography>
            <Chip
              size="small"
              label={`${total.varianceHours >= 0 ? '+' : ''}${total.varianceHours}h`}
              sx={{
                height: 20,
                fontSize: 11,
                bgcolor: totalOver ? 'error.light' : 'success.light',
                color: totalOver ? 'error.main' : 'success.main',
              }}
            />
          </Box>

          {/* My Hours on this Project */}
          <Box
            onClick={() => onToggleAssignee(currentUserId)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.8,
              px: 1.2,
              py: 0.6,
              borderRadius: 2,
              bgcolor: selectedAssigneeId === currentUserId ? '#d3e3fd' : '#e8f0fe',
              border: '1px solid #8ab4f8',
              cursor: 'pointer',
              flexWrap: 'wrap',
              transition: 'all 0.15s',
              '&:hover': { bgcolor: '#d3e3fd' },
            }}
          >
            <Avatar sx={{ width: 20, height: 20, fontSize: 11, bgcolor: 'primary.main', flexShrink: 0 }}>我</Avatar>
            <Typography variant="caption" sx={{ color: 'primary.dark', fontWeight: 700, whiteSpace: 'nowrap' }}>
              我({mine.displayName})
            </Typography>
            <Typography variant="body2" fontWeight={700} sx={{ color: '#041e49', whiteSpace: 'nowrap' }}>
              估 {mine.estimatedHours}h / 实{' '}
              <Box component="span" sx={{ color: mineOver ? 'error.main' : '#041e49' }}>
                {mine.actualHours}h
              </Box>
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
              ({mine.taskCount}项 · 占{mine.sharePercent}%)
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            onChange={(_, v) => v && setMode(v)}
            sx={{ bgcolor: '#fff', '& .MuiToggleButton-root': { py: 0.3, px: 1.2, fontSize: 12 } }}
          >
            <ToggleButton value="member">按分工人员</ToggleButton>
            <ToggleButton value="domain">按职能领域</ToggleButton>
          </ToggleButtonGroup>
          <Button
            size="small"
            variant="outlined"
            sx={{ bgcolor: '#fff', py: 0.3, px: 1.2, fontSize: 12 }}
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? '收起明细 ▲' : '展开明细 ▼'}
          </Button>
        </Box>
      </Box>

      {expanded && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.8,
            flexWrap: 'wrap',
            pt: 0.8,
            borderTop: '1px dashed',
            borderColor: 'divider',
          }}
        >
          {mode === 'member'
            ? byMember.map((m) => {
                const isMe = m.userId === currentUserId;
                const active = selectedAssigneeId === m.userId;
                const over = m.varianceHours > 0;
                const roleTag = m.roles.map((r) => ROLE_LABELS[r] || r).join('/');
                return (
                  <Box
                    key={m.userId}
                    onClick={() => onToggleAssignee(m.userId)}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.7,
                      px: 1.1,
                      py: 0.4,
                      borderRadius: 1.8,
                      bgcolor: active ? 'primary.light' : isMe ? '#edf4ff' : '#fff',
                      border: '1px solid',
                      borderColor: active || isMe ? 'primary.main' : 'divider',
                      fontSize: 12,
                      cursor: 'pointer',
                      '&:hover': { borderColor: 'primary.main' },
                    }}
                  >
                    <Avatar sx={{ width: 18, height: 18, fontSize: 10 }}>{m.displayName[0]}</Avatar>
                    <b>
                      {m.displayName}
                      {isMe ? '(我)' : ''}
                    </b>
                    {roleTag && (
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                        [{roleTag}]
                      </Typography>
                    )}
                    <span>
                      估 {m.estimatedHours}h / 实{' '}
                      <b style={{ color: over ? '#b3261e' : 'inherit' }}>{m.actualHours}h</b>
                    </span>
                  </Box>
                );
              })
            : byDomain.map((d) => {
                const st = DOMAIN_STYLE[d.domain] || DOMAIN_STYLE.GENERAL;
                const active = selectedDomain === d.domain;
                const over = d.varianceHours > 0;
                return (
                  <Box
                    key={d.domain}
                    onClick={() => onToggleDomain(active ? 'ALL' : d.domain)}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.7,
                      px: 1.1,
                      py: 0.4,
                      borderRadius: 1.8,
                      bgcolor: active ? 'primary.light' : '#fff',
                      border: '1px solid',
                      borderColor: active ? 'primary.main' : 'divider',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        px: 0.8,
                        py: 0.1,
                        borderRadius: 1,
                        bgcolor: st.bg,
                        color: st.fg,
                        fontWeight: 700,
                        fontSize: 11,
                      }}
                    >
                      {st.label}
                    </Box>
                    <span>
                      估 {d.estimatedHours}h / 实{' '}
                      <b style={{ color: over ? '#b3261e' : 'inherit' }}>{d.actualHours}h</b>
                    </span>
                  </Box>
                );
              })}
        </Box>
      )}
    </Box>
  );
};
