import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { User } from '@prisma/client';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import * as fs from 'fs';
import { diskStorage } from 'multer';
import * as path from 'path';
import { CurrentUser, JwtAuthGuard, UploadAuthGuard } from '../auth/jwt-auth.guard';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  getCanonicalSafeMime,
  SAFE_INLINE_IMAGES,
  UPLOAD_FILENAME_RE,
  UPLOAD_FOLDER_RE,
  verifyImageMagicBytes,
} from '../common/security/file-validation.util';
import { RateLimit } from '../common/security/rate-limit.service';
import { serializeAttachment } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

export const UPLOAD_ROOT =
  process.env.UPLOAD_DIR || path.resolve(process.cwd(), '..', 'data', 'uploads');

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
};

function decodeOriginalName(raw: string): string {
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (/[\u0080-\u00ff]/.test(raw) && !decoded.includes('\ufffd')) {
      return decoded;
    }
    return raw;
  } catch {
    return raw;
  }
}

function safeUnlink(filePath: string) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
}

@Injectable()
export class UploadCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(UploadCleanupService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    // Sweep orphaned unbound uploads (>24h old) periodically to prevent disk exhaustion
    this.timer = setInterval(() => void this.cleanupOrphans(), 6 * 3600 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async cleanupOrphans() {
    try {
      const cutoff = new Date(Date.now() - 24 * 3600 * 1000);
      const orphans = await this.prisma.attachment.findMany({
        where: {
          taskId: null,
          commentId: null,
          requirementId: null,
          createdAt: { lt: cutoff },
        },
        take: 200,
      });
      if (orphans.length === 0) return;

      const resolvedRoot = path.resolve(UPLOAD_ROOT);
      for (const att of orphans) {
        const full = path.resolve(resolvedRoot, att.storedPath);
        if (full.startsWith(resolvedRoot + path.sep)) {
          safeUnlink(full);
        }
      }
      await this.prisma.attachment.deleteMany({
        where: { id: { in: orphans.map((o) => o.id) } },
      });
      this.logger.log(`Cleaned ${orphans.length} orphaned temporary upload(s)`);
    } catch (err) {
      this.logger.warn(`Orphan upload cleanup skipped: ${(err as Error).message}`);
    }
  }
}

@Controller()
export class UploadsController {
  constructor(private readonly prisma: PrismaService) {}

  @RateLimit(40, 10 * 60 * 1000, 'uploads:post')
  @UseGuards(JwtAuthGuard)
  @Post('uploads')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const now = new Date();
          const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
          const dir = path.join(UPLOAD_ROOT, ym);
          fs.mkdirSync(dir, { recursive: true });
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          let ext = path.extname(file.originalname).toLowerCase();
          if (!ext && ALLOWED_IMAGE_MIMES[file.mimetype]) {
            ext = ALLOWED_IMAGE_MIMES[file.mimetype];
          }
          cb(null, `${randomUUID()}${ext || '.bin'}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        let ext = path.extname(file.originalname).toLowerCase();
        if (!ext && ALLOWED_IMAGE_MIMES[file.mimetype]) {
          ext = ALLOWED_IMAGE_MIMES[file.mimetype];
          file.originalname = `粘贴图片_${Date.now()}${ext}`;
        }
        if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
          return cb(
            new BadRequestException(
              `不支持的文件格式 (${ext || '未知'})，请上传图片或常见办公文档/日志压缩包`,
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(@CurrentUser() user: User, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('未接收到上传文件');

    const ext = path.extname(file.filename).toLowerCase();
    const isImage = SAFE_INLINE_IMAGES.has(ext);

    // Block disguised XSS/HTML payloads uploaded with an image extension
    if (isImage && !verifyImageMagicBytes(file.path, ext)) {
      safeUnlink(file.path);
      throw new BadRequestException('图片文件内容与扩展名不符（魔数校验未通过），已拒绝上传');
    }

    const relPath = path.relative(UPLOAD_ROOT, file.path).replace(/\\/g, '/');
    const originalName = decodeOriginalName(file.originalname).slice(0, 200);
    const canonicalMime = getCanonicalSafeMime(ext);

    try {
      const att = await this.prisma.attachment.create({
        data: {
          uploaderId: user.id,
          originalName,
          storedPath: relPath,
          mimeType: canonicalMime,
          sizeBytes: file.size,
          isImage,
        },
      });
      return serializeAttachment(att);
    } catch (err) {
      safeUnlink(file.path);
      throw err;
    }
  }
}

@Controller()
export class PublicUploadsController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(UploadAuthGuard)
  @Get('/uploads/:folder/:filename')
  async serveFile(
    @CurrentUser() user: User,
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    if (!UPLOAD_FOLDER_RE.test(folder) || !UPLOAD_FILENAME_RE.test(filename)) {
      throw new BadRequestException('非法附件路径');
    }

    const resolvedRoot = path.resolve(UPLOAD_ROOT);
    const fullPath = path.resolve(resolvedRoot, folder, filename);
    if (!fullPath.startsWith(resolvedRoot + path.sep)) {
      throw new BadRequestException('非法附件路径');
    }

    const storedPath = `${folder}/${filename}`;
    const att = await this.prisma.attachment.findFirst({
      where: { storedPath },
      include: {
        task: { select: { id: true, projectId: true, visibility: true, creatorId: true, deletedAt: true } },
        comment: {
          include: {
            task: { select: { id: true, projectId: true, visibility: true, creatorId: true, deletedAt: true } },
          },
        },
      },
    });
    if (!att) {
      throw new NotFoundException('附件记录不存在');
    }

    // Enforce private personal inbox & unbound temporary upload isolation
    const ownerTask = att.task ?? att.comment?.task;
    if (ownerTask && !ownerTask.projectId && ownerTask.visibility !== 'TEAM' && ownerTask.creatorId !== user.id) {
      throw new ForbiddenException('个人收集箱附件仅创建者本人可查看');
    }
    if (!att.taskId && !att.commentId && !att.requirementId && att.uploaderId !== user.id) {
      throw new ForbiddenException('无权访问他人的未提交临时附件');
    }

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      throw new NotFoundException('附件文件不存在');
    }

    const ext = path.extname(filename).toLowerCase();
    const isInlineImg = SAFE_INLINE_IMAGES.has(ext);
    const safeMime = getCanonicalSafeMime(ext);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Type', safeMime);

    if (!isInlineImg) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(att.originalName || filename)}`,
      );
    }
    res.sendFile(fullPath);
  }
}

@Module({
  controllers: [UploadsController],
  providers: [UploadCleanupService],
})
export class UploadsModule {}
