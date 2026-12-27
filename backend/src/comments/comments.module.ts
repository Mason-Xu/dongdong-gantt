import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionService } from '../common/permissions/permission.service';
import { serializeAttachment } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsModule, ProjectsService } from '../projects/projects.module';

export class CreateCommentDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  content?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  attachmentIds?: string[];
}

@UseGuards(JwtAuthGuard)
@Controller('tasks/:taskId/comments')
export class CommentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly perms: PermissionService,
  ) {}

  @Get()
  async list(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
      select: { id: true, projectId: true, visibility: true, creatorId: true },
    });
    if (!task) throw new NotFoundException('任务不存在');
    if (!task.projectId && task.visibility !== 'TEAM' && task.creatorId !== user.id) {
      throw new ForbiddenException('个人收集箱任务评论仅创建者本人可见');
    }

    const list = await this.prisma.taskComment.findMany({
      where: { taskId },
      include: {
        author: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
        attachments: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return list.map((c) => ({
      id: c.id,
      taskId: c.taskId,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
      author: c.author,
      attachments: c.attachments.map(serializeAttachment),
    }));
  }

  @Post()
  async create(
    @Param('taskId') taskId: string,
    @CurrentUser() user: User,
    @Body() dto: CreateCommentDto,
  ) {
    const text = dto.content?.trim() || '';
    const attIds = dto.attachmentIds ?? [];
    if (!text && attIds.length === 0) {
      throw new BadRequestException('评论内容或粘贴的图片/附件不能同时为空');
    }

    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('任务不存在');

    if (task.projectId) {
      const ctx = await this.projects.getPermContext(task.projectId, user);
      this.perms.assertNotArchived(ctx);
    } else if (task.visibility !== 'TEAM' && task.creatorId !== user.id) {
      throw new ForbiddenException('无权向他人的个人收集箱任务发表评论');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.taskComment.create({
        data: {
          taskId,
          authorId: user.id,
          content: text,
        },
      });
      await this.projects.bindUnattachedFiles(tx, attIds, user.id, {
        commentId: comment.id,
        taskId,
      });
      return tx.taskComment.findUnique({
        where: { id: comment.id },
        include: {
          author: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
          attachments: true,
        },
      });
    });

    return {
      id: created!.id,
      taskId: created!.taskId,
      content: created!.content,
      createdAt: created!.createdAt.toISOString(),
      author: created!.author,
      attachments: created!.attachments.map(serializeAttachment),
    };
  }
}

@Module({
  imports: [ProjectsModule],
  controllers: [CommentsController],
})
export class CommentsModule {}
