export type UserStatus = 'PENDING' | 'APPROVED' | 'DISABLED';
export type ProjectType = 'CONTRACT' | 'NON_CONTRACT';
export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
export type ProjectRole = 'PM' | 'PRODUCT' | 'UI' | 'BACKEND' | 'FRONTEND' | 'MEMBER';
export type PhaseStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type IterationStatus = 'PLANNING' | 'ACTIVE' | 'COMPLETED';
export type RequirementStatus = 'DRAFT' | 'APPROVED' | 'IN_DEV' | 'ACCEPTANCE' | 'DONE' | 'REJECTED';
export type TaskDomain = 'PRODUCT' | 'UI' | 'FRONTEND' | 'BACKEND' | 'INTEGRATION' | 'GENERAL';
export type TaskKind = 'TASK' | 'BUG';
export type TaskVisibility = 'PRIVATE' | 'TEAM';
export type BugSeverity = 'P0' | 'P1' | 'P2' | 'P3';
export type TaskPriority = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'PENDING_VERIFY' | 'DONE' | 'BLOCKED';
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export interface UserInfo {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  status: UserStatus;
  isSystemAdmin: boolean;
  canCreateProject: boolean;
  createdAt?: string;
}

export interface ProjectMemberInfo {
  id: string;
  projectId: string;
  userId: string;
  roles: ProjectRole[];
  user: Pick<UserInfo, 'id' | 'username' | 'displayName' | 'email' | 'avatarUrl'>;
}

export interface ProjectPhaseInfo {
  id: string;
  projectId: string;
  stepOrder: number;
  name: string;
  startDate: string;
  endDate: string;
  status: PhaseStatus;
  remark?: string | null;
}

export interface ProjectMilestoneInfo {
  id: string;
  projectId: string;
  name: string;
  targetDate: string;
  status: PhaseStatus;
  sortOrder: number;
  remark?: string | null;
}

export interface ProjectIterationInfo {
  id: string;
  projectId: string;
  seqNo: number;
  name: string;
  goal?: string | null;
  startDate: string;
  endDate: string;
  status: IterationStatus;
  completedAt?: string | null;
  taskCount?: number;
  requirementCount?: number;
  estimatedHours?: number;
  actualHours?: number;
  avgProgress?: number;
}

export interface TaskCategoryInfo {
  id: string;
  projectId: string;
  parentId?: string | null;
  name: string;
  color?: string | null;
  sortOrder: number;
  createdById: string;
  createdAt?: string;
  depth: number;
  fullPath: string;
  directTaskCount?: number;
  taskCount?: number;
  avgProgress?: number;
  estimatedHours?: number;
  actualHours?: number;
  startDate?: string | null;
  endDate?: string | null;
}

export interface AttachmentInfo {
  id: string;
  originalName: string;
  storedPath: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  createdAt: string;
}

export interface RequirementInfo {
  id: string;
  projectId: string;
  iterationId?: string | null;
  code: string;
  title: string;
  description?: string | null;
  externalUrl?: string | null;
  priority: TaskPriority;
  status: RequirementStatus;
  phaseId?: string | null;
  milestoneId?: string | null;
  targetDate?: string | null;
  completedAt?: string | null;
  creator: Pick<UserInfo, 'id' | 'displayName' | 'username'>;
  attachments?: AttachmentInfo[];
  taskCount: number;
  doneTaskCount: number;
  avgProgress: number;
  estimatedHours: number;
  actualHours: number;
}

export interface SubtaskInfo {
  id: string;
  taskId: string;
  title: string;
  isDone: boolean;
  sortOrder: number;
}

export interface TaskDepInfo {
  id: string;
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  lagDays: number;
  predecessor?: { id: string; title: string; domain: TaskDomain; startDate?: string | null; endDate?: string | null };
}

export interface TaskCommentInfo {
  id: string;
  taskId: string;
  content: string;
  createdAt: string;
  author: Pick<UserInfo, 'id' | 'displayName' | 'username' | 'avatarUrl'>;
  attachments: AttachmentInfo[];
}

export interface TaskAuditLogInfo {
  id: string;
  taskId: string;
  action: string;
  summary: string;
  changes: Record<string, unknown>;
  createdAt: string;
  actor: Pick<UserInfo, 'id' | 'displayName' | 'username'>;
}

export interface TaskInfo {
  id: string;
  projectId?: string | null;
  visibility?: TaskVisibility;
  iterationId?: string | null;
  kind: TaskKind;
  severity?: BugSeverity | null;
  reopenCount: number;
  requirementId?: string | null;
  relatedTaskId?: string | null;
  phaseId?: string | null;
  milestoneId?: string | null;
  categoryId?: string | null;
  title: string;
  description?: string | null;
  domain: TaskDomain;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  startDate?: string | null;
  endDate?: string | null;
  estimatedHours: number;
  actualHours: number;
  assigneeId?: string | null;
  creatorId: string;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  assignee?: Pick<UserInfo, 'id' | 'displayName' | 'username' | 'avatarUrl'> | null;
  creator?: Pick<UserInfo, 'id' | 'displayName' | 'username'>;
  requirement?: { id: string; code: string; title: string } | null;
  iteration?: { id: string; seqNo: number; name: string } | null;
  category?: { id: string; name: string; parentId?: string | null; color?: string | null } | null;
  project?: { id: string; name: string; type: ProjectType; status: ProjectStatus } | null;
  subtasks: SubtaskInfo[];
  predecessors: TaskDepInfo[];
  attachments?: AttachmentInfo[];
}

export interface ProjectInfo {
  id: string;
  name: string;
  description?: string | null;
  type: ProjectType;
  status: ProjectStatus;
  startDate: string;
  endDate: string;
  archivedAt?: string | null;
  createdById: string;
  members: ProjectMemberInfo[];
  phases: ProjectPhaseInfo[];
  milestones: ProjectMilestoneInfo[];
  iterations: ProjectIterationInfo[];
  categories: TaskCategoryInfo[];
}

export interface HoursSummary {
  total: { estimatedHours: number; actualHours: number; varianceHours: number; taskCount: number; overdueCount: number };
  mine: { userId: string; displayName: string; estimatedHours: number; actualHours: number; varianceHours: number; taskCount: number; sharePercent: number };
  byMember: Array<{
    userId: string;
    displayName: string;
    roles: ProjectRole[];
    domains: TaskDomain[];
    estimatedHours: number;
    actualHours: number;
    varianceHours: number;
    taskCount: number;
  }>;
  byDomain: Array<{
    domain: TaskDomain;
    estimatedHours: number;
    actualHours: number;
    varianceHours: number;
    taskCount: number;
  }>;
}
