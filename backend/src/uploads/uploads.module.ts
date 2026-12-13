import {
  BadRequestException,
  Controller,
  Get,
  Module,
  NotFoundException,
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
import { CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { serializeAttachment } from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.module';

export const UPLOAD_ROOT =
  process.env.UPLOAD_DIR || path.resolve(process.cwd(), '..', 'data', 'uploads');

const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.log',
  '.zip',
]);

const SAFE_INLINE_IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);

function decodeOriginalName(raw: string): string {
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    // If latin1->utf8 yields valid non-replacement chars while raw had high bytes, use decoded
    if (/[\u0080-\u00ff]/.test(raw) && !decoded.includes('\ufffd')) {
      return decoded;
    }
    return raw;
  } catch {
    return raw;
  }
}

@Controller()
export class UploadsController {
  constructor(private readonly prisma: PrismaService) {}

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
          const ext = (path.extname(file.originalname) || '.bin').toLowerCase();
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        let ext = path.extname(file.originalname).toLowerCase();
        if (!ext && file.mimetype.startsWith('image/')) {
          ext = `.${file.mimetype.split('/')[1].replace('jpeg', 'jpg')}`;
          file.originalname = `粘贴图片_${Date.now()}${ext}`;
        }
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          return cb(
            new BadRequestException(`不支持的文件格式 (${ext || '未知'})，请上传图片或常见办公文档/日志压缩包`),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(@CurrentUser() user: User, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('未接收到上传文件');
    const relPath = path.relative(UPLOAD_ROOT, file.path).replace(/\\/g, '/');
    const ext = path.extname(file.filename).toLowerCase();
    const isImage = SAFE_INLINE_IMAGES.has(ext);
    const originalName = decodeOriginalName(file.originalname);

    const att = await this.prisma.attachment.create({
      data: {
        uploaderId: user.id,
        originalName,
        storedPath: relPath,
        mimeType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size,
        isImage,
      },
    });
    return serializeAttachment(att);
  }
}

@Controller()
export class PublicUploadsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('/uploads/:folder/:filename')
  async serveFile(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    if (folder.includes('..') || filename.includes('..')) {
      throw new BadRequestException('非法路径');
    }
    const storedPath = `${folder}/${filename}`;
    const fullPath = path.join(UPLOAD_ROOT, folder, filename);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('附件文件不存在');
    }

    const att = await this.prisma.attachment.findFirst({ where: { storedPath } });
    const ext = path.extname(filename).toLowerCase();
    const isInlineImg = SAFE_INLINE_IMAGES.has(ext);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (att?.mimeType) {
      res.setHeader('Content-Type', att.mimeType);
    }
    if (!isInlineImg) {
      const dlName = att?.originalName || filename;
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(dlName)}`,
      );
    }
    res.sendFile(fullPath);
  }
}

@Module({
  controllers: [UploadsController],
})
export class UploadsModule {}
