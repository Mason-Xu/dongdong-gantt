import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { getJwtSecret } from './common/security/security.config';

async function bootstrap() {
  // Fail fast in production if JWT_SECRET is missing, short, or a placeholder
  getJwtSecret();

  const app = await NestFactory.create(AppModule);

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  // Trust 1 reverse-proxy hop (Nginx/Caddy) for accurate client IP rate limiting & HTTPS detection
  expressApp.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

  app.use(
    helmet({
      // CSP is enforced at Nginx for SPA and explicitly per-file on /uploads; HSTS is sent by Caddy on HTTPS
      contentSecurityPolicy: false,
      hsts: false,
      frameguard: { action: 'deny' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );

  // Strict CORS: default same-origin in production; allow explicit CORS_ORIGINS list when configured
  const corsOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (corsOrigins.length > 0) {
    app.enableCors({
      origin: corsOrigins,
      credentials: true,
    });
  } else if (process.env.NODE_ENV !== 'production') {
    app.enableCors({
      origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/],
      credentials: true,
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      // Explicitly omit enableImplicitConversion to prevent "false" -> true boolean coercion bug
    }),
  );

  app.useGlobalFilters(new PrismaExceptionFilter());

  app.setGlobalPrefix('api', {
    exclude: [{ path: 'uploads/:folder/:filename', method: RequestMethod.GET }],
  });

  const port = Number(process.env.PORT || 3000);
  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`Dongdong Gantt Backend listening on http://0.0.0.0:${port}`);
}
bootstrap();
