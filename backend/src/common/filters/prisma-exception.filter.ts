import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    let status = HttpStatus.BAD_REQUEST;
    let message = '数据库请求参数无效';

    switch (exception.code) {
      case 'P2025':
        status = HttpStatus.NOT_FOUND;
        message = '目标记录不存在或已被删除';
        break;
      case 'P2002':
        status = HttpStatus.CONFLICT;
        message = '存在重复的唯一数据记录，请刷新后重试';
        break;
      case 'P2003':
        status = HttpStatus.BAD_REQUEST;
        message = '关联的外键记录不存在或无效';
        break;
      case 'P2023':
        status = HttpStatus.BAD_REQUEST;
        message = '标识符格式无效';
        break;
      default:
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        message = '服务器数据处理异常，请稍后重试';
        break;
    }

    res.status(status).json({
      statusCode: status,
      message,
    });
  }
}
